"""FairVote API. Run from the project root with:

    uvicorn backend.main:app --reload

then open http://localhost:8000
"""
from __future__ import annotations

import hashlib
from collections import Counter
import json
import os
import re
import socket
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import audit, devices, storage
from .demos import DEMOS
from .graphs import copeland, insertion_trace
from .counting import insights
from .exports import ballots_csv, parse_ballot_csv, results_csv
from .robustness import robustness, spoilers
from .scenarios import SCENARIOS, expand
from .story import explain
from .voting import analyze, validate_ballot

MAX_CANDIDATES = 8
MAX_BULK_BALLOTS = 10_000

app = FastAPI(title="FairVote", version="1.0.0",
              description="Ranked-choice election analyzer using tournament graphs and combinatorics.")

_own_addresses: list[str] = []


@app.middleware("http")
async def note_devices(request: Request, call_next):
    """Remember which other devices (phones) reach the server, for the check page."""
    if not _own_addresses:
        _own_addresses.extend(lan_addresses() or ["-"])
    devices.record(request.client.host if request.client else None, _own_addresses)
    return await call_next(request)


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------

class ElectionIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=300)
    candidates: list[str]

    @field_validator("title", "description")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("candidates")
    @classmethod
    def check_candidates(cls, v: list[str]) -> list[str]:
        names = [c.strip() for c in v if c.strip()]
        if not 2 <= len(names) <= MAX_CANDIDATES:
            raise ValueError(f"Enter between 2 and {MAX_CANDIDATES} candidates.")
        if len({n.lower() for n in names}) != len(names):
            raise ValueError("Candidate names must be unique.")
        if any(len(n) > 40 for n in names):
            raise ValueError("Candidate names must be 40 characters or fewer.")
        return names


class BallotIn(BaseModel):
    ranking: list[str]
    voter_id: str | None = Field(default=None, max_length=64)


class BulkItem(BaseModel):
    ranking: list[str]
    count: int = Field(ge=1, le=MAX_BULK_BALLOTS)


class BulkIn(BaseModel):
    ballots: list[BulkItem] = Field(min_length=1)


class AnalyzeIn(BaseModel):
    """A hypothetical profile for the what-if simulator; nothing is stored."""
    candidates: list[str] = Field(min_length=1, max_length=MAX_CANDIDATES)
    ballots: list[BulkItem] = Field(default_factory=list, max_length=5000)


class CsvIn(BaseModel):
    csv: str = Field(min_length=1, max_length=200_000)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _public(e: dict) -> dict:
    """Election without the raw ballots or voter hashes."""
    return {"id": e["id"], "title": e["title"], "description": e.get("description", ""),
            "candidates": e["candidates"], "ballot_count": len(e["ballots"]),
            "created_at": e["created_at"]}


def _get_or_404(eid: str) -> dict:
    e = storage.get_election(eid)
    if e is None:
        raise HTTPException(404, "Election not found.")
    return e


def lan_addresses() -> list[str]:
    """This machine's IPv4 addresses that other devices on the network could use.

    The first entry is the interface the OS would use to reach the outside
    world (connecting a UDP socket sends no packets; it only picks a route).
    """
    found = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            found.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        found += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    return list(dict.fromkeys(ip for ip in found if not ip.startswith(("127.", "0.", "169.254."))))


def _check(ranking: list[str], candidates: list[str]) -> None:
    try:
        validate_ballot(ranking, candidates)
    except ValueError as err:
        raise HTTPException(422, str(err))


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/network")
def network(request: Request):
    """LAN addresses, so the results page can show a QR code phones can reach.

    When hosted (on Vercel) there is no LAN: phones use the public address."""
    if os.environ.get("VERCEL"):
        return {"addresses": [], "port": None, "hosted": True}
    return {"addresses": lan_addresses(), "port": request.url.port or 80, "hosted": False}


@app.get("/api/devices")
def connected_devices():
    """Other devices seen in the last 10 minutes (addresses masked)."""
    return {"devices": devices.connected(), "window_seconds": devices.WINDOW}


@app.get("/api/elections")
def list_elections():
    return storage.list_elections()


@app.post("/api/elections", status_code=201)
def create_election(body: ElectionIn):
    return _public(storage.create_election(body.title, body.candidates, body.description))


@app.get("/api/elections/{eid}")
def get_election(eid: str):
    return _public(_get_or_404(eid))


