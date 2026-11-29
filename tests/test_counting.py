"""Step D: pigeonhole, inclusion-exclusion and derangements, each against brute force."""
import random
from itertools import permutations
from math import ceil, e, factorial

import pytest

from backend.counting import derangements, insights, not_first_not_last
from backend.scenarios import SCENARIOS, expand
from backend.voting import analyze


@pytest.mark.parametrize("n", range(2, 7))
def test_inclusion_exclusion_matches_enumeration(n):
    C = list(range(n))
    X, Y = 0, n - 1
    brute = sum(1 for p in permutations(C) if p[0] != X and p[-1] != Y)
    assert not_first_not_last(n) == brute
    # the three terms are themselves counts of rankings
    assert sum(1 for p in permutations(C) if p[0] == X) == factorial(n - 1)
    assert sum(1 for p in permutations(C) if p[0] == X and p[-1] == Y) == factorial(n - 2)


def test_inclusion_exclusion_n3_by_listing():
    rows = [p for p in permutations("XYZ") if p[0] != "X" and p[-1] != "Y"]
    assert ["".join(p) for p in rows] == ["YXZ", "YZX", "ZYX"]
    assert not_first_not_last(3) == 3


@pytest.mark.parametrize("n", range(0, 8))
def test_derangements_match_enumeration(n):
    ref = tuple(range(n))
    brute = sum(1 for p in permutations(ref) if all(p[i] != ref[i] for i in range(n)))
    assert derangements(n) == brute


def test_derangement_values_and_limit():
    assert [derangements(n) for n in range(1, 7)] == [0, 1, 2, 9, 44, 265]
    assert abs(derangements(10) / factorial(10) - 1 / e) < 1e-7


@pytest.mark.parametrize("seed", range(60))
def test_pigeonhole_bounds_always_hold(seed):
    rng = random.Random(seed)
    C = [f"C{i}" for i in range(rng.randint(2, 4))]
    perms = list(permutations(C))
    B = [list(rng.choice(perms)) for _ in range(rng.randint(1, 60))]
    ins = insights(C, B, analyze(C, B))
    ph = ins["pigeonhole"]
    assert ph["ranking_max"] >= ph["ranking_bound"] == ceil(len(B) / factorial(len(C)))
    assert ph["first_max"] >= ph["first_bound"] == ceil(len(B) / len(C))
    if len(B) > factorial(len(C)):
        assert ph["repeat_forced"] and ph["ranking_max"] >= 2


@pytest.mark.parametrize("seed", range(40))
def test_cast_counts_match_direct_check(seed):
    rng = random.Random(100 + seed)
    C = [f"C{i}" for i in range(rng.randint(2, 5))]
    B = [list(rng.sample(C, len(C))) for _ in range(rng.randint(1, 30))]
    ins = insights(C, B, analyze(C, B))
    ref = ins["derangements"]["reference"]
    assert ins["derangements"]["cast"] == sum(1 for b in B if all(b[i] != ref[i] for i in range(len(C))))
    x, y = ins["inclusion_exclusion"]["x"], ins["inclusion_exclusion"]["y"]
    assert x == ref[0] and y == ref[-1] and x != y
    assert ins["inclusion_exclusion"]["cast"] == sum(1 for b in B if b[0] != x and b[-1] != y)


def test_disagree_demo_numbers():
    from backend.demos import DEMOS
    d = DEMOS["disagree"]
    B = [r for r, c in d["profile"] for _ in range(c)]
    ins = insights(d["candidates"], B, analyze(d["candidates"], B))
    ph = ins["pigeonhole"]
    assert (ph["rankings"], ph["voters"], ph["first_bound"], ph["first_max"]) == (24, 17, 5, 6)
    assert ph["ranking_max"] == 6 and not ph["repeat_forced"]
    # Borda order: Meera 30, Diya 29, Kabir 22, Aarav 21
    assert ins["derangements"]["reference"] == ["Meera", "Diya", "Kabir", "Aarav"]
    assert ins["derangements"]["d_n"] == 9
    assert ins["inclusion_exclusion"]["count"] == 24 - 12 + 2 == 14


def test_results_route_includes_insights(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from backend import storage
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    client = TestClient(app)
    e = client.post("/api/scenarios/hackathon/load").json()
    r = client.get(f"/api/elections/{e['id']}/results").json()
    assert r["counting_insights"]["derangements"]["d_n"] == 44  # n = 5
    empty = client.post("/api/elections", json={"title": "T", "candidates": ["A", "B"]}).json()
    assert client.get(f"/api/elections/{empty['id']}/results").json()["counting_insights"] is None
