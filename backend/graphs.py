"""Graph-based rankings on the majority tournament (Unit 6, Unit 1 induction).

Copeland score here is out-degree minus in-degree. A tied pair gives no edge,
so it adds nothing to either. Since in-degree = (n - 1) - out-degree - ties,
    out - in = 2 * (out + ties / 2) - (n - 1),
an increasing function of voting.py's Copeland score: both rank candidates
identically (checked in tests/test_graphs.py).

The consensus path is Rédei's insertion construction, recorded step by step so
the page can show the induction proof running on this election.
"""
from __future__ import annotations


def copeland(candidates: list[str], tour: dict) -> dict:
    score = {c: tour["out_degree"][c] - tour["in_degree"][c] for c in candidates}
    tied = {c: sum(c in pair for pair in tour["ties"]) for c in candidates}
    best = max(score.values()) if candidates else 0
    ranking = sorted(candidates, key=lambda c: (-score[c], candidates.index(c)))
    return {"scores": score, "ties": tied, "ranking": ranking,
            "winners": [c for c in candidates if score[c] == best]}


def insertion_trace(candidates: list[str], tour: dict) -> list[dict] | None:
    """Build a Hamiltonian path by insertion, recording why each vertex goes where it goes.

    Same algorithm as voting.hamiltonian_path, so it returns the same path.
    None when some pair is tied (then the graph is not a tournament).
    """
    if tour["ties"]:
        return None
    beats = {c: set() for c in candidates}
    for e in tour["edges"]:
        beats[e["from"]].add(e["to"])
    path: list[str] = []
    steps = []
    for v in candidates:
        if not path:
            path.insert(0, v)
            steps.append({"vertex": v, "case": "base", "path": list(path)})
        elif path[0] in beats[v]:
            steps.append({"vertex": v, "case": "front", "beats": path[0], "path": [v] + path})
            path.insert(0, v)
        elif v in beats[path[-1]]:
            steps.append({"vertex": v, "case": "back", "beaten_by": path[-1], "path": path + [v]})
            path.append(v)
        else:
            for i in range(len(path) - 1):
                if v in beats[path[i]] and path[i + 1] in beats[v]:
                    steps.append({"vertex": v, "case": "between", "beaten_by": path[i], "beats": path[i + 1],
                                  "path": path[:i + 1] + [v] + path[i + 1:]})
                    path.insert(i + 1, v)
                    break
    return steps
