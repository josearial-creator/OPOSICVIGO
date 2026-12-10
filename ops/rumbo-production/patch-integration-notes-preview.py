#!/usr/bin/env python3
"""Stage a read-only notes bridge on copies of the live workers. No data migration."""
from pathlib import Path
import sys,tomllib
modern,legacy=map(Path,sys.argv[1:3])
def once(s,old,new):
    if s.count(old)!=1: raise RuntimeError("Unexpected source anchor: "+old[:100])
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
(modern/"integration-notes.mjs").write_text("""const path='/private/notes/preview';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function createNotesReader({sessions,notesToken,readToken,aiToken,origin,fetcher}){
 return async request=>{
  const u=new URL(request.url);
  if(u.pathname!==path)return reply(404,{error:'Not found'});
  if(!/^[a-f0-9]{64}$/.test(notesToken||'')||notesToken===readToken||notesToken===aiToken||typeof fetcher!=='function')return reply(503,{error:'Unavailable'});
  if(request.headers.get('Origin')!==origin)return reply(403,{error:'Origin not allowed'});
  if(request.method!=='GET')return reply(405,{error:'Method not allowed'});
  if(u.search)return reply(400,{error:'Query not allowed'});
  const header=request.headers.get('Authorization')||'';
  if(!/^Bearer [a-f0-9]{64}$/.test(header))return reply(401,{error:'Unauthorized'});
  try{await sessions.authorize(header.slice(7));}catch{return reply(401,{error:'Unauthorized'});}
  try{
   const res=await fetcher('https://rumbo-entrenador.jose-arial.workers.dev/notes',{method:'GET',headers:{Authorization:'Bearer '+notesToken,Origin:origin,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)});
   if(!res.ok||!res.body)return reply(502,{error:'Notes unavailable'});
   const reader=res.body.getReader(),chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4*1024*1024){await reader.cancel();return reply(413,{error:'Notes exceed preview limit; original retained'});}chunks.push(value);}
   const raw=new Uint8Array(size);let offset=0;for(const c of chunks){raw.set(c,offset);offset+=c.length;}
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
   if(!Array.isArray(value?.notes)||value.notes.length>1000)return reply(502,{error:'Invalid note list'});
   const ids=new Set();
   for(const n of value.notes){
    if(!n||!(/^[a-f0-9-]{36}$/.test(n.id||''))||ids.has(n.id)||typeof n.text!=='string'||!n.text.trim()||n.text.length>10000||!Number.isFinite(Date.parse(n.createdAt))||!Number.isFinite(Date.parse(n.updatedAt)))return reply(502,{error:'Invalid note list; original retained'});
    ids.add(n.id);
   }
   return reply(200,{notes:value.notes,count:value.notes.length,limitReached:value.notes.length===1000,readOnly:true});
  }catch{return reply(502,{error:'Notes unavailable'});}
 };
}
""")
def http(s):
    s="import {createNotesReader} from './integration-notes.mjs';\n"+s
    s=once(s,"integrationFetcher=globalThis.fetch,integrationAiToken})","integrationFetcher=globalThis.fetch,integrationAiToken,integrationNotesToken})")
    a=" return async function handle(request){"
    s=once(s,a," const readNotes=createNotesReader({sessions,notesToken:integrationNotesToken,readToken:integrationReadToken,aiToken:integrationAiToken,origin:integrationOrigin,fetcher:integrationFetcher});\n"+a)
    a="  if(path.startsWith('/private/ai/'))return aiGateway(request);"
    return once(s,a,a+"\n  if(path==='/private/notes/preview')return readNotes(request);")
def guard(s):
    a="const routes=new Map(["
    return once(s,a,a+"\n ['/private/notes/preview',['GET']],")
def core(s):
    a="integrationAiToken:env.RUMBO_INTEGRATION_AI_TOKEN"
    return once(s,a,a+",integrationNotesToken:env.RUMBO_INTEGRATION_NOTES_TOKEN")
def old(s):
    a=" if(!aiService&&(!supplied||!await equalSecret(supplied,env.RUMBO_ACCESS_TOKEN)))return reply(401,{error:'Acceso no autorizado'});"
    b=""" // Separate capability for the exact read-only notes list.
 const notesToken=env.RUMBO_INTEGRATION_NOTES_TOKEN;
 const notesService=request.method==='GET'&&route==='/notes'&&!new URL(request.url).search&&
  typeof notesToken==='string'&&/^[a-f0-9]{64}$/.test(notesToken)&&notesToken!==readToken&&notesToken!==aiToken&&notesToken!==env.RUMBO_ACCESS_TOKEN&&
  /^Bearer [a-f0-9]{64}$/.test(auth)&&await equalSecret(supplied,notesToken);
 if(!notesService&&!aiService&&(!supplied||!await equalSecret(supplied,env.RUMBO_ACCESS_TOKEN)))return reply(401,{error:'Acceso no autorizado'});"""
    return once(s,a,b)
