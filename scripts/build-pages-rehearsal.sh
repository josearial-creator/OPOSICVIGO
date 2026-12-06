#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm --prefix experiments/rumbo-yjs ci --ignore-scripts --no-audit --no-fund
node experiments/rumbo-yjs/build-rehearsal.mjs .pages-output/rumbo/rehearsal.bundle.mjs
(cd experiments/rumbo-yjs && npx --no-install esbuild production-session.mjs production-lifecycle.mjs browser-device.mjs browser-key-store.mjs private-transfer.mjs production-task-bridge.mjs production-task-entry.mjs --bundle --platform=browser --format=esm --target=es2022 --outdir=../../.pages-output/rumbo/private-sync --minify)
cp experiments/rumbo-yjs/rehearsal-loader.js .pages-output/rumbo/rehearsal-loader.js
cp experiments/rumbo-yjs/remote-inventory.mjs experiments/rumbo-yjs/remote-inventory-ui.mjs .pages-output/rumbo/
cp experiments/rumbo-yjs/reconcile-records.mjs .pages-output/rumbo/
python3 - <<'PY'
from pathlib import Path
p=Path('.pages-output/rumbo/index.html')
s=p.read_text()
needle='<script defer src="migration-preview.js"></script>'
assert s.count(needle)==1
p.write_text(s.replace(needle,needle+'\n        <script defer src="rehearsal-loader.js"></script>\n        <script type="module" src="private-sync/production-task-entry.js"></script>'))
p=Path('.pages-output/rumbo/sw.js')
s=p.read_text()
assert "rumbo-shell-v75" in s and "'./migration-preview.js'" in s
p.write_text(s.replace("rumbo-shell-v75","rumbo-shell-v79").replace("'./migration-preview.js'","'./migration-preview.js','./rehearsal-loader.js','./rehearsal.bundle.mjs','./remote-inventory.mjs','./remote-inventory-ui.mjs','./reconcile-records.mjs','./private-sync/production-session.js','./private-sync/production-lifecycle.js','./private-sync/browser-device.js','./private-sync/browser-key-store.js','./private-sync/private-transfer.js','./private-sync/production-task-bridge.js','./private-sync/production-task-entry.js'"))
PY
