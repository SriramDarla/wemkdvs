#!/usr/bin/env python3
"""Acquire and verify the official BattLeDIM L-Town benchmark dataset from Zenodo."""

import hashlib
import json
import os
import urllib.request
from pathlib import Path

ZENODO_API_URL = "https://zenodo.org/api/records/4017659"
RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw" / "battledim"


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Fetching Zenodo metadata from {ZENODO_API_URL}...")
    req = urllib.request.Request(ZENODO_API_URL, headers={"User-Agent": "water-intelligence/0.1"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        record = json.loads(resp.read().decode("utf-8"))

    files = record.get("files", [])
    print(f"Found {len(files)} files in Zenodo record {record.get('id')} (DOI: {record.get('doi')}).")

    manifest_files = []
    for entry in files:
        key = entry["key"]
        size = entry["size"]
        expected_checksum = entry.get("checksum", "")
        expected_md5 = expected_checksum.replace("md5:", "") if expected_checksum.startswith("md5:") else ""
        url = entry["links"]["self"]
        dest = RAW_DIR / key

        if dest.exists() and expected_md5 and md5_file(dest) == expected_md5:
            print(f"  [OK] {key} already exists and MD5 matches ({expected_md5})")
        else:
            print(f"  [DL] Downloading {key} ({size / (1024 * 1024):.2f} MB)...")
            dl_req = urllib.request.Request(url, headers={"User-Agent": "water-intelligence/0.1"})
            with urllib.request.urlopen(dl_req, timeout=120) as dl_resp, open(dest, "wb") as out:
                while True:
                    chunk = dl_resp.read(65536)
                    if not chunk:
                        break
                    out.write(chunk)
            actual_md5 = md5_file(dest)
            if expected_md5 and actual_md5 != expected_md5:
                raise RuntimeError(f"Checksum mismatch for {key}: expected {expected_md5}, got {actual_md5}")
            print(f"  [OK] {key} verified (MD5: {actual_md5})")

        manifest_files.append({
            "filename": key,
            "size_bytes": size,
            "md5": expected_md5 or md5_file(dest),
            "source_url": url,
            "provenance": "benchmark",
        })

    manifest = {
        "dataset": "BattLeDIM L-Town",
        "doi": record.get("doi"),
        "zenodo_record_id": record.get("id"),
        "provenance": "benchmark",
        "files": manifest_files,
    }
    manifest_path = RAW_DIR / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"Manifest written to {manifest_path}")


if __name__ == "__main__":
    main()
