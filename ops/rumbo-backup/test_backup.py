import unittest
from unittest.mock import patch
import backup

class ExportTests(unittest.TestCase):
    def test_pagination_and_notes(self):
        a,b = "a"*64,"b"*64
        def get(path):
            if path == "/history":
                return {"versions":[{"id":a}],"cursor":"next"}
            if path == "/history?cursor=next":
                return {"versions":[{"id":b}],"cursor":None}
            if path.startswith("/history/"):
                return {"snapshot":{"id":path.split("/")[-1],"version":1,"salt":"AA==","iv":"AA==","cipher":"AA=="}}
            if path == "/notes":
                return {"notes":[{"id":"test","text":"synthetic"}]}
            if path == "/training":
                return {"records":[]}
            return {"versions":[],"cursor":None}
        result=backup.collect(get)
        self.assertEqual(len(result["collections"]["history"]),2)
        self.assertEqual(result["collections"]["notes"][0]["text"],"synthetic")

    def test_limit_is_not_silently_truncated(self):
        def get(path):
            if path == "/notes":
                return {"notes":[{"id":str(i)} for i in range(1000)]}
            return {"versions":[],"cursor":None}
        with self.assertRaises(ValueError):
            backup.collect(get)

    def test_manifest_detects_changes(self):
        collections = {route: [] for route in (*backup.ARCHIVES, *backup.COLLECTIONS)}
        collections["notes"] = [{"id": "test", "text": "before"}]
        first = backup.manifest(collections)
        collections["notes"][0]["text"] = "after"
        self.assertNotEqual(first, backup.manifest(collections))
        collections["notes"].append({"id": "test"})
        with self.assertRaises(ValueError):
            backup.manifest(collections)

    def test_verified_restic_round_trip(self):
        from types import SimpleNamespace
        data = {"collections": {route: [] for route in (*backup.ARCHIVES, *backup.COLLECTIONS)}}
        data["collections"]["notes"] = [{"id": "test", "text": "synthetic"}]
        captured=[]
        def run(args,**kw):
            if args[1]=="backup":
                captured.append(kw["input"])
                return SimpleNamespace(stdout=b'{"message_type":"summary","snapshot_id":"abcdef12"}\n')
            return SimpleNamespace(stdout=captured[0])
        with patch.dict("os.environ",{"RESTIC_REPOSITORY":"test","RESTIC_PASSWORD_FILE":"test"}):
            self.assertEqual(backup.store(data,run),"abcdef12")
            def corrupt(args,**kw):
                if args[1]=="dump":
                    return SimpleNamespace(stdout=b"wrong")
                return run(args,**kw)
            with self.assertRaises(ValueError):
                backup.store(data,corrupt)

if __name__=="__main__":
    unittest.main()
