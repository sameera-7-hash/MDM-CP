"""FairVote math engine.

Every function in this module is pure: it takes the list of candidates and a
list of ballots and returns plain Python data (dicts and lists). Nothing here
knows about the web server, so it can be unit-tested and explained on its own.

A ballot is a full ranking: a list containing every candidate exactly once,
most preferred first. Example: ["Poha", "Upma", "Idli"].

Syllabus mapping (MM0705):
  Unit 1  Logic and proofs        -> verify(): invariants that prove the tally is correct
  Unit 2  Basic counting          -> combinatorics(): n!, balls and bins, C(n, 2)
  Unit 6  Graph theory            -> pairwise matrix (adjacency matrix), tournament
                                     digraph, out-degree, directed cycles,
                                     Hamiltonian path (Redei's theorem), Smith set
"""
from __future__ import annotations

from collections import Counter
from itertools import combinations
from math import comb, factorial


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate_ballot(ranking: list[str], candidates: list[str]) -> None:
    """Raise ValueError unless `ranking` is a permutation of `candidates`."""
    if len(ranking) != len(candidates):
        raise ValueError(f"A ballot must rank all {len(candidates)} candidates.")
    if len(set(ranking)) != len(ranking):
        raise ValueError("A candidate appears more than once on the ballot.")
    unknown = set(ranking) - set(candidates)
    if unknown:
        raise ValueError(f"Unknown candidate(s): {', '.join(sorted(unknown))}.")


def _top(scores: dict[str, float]) -> list[str]:
    """All candidates sharing the highest score (more than one means a tie)."""
    if not scores:
        return []
    best = max(scores.values())
    return [c for c, s in scores.items() if s == best]


# ---------------------------------------------------------------------------
# Counting methods
# ---------------------------------------------------------------------------

def plurality(candidates: list[str], ballots: list[list[str]]) -> dict:
    """Each ballot gives one point to its first choice."""
    scores = {c: 0 for c in candidates}
    for b in ballots:
        scores[b[0]] += 1
    return {"scores": scores, "winners": _top(scores) if ballots else []}


def borda(candidates: list[str], ballots: list[list[str]]) -> dict:
    """Rank position i (0-based) earns n - 1 - i points."""
    n = len(candidates)
    scores = {c: 0 for c in candidates}
    for b in ballots:
        for i, c in enumerate(b):
            scores[c] += n - 1 - i
    return {"scores": scores, "winners": _top(scores) if ballots else []}


def instant_runoff(candidates: list[str], ballots: list[list[str]]) -> dict:
    """Repeatedly eliminate the weakest candidate until someone has a majority.

    Ties for last place are broken by lowest Borda score, then by the candidate
    listed last, so the result is always deterministic.
    """
    if not ballots:
        return {"rounds": [], "winners": []}

    borda_scores = borda(candidates, ballots)["scores"]
    remaining = list(candidates)
    rounds = []

    while True:
        counts = {c: 0 for c in remaining}
        for b in ballots:
            for c in b:  # highest-ranked candidate still in the race
                if c in counts:
                    counts[c] += 1
                    break
        total = sum(counts.values())
        majority = [c for c in remaining if counts[c] * 2 > total]
        rnd = {"counts": counts, "majority_needed": total // 2 + 1,
               "eliminated": None, "tie_break": False}

        if majority or len(remaining) == 1:
            rounds.append(rnd)
            return {"rounds": rounds, "winners": majority or remaining}

        low = min(counts.values())
        lowest = [c for c in remaining if counts[c] == low]
        if len(lowest) == len(remaining):  # everyone tied: no one can be eliminated fairly
            rounds.append(rnd)
            return {"rounds": rounds, "winners": list(remaining)}

        eliminated = min(lowest, key=lambda c: (borda_scores[c], -candidates.index(c)))
        rnd["eliminated"] = eliminated
        rnd["tie_break"] = len(lowest) > 1
        rounds.append(rnd)
        remaining.remove(eliminated)


# ---------------------------------------------------------------------------
# Graph theory: pairwise matrix and tournament digraph
# ---------------------------------------------------------------------------

def pairwise_matrix(candidates: list[str], ballots: list[list[str]]) -> dict:
    """d[a][b] = number of voters who rank a above b.

    This is a weighted adjacency matrix of the complete directed graph on the
    candidates. Each ballot contributes to exactly C(n, 2) cells.
    """
    d = {a: {b: 0 for b in candidates} for a in candidates}
    for ballot in ballots:
        for i, a in enumerate(ballot):
            for b in ballot[i + 1:]:
                d[a][b] += 1
    return d


