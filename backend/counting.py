"""Counting insights on the cast ballots (Units 2 and 3).

  Pigeonhole            n! rankings exist, so n! + 1 ballots force a repeat;
                        more generally some ranking is cast at least ceil(V / n!)
                        times and some candidate has at least ceil(V / n) first choices.
  Inclusion-exclusion   rankings with X not first and Y not last:
                        n! - 2(n - 1)! + (n - 2)!   (n >= 2, X != Y)
  Derangements          rankings that agree with a reference ranking in no
                        position: D_n = sum_{k=0..n} (-1)^k n! / k!

Each closed form is checked against brute-force enumeration in tests/test_counting.py.
"""
from __future__ import annotations

from collections import Counter
from math import ceil, factorial


def derangements(n: int) -> int:
    """D_n = n! * sum_{k=0}^{n} (-1)^k / k!, computed exactly in integers."""
    return sum((-1) ** k * (factorial(n) // factorial(k)) for k in range(n + 1))


def not_first_not_last(n: int) -> int:
    """|not(X first) and not(Y last)| = n! - |X first| - |Y last| + |X first and Y last|."""
    if n < 2:
        raise ValueError("needs two different candidates")
    return factorial(n) - 2 * factorial(n - 1) + factorial(n - 2)


def insights(candidates: list[str], ballots: list[list[str]], analysis: dict) -> dict | None:
    n, v = len(candidates), len(ballots)
    if not v or n < 2:
        return None
    nf = factorial(n)
    per_ranking = Counter(tuple(b) for b in ballots)
    first = Counter(b[0] for b in ballots)
    top_first = max(first.values())

    # Reference ranking for the inclusion-exclusion and derangement cards:
    # the Borda order (ties broken by the order candidates were listed).
    borda = analysis["borda"]["scores"]
    reference = sorted(candidates, key=lambda c: (-borda[c], candidates.index(c)))
    x, y = reference[0], reference[-1]

    ie_cast = sum(1 for b in ballots if b[0] != x and b[-1] != y)
    deranged = sum(1 for b in ballots if all(b[i] != reference[i] for i in range(n)))
    dn = derangements(n)
    return {
        "pigeonhole": {
            "n": n, "voters": v, "rankings": nf,
            "repeat_forced": v > nf,
            "ranking_bound": ceil(v / nf), "ranking_max": max(per_ranking.values()),
            "ranking_max_example": list(per_ranking.most_common(1)[0][0]),
            "first_bound": ceil(v / n), "first_max": top_first,
            "first_max_candidates": [c for c in candidates if first[c] == top_first],
        },
        "inclusion_exclusion": {
            "x": x, "y": y, "n": n,
            "x_first": factorial(n - 1), "y_last": factorial(n - 1), "both": factorial(n - 2),
            "count": not_first_not_last(n), "total": nf, "cast": ie_cast,
        },
        "derangements": {
            "reference": reference, "n": n, "d_n": dn, "total": nf,
            "fraction": dn / nf, "cast": deranged, "expected_if_random": v * dn / nf,
        },
    }
