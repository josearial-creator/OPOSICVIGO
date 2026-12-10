#!/usr/bin/env python3
"""Patch a copy of the exact deployed modern Worker; fail closed on unknown source."""
from pathlib import Path
import re,sys,shutil,tomllib
app=Path(sys.argv[1])
reader=Path(sys.argv[2])
def edit(name,fn):
    p=app/name
    old=p.read_text()
    new=fn(old)
    if new==old: raise RuntimeError(f"No change: {name}")
    p.write_text(new)
    print(f"{name}: patched")
def once(s,old,new):
    if s.count(old)!=1: raise RuntimeError("Unexpected source anchor: "+old[:100])
    return s.replace(old,new,1)
def http(s):
    s= "import {createIntegrationReader} from './integration-reader.mjs';\n"+s
    s=once(s,"clock=()=>Date.now(),limits})","clock=()=>Date.now(),limits,integrationReadToken,integrationOrigin,integrationFetcher=globalThis.fetch})")
    anchor=" return async function handle(request){"
    s=once(s,anchor," const readIntegration=createIntegrationReader({sessions,readToken:integrationReadToken,origin:integrationOrigin,fetcher:integrationFetcher,enabled:true});\n"+anchor)
    anchor="  if(admin&&!await authorized(request,adminSecret))return reply(401,{error:'Unauthorized'});"
    return once(s,anchor,anchor+"\n  if(path.startsWith('/private/integrations/'))return readIntegration(request);")
def guard(s):
    anchor="const routes=new Map(["
    return once(s,anchor,anchor+"\n ['/private/integrations/calendar',['GET']],['/private/integrations/anytype',['GET']],")
def core(s):
    pattern=r"(const handler=createPrivateHttp\(\{[^\n]*?)(\}\);)"
    out,n=re.subn(pattern,r"\1,integrationReadToken:env.RUMBO_INTEGRATION_READ_TOKEN,integrationOrigin:env.PRIVATE_ORIGIN\2",s)
    if n!=1: raise RuntimeError("Unexpected Worker handler configuration")
    return out
shutil.copyfile(reader,app/"integration-reader.mjs")
edit("private-http.mjs",http)
edit("private-guard.mjs",guard)
edit("private-worker-core.mjs",core)
cfg=tomllib.loads((app/"wrangler.toml").read_text())
print("Worker:",cfg.get("name"))
print("Entrypoint:",cfg.get("main"))
print("Variables (names only):",", ".join(sorted(cfg.get("vars",{}))))
print("Durable object bindings:",", ".join(b.get("name","") for b in cfg.get("durable_objects",{}).get("bindings",[])))
assert cfg.get("name")=="rumbo-migracion-e5d05fd72361","Unexpected deployment target"
assert cfg.get("vars",{}).get("PRIVATE_ORIGIN")=="https://rumbo-validacion-final.rumbo-moderno-pruebas.pages.dev","Unexpected allowed origin"
print("Actual Worker target and origin: OK")
