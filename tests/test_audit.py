"""Step F: receipts g^k mod p, Fermat reduction, and the hash-chained audit log."""
import random

import pytest
from fastapi.testclient import TestClient

from backend import audit, storage


def order(g, p):
    """Multiplicative order of g mod p, by brute force."""
    x, k = g % p, 1
    while x != 1:
        x, k = x * g % p, k + 1
    return k


def test_p_is_prime_and_factorised():
    assert audit.is_prime(audit.P)
    assert all(audit.P % d for d in range(2, audit.P))  # brute-force primality
    assert audit.prime_factors(audit.P - 1) == [2, 5003]
    assert 2 * 5003 == audit.P - 1


def test_g_is_a_primitive_root_by_brute_force():
    assert order(audit.G, audit.P) == audit.P - 1
    assert len({pow(audit.G, k, audit.P) for k in range(1, audit.P)}) == audit.P - 1
    # g is the smallest one: every smaller candidate has a shorter order
    assert all(order(h, audit.P) < audit.P - 1 for h in range(2, audit.G))


@pytest.mark.parametrize("p", [7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 101, 103])
def test_primitive_root_test_matches_order(p):
    for g in range(2, p):
        assert audit.is_primitive_root(g, p) == (order(g, p) == p - 1)
    assert order(audit.primitive_root(p), p) == p - 1


def test_receipts_unique_then_repeat_by_pigeonhole():
    first = [audit.receipt(k) for k in range(1, audit.P)]
    assert len(set(first)) == audit.P - 1
    assert audit.receipt(audit.P) == audit.receipt(1)  # period p - 1
    assert audit.sequences_for(audit.receipt(5), 20) == [5]
    assert audit.sequences_for(audit.receipt(5), audit.P + 10) == [5, 5 + audit.P - 1]
    assert audit.sequences_for(0, 100) == []  # 0 is never a power of g


def test_fermat_reduction():
    rng = random.Random(1)
    for _ in range(300):
        k, t = rng.randint(0, 10**6), rng.randint(0, 10**9)
        assert pow(audit.G, k + t * (audit.P - 1), audit.P) == pow(audit.G, k % (audit.P - 1), audit.P)
    for a in rng.sample(range(1, audit.P), 200):
        assert pow(a, audit.P - 1, audit.P) == 1
    ex = audit.fermat_example(17)
    assert ex["direct"] == ex["via_fermat"] and ex["fermat_check"] == 1
    assert ex["reduced"] == ex["exponent"] % (audit.P - 1)
    assert ex["steps"][-1]["value"] == pow(audit.G, ex["reduced"], audit.P)


def test_square_and_multiply_matches_pow():
    for e in (1, 2, 5, 17, 1024, 9999):
        assert audit.square_and_multiply(7, e, 101)[-1]["value"] == pow(7, e, 101)


def test_log_detects_tampering():
    log = []
    b1, b2 = [["A", "B"]], [["B", "A"], ["A", "B"]]
    log.append(audit.new_entry(log, "ballots", 1.0, 1, 1, b1))
    log.append(audit.new_entry(log, "ballots", 2.0, 2, 3, b2))
    ballots = b1 + b2
    assert audit.verify_log(log, ballots)["ok"]
    assert not audit.verify_log(log, [["B", "A"]] + b2)["ok"]          # altered ballot
    assert not audit.verify_log(log, ballots + [["A", "B"]])["ok"]     # unlogged ballot
    forged = [dict(log[0], count=5), log[1]]
    assert not audit.verify_log(forged, ballots)["ok"]                 # edited entry breaks the chain


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    return TestClient(app)


def test_receipt_flow_and_audit_endpoint(client):
    e = client.post("/api/elections", json={"title": "T", "candidates": ["A", "B", "C"]}).json()
    r1 = client.post(f"/api/elections/{e['id']}/ballots", json={"ranking": ["A", "B", "C"]}).json()
    r2 = client.post(f"/api/elections/{e['id']}/ballots", json={"ranking": ["C", "B", "A"]}).json()
    assert (r1["sequence"], r1["receipt"]) == (1, audit.receipt(1))
    assert r2["receipt"] == pow(audit.G, 2, audit.P)
    client.post(f"/api/elections/{e['id']}/ballots/bulk", json={"ballots": [{"ranking": ["B", "A", "C"], "count": 3}]})

    found = client.get(f"/api/elections/{e['id']}/receipt/{r2['receipt']}").json()
    assert found == {"found": True, "matches": [{"sequence": 2, "ranking": ["C", "B", "A"]}]}
    assert client.get(f"/api/elections/{e['id']}/receipt/9999999").json()["found"] is False

    a = client.get(f"/api/elections/{e['id']}/audit").json()
    assert a["p"] == audit.P and a["g"] == audit.G and a["ballots"] == 5
    assert [x["count"] for x in a["log"]] == [1, 1, 3]
    assert a["verification"]["ok"] and not a["reconstructed"]
    assert all(c["value"] != 1 for c in a["primitive_root_checks"])

    client.delete(f"/api/elections/{e['id']}/ballots")
    a = client.get(f"/api/elections/{e['id']}/audit").json()
    assert a["log"][-1]["event"] == "cleared" and a["verification"]["ok"]


def test_old_elections_get_a_reconstructed_entry(client, tmp_path):
    e = storage.create_election("Old", ["A", "B"])
    data = storage._load()
    data[e["id"]].pop("log")
    data[e["id"]]["ballots"] = [["A", "B"], ["B", "A"]]
    storage._save(data)
    a = client.get(f"/api/elections/{e['id']}/audit").json()
    assert a["reconstructed"] and a["verification"]["ok"] and a["log"][0]["count"] == 2
