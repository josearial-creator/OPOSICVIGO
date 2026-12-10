#!/usr/bin/env python3
"""Patch only isolated copies of the currently deployed workers; do not deploy."""
from pathlib import Path
import sys, shutil, tomllib

modern,legacy,source=map(Path,sys.argv[1:4])

def once(s,old,new):
    if s.count(old)!=1:
        raise RuntimeError("Unexpected source anchor: "+old[:100])
    return s.replace(old,new,1)

def edit(p,fn):
    old=p.read_text()
    new=fn(old)
    assert new!=old
    p.write_text(new)
    print(p.name+": OK")

for p,name in [(modern,"rumbo-migracion-e5d05fd72361"),(legacy,"rumbo-entrenador")]:
    assert tomllib.loads((p/"wrangler.toml").read_text())["name"]==name
assert "RUMBO_INTEGRATION_SERVICE" in (modern/"wrangler.toml").read_text()
assert "redirect:'manual'" in (modern/"integration-reader.mjs").read_text()

shutil.copyfile(source,modern/"integration-ai.mjs")

def http(s):
    s="import {createAiGateway} from './integration-ai.mjs';\n"+s
    s=once(s,"integrationFetcher=globalThis.fetch})","integrationFetcher=globalThis.fetch,integrationAiToken})")
    a=" return async function handle(request){"
    s=once(s,a," const aiGateway=createAiGateway({sessions,aiToken:integrationAiToken,readToken:integrationReadToken,origin:integrationOrigin,fetcher:integrationFetcher,enabled:true});\n"+a)
    a="  if(path.startsWith('/private/integrations/'))return readIntegration(request);"
    return once(s,a,a+"\n  if(path.startsWith('/private/ai/'))return aiGateway(request);")

def guard(s):
    a="const routes=new Map(["
    return once(s,a,a+"\n ['/private/ai/assistant',['POST']],['/private/ai/voice',['POST']],")

def core(s):
    a="integrationOrigin:env.PRIVATE_ORIGIN"
    return once(s,a,a+",integrationAiToken:env.RUMBO_INTEGRATION_AI_TOKEN")

def old(s):
    a=" if(!supplied||!await equalSecret(supplied,env.RUMBO_ACCESS_TOKEN))return reply(401,{error:'Acceso no autorizado'});"
    b=""" // Independent AI capability; never permits archive access or read integrations.
 const aiToken=env.RUMBO_INTEGRATION_AI_TOKEN;
 const aiService=request.method==='POST'&&(route==='/rumbo-assistant'||route==='/chat')&&
  typeof aiToken==='string'&&/^[a-f0-9]{64}$/.test(aiToken)&&aiToken!==readToken&&aiToken!==env.RUMBO_ACCESS_TOKEN&&
  /^Bearer [a-f0-9]{64}$/.test(auth)&&await equalSecret(supplied,aiToken);
 if(!aiService&&(!supplied||!await equalSecret(supplied,env.RUMBO_ACCESS_TOKEN)))return reply(401,{error:'Acceso no autorizado'});"""
    return once(s,a,b)

edit(modern/"private-http.mjs",http)
edit(modern/"private-guard.mjs",guard)
edit(modern/"private-worker-core.mjs",core)
edit(legacy/"worker.mjs",old)
print("AI routes staged; no provider enabled and no deployment")
