import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateGuard} from './private-guard.mjs';
function storage(){let data=new Map(),tail=Promise.resolve();return {transaction(fn){const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>draft.set(k,structuredClone(v))});data=draft;return result;});tail=run.catch(()=>{});return run;}};}
const origin='https://synthetic-private.example.invalid';
const req=(path='/private/updates',method='GET',headers={})=>new Request('https://relay.example.invalid'+path,{method,headers:{Origin:origin,...headers}});
test('disabled default, exact origin, path-specific CORS and methods',async()=>{
 let calls=0;const options={storage:storage(),allowedOrigin:origin,handler:async()=>{calls++;return Response.json({ok:true});}};
 assert.equal((await createPrivateGuard(options)(req())).status,503);
 const g=createPrivateGuard({...options,enabled:true});
 assert.equal((await g(req('/private/updates','GET',{Origin:'https://other.invalid'}))).status,403);
 assert.equal((await g(req('/updates'))).status,404);
 assert.equal((await g(req('/private/login','GET'))).status,405);
 const pre=await g(req('/private/updates','OPTIONS',{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Authorization, Content-Type'}));
 assert.equal(pre.status,204);assert.equal(pre.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal((await g(req('/private/updates','OPTIONS',{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-unknown'}))).status,403);
 assert.equal(calls,0);assert.equal((await g(req())).status,200);
});
test('transactional limits persist across recreation and reset next window',async()=>{
 let now=0,calls=0;const opts={storage:storage(),allowedOrigin:origin,enabled:true,clock:()=>now,windowMs:1000,maxRequests:3,maxAuthRequests:1,handler:async()=>{calls++;return Response.json({ok:true});}};
 const open=()=>createPrivateGuard(opts);
 assert.equal((await open()(req('/private/login','POST'))).status,200);
 assert.equal((await open()(req('/private/challenge','POST'))).status,429);
 const results=await Promise.all([open()(req()),open()(req()),open()(req())]);
 assert.equal(results.filter(r=>r.status===200).length,2);
 assert.equal(results.filter(r=>r.status===429).length,1);assert.equal(calls,3);
 now=1000;assert.equal((await open()(req('/private/login','POST'))).status,200);
});

test('production guard requires explicit mode and exact Rumbo origin',async()=>{
 const productionOrigin='https://rumbo-moderno-pruebas.pages.dev';
 const options={storage:storage(),allowedOrigin:productionOrigin,enabled:true,handler:async()=>Response.json({ok:true})};
 const request=req('/private/updates','GET',{Origin:productionOrigin});
 assert.equal((await createPrivateGuard(options)(request)).status,503);
 const g=createPrivateGuard({...options,production:true});
 assert.equal((await g(request)).status,200);
 assert.equal((await g(req())).status,403);
 assert.equal((await createPrivateGuard({...options,production:true,allowedOrigin:origin})(req())).status,503);
});