@app.delete("/api/elections/{eid}", status_code=204)
def delete_election(eid: str):
    if not storage.delete_election(eid):
        raise HTTPException(404, "Election not found.")


@app.post("/api/elections/{eid}/ballots", status_code=201)
def cast_ballot(eid: str, body: BallotIn):
    e = _get_or_404(eid)
    _check(body.ranking, e["candidates"])
    try:
        e = storage.add_ballots(eid, [body.ranking], voter_id=body.voter_id or None)
    except ValueError as err:
        raise HTTPException(409, str(err))
    seq = len(e["ballots"])
    return {"ballot_count": seq, "sequence": seq, "receipt": audit.receipt(seq)}


@app.post("/api/elections/{eid}/ballots/bulk", status_code=201)
def cast_bulk(eid: str, body: BulkIn):
    e = _get_or_404(eid)
    if sum(item.count for item in body.ballots) > MAX_BULK_BALLOTS:
        raise HTTPException(422, f"At most {MAX_BULK_BALLOTS} ballots per upload.")
    rankings = []
    for item in body.ballots:
        _check(item.ranking, e["candidates"])
        rankings.extend([item.ranking] * item.count)
    e = storage.add_ballots(eid, rankings)
    return {"ballot_count": len(e["ballots"])}


@app.delete("/api/elections/{eid}/ballots")
def clear_ballots(eid: str):
    _get_or_404(eid)
    return _public(storage.clear_ballots(eid))


@app.get("/api/elections/{eid}/results")
def results(eid: str):
    e = _get_or_404(eid)
    analysis = analyze(e["candidates"], e["ballots"])
    return {"election": _public(e), **analysis,
            "story": explain(e["candidates"], e["ballots"], analysis),
            "copeland": copeland(e["candidates"], analysis["tournament"]),
            "counting_insights": insights(e["candidates"], e["ballots"], analysis),
            "hamiltonian_steps": insertion_trace(e["candidates"], analysis["tournament"]) if e["ballots"] else None}


@app.get("/api/demos")
def list_demos():
    return [{"key": k, "title": d["title"], "description": d["description"]} for k, d in DEMOS.items()]


@app.post("/api/demos/{key}", status_code=201)
def load_demo(key: str):
    demo = DEMOS.get(key)
    if demo is None:
        raise HTTPException(404, "Demo not found.")
    e = storage.create_election(demo["title"], demo["candidates"], demo["description"])
    rankings = [r for r, count in demo["profile"] for _ in range(count)]
    return _public(storage.add_ballots(e["id"], rankings))


# ---------------------------------------------------------------------------
# Real-world scenarios, CSV import and exports
# ---------------------------------------------------------------------------

@app.get("/api/scenarios")
def list_scenarios():
    return [{"id": k, "title": s["title"], "models": s["models"], "lesson": s["lesson"],
             "candidates": s["candidates"], "voters": sum(c for _, c in s["profile"])}
            for k, s in SCENARIOS.items()]


@app.post("/api/scenarios/{key}/load", status_code=201)
def load_scenario(key: str):
    sc = SCENARIOS.get(key)
    if sc is None:
        raise HTTPException(404, "Scenario not found.")
    e = storage.create_election(sc["title"], sc["candidates"], sc["models"])
    return _public(storage.add_ballots(e["id"], expand(sc["profile"])))


@app.post("/api/elections/{eid}/ballots/csv", status_code=201)
def import_csv(eid: str, body: CsvIn):
    e = _get_or_404(eid)
    try:
        rows = parse_ballot_csv(body.csv, e["candidates"])
    except ValueError as err:
        raise HTTPException(422, str(err))
    if sum(c for _, c in rows) > MAX_BULK_BALLOTS:
        raise HTTPException(422, f"At most {MAX_BULK_BALLOTS} ballots per upload.")
    e = storage.add_ballots(eid, [r for r, c in rows for _ in range(c)])
    return {"ballot_count": len(e["ballots"]), "rows": len(rows)}