def find_cycles(candidates: list[str], beats: dict[str, set], limit: int = 50) -> list[list[str]]:
    """All simple directed cycles in the majority graph (up to `limit`).

    Each cycle is reported once, starting from its earliest-listed vertex, as
    [v0, v1, ..., v0]. A cycle here is a Condorcet paradox: a beats b, b beats
    c, ... and the last one beats a again.
    """
    idx = {c: i for i, c in enumerate(candidates)}
    cycles: list[list[str]] = []

    def dfs(start: str, node: str, path: list[str], seen: set) -> bool:
        for nxt in candidates:
            if nxt not in beats[node]:
                continue
            if nxt == start and len(path) >= 2:
                cycles.append(path + [start])
                if len(cycles) >= limit:
                    return True
            elif idx[nxt] > idx[start] and nxt not in seen:
                seen.add(nxt)
                if dfs(start, nxt, path + [nxt], seen):
                    return True
                seen.remove(nxt)
        return False

    for s in candidates:
        if dfs(s, s, [s], {s}):
            break
    return cycles


def smith_set(candidates: list[str], beats: dict[str, set], copeland: dict[str, float]) -> list[str]:
    """Smallest non-empty set whose members each beat every non-member.

    Proof sketch for the algorithm: if S is the Smith set with |S| = k, every
    member wins at least n - k contests, while every non-member loses to all k
    members and so wins at most n - k - 1. Members therefore have strictly
    higher Copeland scores, so S is a prefix of the Copeland ordering and we
    only need to test prefixes.
    """
    order = sorted(candidates, key=lambda c: -copeland[c])
    for k in range(1, len(order) + 1):
        inside, outside = order[:k], order[k:]
        if all(o in beats[i] for i in inside for o in outside):
            return inside
    return order


def hamiltonian_path(candidates: list[str], beats: dict[str, set]) -> list[str] | None:
    """Redei's theorem: every tournament has a Hamiltonian path.

    Constructive proof by induction, which is exactly this algorithm: given a
    path P = p1 -> ... -> pk and a new vertex v, either v beats p1 (put v first),
    or pk beats v (put v last), or there is a first i where v beats p(i+1);
    then p(i) beats v, so insert v between them.

    Only defined when there are no pairwise ties (then the graph is a true
    tournament). Returns None otherwise.
    """
    for a, b in combinations(candidates, 2):
        if b not in beats[a] and a not in beats[b]:
            return None
    path: list[str] = []
    for v in candidates:
        if not path or path[0] in beats[v]:
            path.insert(0, v)
        elif v in beats[path[-1]]:
            path.append(v)
        else:
            for i in range(len(path) - 1):
                if v in beats[path[i]] and path[i + 1] in beats[v]:
                    path.insert(i + 1, v)
                    break
    return path


def tournament(candidates: list[str], matrix: dict) -> dict:
    """Build the majority digraph: edge a -> b when more voters prefer a to b."""
    edges, ties = [], []
    beats = {c: set() for c in candidates}
    for a, b in combinations(candidates, 2):
        ab, ba = matrix[a][b], matrix[b][a]
        if ab > ba:
            edges.append({"from": a, "to": b, "for": ab, "against": ba})
            beats[a].add(b)
        elif ba > ab:
            edges.append({"from": b, "to": a, "for": ba, "against": ab})
            beats[b].add(a)
        else:
            ties.append([a, b])

    n = len(candidates)
    out_degree = {c: len(beats[c]) for c in candidates}
    in_degree = {c: sum(c in beats[o] for o in candidates) for c in candidates}
    copeland = {c: out_degree[c] + 0.5 * sum(c in t for t in ties) for c in candidates}

    condorcet_winner = next((c for c in candidates if out_degree[c] == n - 1), None)
    condorcet_loser = next((c for c in candidates if in_degree[c] == n - 1), None)
    cycles = find_cycles(candidates, beats)

    return {
        "edges": edges,
        "ties": ties,
        "out_degree": out_degree,
        "in_degree": in_degree,
        "copeland": copeland,
        "condorcet_winner": condorcet_winner,
        "condorcet_loser": condorcet_loser,
        "cycles": cycles,
        "smith_set": smith_set(candidates, beats, copeland),
        "hamiltonian_path": hamiltonian_path(candidates, beats),
    }


# ---------------------------------------------------------------------------
# Counting (Unit 2)
# ---------------------------------------------------------------------------

def _readable(big: int) -> str:
    s = str(big)
    if len(s) <= 15:
        return f"{big:,}"
    return f"{s[0]}.{s[1:3]} × 10^{len(s) - 1}"


def combinatorics(candidates: list[str], ballots: list[list[str]]) -> dict:
    n, v = len(candidates), len(ballots)
    rankings = factorial(n)                          # permutations of n candidates
    profiles = comb(rankings + v - 1, v)             # balls and bins: v voters into n! ranking types
    pairs = comb(n, 2)                               # head-to-head contests
    tournaments = 2 ** pairs                         # orientations of K_n
    used = Counter(tuple(b) for b in ballots)
    return {
        "candidates": n,
        "ballots": v,
        "possible_rankings": rankings,
        "distinct_rankings_used": len(used),
        "ballot_profiles": _readable(profiles),
        "ballot_profiles_digits": len(str(profiles)),
        "pairwise_contests": pairs,
        "possible_tournaments": tournaments,
        "most_common_rankings": [{"ranking": list(r), "count": c} for r, c in used.most_common(5)],
    }


