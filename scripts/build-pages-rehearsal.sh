#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm --prefix experiments/rumbo-yjs ci --ignore-scripts --no-audit --no-fund
node experiments/rumbo-yjs/build-rehearsal.mjs .pages-output/rumbo/rehearsal.bundle.mjs
cp experiments/rumbo-yjs/rehearsal-loader.js .pages-output/rumbo/rehearsal-loader.js
cp experiments/rumbo-yjs/remote-inventory.mjs experiments/rumbo-yjs/remote-inventory-ui.mjs .pages-output/rumbo/
cp experiments/rumbo-yjs/reconcile-records.mjs .pages-output/rumbo/
python3 - <<'PY'
from pathlib import Path
p=Path('.pages-output/rumbo/index.html')
s=p.read_text()
needle='<script defer src="migration-preview.js"></script>'
assert s.count(needle)==1
p.write_text(s.replace(needle,needle+'\n        <script defer src="rehearsal-loader.js"></script>'))
p=Path('.pages-output/rumbo/sw.js')
s=p.read_text()
assert "rumbo-shell-v66" in s and "'./migration-preview.js'" in s
p.write_text(s.replace("rumbo-shell-v66","rumbo-shell-v74").replace("'./migration-preview.js'","'./migration-preview.js','./rehearsal-loader.js','./rehearsal.bundle.mjs','./remote-inventory.mjs','./remote-inventory-ui.mjs','./reconcile-records.mjs'"))
PY

# Keep the registered vault and device keys on their existing Cloudflare Access origin.
# Only this Pages project on main gets the entry page. Other deployments stay unchanged.
python3 - <<'PY'
import os
from pathlib import Path
from urllib.parse import urlsplit

project = 'rumbo-moderno-pruebas.pages.dev'
host = urlsplit(os.getenv('CF_PAGES_URL', '')).hostname or ''
if os.getenv('CF_PAGES_BRANCH') != 'main' or not (host == project or host.endswith('.' + project)):
    raise SystemExit(0)

app = Path('.pages-output/rumbo')
entry = app / 'index.html'
legacy = app / 'anterior.html'
if legacy.exists():
    raise SystemExit('Existing legacy page would be replaced')
legacy.write_bytes(entry.read_bytes())
target = 'https://rumbo-validacion-final.' + project + '/rumbo/'
# Serve same-origin HTML so the previous service worker can still cache a navigation.
# Never forward query parameters, arbitrary fragments, or browser data.
entry.write_text('''<!doctype html>
<html lang="es"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Rumbo · Acceso privado</title>
<script>
const target = "DESTINATION";
const section = /^#[a-z][a-z0-9-]{0,48}$/.test(location.hash) ? location.hash : "";
if (navigator.onLine && location.origin !== new URL(target).origin) {
  location.replace(target + section);
}
</script>
<style>
body{font:1.1rem/1.6 system-ui;color:#123442;background:#f1f7f6;margin:10vh auto;max-width:34rem;padding:1.5rem}
a{color:#075e57;display:inline-block;padding:.65rem 0}
</style></head>
<body><main><h1>Rumbo</h1>
<p>Para acceder a tu espacio privado necesitas conexión a Internet.</p>
<a href="DESTINATION">Abrir Rumbo</a><br>
<a href="./anterior">Consultar la versión anterior en este navegador</a>
</main></body></html>'''.replace('DESTINATION', target), encoding='utf-8')
print('Rumbo private entry ready')
PY
