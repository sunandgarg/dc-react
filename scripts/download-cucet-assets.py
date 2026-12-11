#!/usr/bin/env python3
"""Verify and stage the approved CUCET landing page asset snapshot."""

import hashlib
import json
import sys
from pathlib import Path


manifest = json.loads(Path(__file__).with_name("cucet-assets.json").read_text())
destination = Path(sys.argv[1])
asset_url = "https://aws-origin.dekhocampus.com/storage/v1/object/public/ad-images/cucet/"


def stage(asset):
    data = (Path(__file__).resolve().parents[1] / "assets" / "cucet" / asset["key"]).read_bytes()
    assert len(data) == asset["bytes"], asset["key"]
    assert hashlib.sha256(data).hexdigest() == asset["sha256"], asset["key"]

    if asset["key"] == "manifest.json":
        pwa = json.loads(data)
        pwa["start_url"] = "https://dekhocampus.com/cucet"
        for icon in pwa.get("icons", []):
            icon["src"] = asset_url + icon["src"].lstrip("/")
        data = json.dumps(pwa, separators=(",", ":")).encode()

    path = destination / asset["key"]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return asset["key"]


completed = [stage(asset) for asset in manifest]
assert len(completed) == len(set(completed)) == len(manifest)
print(f"Verified {len(completed)} CUCET assets")
