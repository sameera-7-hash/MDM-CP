"""Election storage: a JSON file on a laptop, Vercel Blob when deployed.

Locally everything lives in data/elections.json. On Vercel the filesystem is
read-only and every request may run on a different instance, so when Blob
credentials are present the same functions use BlobBackend (bottom of file).

Voter IDs are never stored in plain text: only a SHA-256 hash is kept, which is
enough to stop the same ID voting twice without revealing who voted.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import audit

DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "elections.json"
if os.environ.get("VERCEL"):
    # Read-only filesystem on Vercel: until a Blob store is connected (see
    # BlobBackend below), keep elections in the instance's temporary disk.
    DATA_FILE = Path("/tmp/fairvote/elections.json")
_lock = threading.Lock()


def _load() -> dict:
    if not DATA_FILE.exists():
        return {}
    try:
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def _save(data: dict) -> None:
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = DATA_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(DATA_FILE)


def hash_voter(voter_id: str) -> str:
    return hashlib.sha256(voter_id.strip().lower().encode()).hexdigest()


def list_elections() -> list[dict]:
    if (b := _blob()) is not None:
        return b.list_elections()
    with _lock:
        data = _load()
    items = [
        {"id": e["id"], "title": e["title"], "candidates": e["candidates"],
         "ballot_count": len(e["ballots"]), "created_at": e["created_at"]}
        for e in data.values()
    ]
    return sorted(items, key=lambda e: e["created_at"], reverse=True)


def get_election(eid: str) -> dict | None:
    if (b := _blob()) is not None:
        return b.get_election(eid)
    with _lock:
        return _load().get(eid)


def create_election(title: str, candidates: list[str], description: str = "") -> dict:
    election = {
        "id": uuid.uuid4().hex[:8],
        "title": title,
        "description": description,
        "candidates": candidates,
        "ballots": [],          # list of rankings
        "voter_hashes": [],     # hashed voter IDs, for one-person-one-vote
        "log": [],              # append-only, hash-chained audit log (see audit.py)
        "created_at": time.time(),
    }
    if (b := _blob()) is not None:
        return b.create_election(election)
    with _lock:
        data = _load()
        data[election["id"]] = election
        _save(data)
    return election


def delete_election(eid: str) -> bool:
    if (b := _blob()) is not None:
        return b.delete_election(eid)
    with _lock:
        data = _load()
        if eid not in data:
            return False
        del data[eid]
        _save(data)
        return True


def add_ballots(eid: str, rankings: list[list[str]], voter_id: str | None = None) -> dict:
    """Append ballots. Raises KeyError for a missing election, ValueError for a repeat voter."""
    if (b := _blob()) is not None:
        return b.add_ballots(eid, rankings, voter_id)
    with _lock:
        data = _load()
        election = data[eid]
        if voter_id:
            h = hash_voter(voter_id)
            if h in election["voter_hashes"]:
                raise ValueError("This voter ID has already voted in this election.")
            election["voter_hashes"].append(h)
        start = len(election["ballots"]) + 1
        election["ballots"].extend(rankings)
        if rankings:
            log = election.setdefault("log", [])
            log.append(audit.new_entry(log, "ballots", time.time(), start, len(election["ballots"]), rankings))
        _save(data)
        return election


def clear_ballots(eid: str) -> dict:
    if (b := _blob()) is not None:
        return b.clear_ballots(eid)
    with _lock:
        data = _load()
        election = data[eid]
        election["ballots"] = []
        election["voter_hashes"] = []
        log = election.setdefault("log", [])
        log.append(audit.new_entry(log, "cleared", time.time()))
        _save(data)
        return election


# ---------------------------------------------------------------------------
# Vercel Blob backend (used only when Blob credentials are in the environment)
# ---------------------------------------------------------------------------
#
# Blobs are never overwritten. An election is a folder:
#     fairvote/<id>/a-meta.json              title, candidates, created_at
#     fairvote/<id>/e<time_ns>-<rand>.json   one event: ballots added, or cleared
# Reading an election lists its folder and replays the events in name order, so
# every instance sees the same ballot box, two votes cast at the same moment
# cannot overwrite each other, and cached copies of a blob are never stale.
# The audit log is rebuilt during the replay, so its hash chain follows the
# same order everyone sees.

PREFIX = "fairvote/"
_blob_backend = None


def _blob_enabled() -> bool:
    return any(os.environ.get(k) for k in ("BLOB_READ_WRITE_TOKEN", "VERCEL_BLOB_READ_WRITE_TOKEN", "BLOB_STORE_ID"))


def _blob():
    global _blob_backend
    if _blob_backend is None and _blob_enabled():
        _blob_backend = BlobBackend(_SdkClient())
    return _blob_backend


class _SdkClient:
    """The four Blob operations FairVote needs, through the official SDK."""

    def __init__(self):
        from vercel.blob import sync as blob
        self.blob = blob

    def list(self, prefix: str) -> list[str]:
        return [b.pathname for b in self.blob.query_blobs(prefix=prefix, page_size=1000)]

    def get(self, pathname: str) -> bytes:
        return self.blob.get_blob(pathname, access="private").body

    def put(self, pathname: str, data: bytes) -> None:
        self.blob.put_blob(pathname, data, access="private", content_type="application/json")

    def delete(self, pathnames: list[str]) -> None:
        for i in range(0, len(pathnames), 1000):
            self.blob.delete_blob(pathnames[i:i + 1000])


class BlobBackend:
    def __init__(self, client):
        self.client = client
        self._bodies: dict[str, dict] = {}   # pathname -> parsed JSON; safe because blobs never change
        self._lock = threading.Lock()

    # -- reading ---------------------------------------------------------------
    def _fetch(self, paths: list[str]) -> None:
        missing = [p for p in paths if p not in self._bodies]
        if not missing:
            return
        with ThreadPoolExecutor(max_workers=min(8, len(missing))) as pool:
            for p, raw in zip(missing, pool.map(self.client.get, missing)):
                with self._lock:
                    self._bodies[p] = json.loads(raw)

    @staticmethod
    def _group(paths: list[str]) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for p in paths:
            eid = p[len(PREFIX):].split("/", 1)[0]
            out.setdefault(eid, []).append(p)
        return out

    def _replay(self, paths: list[str], stop_at: str | None = None):
        """Rebuild an election from its blobs. Returns (election or None, {event: accepted})."""
        meta = next((p for p in paths if p.endswith("/a-meta.json")), None)
        if meta is None:
            return None, {}
        election = dict(self._bodies[meta], ballots=[], voter_hashes=[], log=[])
        accepted: dict[str, bool] = {}
        for p in sorted(x for x in paths if x != meta):
            ev = self._bodies[p]
            if ev["kind"] == "ballots":
                h = ev.get("voter_hash")
                if h and h in election["voter_hashes"]:
                    accepted[p] = False          # the same voter ID raced in twice: the first one wins
                else:
                    if h:
                        election["voter_hashes"].append(h)
                    start = len(election["ballots"]) + 1
                    election["ballots"].extend(ev["rankings"])
                    if ev["rankings"]:
                        election["log"].append(audit.new_entry(election["log"], "ballots", ev["ts"], start,
                                                               len(election["ballots"]), ev["rankings"]))
                    accepted[p] = True
            elif ev["kind"] == "cleared":
                election["ballots"], election["voter_hashes"] = [], []
                election["log"].append(audit.new_entry(election["log"], "cleared", ev["ts"]))
                accepted[p] = True
            if p == stop_at:
                break
        return election, accepted

    def _paths(self, eid: str) -> list[str]:
        return self.client.list(f"{PREFIX}{eid}/")

    def list_elections(self) -> list[dict]:
        groups = self._group(self.client.list(PREFIX))
        self._fetch([p for ps in groups.values() for p in ps])
        items = []
        for paths in groups.values():
            e, _ = self._replay(paths)
            if e is not None:
                items.append({"id": e["id"], "title": e["title"], "candidates": e["candidates"],
                              "ballot_count": len(e["ballots"]), "created_at": e["created_at"]})
        return sorted(items, key=lambda e: e["created_at"], reverse=True)

    def get_election(self, eid: str) -> dict | None:
        paths = self._paths(eid)
        self._fetch(paths)
        return self._replay(paths)[0]

    # -- writing ---------------------------------------------------------------
    def _write(self, pathname: str, body: dict) -> None:
        self.client.put(pathname, json.dumps(body, ensure_ascii=False).encode())
        with self._lock:
            self._bodies[pathname] = body

    def _event_path(self, eid: str) -> str:
        return f"{PREFIX}{eid}/e{time.time_ns():020d}-{uuid.uuid4().hex[:6]}.json"

    def create_election(self, election: dict) -> dict:
        meta = {k: election[k] for k in ("id", "title", "description", "candidates", "created_at")}
        self._write(f"{PREFIX}{election['id']}/a-meta.json", meta)
        return election

    def delete_election(self, eid: str) -> bool:
        paths = self._paths(eid)
        if not paths:
            return False
        self.client.delete(paths)
        return True

    def _append(self, eid: str, event: dict) -> tuple[dict, bool]:
        """Write one event, then replay up to and including it (whatever else arrived first)."""
        path = self._event_path(eid)
        self._write(path, event)
        paths = sorted(set(self._paths(eid)) | {path})
        self._fetch(paths)
        election, accepted = self._replay(paths, stop_at=path)
        return election, accepted.get(path, False)

    def add_ballots(self, eid: str, rankings: list[list[str]], voter_id: str | None = None) -> dict:
        current = self.get_election(eid)
        if current is None:
            raise KeyError(eid)
        h = hash_voter(voter_id) if voter_id else None
        if h and h in current["voter_hashes"]:
            raise ValueError("This voter ID has already voted in this election.")
        election, ok = self._append(eid, {"kind": "ballots", "ts": time.time(), "rankings": rankings, "voter_hash": h})
        if not ok:
            raise ValueError("This voter ID has already voted in this election.")
        return election

    def clear_ballots(self, eid: str) -> dict:
        if self.get_election(eid) is None:
            raise KeyError(eid)
        return self._append(eid, {"kind": "cleared", "ts": time.time()})[0]
