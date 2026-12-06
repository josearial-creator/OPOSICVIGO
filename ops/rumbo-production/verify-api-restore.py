#!/usr/bin/env python3
"""Verify restored API archive from stdin; no personal records in output."""
import hashlib
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "rumbo-backup"))
import backup

def verify(raw):
    if len(raw) > backup.LIMIT:
        raise ValueError("archive limit")
    data = json.loads(raw)
    if data.get("version") != 1:
        raise ValueError("archive version")
    expected = {"version": 1, "collections": backup.manifest(data["collections"])}
    if data.get("integrity") != expected:
        raise ValueError("manifest mismatch")
    return {"scope": "api-only", "counts": {k: v["count"] for k, v in expected["collections"].items()},
            "archive_sha256": hashlib.sha256(raw).hexdigest()}

if __name__ == "__main__":
    try:
        print(json.dumps(verify(sys.stdin.buffer.read(backup.LIMIT + 1)), sort_keys=True))
    except Exception:
        print("Restauracion API no verificada", file=sys.stderr)
        sys.exit(1)