edit(modern/"private-http.mjs",http)
edit(modern/"private-guard.mjs",guard)
edit(modern/"private-worker-core.mjs",core)
edit(legacy/"worker.mjs",old)
(modern/"integration-notes.test.mjs").write_text("""import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createPrivateHttp} from './private-http.mjs';
import {createPrivateGuard} from './private-guard.mjs';
import {createDeviceIdentity,signDeviceChallenge} from './device-identity.mjs';
function storage(){let data=new Map(),tail=Promise.resolve();return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>draft.set(k,structuredClone(v))});data=draft;return result;});tail=run.catch(()=>{});return run;}};}
const vaultId='ab'.repeat(16),admin='cd'.repeat(32),read='ef'.repeat(32),ai='ab'.repeat(32),notesToken='12'.repeat(32),origin='https://rumbo-sync-lab.pages.dev';
const hex=b=>Buffer.from(b).toString('hex');
const req=(path,method='GET',token='',data,from=origin)=>new Request('https://private.example.invalid'+path,{method,headers:{Origin:from,Authorization:'Bearer '+token,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
test('notes preview permits only enrolled modern session and exact GET',async()=>{
 const store=storage(),calls=[];
 const fixture={id:'12345678-1234-4321-1234-123456789abc',text:'synthetic only',mood:null,createdAt:'2026-01-01T10:00:00Z',updatedAt:'2026-01-01T10:00:00Z'};
 const fetcher=async(url,opts)=>{calls.push({url,opts});return Response.json(url.endsWith('/calendar/events')?{events:[],captured_at:null}:{notes:[fixture]});};
 const handler=createPrivateHttp({storage:store,vaultId,adminSecret:admin,crypto,enabled:true,integrationReadToken:read,integrationAiToken:ai,integrationNotesToken:notesToken,integrationOrigin:origin,integrationFetcher:fetcher});
 const handle=createPrivateGuard({storage:store,handler,allowedOrigin:origin,enabled:true,maxRequests:120,maxAuthRequests:60});
 const path='/private/notes/preview';
 for(const token of ['',read,ai,notesToken,admin])assert.equal((await handle(req(path,'GET',token))).status,401);
 const identity=await createDeviceIdentity(crypto);
 const enrollment=await handle(req('/private/admin/enrollment-challenge','POST',admin,{deviceId:identity.deviceId}));assert.equal(enrollment.status,200);
 const c=await enrollment.json();
 assert.equal((await handle(req('/private/admin/enroll','POST',admin,{challenge:c,publicJwk:identity.publicJwk,signature:hex(await signDeviceChallenge({identity,challenge:c,crypto}))}))).status,201);
 const issued=await handle(req('/private/challenge','POST','',{deviceId:identity.deviceId}));assert.equal(issued.status,200);
 const challenge=await issued.json();
 const login=await handle(req('/private/login','POST','',{challenge,signature:hex(await signDeviceChallenge({identity,challenge,crypto}))}));assert.equal(login.status,200);
 const {token}=await login.json();
 assert.equal((await handle(req(path,'POST',token,{}))).status,405);
 assert.equal((await handle(req(path,'DELETE',token))).status,405);
 assert.equal((await handle(req(path+'?x=1','GET',token))).status,400);
 assert.equal((await handle(req(path,'GET',token,undefined,'https://other.invalid'))).status,403);
 assert.equal(calls.length,0);
 const res=await handle(req(path,'GET',token));assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{notes:[fixture],count:1,limitReached:false,readOnly:true});
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal(calls[0].url,'https://rumbo-entrenador.jose-arial.workers.dev/notes');
 assert.equal(calls[0].opts.method,'GET');assert.equal(calls[0].opts.headers.Authorization,'Bearer '+notesToken);
 assert.equal(calls[0].opts.redirect,'manual');
 assert.equal((await handle(req('/private/integrations/calendar','GET',token))).status,200);
 assert.equal(calls[1].opts.headers.Authorization,'Bearer '+read);
 assert.equal((await handle(req('/private/admin/revoke','POST',admin,{deviceId:identity.deviceId}))).status,200);
 assert.equal((await handle(req(path,'GET',token))).status,401);assert.equal(calls.length,2);
});
""")
(legacy/"integration-notes-scope.test.mjs").write_text("""import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const origin='https://example.test',access='a'.repeat(64),read='b'.repeat(64),ai='c'.repeat(64),notesToken='d'.repeat(64);
const fixture={id:'12345678-1234-4321-1234-123456789abc',text:'synthetic only',mood:null,createdAt:'2026-01-01T10:00:00Z',updatedAt:'2026-01-01T10:00:00Z'};
let writes=0,reads=0;
const env={ALLOWED_ORIGIN:origin,RUMBO_ACCESS_TOKEN:access,RUMBO_INTEGRATION_READ_TOKEN:read,RUMBO_INTEGRATION_AI_TOKEN:ai,RUMBO_INTEGRATION_NOTES_TOKEN:notesToken,FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:'synthetic-never-used',OPENAI_RUMBO_CHAT_ENABLED:'false',NOTES_KV:{async list(){reads++;return {keys:[{name:'private-notes/v1/owner/'+fixture.id}],list_complete:true};},async get(){return fixture;},async put(){writes++;},async delete(){writes++;}}};
const req=(path,token,method='GET',data)=>worker.fetch(new Request('https://example.test'+path,{method,headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),env);
test('notes credential is isolated, list only, does not alter any data',async()=>{
 const res=await req('/notes',notesToken);assert.equal(res.status,200);assert.deepEqual(await res.json(),{notes:[fixture]});
 for(const token of [read,ai])assert.equal((await req('/notes',token)).status,401);
 for(const path of ['/notes?x=1','/notes/'+fixture.id,'/history','/training','/calendar/events','/anytype/tasks','/favorites','/modules','/evolution'])assert.equal((await req(path,notesToken)).status,401);
 for(const method of ['POST','PUT','DELETE'])assert.equal((await req('/notes',notesToken,method,method==='DELETE'?undefined:{text:'fixture'})).status,401);
 assert.equal((await req('/rumbo-assistant',notesToken,'POST',{})).status,401);
 assert.equal((await req('/chat',notesToken,'POST',{})).status,401);
 assert.equal(writes,0);assert.equal(reads,1);
});
""")
print("Read-only notes bridge staged. No real records read or written.")
