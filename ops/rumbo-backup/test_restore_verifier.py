import importlib.util
import json
import pathlib
import subprocess
import sys
import unittest
import backup

PATH = pathlib.Path(__file__).resolve().parents[1] / "rumbo-production" / "verify-api-restore.py"
spec = importlib.util.spec_from_file_location("verify_api_restore", PATH)
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)

def fixture():
    collections = {k: [] for k in (*backup.ARCHIVES, *backup.COLLECTIONS)}
    collections["notes"] = [{"id": "test", "text": "synthetic-private-marker"}]
    return {"version": 1, "collections": collections,
            "integrity": {"version": 1, "collections": backup.manifest(collections)}}

class RestoreVerifierTests(unittest.TestCase):
    def test_valid(self):
        report = verifier.verify(json.dumps(fixture()).encode())
        self.assertEqual(report["scope"], "api-only")
        self.assertEqual(report["counts"]["notes"], 1)
        self.assertEqual(len(report["archive_sha256"]), 64)
        self.assertNotIn("synthetic-private-marker", json.dumps(report))

    def test_corruption(self):
        data = fixture()
        data["collections"]["notes"][0]["text"] = "changed"
        with self.assertRaises(ValueError):
            verifier.verify(json.dumps(data).encode())

    def test_missing_source(self):
        data = fixture()
        del data["collections"]["training"]
        with self.assertRaises(ValueError):
            verifier.verify(json.dumps(data).encode())

    def test_duplicate(self):
        data = fixture()
        data["collections"]["notes"] *= 2
        with self.assertRaises(ValueError):
            verifier.verify(json.dumps(data).encode())

    def test_cli_fails_without_exposing_content(self):
        result = subprocess.run([sys.executable, str(PATH)], input=b"synthetic-private-marker",
                                capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(b"synthetic-private-marker", result.stdout + result.stderr)

if __name__ == "__main__":
    unittest.main()
