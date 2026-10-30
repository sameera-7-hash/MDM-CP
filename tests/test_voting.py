"""Unit tests for the math engine. Run with:  python -m pytest"""
from itertools import permutations
import random

import pytest

from backend.demos import DEMOS
from backend.voting import analyze, hamiltonian_path, validate_ballot


def expand(profile):
    return [r for r, c in profile for _ in range(c)]


def test_demo_disagree_has_four_different_winners():
    d = DEMOS["disagree"]
    s = analyze(d["candidates"], expand(d["profile"]))["summary"]
    assert s == {"plurality": ["Kabir"], "borda": ["Meera"],
                 "instant_runoff": ["Aarav"], "condorcet": ["Diya"]}


def test_demo_paradox_has_cycle_and_no_condorcet_winner():
    d = DEMOS["paradox"]
    r = analyze(d["candidates"], expand(d["profile"]))
    t = r["tournament"]
    assert t["condorcet_winner"] is None
    assert t["cycles"] == [["Poha", "Upma", "Idli", "Poha"]]
    assert sorted(t["smith_set"]) == ["Idli", "Poha", "Upma"]


def test_demo_consensus_methods_agree():
    d = DEMOS["consensus"]
    r = analyze(d["candidates"], expand(d["profile"]))
    assert r["methods_agree"] and r["summary"]["condorcet"] == ["Cyberpunk"]


def test_empty_election():
    r = analyze(["A", "B"], [])
    assert all(w == [] for w in r["summary"].values())
    assert all(c["passed"] for c in r["verification"])


def test_validate_ballot_rejects_bad_rankings():
    for bad in (["A", "B"], ["A", "A", "B"], ["A", "B", "Z"]):
        with pytest.raises(ValueError):
            validate_ballot(bad, ["A", "B", "C"])


@pytest.mark.parametrize("seed", range(40))
def test_invariants_hold_on_random_elections(seed):
    rng = random.Random(seed)
    cands = [f"C{i}" for i in range(rng.randint(2, 6))]
    perms = list(permutations(cands))
    ballots = [list(rng.choice(perms)) for _ in range(rng.randint(1, 60))]
    r = analyze(cands, ballots)
    assert all(c["passed"] for c in r["verification"]), [c for c in r["verification"] if not c["passed"]]

    t = r["tournament"]
    beats = {c: set() for c in cands}
    for e in t["edges"]:
        beats[e["from"]].add(e["to"])
    # Hamiltonian path really is a path in the tournament
    if t["hamiltonian_path"]:
        p = t["hamiltonian_path"]
        assert sorted(p) == sorted(cands)
        assert all(p[i + 1] in beats[p[i]] for i in range(len(p) - 1))
    # Every reported cycle is a real directed cycle
    for cyc in t["cycles"]:
        assert cyc[0] == cyc[-1]
        assert all(cyc[i + 1] in beats[cyc[i]] for i in range(len(cyc) - 1))
    # Smith set members beat every outsider
    inside = set(t["smith_set"])
    assert all(o in beats[i] for i in inside for o in set(cands) - inside)


def test_hamiltonian_path_none_with_ties():
    assert hamiltonian_path(["A", "B"], {"A": set(), "B": set()}) is None
