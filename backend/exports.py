"""CSV import and export of ballots and results. Pure functions, no web code.

Ballot CSV format, one ranking type per row:
    count,1st,2nd,...,nth
    6,Kabir,Diya,Meera,Aarav
A header row is optional (it is recognised because its first cell is not a number).
"""
from __future__ import annotations

import csv
import io
from collections import Counter

from .voting import validate_ballot


def parse_ballot_csv(text: str, candidates: list[str]) -> list[tuple[list[str], int]]:
    """Return [(ranking, count)]. Raises ValueError naming the first bad line."""
    lookup = {c.lower(): c for c in candidates}
    rows = [r for r in csv.reader(io.StringIO(text.strip())) if any(cell.strip() for cell in r)]
    out = []
    for i, row in enumerate(rows, start=1):
        cells = [c.strip() for c in row]
        if i == 1 and not cells[0].lstrip("-").isdigit():
            continue  # header
        if not cells[0].isdigit() or int(cells[0]) < 1:
            raise ValueError(f"Line {i}: the first column must be a count of at least 1.")
        ranking = [lookup.get(c.lower(), c) for c in cells[1:] if c]
        try:
            validate_ballot(ranking, candidates)
        except ValueError as err:
            raise ValueError(f"Line {i}: {err}") from None
        out.append((ranking, int(cells[0])))
    if not out:
        raise ValueError("No ballots found. Each line needs: count, then every candidate in order.")
    return out


def ballots_csv(candidates: list[str], ballots: list[list[str]]) -> str:
    """The profile as CSV (most common ranking first). parse_ballot_csv reads it back."""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["count"] + [f"rank {i + 1}" for i in range(len(candidates))])
    for ranking, count in Counter(tuple(b) for b in ballots).most_common():
        w.writerow([count, *ranking])
    return buf.getvalue()


def results_csv(candidates: list[str], analysis: dict) -> str:
    """One row per candidate with every method's score and which methods they win."""
    irv = analysis["instant_runoff"]["rounds"]
    t = analysis["tournament"]
    out_rounds = {r["eliminated"]: k + 1 for k, r in enumerate(irv) if r["eliminated"]}
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["candidate", "first_choices", "borda_points", "irv_result",
                "head_to_head_wins", "head_to_head_losses", "wins_under"])
    for c in candidates:
        irv_result = (f"eliminated in round {out_rounds[c]}" if c in out_rounds
                      else f"{irv[-1]['counts'][c]} votes in final round" if irv and c in irv[-1]["counts"] else "")
        wins = [m for m, w_ in analysis["summary"].items() if c in w_]
        w.writerow([c, analysis["plurality"]["scores"][c], analysis["borda"]["scores"][c], irv_result,
                    t["out_degree"][c], t["in_degree"][c], ";".join(wins)])
    return buf.getvalue()
