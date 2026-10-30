"""API smoke tests using FastAPI's test client."""
import pytest
from fastapi.testclient import TestClient

from backend import storage


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    return TestClient(app)


def test_full_flow(client):
    r = client.post("/api/elections", json={"title": "Test", "candidates": ["A", "B", "C"]})
    assert r.status_code == 201
    eid = r.json()["id"]

    assert client.post(f"/api/elections/{eid}/ballots", json={"ranking": ["A", "B", "C"], "voter_id": "x1"}).status_code == 201
    # same voter cannot vote twice
    assert client.post(f"/api/elections/{eid}/ballots", json={"ranking": ["B", "A", "C"], "voter_id": "X1 "}).status_code == 409
    # invalid ballot rejected
    assert client.post(f"/api/elections/{eid}/ballots", json={"ranking": ["A", "B"]}).status_code == 422

    r = client.post(f"/api/elections/{eid}/ballots/bulk", json={"ballots": [{"ranking": ["C", "B", "A"], "count": 3}]})
    assert r.json()["ballot_count"] == 4

    res = client.get(f"/api/elections/{eid}/results").json()
    assert res["summary"]["plurality"] == ["C"]
    assert all(c["passed"] for c in res["verification"])
    assert res["story"]["points"] and res["story"]["headline"]

    assert client.delete(f"/api/elections/{eid}/ballots").json()["ballot_count"] == 0
    assert client.delete(f"/api/elections/{eid}").status_code == 204
    assert client.get(f"/api/elections/{eid}").status_code == 404


def test_create_validation(client):
    assert client.post("/api/elections", json={"title": "T", "candidates": ["A"]}).status_code == 422
    assert client.post("/api/elections", json={"title": "T", "candidates": ["A", "a"]}).status_code == 422


def test_demos_and_frontend(client):
    for d in client.get("/api/demos").json():
        e = client.post(f"/api/demos/{d['key']}").json()
        assert e["ballot_count"] > 0
    assert "FairVote" in client.get("/").text
