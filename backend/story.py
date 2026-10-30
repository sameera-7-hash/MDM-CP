"""Plain-English explanation of why the counting methods agree or disagree.

Reads the output of voting.analyze() (plus the raw ballots) and returns short
sentences for the results page. It does no new math of its own: every number
quoted here comes straight from the analysis, so the story can never
contradict the tables beneath it.
"""
from __future__ import annotations


def _names(xs: list[str]) -> str:
    """'A', 'A and B', 'A, B and C'."""
    if len(xs) <= 1:
        return "".join(xs)
    return ", ".join(xs[:-1]) + " and " + xs[-1]


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _top_two(candidates: list[str], ballots: list[list[str]]) -> dict[str, int]:
    """How many ballots place each candidate first or second."""
    counts = {c: 0 for c in candidates}
    for b in ballots:
        for c in b[:2]:
            counts[c] += 1
    return counts


def explain(candidates: list[str], ballots: list[list[str]], analysis: dict) -> dict:
    """Return {"headline": str, "points": [{"method": str, "text": str}, ...]}.

    `method` is one of plurality, borda, instant_runoff, condorcet, agree,
    so the page can colour each point like the method it talks about.
    """
    v, n = len(ballots), len(candidates)
    summary = analysis["summary"]
    if not v:
        return {"headline": "No ballots yet.", "points": []}

    first = analysis["plurality"]["scores"]
    borda = analysis["borda"]["scores"]
    rounds = analysis["instant_runoff"]["rounds"]
    t = analysis["tournament"]
    beats = {c: set() for c in candidates}
    for e in t["edges"]:
        beats[e["from"]].add(e["to"])
    margin = {(e["from"], e["to"]): (e["for"], e["against"]) for e in t["edges"]}

    if analysis["methods_agree"]:
        w = summary["plurality"][0]
        return {
            "headline": f"Every method agrees: {w} wins.",
            "points": [{"method": "agree", "text": (
                f"{w} has the most first choices ({first[w]} of {v}), the highest Borda score "
                f"({borda[w]}), and beats all {n - 1} rivals head-to-head. When one candidate is "
                f"strongest on every measure, the counting rule stops mattering.")}],
        }

    points = []

    # Plurality: only the top of each ballot counts.
    p = summary["plurality"]
    if len(p) == 1:
        w = p[0]
        lost_to = [c for c in candidates if w in beats[c]]
        if not lost_to:
            tail = "and also wins every head-to-head contest."
        elif t["condorcet_loser"] == w:
            tail = "but loses every head-to-head contest."
        else:
            tail = f"but loses head-to-head to {_names(lost_to)}."
        points.append({"method": "plurality", "text": (
            f"{w} has the most first choices ({first[w]} of {v}) {tail} "
            f"Plurality never looks past the top of each ballot.")})
    elif p:
        points.append({"method": "plurality", "text": (
            f"Plurality is a tie: {_names(p)} each have {first[p[0]]} first choices.")})

    # Borda: points for every position, so broad second-choice support counts.
    b = summary["borda"]
    if len(b) == 1:
        w = b[0]
        top2 = _top_two(candidates, ballots)
        if w not in p and top2[w] == max(top2.values()):
            fewest = ", the fewest of anyone," if first[w] == min(first.values()) else ""
            points.append({"method": "borda", "text": (
                f"{w} has only {_plural(first[w], 'first choice')}{fewest} but is in the top two on "
                f"{top2[w]} of {v} ballots, more than anyone else. Borda gives points for every "
                f"position, so that broad support earns the most points ({borda[w]}).")})
        elif w not in p:
            points.append({"method": "borda", "text": (
                f"{w} earns the most Borda points ({borda[w]}) by being ranked high on many "
                f"ballots, even with {_plural(first[w], 'first choice')}.")})
        else:
            points.append({"method": "borda", "text": (
                f"Borda also picks {w}, with {borda[w]} points.")})
    elif b:
        points.append({"method": "borda", "text": (
            f"Borda is a tie: {_names(b)} each score {borda[b[0]]} points.")})

    # Instant runoff: eliminated ballots move to their next choice.
    i = summary["instant_runoff"]
    if len(i) == 1 and rounds:
        w = i[0]
        out = [r["eliminated"] for r in rounds if r["eliminated"]]
        final = rounds[-1]["counts"]
        rivals = sorted((c for c in final if c != w), key=lambda c: -final[c])
        if not out:
            points.append({"method": "instant_runoff", "text": (
                f"Instant runoff ends in round 1: {w} already holds a majority "
                f"({first[w]} of {v}).")})
        else:
            gained = final[w] - first[w]
            score = f"{final[w]} to {final[rivals[0]]}" if rivals else f"{final[w]} votes"
            verb = "keeps the lead" if w in p else "overtakes the field"
            points.append({"method": "instant_runoff", "text": (
                f"Instant runoff eliminates {_names(out)}{' in turn' if len(out) > 1 else ''} "
                f"and passes those ballots on to each voter's next choice. {w} starts with "
                f"{first[w]}, picks up {gained} transferred {'vote' if gained == 1 else 'votes'}, "
                f"{verb}, and wins {score}.")})

    # Condorcet: who wins every one-on-one contest, or why nobody does.
    cw = t["condorcet_winner"]
    if cw:
        gone = next((k + 1 for k, r in enumerate(rounds) if r["eliminated"] == cw), None)
        text = f"{cw} beats every other candidate one-on-one"
        if cw not in p:
            text += f", yet only {_plural(first[cw], 'voter')} rank {cw} first"
        if gone:
            text += f", so instant runoff eliminates {cw} in round {gone} before those wins can count"
        points.append({"method": "condorcet", "text": text + "."})
    elif t["cycles"]:
        cyc = t["cycles"][0]
        links = [f"{a} beats {b} {margin[(a, b)][0]}–{margin[(a, b)][1]}" for a, b in zip(cyc, cyc[1:])]
        more = f" ({len(t['cycles'])} cycles in total.)" if len(t["cycles"]) > 1 else ""
        points.append({"method": "condorcet", "text": (
            f"There is no Condorcet winner because the majorities go round in a circle: "
            f"{_names(links)}. Every candidate loses to someone.{more}")})
    else:
        points.append({"method": "condorcet", "text": (
            "There is no Condorcet winner: no candidate wins every head-to-head contest, "
            "because some contests are tied.")})

    singles = {w[0] for w in summary.values() if len(w) == 1}
    if len(singles) == 4:
        headline = f"Four methods, four different winners from the same {v} ballots."
    else:
        headline = _verdicts(summary, candidates)
    return {"headline": headline, "points": points}


METHOD_NAMES = {"plurality": "plurality", "borda": "Borda",
                "instant_runoff": "instant runoff", "condorcet": "Condorcet"}


def _verdicts(summary: dict, candidates: list[str]) -> str:
    """e.g. 'Plurality and instant runoff pick Poha; Borda is a tie; Condorcet finds no winner.'"""
    picks: dict[str, list[str]] = {}
    parts = []
    for key, w in summary.items():
        if len(w) == 1:
            picks.setdefault(w[0], []).append(METHOD_NAMES[key])
    for c in sorted(picks, key=candidates.index):
        ms = picks[c]
        parts.append(f"{_names(ms)} {'picks' if len(ms) == 1 else 'pick'} {c}")
    for key, w in summary.items():
        if len(w) > 1:
            parts.append(f"{METHOD_NAMES[key]} is a tie")
        elif not w:
            parts.append(f"{METHOD_NAMES[key]} finds no winner")
    text = "; ".join(parts) + "."
    return text[0].upper() + text[1:]
