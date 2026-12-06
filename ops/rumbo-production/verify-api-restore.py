#!/usr/bin/env python3
"""Verify restored API archive from stdin; no personal records in output."""
import hashlib
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "rumbo-backup"))
import backup

def verify(raw, require_integrations=False):
    if len(raw) > backup.LIMIT:
        raise ValueError("archive limit")
    data = json.loads(raw)
    if data.get("version") != 1:
        raise ValueError("archive version")
    expected = {"version": 1, "collections": backup.manifest(data["collections"])}
    if data.get("integrity") != expected:
        raise ValueError("manifest mismatch")
    has_integrations = all(k in data["collections"] for k in backup.INTEGRATIONS)
    if require_integrations and not has_integrations:
        raise ValueError("integrations missing")
    report = {"scope": "api-with-integrations" if has_integrations else "api-only", "counts": {k: v["count"] for k, v in expected["collections"].items()},
            "archive_sha256": hashlib.sha256(raw).hexdigest()}
    if has_integrations:
        calendar = data["collections"]["calendar"]
        anytype = data["collections"]["anytype"]
        if len(calendar) != 1 or len(anytype) != 1:
            raise ValueError("integration snapshot cardinality")
        checked = backup.collect_integrations(lambda path: calendar[0]["snapshot"] if path == "/calendar/events" else anytype[0]["snapshot"])
        if any(checked[k] != data["collections"][k] for k in backup.INTEGRATIONS):
            raise ValueError("integration snapshot mismatch")
        report["integration_counts"] = {"calendar_events": len(calendar[0]["snapshot"]["events"]), "anytype_tasks": len(anytype[0]["snapshot"]["tareas"])}
        report["integration_captured"] = {"calendar": calendar[0]["snapshot"]["captured_at"] is not None, "anytype": anytype[0]["snapshot"]["sincronizado_en"] is not None}
    return report

if __name__ == "__main__":
    try:
        if sys.argv[1:] not in ([], ["--require-integrations"]):
            raise ValueError("invalid arguments")
        print(json.dumps(verify(sys.stdin.buffer.read(backup.LIMIT + 1), require_integrations=bool(sys.argv[1:])), sort_keys=True))
    except Exception:
        print("Restauracion API no verificada", file=sys.stderr)
        sys.exit(1)
