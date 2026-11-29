"""Step C: every margin formula against brute force over all ways to change k ballots."""
import random
from collections import Counter
from itertools import combinations, permutations, product

import pytest

from backend import robustness as rb
from backend.voting import borda, instant_runoff, pairwise_matrix, plurality, tournament


def unique(ws):
    return ws[0] if len(ws) == 1 else None


WINNER = {
    "plurality": lambda C, B: unique(plurality(C, B)["winners"]),
    "borda": lambda C, B: unique(borda(C, B)["winners"]),
    "instant_runoff": lambda C, B: unique(instant_runoff(C, B)["winners"]),
    "condorcet": lambda C, B: tournament(C, pairwise_matrix(C, B))["condorcet_winner"],
}
EXACT = {"plurality": rb.plurality_margin, "borda": rb.borda_margin,
         "instant_runoff": rb.irv_margin, "condorcet": rb.condorcet_margin}


def brute(C, B, still_holds, max_k):
    """Smallest k such that replacing some k ballots makes still_holds() false."""
    perms = list(permutations(C))
    for k in range(1, max_k + 1):
        for idx in combinations(range(len(B)), k):
            for repl in product(perms, repeat=k):
                trial = [list(b) for b in B]
                for i, r in zip(idx, repl):
                    trial[i] = list(r)
                if not still_holds(trial):
                    return k
    return None


def random_election(seed):
    rng = random.Random(seed)
    n = rng.choice([2, 3, 3, 3, 4])
    C = [f"C{i}" for i in range(n)]
    v = rng.randint(1, 5 if n == 3 else 4 if n == 4 else 7)
    perms = list(permutations(C))
    return C, [list(rng.choice(perms)) for _ in range(v)]


def apply(B, witness):
    B = [list(b) for b in B]
    for change in witness:
        B[B.index(change["from"])] = change["to"]
    return B


@pytest.mark.parametrize("seed", range(80))
@pytest.mark.parametrize("method", list(WINNER))
def test_margin_matches_brute_force(method, seed):
    C, B = random_election(seed)
    w = WINNER[method](C, B)
    res = EXACT[method](C, B)
    if w is None:
        assert res["winner"] is None
        assert res["margin"] in (0, None)
        return
    assert res["winner"] == w and res["exact"]
    expected = brute(C, B, lambda T: WINNER[method](C, T) == w, len(B))
    assert res["margin"] == expected
    # the witness is a real change of that size that dislodges w
    assert len(res["witness"]) == res["margin"]
    assert WINNER[method](C, apply(B, res["witness"])) != w


def test_irv_bounds_bracket_the_truth_when_budget_runs_out():
    rng = random.Random(7)
    checked = 0
    for _ in range(200):
        C = ["A", "B", "C"]
        B = [list(rng.choice(list(permutations(C)))) for _ in range(rng.randint(4, 6))]
        w = WINNER["instant_runoff"](C, B)
        if w is None:
            continue
        res = rb.irv_margin(C, B, budget=6)  # tiny budget forces the bound path
        truth = brute(C, B, lambda T: WINNER["instant_runoff"](C, T) == w, len(B))
        if res["exact"]:
            assert res["margin"] == truth
        else:
            assert res["lower"] <= truth <= res["upper"]
        assert WINNER["instant_runoff"](C, apply(B, res["witness"])) != w  # upper bound is real
        checked += 1
    assert checked > 50


@pytest.mark.parametrize("seed", range(150))
def test_fast_irv_agrees_with_voting_py(seed):
    rng = random.Random(seed)
    C = [f"C{i}" for i in range(rng.randint(2, 5))]
    B = [list(rng.choice(list(permutations(C)))) for _ in range(rng.randint(0, 25))]
    assert rb.irv_winners(C, Counter(tuple(b) for b in B)) == instant_runoff(C, B)["winners"]


def test_cycle_break_matches_brute_force():
    rng = random.Random(3)
    checked = 0
    while checked < 25:
        C = ["A", "B", "C"]
        B = [list(rng.choice(list(permutations(C)))) for _ in range(rng.randint(3, 7))]
        cycles = tournament(C, pairwise_matrix(C, B))["cycles"]
        if not cycles:
            continue
        cyc = cycles[0]

        def intact(T):
            d = pairwise_matrix(C, T)
            return all(d[a][b] > d[b][a] for a, b in zip(cyc, cyc[1:]))
        res = rb.cycle_break(C, B, cyc)
        assert res["margin"] == brute(C, B, intact, 3)
        checked += 1


