"""Tests for the plain-English explanation on the results page."""
from itertools import permutations
import random

import pytest

from backend.demos import DEMOS
from backend.story import explain
from backend.voting import analyze


def story_for(candidates, ballots):
    return explain(candidates, ballots, analyze(candidates, ballots))


def demo(key):
    d = DEMOS[key]
    return story_for(d["candidates"], [r for r, c in d["profile"] for _ in range(c)])


def test_disagree_demo_explains_each_winner():
    s = demo("disagree")
    assert s["headline"] == "Four methods, four different winners from the same 17 ballots."
    text = {p["method"]: p["text"] for p in s["points"]}
    assert text["plurality"].startswith(
        "Kabir has the most first choices (6 of 17) but loses every head-to-head contest.")
    assert "Meera has only 2 first choices, the fewest of anyone," in text["borda"]
    assert "top two on 11 of 17 ballots" in text["borda"]
    assert "Aarav starts with 5, picks up 4 transferred votes" in text["instant_runoff"]
    assert "wins 9 to 8" in text["instant_runoff"]
    assert "eliminates Diya in round 2" in text["condorcet"]


def test_paradox_demo_describes_the_cycle():
    s = demo("paradox")
    assert s["headline"] == ("Plurality and instant runoff pick Poha; Borda is a tie; "
                             "Condorcet finds no winner.")
    text = {p["method"]: p["text"] for p in s["points"]}
    assert "Poha beats Upma 6–3, Upma beats Idli 7–2 and Idli beats Poha 5–4" in text["condorcet"]
    assert text["borda"] == "Borda is a tie: Poha and Upma each score 10 points."
    assert "loses head-to-head to Idli" in text["plurality"]


def test_consensus_demo_has_single_agree_point():
    s = demo("consensus")
    assert s["headline"] == "Every method agrees: Cyberpunk wins."
    assert [p["method"] for p in s["points"]] == ["agree"]


def test_empty_election_has_no_points():
    assert story_for(["A", "B"], []) == {"headline": "No ballots yet.", "points": []}


def test_tied_contests_without_cycle():
    s = story_for(["A", "B"], [["A", "B"], ["B", "A"]])
    text = {p["method"]: p["text"] for p in s["points"]}
    assert "some contests are tied" in text["condorcet"]
    assert text["plurality"].startswith("Plurality is a tie")


@pytest.mark.parametrize("seed", range(30))
def test_story_is_consistent_with_analysis(seed):
    rng = random.Random(1000 + seed)
    cands = [f"C{i}" for i in range(rng.randint(2, 6))]
    perms = list(permutations(cands))
    ballots = [list(rng.choice(perms)) for _ in range(rng.randint(1, 40))]
    r = analyze(cands, ballots)
    s = explain(cands, ballots, r)

    assert s["headline"]
    methods = [p["method"] for p in s["points"]]
    if r["methods_agree"]:
        assert methods == ["agree"]
    else:
        assert "condorcet" in methods
        assert set(methods) <= {"plurality", "borda", "instant_runoff", "condorcet"}
    # every single winner is named in the point about its own method
    for p in s["points"]:
        w = r["summary"].get(p["method"], [])
        if len(w) == 1:
            assert w[0] in p["text"]
