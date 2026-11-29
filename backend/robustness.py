"""How fragile is the result? Margins of victory, what-if analysis, spoilers.

A "change" replaces one cast ballot by any full ranking. The margin of a
method is the smallest number of changes after which the current winner w
is no longer the method's *unique* winner (a tie counts as changed).

Plurality, Borda and Condorcet margins are exact closed forms, each with a
short proof below and a witness (the actual ballots to change). Instant
runoff is not monotonic, so no such shortcut is safe: it gets an exhaustive
search up to a fixed amount of work, and is reported as a lower/upper bound
pair when the search cannot finish. Every formula is checked against brute
force over all ways of replacing k ballots in tests/test_robustness.py.
"""
from __future__ import annotations

from collections import Counter
from itertools import combinations_with_replacement, permutations
from math import ceil

from .voting import analyze, pairwise_matrix

SEARCH_BUDGET = 150_000  # instant-runoff evaluations per election


def _points(ranking, c) -> int:
    return len(ranking) - 1 - ranking.index(c)


def _promote(ranking, c, w=None) -> tuple:
    """ranking with c moved to the top (and w, if given, moved to the bottom)."""
    rest = [x for x in ranking if x not in (c, w)]
    return tuple([c] + rest + ([w] if w is not None else []))


def _unique(winners):
    return winners[0] if len(winners) == 1 else None


# ---------------------------------------------------------------------------
# Exact margins
# ---------------------------------------------------------------------------

def plurality_margin(candidates, ballots):
    """min over rivals x of ceil((P(w) - P(x)) / 2).

    Proof: a changed ballot lowers P(w) - P(x) by at most 2 (w loses a first
    place, x gains one), so k >= gap/2. Moving ceil(gap/2) w-first ballots to
    x-first reaches a tie or better, and there are P(w) >= gap such ballots.
    """
    first = Counter(b[0] for b in ballots)
    top = max(first[c] for c in candidates)
    leaders = [c for c in candidates if first[c] == top]
    if len(leaders) != 1:
        return {"margin": 0, "exact": True, "winner": None, "witness": []}
    w = leaders[0]
    x = min((c for c in candidates if c != w), key=lambda c: (first[w] - first[c], candidates.index(c)))
    k = ceil((first[w] - first[x]) / 2)
    donors = [b for b in ballots if b[0] == w][:k]
    return {"margin": k, "exact": True, "winner": w, "rival": x,
            "formula": f"⌈({first[w]} − {first[x]}) / 2⌉ = {k}",
            "witness": [{"from": list(b), "to": list(_promote(b, x))} for b in donors]}


def borda_margin(candidates, ballots):
    """For each rival x: smallest k with (sum of the k largest r_b) >= B(w) - B(x).

    r_b = (points_b(w) - points_b(x)) + (n - 1) is the most one ballot can cut
    the gap: its new contribution is at least -(n - 1), reached by ranking x
    first and w last. Replacing the k ballots with the largest r_b that way
    achieves the bound, so the minimum over x is exact.
    """
    n = len(candidates)
    score = {c: sum(_points(b, c) for b in ballots) for c in candidates}
    top = max(score.values())
    leaders = [c for c in candidates if score[c] == top]
    if len(leaders) != 1:
        return {"margin": 0, "exact": True, "winner": None, "witness": []}
    w = leaders[0]
    best = None
    for x in candidates:
        if x == w:
            continue
        gap = score[w] - score[x]
        cut = sorted(((_points(b, w) - _points(b, x) + n - 1, i) for i, b in enumerate(ballots)), reverse=True)
        total, k = 0, 0
        while total < gap:
            total += cut[k][0]
            k += 1
        if best is None or k < best[0]:
            best = (k, x, gap, [ballots[i] for _, i in cut[:k]], total)
    k, x, gap, chosen, total = best
    return {"margin": k, "exact": True, "winner": w, "rival": x,
            "formula": f"B({w}) − B({x}) = {gap}; the {k} best ballot{'s' if k != 1 else ''} can cut {total}",
            "witness": [{"from": list(b), "to": list(_promote(b, x, w))} for b in chosen]}