# ---------------------------------------------------------------------------
# Correctness checks (Unit 1: proving correctness of programs)
# ---------------------------------------------------------------------------

def verify(candidates, ballots, plu, bor, irv, matrix, tour) -> list[dict]:
    n, v = len(candidates), len(ballots)
    checks = []

    def add(name, statement, passed, detail):
        checks.append({"name": name, "statement": statement, "passed": bool(passed), "detail": detail})

    add("Valid ballots",
        "Every ballot is a permutation of the candidate set.",
        all(sorted(b) == sorted(candidates) for b in ballots),
        f"{v} ballots checked")

    s = sum(plu["scores"].values())
    add("Plurality conservation",
        "Each ballot gives exactly one first-choice vote, so plurality totals sum to v.",
        s == v, f"sum = {s}, v = {v}")

    s = sum(bor["scores"].values())
    expected = v * n * (n - 1) // 2
    add("Borda conservation",
        "Each ballot hands out 0 + 1 + ... + (n - 1) = n(n - 1)/2 points.",
        s == expected, f"sum = {s}, v·n(n−1)/2 = {expected}")

    ok = all(matrix[a][b] + matrix[b][a] == v for a, b in combinations(candidates, 2))
    add("Pairwise completeness",
        "For every pair, d[a][b] + d[b][a] = v, because each voter ranks one above the other.",
        ok, f"{comb(n, 2)} pairs checked")

    total_cells = sum(matrix[a][b] for a in candidates for b in candidates)
    add("Double counting",
        "Counting pairwise preferences by cells and by ballots gives the same total: v·C(n, 2).",
        total_cells == v * comb(n, 2), f"{total_cells} = {v} × {comb(n, 2)}")

    ok = all(sum(r["counts"].values()) == v for r in irv["rounds"])
    add("Runoff conservation",
        "With full rankings, no ballot is lost between instant-runoff rounds.",
        ok, f"{len(irv['rounds'])} round(s) checked")

    e, t = len(tour["edges"]), len(tour["ties"])
    add("Edge count",
        "Every pair gives exactly one edge or one tie, so edges + ties = C(n, 2).",
        e + t == comb(n, 2), f"{e} + {t} = {comb(n, 2)}")

    add("Handshake for digraphs",
        "Sum of out-degrees = sum of in-degrees = number of edges.",
        sum(tour["out_degree"].values()) == sum(tour["in_degree"].values()) == e,
        f"Σ out = {sum(tour['out_degree'].values())}, Σ in = {sum(tour['in_degree'].values())}, |E| = {e}")

    cw = tour["condorcet_winner"]
    add("Condorcet implies no cycle through the winner",
        "A Condorcet winner has in-degree 0, so it lies on no directed cycle.",
        cw is None or all(cw not in c for c in tour["cycles"]),
        f"winner = {cw or 'none'}")

    return checks


# ---------------------------------------------------------------------------
# Full analysis
# ---------------------------------------------------------------------------

def analyze(candidates: list[str], ballots: list[list[str]]) -> dict:
    plu = plurality(candidates, ballots)
    bor = borda(candidates, ballots)
    irv = instant_runoff(candidates, ballots)
    matrix = pairwise_matrix(candidates, ballots)
    tour = tournament(candidates, matrix)

    if not ballots:
        condorcet_note = "No ballots yet."
    elif tour["condorcet_winner"]:
        condorcet_note = "Beats every other candidate head-to-head."
    elif tour["cycles"]:
        condorcet_note = "No winner: the majority preferences form a cycle (Condorcet paradox)."
    else:
        condorcet_note = "No winner: some head-to-head contests are tied."

    summary = {
        "plurality": plu["winners"],
        "borda": bor["winners"],
        "instant_runoff": irv["winners"],
        "condorcet": [tour["condorcet_winner"]] if tour["condorcet_winner"] else [],
    }
    singles = [w[0] for w in summary.values() if len(w) == 1]
    agree = bool(ballots) and len(singles) == len(summary) and len(set(singles)) == 1

    return {
        "summary": summary,
        "condorcet_note": condorcet_note,
        "methods_agree": agree,
        "plurality": plu,
        "borda": bor,
        "instant_runoff": irv,
        "pairwise": matrix,
        "tournament": tour,
        "combinatorics": combinatorics(candidates, ballots),
        "verification": verify(candidates, ballots, plu, bor, irv, matrix, tour),
    }
