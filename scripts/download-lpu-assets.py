#!/usr/bin/env python3
"""Download the approved LPU landing-page snapshot with pinned checksums."""

import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit
from urllib.request import Request, urlopen


manifest = json.loads(Path(__file__).with_name("lpu-assets.json").read_text())
destination = Path(sys.argv[1])
asset_root = "/storage/v1/object/public/ad-images/lpu"


def download(asset):
    parts = urlsplit(asset["source"])
    url = urlunsplit((parts.scheme, parts.netloc, quote(parts.path), parts.query, parts.fragment))
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as response:
        data = response.read()
    assert len(data) == asset["bytes"], asset["key"]
    assert hashlib.sha256(data).hexdigest() == asset["sha256"], asset["key"]
    if asset["key"] == "lp-resources/css/lp-style.css":
        data = data.replace(
            b"https://www.lpu.in/lpu-assets/",
            (asset_root + "/lpu-assets/").encode(),
        )
    path = destination / asset["key"]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return asset["key"]


with ThreadPoolExecutor(max_workers=12) as pool:
    completed = list(pool.map(download, manifest))
assert len(completed) == len(set(completed)) == len(manifest)
print(f"Verified {len(completed)} LPU assets")
