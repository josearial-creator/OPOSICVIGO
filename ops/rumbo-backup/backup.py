#!/usr/bin/env python3
"""Read-only export of Rumbo's published private APIs into an encrypted Restic repository."""
import base64
import datetime
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://rumbo-entrenador.jose-arial.workers.dev"
ORIGIN = "https://rumbo-moderno-pruebas.pages.dev"
ARCHIVES = ("history", "evolution", "modules", "favorites")
COLLECTIONS = {"notes": "notes", "training": "records"}
INTEGRATIONS = ("calendar", "anytype")
LIMIT = 64 * 1024 * 1024
ID = re.compile(r"[a-f0-9]{64}\Z")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def client(secret):
    opener = urllib.request.build_opener(NoRedirect())
    auth = "Rumbo " + base64.b64encode(secret.encode("utf-8")).decode("ascii")
    def get(path):
        req = urllib.request.Request(BASE + path, headers={"User-Agent": "Rumbo-Backup/1.0", "Origin": ORIGIN, "Authorization": auth, "Accept": "application/json"}, method="GET")
        with opener.open(req, timeout=60) as res:
            raw = res.read(LIMIT + 1)
            if len(raw) > LIMIT:
                raise ValueError("Respuesta demasiado grande")
            return json.loads(raw)
    return get

def collect(get, include_integrations=False):
    result = {}
    total = 0
    for route in ARCHIVES:
        records, seen, cursors = [], set(), set()
        cursor = None
        for _ in range(500):
            page = get("/" + route + ("?cursor=" + urllib.parse.quote(cursor, safe="") if cursor else ""))
            if not isinstance(page.get("versions"), list):
                raise ValueError("Listado inválido: " + route)
            for item in page["versions"]:
                ident = item.get("id")
                if not isinstance(ident, str) or not ID.fullmatch(ident) or ident in seen:
                    raise ValueError("Identificador duplicado o inválido: " + route)
                seen.add(ident)
                snap = get("/" + route + "/" + ident).get("snapshot")
                if not isinstance(snap, dict) or snap.get("id") != ident or snap.get("version") != 1:
                    raise ValueError("Instantánea inválida: " + route)
                for field in ("salt", "iv", "cipher"):
                    base64.b64decode(snap[field], validate=True)
                records.append(snap)
                total += len(json.dumps(snap, ensure_ascii=False).encode())
                if total > LIMIT:
                    raise ValueError("Archivo superior al límite; se requiere exportación por lotes")
            cursor = page.get("cursor")
            if not cursor:
                break
            if not isinstance(cursor, str) or cursor in cursors:
                raise ValueError("Paginación inválida: " + route)
            cursors.add(cursor)
        else:
            raise ValueError("Demasiadas páginas: " + route)
        result[route] = records
    for route, field in COLLECTIONS.items():
        rows = get("/" + route).get(field)
        if not isinstance(rows, list) or not all(isinstance(x, dict) for x in rows):
            raise ValueError("Colección inválida: " + route)
        if len(rows) >= 1000:
            raise ValueError("Posible truncamiento por límite de API: " + route)
        ids = [r.get("id") for r in rows]
        if any(not isinstance(i, str) or not i for i in ids) or len(set(ids)) != len(ids):
            raise ValueError("Identificadores inválidos: " + route)
        result[route] = rows
    if include_integrations:
        result.update(collect_integrations(get))
    return {"version": 1, "createdAt": datetime.datetime.now(datetime.timezone.utc).isoformat(), "collections": result}

def collect_integrations(get):
    calendar = get("/calendar/events")
    tasks = get("/anytype/tasks")
    events = calendar.get("events")
    rows = tasks.get("tareas")
    if not isinstance(events, list) or len(events) > 1000 or not isinstance(rows, list) or len(rows) > 2000 or tasks.get("total") != len(rows):
        raise ValueError("Instantánea de integración inválida")
    for entries in (events, rows):
        if not all(isinstance(e, dict) and isinstance(e.get("id"), str) and e["id"] for e in entries):
            raise ValueError("Identidad de integración inválida")
        if len({e["id"] for e in entries}) != len(entries):
            raise ValueError("Identidad de integración duplicada")
    for snapshot, field, entries in ((calendar, "captured_at", events), (tasks, "sincronizado_en", rows)):
        if field not in snapshot or (entries and snapshot[field] is None):
            raise ValueError("Fecha de integración ausente")
        if snapshot[field] is not None:
            datetime.datetime.fromisoformat(snapshot[field].replace("Z", "+00:00"))
    return {"calendar": [{"id": "primary", "snapshot": calendar}], "anytype": [{"id": "space", "snapshot": tasks}]}

def manifest(collections):
    base = set(ARCHIVES) | set(COLLECTIONS)
    if set(collections) not in (base, base | set(INTEGRATIONS)):
        raise ValueError("Faltan colecciones en la copia")
    result = {}
    for route, rows in collections.items():
        fingerprints = {}
        for record in rows:
            ident = record["id"]
            if ident in fingerprints:
                raise ValueError("Identificador duplicado en " + route)
            encoded = json.dumps(record, ensure_ascii=False, sort_keys=True,
                                 separators=(",", ":"), allow_nan=False).encode("utf-8")
            fingerprints[ident] = hashlib.sha256(encoded).hexdigest()
        result[route] = {"count": len(rows), "sha256": fingerprints}
    return result

def store(data, run=subprocess.run):
    expected = manifest(data["collections"])
    data = {**data, "integrity": {"version": 1, "collections": expected}}
    raw = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if len(raw) > LIMIT:
        raise ValueError("Archivo demasiado grande")
    env = dict(os.environ)
    env.pop("RUMBO_ACCESS_FILE", None)
    if not env.get("RESTIC_REPOSITORY") or not env.get("RESTIC_PASSWORD_FILE"):
        raise ValueError("Falta configuración de Restic")
    # The repository must already exist. Never initialize or prune automatically.
    response = run(["restic", "backup", "--stdin", "--stdin-filename", "rumbo.json", "--tag", "rumbo-api", "--json"], input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, check=True, timeout=900)
    messages = [json.loads(line) for line in response.stdout.splitlines()]
    summary = next(x for x in reversed(messages) if x.get("message_type") == "summary")
    sid = summary.get("snapshot_id")
    if not isinstance(sid, str) or not re.fullmatch(r"[a-f0-9]{8,64}", sid):
        raise ValueError("Restic no confirmó la instantánea")
    recovered = run(["restic", "dump", sid, "/rumbo.json"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, check=True, timeout=900).stdout
    if hashlib.sha256(raw).digest() != hashlib.sha256(recovered).digest():
        raise ValueError("La recuperación no coincide")
    restored = json.loads(recovered)
    if manifest(restored["collections"]) != expected or restored["integrity"] != data["integrity"]:
        raise ValueError("Los registros recuperados no coinciden con el origen")
    return sid

def main():
    os.umask(0o077)
    file = pathlib.Path(os.environ["RUMBO_ACCESS_FILE"])
    if file.stat().st_mode & 0o077:
        raise ValueError("Permisos inseguros del archivo de acceso")
    secret = file.read_text(encoding="utf-8").rstrip("\r\n")
    if not secret:
        raise ValueError("Credencial vacía")
    data = collect(client(secret), include_integrations=os.environ.get("RUMBO_BACKUP_INTEGRATIONS") == "1")
    sid = store(data)
    print("Copia verificada:", sid, json.dumps({k:len(v) for k,v in data["collections"].items()}))

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Never print server responses, credentials or plaintext.
        print("Copia no confirmada:", type(exc).__name__, file=sys.stderr)
        sys.exit(1)
