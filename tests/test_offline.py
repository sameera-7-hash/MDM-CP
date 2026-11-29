"""Step A: the demo works without internet, and the device counter behaves."""
import base64
import hashlib
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend import devices, storage

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "DATA_FILE", tmp_path / "elections.json")
    devices.reset()
    from backend.main import app
    return TestClient(app)


def test_frontend_references_no_external_hosts():
    for name in ("index.html", "app.js", "check.js", "style.css", "vendor/fonts.css"):
        text = (FRONTEND / name).read_text(encoding="utf-8")
        urls = re.findall(r"https?://[^\s\"'`)<>]+", text)
        # Only illustrative URLs built at runtime from the LAN address are allowed.
        assert not [u for u in urls if "googleapis" in u or "gstatic" in u or "cdnjs" in u or "jsdelivr" in u], name


def test_vendored_assets_are_served(client):
    for path in ("/vendor/fonts.css", "/vendor/qrcode-generator-1.4.4.min.js",
                 "/vendor/fonts/fraunces-latin.woff2", "/vendor/fonts/ibm-plex-sans-latin.woff2",
                 "/vendor/fonts/ibm-plex-mono-400-latin.woff2", "/vendor/fonts/ibm-plex-mono-500-latin.woff2"):
        assert client.get(path).status_code == 200, path


def test_qr_library_matches_integrity_hash():
    js = (FRONTEND / "app.js").read_text(encoding="utf-8")
    sri = re.search(r'QR_SRI = "sha384-([^"]+)"', js).group(1)
    data = (FRONTEND / "vendor" / "qrcode-generator-1.4.4.min.js").read_bytes()
    assert base64.b64encode(hashlib.sha384(data).digest()).decode() == sri


def test_device_tracking_ignores_this_computer_and_expires():
    devices.reset()
    own = ["192.168.1.20"]
    for host in ("127.0.0.1", "::1", "192.168.1.20", None):
        devices.record(host, own, now=1000)
    assert devices.connected(now=1000) == []
    devices.record("192.168.1.31", own, now=1000)
    devices.record("192.168.1.47", own, now=1100)
    seen = devices.connected(now=1100)
    assert [d["device"] for d in seen] == ["…47", "…31"]  # most recent first, masked
    assert devices.connected(now=1000 + devices.WINDOW + 50) == [{"device": "…47", "seconds_ago": devices.WINDOW - 50}]


def test_devices_endpoint_counts_other_clients(client):
    client.get("/api/health")  # the test client is not this computer's address
    body = client.get("/api/devices").json()
    assert body["window_seconds"] == devices.WINDOW
    assert len(body["devices"]) == 1
