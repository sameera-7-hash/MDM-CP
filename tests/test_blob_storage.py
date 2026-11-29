"""The Vercel Blob backend, run against an in-memory stand-in for the Blob store.

Two BlobBackend objects sharing one store play the part of two server instances
on Vercel: whatever one writes, the other must see, and simultaneous votes must
neither overwrite each other nor share a receipt.
"""
import pytest
from fastapi.testclient import TestClient

from backend import audit, storage
from backend.storage import BlobBackend


class FakeStore:
    """Behaves like Vercel Blob for the four calls FairVote makes."""

    def __init__(self):
        self.blobs: dict[str, bytes] = {}

    def list(self, prefix):
        return sorted(p for p in self.blobs if p.startswith(prefix))

    def get(self, pathname):
        return self.blobs[pathname]

    def put(self, pathname, data):
        assert pathname not in self.blobs, "FairVote must never overwrite a blob"
        self.blobs[pathname] = data

    def delete(self, pathnames):
        for p in pathnames:
            self.blobs.pop(p, None)


@pytest.fixture()
def store():
    return FakeStore()


@pytest.fixture()
def blob(store, monkeypatch):
    backend = BlobBackend(store)
    monkeypatch.setattr(storage, "_blob_backend", backend)
    return backend


def test_create_list_get_delete(blob, store):
    e = storage.create_election("Club", ["A", "B", "C"], "desc")
    assert [x["id"] for x in storage.list_elections()] == [e["id"]]
    got = storage.get_election(e["id"])
    assert got["title"] == "Club" and got["ballots"] == [] and got["log"] == []
    assert storage.delete_election(e["id"]) is True
    assert storage.get_election(e["id"]) is None and storage.list_elections() == []
    assert storage.delete_election(e["id"]) is False
    assert store.blobs == {}


def test_ballots_clear_and_audit_log(blob):
    e = storage.create_election("Club", ["A", "B", "C"])
    storage.add_ballots(e["id"], [["A", "B", "C"]] * 3)
    storage.add_ballots(e["id"], [["C", "B", "A"]], voter_id="v1")
    got = storage.get_election(e["id"])
    assert len(got["ballots"]) == 4 and len(got["log"]) == 2
    assert audit.verify_log(got["log"], got["ballots"])["ok"]
    storage.clear_ballots(e["id"])
    got = storage.get_election(e["id"])
    assert got["ballots"] == [] and got["voter_hashes"] == [] and got["log"][-1]["event"] == "cleared"
    assert audit.verify_log(got["log"], got["ballots"])["ok"]


def test_two_instances_share_one_ballot_box(store):
    a, b = BlobBackend(store), BlobBackend(store)
    e = a.create_election(dict(id="e1", title="T", description="", candidates=["A", "B"], created_at=1.0))
    seqs = []
    for k in range(10):
        inst = a if k % 2 else b
        seqs.append(len(inst.add_ballots(e["id"], [["A", "B"] if k % 3 else ["B", "A"]])["ballots"]))
    assert seqs == list(range(1, 11))          # every ballot gets its own sequence number
    assert len(a.get_election("e1")["ballots"]) == len(b.get_election("e1")["ballots"]) == 10
    assert a.get_election("e1")["log"] == b.get_election("e1")["log"]


def test_simultaneous_votes_get_distinct_sequences(store, monkeypatch):
    """Instance b writes its vote while instance a is between writing and re-reading."""
    a, b = BlobBackend(store), BlobBackend(store)
    a.create_election(dict(id="e1", title="T", description="", candidates=["A", "B"], created_at=1.0))
    real_paths = BlobBackend._paths
    fired = []

    def paths_with_interleave(self, eid):
        if self is a and not fired and any(p.rsplit("/", 1)[-1].startswith("e") for p in store.blobs):
            fired.append(1)
            b.add_ballots(eid, [["B", "A"]])   # lands after a's write
        return real_paths(self, eid)

    monkeypatch.setattr(BlobBackend, "_paths", paths_with_interleave)
    seq_a = len(a.add_ballots("e1", [["A", "B"]])["ballots"])
    final = BlobBackend(store).get_election("e1")
    assert len(final["ballots"]) == 2
    assert seq_a == 1                           # a's ballot was written first
    assert final["ballots"][seq_a - 1] == ["A", "B"]


def test_same_voter_racing_twice_counts_once(store):
    a, b = BlobBackend(store), BlobBackend(store)
    a.create_election(dict(id="e1", title="T", description="", candidates=["A", "B"], created_at=1.0))
    h = storage.hash_voter("roll-42")
    # Both instances passed the "already voted?" check before either wrote.
    first, ok1 = a._append("e1", {"kind": "ballots", "ts": 1.0, "rankings": [["A", "B"]], "voter_hash": h})
    second, ok2 = b._append("e1", {"kind": "ballots", "ts": 1.0, "rankings": [["B", "A"]], "voter_hash": h})
    assert ok1 and not ok2
    final = BlobBackend(store).get_election("e1")
    assert final["ballots"] == [["A", "B"]] and final["voter_hashes"] == [h]
    with pytest.raises(ValueError):
        a.add_ballots("e1", [["B", "A"]], voter_id="ROLL-42 ")


def test_missing_election_raises(blob):
    with pytest.raises(KeyError):
        storage.add_ballots("nope", [["A"]])
    with pytest.raises(KeyError):
        storage.clear_ballots("nope")


def test_api_flow_on_blob_backend(blob):
    from backend.main import app
    client = TestClient(app)
    eid = client.post("/api/scenarios/club-president/load").json()["id"]
    n = client.get(f"/api/elections/{eid}").json()["ballot_count"]
    r = client.post(f"/api/elections/{eid}/ballots", json={"ranking": client.get(f"/api/elections/{eid}").json()["candidates"], "voter_id": "z9"})
    assert r.status_code == 201 and r.json()["sequence"] == n + 1
    assert r.json()["receipt"] == audit.receipt(n + 1)
    code = r.json()["receipt"]
    assert client.get(f"/api/elections/{eid}/receipt/{code}").json()["found"]
    assert client.get(f"/api/elections/{eid}/audit").json()["verification"]["ok"]
    assert client.get(f"/api/elections/{eid}/results").status_code == 200
    assert client.delete(f"/api/elections/{eid}").status_code in (200, 204)