def condorcet_margin(candidates, ballots):
    """min over rivals x of ceil((d[w][x] - d[x][w]) / 2).

    A changed ballot moves d[w][x] - d[x][w] by at most 2, and swapping w and x
    on ceil(m/2) ballots that rank w above x achieves it (d[w][x] >= m of them).
    """
    d = pairwise_matrix(candidates, ballots)
    w = next((c for c in candidates if all(d[c][o] > d[o][c] for o in candidates if o != c)), None)
    if w is None:
        return {"margin": None, "exact": True, "winner": None, "witness": [],
                "note": "There is no Condorcet winner to dislodge."}
    x = min((c for c in candidates if c != w), key=lambda c: (d[w][c] - d[c][w], candidates.index(c)))
    m = d[w][x] - d[x][w]
    k = ceil(m / 2)
    donors = [b for b in ballots if b.index(w) < b.index(x)][:k]

    def swap(b):
        b = list(b)
        i, j = b.index(w), b.index(x)
        b[i], b[j] = b[j], b[i]
        return b
    return {"margin": k, "exact": True, "winner": w, "rival": x,
            "formula": f"⌈({d[w][x]} − {d[x][w]}) / 2⌉ = {k}",
            "witness": [{"from": list(b), "to": swap(b)} for b in donors]}


def cycle_break(candidates, ballots, cycle):
    """Fewest changes that break a given directed cycle x1 -> ... -> x1.

    The cycle survives only while every edge keeps a strict majority, so it is
    enough (and necessary) to bring one edge a -> b to a tie or reverse it:
    min over its edges of ceil((d[a][b] - d[b][a]) / 2), by the same argument
    as condorcet_margin.
    """
    d = pairwise_matrix(candidates, ballots)
    edges = list(zip(cycle, cycle[1:]))
    a, b = min(edges, key=lambda e: d[e[0]][e[1]] - d[e[1]][e[0]])
    m = d[a][b] - d[b][a]
    k = ceil(m / 2)
    return {"cycle": cycle, "edge": [a, b], "votes": [d[a][b], d[b][a]], "margin": k,
            "formula": f"⌈({d[a][b]} − {d[b][a]}) / 2⌉ = {k}",
            "per_edge": [{"edge": [p, q], "votes": [d[p][q], d[q][p]], "changes": ceil((d[p][q] - d[q][p]) / 2)}
                         for p, q in edges]}


# ---------------------------------------------------------------------------
# Instant runoff: exhaustive search with a budget
# ---------------------------------------------------------------------------

def irv_winners(candidates, types) -> list[str]:
    """Instant runoff on a profile given as {ranking tuple: count}.

    Same rules and tie-breaks as voting.instant_runoff (lowest Borda score,
    then the candidate listed last); tests check the two always agree.
    """
    if not sum(types.values()):
        return []
    n = len(candidates)
    borda = {c: 0 for c in candidates}
    for r, cnt in types.items():
        for i, c in enumerate(r):
            borda[c] += cnt * (n - 1 - i)
    remaining = list(candidates)
    while True:
        alive = set(remaining)
        counts = {c: 0 for c in remaining}
        for r, cnt in types.items():
            for c in r:
                if c in alive:
                    counts[c] += cnt
                    break
        total = sum(counts.values())
        majority = [c for c in remaining if counts[c] * 2 > total]
        if majority or len(remaining) == 1:
            return majority or remaining
        low = min(counts.values())
        lowest = [c for c in remaining if counts[c] == low]
        if len(lowest) == len(remaining):
            return list(remaining)
        remaining.remove(min(lowest, key=lambda c: (borda[c], -candidates.index(c))))


