"""Which other devices (phones) have reached this server recently.

Used by the pre-viva check page: if no phone has connected after a minute,
the usual cause is Windows Firewall or Wi-Fi client isolation. Only the last
octet of each address is ever shown, and nothing is written to disk.
"""
from __future__ import annotations

import threading
import time

WINDOW = 600  # seconds a device counts as "connected" after its last request
_seen: dict[str, float] = {}
_lock = threading.Lock()


def is_local(host: str | None, own: list[str]) -> bool:
    """True for this computer itself: loopback, or one of its own LAN addresses."""
    if not host:
        return True
    return host.startswith("127.") or host in ("::1", "localhost") or host in own


def record(host: str | None, own: list[str], now: float | None = None) -> None:
    if is_local(host, own):
        return
    with _lock:
        _seen[host] = time.time() if now is None else now


def connected(now: float | None = None) -> list[dict]:
    """Devices seen within WINDOW seconds, most recent first, addresses masked."""
    now = time.time() if now is None else now
    with _lock:
        live = [(h, t) for h, t in _seen.items() if now - t <= WINDOW]
    live.sort(key=lambda ht: -ht[1])
    return [{"device": "…" + h.rsplit(".", 1)[-1] if "." in h else "…" + h[-4:],
             "seconds_ago": round(now - t)} for h, t in live]


def reset() -> None:
    with _lock:
        _seen.clear()
