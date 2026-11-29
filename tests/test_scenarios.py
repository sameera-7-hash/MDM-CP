"""Step B: real-world scenarios, CSV import/export."""
import csv
import io

import pytest
from fastapi.testclient import TestClient

from backend import storage
from backend.exports import ballots_csv, parse_ballot_csv, results_csv
from backend.scenarios import SCENARIOS, expand
from backend.voting import analyze


def run(key):
    s = SCENARIOS[key]
    return analyze(s["candidates"], expand(s["profile"]))


def test_classic_paradox_hand_checked():
    # Hand count, 19 voters, Borda points 3/2/1/0:
    #   plurality  Sports 6, Shuttle 5, Solar 5, Library 3
    #   Borda      Library 36, Solar 31, Shuttle 26, Sports 21 (sum 114 = 19 * 6)
    #   runoff     Library out (3) -> Shuttle 8; Solar out (5) -> Shuttle 13; Shuttle beats Sports 13-6
    #   Condorcet  Solar beats Library 10-9, Shuttle 11-8, Sports 10-9
    r = run("classic-paradox")
    assert r["summary"] == {"plurality": ["Sports"], "borda": ["Library"],
                            "instant_runoff": ["Shuttle"], "condorcet": ["Solar"]}
    assert r["plurality"]["scores"] == {"Solar": 5, "Library": 3, "Sports": 6, "Shuttle": 5}
    assert r["borda"]["scores"] == {"Solar": 31, "Library": 36, "Sports": 21, "Shuttle": 26}
    assert [x["eliminated"] for x in r["instant_runoff"]["rounds"]] == ["Library", "Solar", None]
    assert r["instant_runoff"]["rounds"][-1]["counts"] == {"Sports": 6, "Shuttle": 13}
    p = r["pairwise"]
    assert (p["Solar"]["Library"], p["Solar"]["Shuttle"], p["Solar"]["Sports"]) == (10, 11, 10)


def test_hiring_compromise_candidate():
    r = run("hiring")
    assert r["summary"] == {"plurality": ["Arjun"], "borda": ["Priya"],
                            "instant_runoff": ["Meena"], "condorcet": ["Priya"]}
    assert r["plurality"]["scores"]["Priya"] == 0
    assert r["instant_runoff"]["rounds"][0]["eliminated"] == "Priya"
    assert r["pairwise"]["Priya"]["Arjun"] == 4 and r["pairwise"]["Arjun"]["Priya"] == 3


def test_cafeteria_split():
    r = run("cafeteria")
    assert r["summary"] == {"plurality": ["Biryani"], "borda": ["Pasta"],
                            "instant_runoff": ["Pasta"], "condorcet": ["Dosa"]}


def test_club_and_hackathon_agree():
    r = run("club-president")
    assert r["methods_agree"] and r["summary"]["condorcet"] == ["Sana"]
    assert r["tournament"]["cycles"] == [["Ananya", "Rohit", "Vikram", "Ananya"]]
    h = run("hackathon")
    assert h["methods_agree"] and h["summary"]["borda"] == ["MediTrack"]


@pytest.mark.parametrize("key", list(SCENARIOS))
def test_every_scenario_is_valid_and_verified(key):
    r = run(key)
    assert all(c["passed"] for c in r["verification"])
    assert SCENARIOS[key]["models"] and SCENARIOS[key]["lesson"]


def test_csv_round_trip_and_errors():
    s = SCENARIOS["classic-paradox"]
    ballots = expand(s["profile"])
    text = ballots_csv(s["candidates"], ballots)
    rows = parse_ballot_csv(text, s["candidates"])
    assert sorted(map(tuple, (r for r, c in rows for _ in range(c)))) == sorted(map(tuple, ballots))
    # header optional, case-insensitive names, blank lines ignored
    assert parse_ballot_csv("\n2, solar,LIBRARY,Sports,Shuttle\n\n", s["candidates"]) == [
        (["Solar", "Library", "Sports", "Shuttle"], 2)]
    for bad in ("x,Solar,Library,Sports,Shuttle", "0,Solar,Library,Sports,Shuttle",
                "count,a\n3,Solar,Library,Sports", "1,Solar,Solar,Sports,Shuttle", "count,1st"):
        with pytest.raises(ValueError):
            parse_ballot_csv(bad, s["candidates"])


def test_results_csv_has_a_row_per_candidate():
    s = SCENARIOS["classic-paradox"]
    rows = list(csv.DictReader(io.StringIO(results_csv(s["candidates"], run("classic-paradox")))))
    by = {r["candidate"]: r for r in rows}
    assert by["Solar"]["wins_under"] == "condorcet" and by["Solar"]["head_to_head_wins"] == "3"
    assert by["Library"]["irv_result"] == "eliminated in round 1"
    assert by["Shuttle"]["irv_result"] == "13 votes in final round"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    from backend.main import app
    return TestClient(app)


def test_scenario_endpoints_and_exports(client):
    listing = client.get("/api/scenarios").json()
    assert [s["id"] for s in listing] == list(SCENARIOS)
    assert next(s for s in listing if s["id"] == "classic-paradox")["voters"] == 19
    assert client.post("/api/scenarios/nope/load").status_code == 404

    e = client.post("/api/scenarios/classic-paradox/load").json()
    assert e["ballot_count"] == 19
    res = client.get(f"/api/elections/{e['id']}/results").json()
    assert res["summary"]["condorcet"] == ["Solar"]

    r = client.get(f"/api/elections/{e['id']}/export/ballots.csv")
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    # import the exported CSV into a fresh election: same profile
    f = client.post("/api/elections", json={"title": "Copy", "candidates": SCENARIOS["classic-paradox"]["candidates"]}).json()
    assert client.post(f"/api/elections/{f['id']}/ballots/csv", json={"csv": r.text}).json()["ballot_count"] == 19
    assert client.get(f"/api/elections/{f['id']}/results").json()["summary"] == res["summary"]
    assert client.post(f"/api/elections/{f['id']}/ballots/csv", json={"csv": "1,Solar"}).status_code == 422

    assert client.get(f"/api/elections/{e['id']}/export/results.csv").text.startswith("candidate,")
    j = client.get(f"/api/elections/{e['id']}/export/results.json")
    assert j.json()["summary"]["plurality"] == ["Sports"]