def _download(content: str, title: str, suffix: str, media: str) -> Response:
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "election"
    return Response(content, media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="fairvote-{slug}-{suffix}"'})


@app.get("/api/elections/{eid}/export/ballots.csv")
def export_ballots(eid: str):
    e = _get_or_404(eid)
    return _download(ballots_csv(e["candidates"], e["ballots"]), e["title"], "ballots.csv", "text/csv")


@app.get("/api/elections/{eid}/export/results.csv")
def export_results_csv(eid: str):
    e = _get_or_404(eid)
    return _download(results_csv(e["candidates"], analyze(e["candidates"], e["ballots"])),
                     e["title"], "results.csv", "text/csv")


@app.get("/api/elections/{eid}/export/results.json")
def export_results_json(eid: str):
    e = _get_or_404(eid)
    return _download(json.dumps(results(eid), indent=2, ensure_ascii=False), e["title"],
                     "results.json", "application/json")


# ---------------------------------------------------------------------------
# How fragile is the result?
# ---------------------------------------------------------------------------

_robust_cache: dict[str, dict] = {}


@app.get("/api/elections/{eid}/robustness")
def election_robustness(eid: str):
    """Margins of victory per method (exact, or labelled bounds) and cycle breaking."""
    e = _get_or_404(eid)
    key = hashlib.sha256(json.dumps([e["candidates"], e["ballots"]]).encode()).hexdigest()
    if key not in _robust_cache:
        if len(_robust_cache) > 64:
            _robust_cache.clear()
        _robust_cache[key] = robustness(e["candidates"], e["ballots"]) if e["ballots"] else {}
    return _robust_cache[key]


@app.get("/api/elections/{eid}/profile")
def election_profile(eid: str):
    """Anonymous ballot profile: each distinct ranking with how many voters cast it."""
    e = _get_or_404(eid)
    return [{"ranking": list(r), "count": c} for r, c in Counter(tuple(b) for b in e["ballots"]).most_common()]


@app.get("/api/elections/{eid}/spoilers")
def election_spoilers(eid: str):
    e = _get_or_404(eid)
    return spoilers(e["candidates"], e["ballots"]) if e["ballots"] and len(e["candidates"]) > 2 else []


@app.post("/api/analyze")
def analyze_profile(body: AnalyzeIn):
    """Winners for a hypothetical profile (what-if simulator)."""
    if len(set(body.candidates)) != len(body.candidates):
        raise HTTPException(422, "Candidate names must be unique.")
    if sum(b.count for b in body.ballots) > MAX_BULK_BALLOTS:
        raise HTTPException(422, f"At most {MAX_BULK_BALLOTS} ballots.")
    rankings = []
    for item in body.ballots:
        _check(item.ranking, body.candidates)
        rankings.extend([item.ranking] * item.count)
    r = analyze(body.candidates, rankings)
    return {"summary": r["summary"], "headline": explain(body.candidates, rankings, r)["headline"],
            "ballot_count": len(rankings)}


# ---------------------------------------------------------------------------
# Receipts and audit log (teaching demonstration of modular arithmetic)
# ---------------------------------------------------------------------------

def _log(e: dict) -> tuple[list[dict], bool]:
    """The stored log, or for elections created before logging existed, one reconstructed entry."""
    if "log" in e:
        return e["log"], False
    if not e["ballots"]:
        return [], True
    entry = audit.new_entry([], "ballots", e["created_at"], 1, len(e["ballots"]), e["ballots"])
    return [entry], True


@app.get("/api/elections/{eid}/audit")
def election_audit(eid: str):
    e = _get_or_404(eid)
    log, reconstructed = _log(e)
    v = len(e["ballots"])
    return {"p": audit.P, "g": audit.G, "p_minus_1_factors": audit.prime_factors(audit.P - 1),
            "primitive_root_checks": [{"q": q, "power": (audit.P - 1) // q, "value": pow(audit.G, (audit.P - 1) // q, audit.P)}
                                      for q in audit.prime_factors(audit.P - 1)],
            "ballots": v, "latest_receipt": audit.receipt(v) if v else None,
            "fermat": audit.fermat_example(v or 1),
            "log": log, "reconstructed": reconstructed, "verification": audit.verify_log(log, e["ballots"])}


@app.get("/api/elections/{eid}/receipt/{code}")
def check_receipt(eid: str, code: int):
    """Is the ballot with this receipt in the tally? (Receipts are public: g^k mod p.)"""
    e = _get_or_404(eid)
    seqs = audit.sequences_for(code, len(e["ballots"]))
    return {"found": bool(seqs), "matches": [{"sequence": k, "ranking": e["ballots"][k - 1]} for k in seqs]}


# The frontend is served from the same server, so one command runs everything.
FRONTEND = Path(__file__).resolve().parent.parent / "frontend"
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