def test_spoiler_example_club_president():
    # Removing Rohit (who wins nothing) moves his 9 voters to Vikram, who then
    # beats Sana on first choices 14 to 10: plurality changes winner.
    from backend.scenarios import SCENARIOS, expand
    s = SCENARIOS["club-president"]
    rows = {r["removed"]: r for r in rb.spoilers(s["candidates"], expand(s["profile"]))}
    assert rows["Rohit"]["spoiled"]["plurality"] is True
    assert rows["Rohit"]["winners"]["plurality"] == ["Vikram"]
    assert rows["Sana"]["spoiled"]["plurality"] is False  # removing the winner is not a spoiler


def test_spoiler_flags_only_non_winners():
    rng = random.Random(11)
    for _ in range(60):
        C = ["A", "B", "C", "D"]
        B = [list(rng.choice(list(permutations(C)))) for _ in range(rng.randint(3, 12))]
        from backend.voting import analyze
        base = analyze(C, B)["summary"]
        for row in rb.spoilers(C, B):
            for m, flagged in row["spoiled"].items():
                assert flagged == (row["removed"] not in base[m] and bool(base[m]) and row["winners"][m] != base[m])


def test_larger_margins_match_brute_force():
    """Lopsided elections, so margins of 2 to 4 are exercised too."""
    rng = random.Random(42)
    C = ["A", "B", "C"]
    perms = list(permutations(C))
    seen = Counter()
    for _ in range(400):
        fav = rng.choice(perms)
        B = [list(fav)] * rng.randint(3, 5) + [list(rng.choice(perms)) for _ in range(rng.randint(1, 3))]
        for method in WINNER:
            w = WINNER[method](C, B)
            res = EXACT[method](C, B)
            if w is None or res["margin"] is None or res["margin"] < 2 or seen[method, res["margin"]] >= 3:
                continue
            assert res["margin"] == brute(C, B, lambda T: WINNER[method](C, T) == w, res["margin"])
            assert brute(C, B, lambda T: WINNER[method](C, T) == w, res["margin"] - 1) is None
            seen[method, res["margin"]] += 1
    assert all(seen[m, 2] >= 1 for m in WINNER), seen
    assert sum(v for (m, k), v in seen.items() if k >= 3) >= 4, seen


def test_robustness_endpoints(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from backend import storage
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    client = TestClient(app)
    e = client.post("/api/scenarios/classic-paradox/load").json()
    r = client.get(f"/api/elections/{e['id']}/robustness").json()
    assert {m: r[m]["margin"] for m in ("plurality", "borda", "instant_runoff", "condorcet")} == {
        "plurality": 1, "borda": 1, "instant_runoff": 1, "condorcet": 1}
    assert r["plurality"]["formula"] == "⌈(6 − 5) / 2⌉ = 1"
    sp = client.get(f"/api/elections/{e['id']}/spoilers").json()
    assert {row["removed"] for row in sp} == {"Solar", "Library", "Sports", "Shuttle"}
    # what-if: apply the plurality witness and the plurality winner changes
    ballots = [{"ranking": ch["to"], "count": 1} for ch in r["plurality"]["witness"]]
    from backend.scenarios import SCENARIOS
    prof = Counter()
    for rk, c in SCENARIOS["classic-paradox"]["profile"]:
        prof[tuple(rk)] += c
    for ch in r["plurality"]["witness"]:
        prof[tuple(ch["from"])] -= 1
    body = {"candidates": e["candidates"], "ballots": [{"ranking": list(k), "count": v} for k, v in prof.items() if v] + ballots}
    out = client.post("/api/analyze", json=body).json()
    assert out["ballot_count"] == 19 and out["summary"]["plurality"] != ["Sports"]
    assert client.post("/api/analyze", json={"candidates": ["A", "A"], "ballots": []}).status_code == 422
    assert client.post("/api/analyze", json={"candidates": ["A", "B"], "ballots": [{"ranking": ["A"], "count": 1}]}).status_code == 422


def test_condorcet_winner_is_never_spoiled():
    """Removing a candidate leaves every other head-to-head count unchanged."""
    rng = random.Random(5)
    for _ in range(300):
        C = ["A", "B", "C", "D", "E"][: rng.randint(3, 5)]
        B = [list(rng.sample(C, len(C))) for _ in range(rng.randint(1, 15))]
        for row in rb.spoilers(C, B):
            assert row["spoiled"]["condorcet"] is False


def test_profile_endpoint(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from backend import storage
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    client = TestClient(app)
    e = client.post("/api/scenarios/hiring/load").json()
    prof = client.get(f"/api/elections/{e['id']}/profile").json()
    assert prof[0] == {"ranking": ["Arjun", "Priya", "Meena", "Farhan"], "count": 3}
    assert sum(p["count"] for p in prof) == 7
