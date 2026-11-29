"""Ballot receipts and an append-only audit log (Unit 5: modular arithmetic).

TEACHING DEMONSTRATION, NOT PRODUCTION CRYPTOGRAPHY. Receipt k is g^k mod p for
a small public prime p and a primitive root g, so anyone can compute every
receipt: it proves a ballot was counted, but it is not secret and does not
protect ballot privacy.

  * g is a primitive root of p: g^((p-1)/q) != 1 (mod p) for every prime q | p - 1,
    so g, g^2, ..., g^(p-1) are all different and the first p - 1 receipts are unique.
    After p - 1 ballots they must repeat (pigeonhole, period p - 1).
  * Fermat's little theorem: g^(p-1) = 1 (mod p), so g^E = g^(E mod (p-1)) (mod p).

The audit log is a hash chain: each entry stores the SHA-256 of the previous
entry's hash plus its own contents, so altering any past entry breaks every
hash after it.
"""
from __future__ import annotations

import hashlib
import json

P = 10007  # prime; p - 1 = 10006 = 2 * 5003


def is_prime(n: int) -> bool:
    if n < 2:
        return False
    i = 2
    while i * i <= n:
        if n % i == 0:
            return False
        i += 1
    return True


def prime_factors(n: int) -> list[int]:
    out, d = [], 2
    while d * d <= n:
        if n % d == 0:
            out.append(d)
            while n % d == 0:
                n //= d
        d += 1
    if n > 1:
        out.append(n)
    return out


def is_primitive_root(g: int, p: int) -> bool:
    """g generates the multiplicative group mod p iff g^((p-1)/q) != 1 for each prime q | p-1."""
    return 1 < g < p and all(pow(g, (p - 1) // q, p) != 1 for q in prime_factors(p - 1))


def primitive_root(p: int) -> int:
    if not is_prime(p):
        raise ValueError(f"{p} is not prime")
    return next(g for g in range(2, p) if is_primitive_root(g, p))


G = primitive_root(P)
_LOG_TABLE = {pow(G, k, P): k for k in range(1, P)}  # discrete log for receipt lookup


def receipt(seq: int) -> int:
    """Receipt for the seq-th ballot (1-based)."""
    return pow(G, seq, P)


def sequences_for(code: int, total: int) -> list[int]:
    """All ballot numbers 1..total whose receipt is `code` (more than one only past p - 1 ballots)."""
    k = _LOG_TABLE.get(code)
    if k is None:
        return []
    return list(range(k, total + 1, P - 1))


def square_and_multiply(base: int, exp: int, mod: int) -> list[dict]:
    """Left-to-right binary exponentiation, one row per bit."""
    rows, acc = [], 1
    for bit in bin(exp)[2:]:
        acc = acc * acc % mod
        if bit == "1":
            acc = acc * base % mod
        rows.append({"bit": int(bit), "value": acc})
    return rows


def fermat_example(seq: int) -> dict:
    """Show that a huge exponent reduces mod p - 1 by Fermat's little theorem."""
    big = 10**12 + seq
    reduced = big % (P - 1)
    return {"p": P, "g": G, "exponent": big, "reduced": reduced,
            "direct": pow(G, big, P), "via_fermat": pow(G, reduced, P),
            "fermat_check": pow(G, P - 1, P), "steps": square_and_multiply(G, reduced, P)}


# ---------------------------------------------------------------------------
# Hash-chained audit log
# ---------------------------------------------------------------------------

GENESIS = "0" * 64


def digest(rankings: list[list[str]]) -> str:
    return hashlib.sha256(json.dumps(rankings, ensure_ascii=False).encode()).hexdigest()


def chain_hash(prev: str, entry: dict) -> str:
    body = {k: v for k, v in entry.items() if k != "hash"}
    return hashlib.sha256((prev + json.dumps(body, sort_keys=True, ensure_ascii=False)).encode()).hexdigest()


def new_entry(log: list[dict], event: str, time: float, seq_from: int = 0, seq_to: int = 0,
              rankings: list[list[str]] | None = None) -> dict:
    entry = {"event": event, "time": round(time, 3), "seq_from": seq_from, "seq_to": seq_to,
             "count": seq_to - seq_from + 1 if event == "ballots" else 0,
             "digest": digest(rankings or [])}
    entry["hash"] = chain_hash(log[-1]["hash"] if log else GENESIS, entry)
    return entry


def verify_log(log: list[dict], ballots: list[list[str]]) -> dict:
    """Recompute every hash, and check the ballots since the last clear match their digests."""
    problems, prev = [], GENESIS
    for i, entry in enumerate(log):
        if chain_hash(prev, entry) != entry["hash"]:
            problems.append(f"Entry {i + 1}: hash does not match its contents and the previous hash.")
        prev = entry["hash"]
    since = 0
    for i, entry in enumerate(log):
        if entry["event"] == "cleared":
            since = i + 1
    covered = 0
    for entry in log[since:]:
        if entry["event"] != "ballots":
            continue
        batch = ballots[entry["seq_from"] - 1: entry["seq_to"]]
        if digest(batch) != entry["digest"]:
            problems.append(f"Ballots {entry['seq_from']}–{entry['seq_to']} do not match the logged digest.")
        covered = max(covered, entry["seq_to"])
    if covered != len(ballots):
        problems.append(f"The log accounts for {covered} ballots but {len(ballots)} are stored.")
    return {"ok": not problems, "problems": problems, "head": prev}
