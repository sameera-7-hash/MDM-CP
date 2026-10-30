"""API smoke tests using FastAPI's test client."""
import ipaddress

import pytest
from fastapi.testclient import TestClient

from backend import main, storage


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


def test_network_lists_reachable_ipv4_addresses(client):
    r = client.get("/api/network")
    assert r.status_code == 200
    body = r.json()
    assert isinstance(body["port"], int)
    for ip in body["addresses"]:
        addr = ipaddress.IPv4Address(ip)
        assert not addr.is_loopback and not addr.is_link_local and not addr.is_unspecified


def test_lan_addresses_filters_and_dedupes(monkeypatch):
    class FakeSocket:
        def __init__(self, *a): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def connect(self, addr): pass
        def getsockname(self): return ("192.168.1.20", 5000)

    monkeypatch.setattr(main.socket, "socket", FakeSocket)
    monkeypatch.setattr(main.socket, "gethostbyname_ex",
                        lambda h: (h, [], ["127.0.0.1", "192.168.1.20", "169.254.3.4", "10.0.0.5"]))
    assert main.lan_addresses() == ["192.168.1.20", "10.0.0.5"]


def test_lan_addresses_survives_no_network(monkeypatch):
    def boom(*a, **k):
        raise OSError("network unreachable")

    monkeypatch.setattr(main.socket, "socket", boom)
    monkeypatch.setattr(main.socket, "gethostbyname_ex", boom)
    assert main.lan_addresses() == []