def _removals(types, k):
    """All multisets of k ballots that can be taken out of the profile."""
    keys = list(types)

    def rec(i, left):
        if left == 0:
            yield ()
            return
        if i == len(keys):
            return
        for take in range(min(left, types[keys[i]]), -1, -1):
            for rest in rec(i + 1, left - take):
                yield (keys[i],) * take + rest
    return list(rec(0, k))


def irv_margin(candidates, ballots, budget=SEARCH_BUDGET):
    types = Counter(tuple(b) for b in ballots)
    w = _unique(irv_winners(candidates, types))
    if w is None:
        return {"margin": 0, "exact": True, "winner": None, "witness": []}
    rankings = list(permutations(candidates))
    used = searched = 0
    found = None
    for k in range(1, len(ballots) + 1):
        removals = _removals(types, k)
        additions = sum(1 for _ in combinations_with_replacement(range(len(rankings)), k))
        if used + len(removals) * additions > budget:
            break
        for rem in removals:
            new = types.copy()
            for r in rem:
                new[r] -= 1
            for add in combinations_with_replacement(rankings, k):
                if set(add) & set(rem):
                    continue  # re-adding a removed ranking is a smaller change, already searched
                used += 1
                trial = new.copy()
                for r in add:
                    trial[r] += 1
                if _unique(irv_winners(candidates, +trial)) != w:
                    found = (k, rem, add)
                    break
            if found:
                break
        searched = k
        if found:
            break
    if found:
        k, rem, add = found
        return {"margin": k, "exact": True, "winner": w, "searched_to": k, "evaluations": used,
                "witness": [{"from": list(a), "to": list(b)} for a, b in zip(rem, add)]}

    # Search ran out of budget: report bounds. The upper bound is constructive
    # and checked by actually re-running the count.
    upper, witness = _irv_upper(candidates, ballots, types, w)
    lower = searched + 1
    return {"margin": None if upper > lower else upper, "exact": upper == lower, "winner": w,
            "lower": lower, "upper": upper, "searched_to": searched, "evaluations": used,
            "witness": witness}


def _irv_upper(candidates, ballots, types, w):
    """Move ballots that rank w highest to 'x first, w last' until w stops winning."""
    best = (len(ballots), [])
    order = sorted(range(len(ballots)), key=lambda i: ballots[i].index(w))
    for x in candidates:
        if x == w:
            continue
        trial = types.copy()
        changes = []
        for i in order[:best[0]]:
            b = tuple(ballots[i])
            to = _promote(b, x, w)
            trial[b] -= 1
            trial[to] += 1
            changes.append({"from": list(b), "to": list(to)})
            if _unique(irv_winners(candidates, +trial)) != w:
                if len(changes) < best[0] or not best[1]:
                    best = (len(changes), changes)
                break
    return best


# ---------------------------------------------------------------------------
# Everything the results page needs
# ---------------------------------------------------------------------------

def robustness(candidates, ballots) -> dict:
    out = {
        "plurality": plurality_margin(candidates, ballots),
        "borda": borda_margin(candidates, ballots),
        "instant_runoff": irv_margin(candidates, ballots),
        "condorcet": condorcet_margin(candidates, ballots),
    }
    cycles = analyze(candidates, ballots)["tournament"]["cycles"] if ballots else []
    out["cycle"] = cycle_break(candidates, ballots, cycles[0]) if cycles else None
    return out


def spoilers(candidates, ballots) -> list[dict]:
    """Re-run every method with one candidate removed.

    A row is flagged for a method when the removed candidate did not win that
    method, yet removing them changes who does: a concrete failure of
    independence of irrelevant alternatives in this election.
    """
    base = analyze(candidates, ballots)["summary"]
    rows = []
    for x in candidates:
        rest = [c for c in candidates if c != x]
        reduced = [[c for c in b if c != x] for b in ballots]
        after = analyze(rest, reduced)["summary"] if len(rest) >= 1 else {}
        changed = {m: (x not in base[m]) and after[m] != base[m] and bool(base[m]) for m in base}
        rows.append({"removed": x, "winners": after, "spoiled": changed})
    return rows
