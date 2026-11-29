"""Tiny JSON-file store. Good enough for a course project; swap for SQLite later.

Voter IDs are never stored in plain text: only a SHA-256 hash is kept, which is
enough to stop the same ID voting twice without revealing who voted.
"""
from __future__ import annotations

import hashlib
import json
import threading
import time
import uuid
from pathlib import Path

from . import audit

DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "elections.json"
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
    with _lock:
        data = _load()
    items = [
        {"id": e["id"], "title": e["title"], "candidates": e["candidates"],
         "ballot_count": len(e["ballots"]), "created_at": e["created_at"]}
        for e in data.values()
    ]
    return sorted(items, key=lambda e: e["created_at"], reverse=True)


def get_election(eid: str) -> dict | None:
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
    with _lock:
        data = _load()
        data[election["id"]] = election
        _save(data)
    return election


def delete_election(eid: str) -> bool:
    with _lock:
        data = _load()
        if eid not in data:
            return False
        del data[eid]
        _save(data)
        return True


def add_ballots(eid: str, rankings: list[list[str]], voter_id: str | None = None) -> dict:
    """Append ballots. Raises KeyError for a missing election, ValueError for a repeat voter."""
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
    with _lock:
        data = _load()
        election = data[eid]
        election["ballots"] = []
        election["voter_hashes"] = []
        log = election.setdefault("log", [])
        log.append(audit.new_entry(log, "cleared", time.time()))
        _save(data)
        return election
