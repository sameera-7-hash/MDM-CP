"""Step E: Copeland (out - in) and the Hamiltonian path insertion trace."""
import random
from itertools import permutations

import pytest

from backend.graphs import copeland, insertion_trace
from backend.scenarios import SCENARIOS, expand
from backend.voting import analyze, pairwise_matrix, tournament


def random_profile(seed):
    rng = random.Random(seed)
    C = [f"C{i}" for i in range(rng.randint(2, 5))]
    perms = list(permutations(C))
    return C, [list(rng.choice(perms)) for _ in range(rng.randint(1, 12))]


@pytest.mark.parametrize("seed", range(60))
def test_copeland_matches_direct_count_and_voting_order(seed):
    C, B = random_profile(seed)
    d = pairwise_matrix(C, B)
    t = tournament(C, d)
    cop = copeland(C, t)
    for c in C:
        wins = sum(d[c][o] > d[o][c] for o in C if o != c)
        losses = sum(d[c][o] < d[o][c] for o in C if o != c)
        ties = sum(d[c][o] == d[o][c] for o in C if o != c)
        assert cop["scores"][c] == wins - losses
        assert cop["ties"][c] == ties
        # out - in = 2 * (out + ties/2) - (n - 1): same order as voting.py's Copeland
        assert cop["scores"][c] == 2 * t["copeland"][c] - (len(C) - 1)
    best = max(cop["scores"].values())
    assert cop["winners"] == [c for c in C if cop["scores"][c] == best]
    assert set(cop["ranking"]) == set(C)


def test_copeland_handles_ties_explicitly():
    C = ["A", "B", "C"]
    B = [["A", "B", "C"], ["B", "A", "C"]]  # A-B tied 1-1, both beat C
    cop = copeland(C, tournament(C, pairwise_matrix(C, B)))
    assert cop["scores"] == {"A": 1, "B": 1, "C": -2}
    assert cop["ties"] == {"A": 1, "B": 1, "C": 0}
    assert cop["winners"] == ["A", "B"]


@pytest.mark.parametrize("seed", range(80))
def test_insertion_trace_builds_a_real_hamiltonian_path(seed):
    C, B = random_profile(seed)
    t = tournament(C, pairwise_matrix(C, B))
    steps = insertion_trace(C, t)
    if t["ties"]:
        assert steps is None and t["hamiltonian_path"] is None  # not a tournament: no path claimed
        return
    path = steps[-1]["path"]
    assert path == t["hamiltonian_path"]           # same as voting.py
    assert sorted(path) == sorted(C)                # visits every vertex once
    beats = {(e["from"], e["to"]) for e in t["edges"]}
    assert all((path[i], path[i + 1]) in beats for i in range(len(path) - 1))  # each step is a majority edge
    # every intermediate path in the trace is itself a valid path (the induction hypothesis)
    for s in steps:
        p = s["path"]
        assert all((p[i], p[i + 1]) in beats for i in range(len(p) - 1))
    assert [s["vertex"] for s in steps] == C


def test_trace_cases_on_classic_paradox():
    s = SCENARIOS["classic-paradox"]
    r = analyze(s["candidates"], expand(s["profile"]))
    steps = insertion_trace(s["candidates"], r["tournament"])
    assert steps[0]["case"] == "base"
    assert steps[-1]["path"] == r["tournament"]["hamiltonian_path"]
    assert {st["case"] for st in steps} <= {"base", "front", "back", "between"}


def test_results_route_includes_copeland_and_trace(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from backend import storage
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    client = TestClient(app)
    e = client.post("/api/scenarios/cafeteria/load").json()
    r = client.get(f"/api/elections/{e['id']}/results").json()
    assert r["copeland"]["winners"] == ["Dosa"] and r["copeland"]["scores"]["Dosa"] == 3
    assert r["hamiltonian_steps"][-1]["path"] == r["tournament"]["hamiltonian_path"]
