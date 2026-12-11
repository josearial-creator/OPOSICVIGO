#!/usr/bin/env python3
"""Stage profile and network-only SW for a later verified Cloudflare Access policy.
No private data is copied into HTML; no session/device keys are modified."""
from pathlib import Path
import hashlib, re, shutil, sys
base,source=map(Path,sys.argv[1:3])
p=base/"index.html"
s=p.read_text()
assert "rumbo-profile.js" not in s
assert s.count("</head>")==1 and s.count("</body>")==1
assert s.count('id="rumbo-access-open"')==1
pattern=r'<button\b[^>]*\bid="rumbo-access-open"[^>]*>[\s\S]*?</button>'
m=re.search(pattern,s)
assert m, "Original access control not found"
old=m.group()
# Keep the original node in the original document before legacy handlers run.
# Its old ID and onclick listener remain valid.
profile='''<button type="button" id="rumbo-profile-open" aria-label="Mi usuario" aria-haspopup="dialog" aria-controls="rumbo-profile-dialog" title="Mi usuario"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg></button>'''
s=s[:m.start()]+profile+s[m.end():]
anchor='<div class="rumbo-settings-body">'
assert s.count(anchor)==1
recovery='''<section class="rumbo-settings-group"><details id="rumbo-profile-recovery"><summary>Recuperación avanzada · acceso anterior</summary><p>Solo para recuperar datos anteriores. Puede pausar la sincronización moderna.</p>'''+old+'''</details></section>'''
# Put recovery at the end of settings rather than the top.
a='<p id="rumbo-settings-status"'
assert s.count(a)==1
s=s.replace(a,recovery+a,1)
s=s.replace("</head>",'    <link rel="stylesheet" href="rumbo-profile.css?v=1">\n        <script defer src="rumbo-profile.js?v=1"></script>\n    </head>',1)
s=s.replace("</body>",'''<dialog id="rumbo-profile-dialog" class="rumbo-settings-dialog" aria-labelledby="rumbo-profile-heading">
<div class="rumbo-settings-head"><div><p class="rumbo-settings-eyebrow">RUMBO · ESPACIO PERSONAL</p><h2 id="rumbo-profile-heading">Mi usuario</h2></div><button id="rumbo-profile-close" class="rumbo-settings-close" type="button" aria-label="Cerrar">×</button></div>
<div class="rumbo-settings-body"><div class="rumbo-profile-avatar" aria-hidden="true">R</div><p id="rumbo-profile-email"></p><p id="rumbo-profile-status" role="status">Comprobando identidad…</p>
<div class="rumbo-profile-actions"><button type="button" id="rumbo-profile-check" class="button secondary">Comprobar acceso</button><button type="button" id="rumbo-profile-logout" class="button secondary" hidden>Cerrar sesión de usuario</button></div>
<p class="rumbo-settings-warning">Las anotaciones permanecen en la bóveda existente. La vinculación y las copias se gestionan desde Ajustes. El acceso de usuario y el cifrado de la bóveda son protecciones independientes.</p></div></dialog>
</body>''',1)
p.write_text(s)
for f in ["rumbo-profile.js","rumbo-profile.css"]:
 shutil.copyfile(source/f,base/f)
# Network-only SW prevents old offline HTML from overriding server access checks.
# Delete only the app's public shell caches, never localStorage or IndexedDB.
sw=base/"sw.js"
assert sw.is_file()
original=sw.read_text()
assert "rumbo-shell-" in original, "Unexpected service worker"
digest=hashlib.sha256()
for f in sorted(base.rglob("*")):
 if f.is_file() and f!=sw:
  digest.update(str(f.relative_to(base)).encode());digest.update(hashlib.sha256(f.read_bytes()).digest())
version=digest.hexdigest()[:16]
sw.write_text("""/* Rumbo online access. Public shell cache retired; no private data deletion. */
const VERSION='rumbo-access-"""+version+"""';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('rumbo-shell-'))await caches.delete(key);
 await self.clients.claim();
})()));
// No fetch interception: authenticated navigation must reach Cloudflare.
""")
print("PERFIL PREPARADO; acceso Cloudflare pendiente de configurar")
print("SW:",version)
