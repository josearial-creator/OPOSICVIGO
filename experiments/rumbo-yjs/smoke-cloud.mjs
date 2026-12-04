// Only synthetic records and an independently provisioned token. Never access Rumbo production.
import * as Y from 'yjs';
import assert from 'node:assert/strict';
import {createClient} from './client.mjs';
const endpoint=process.env.YJS_LAB_ENDPOINT,origin=process.env.YJS_LAB_ORIGIN,token=process.env.YJS_LAB_TOKEN;
const u=new URL(endpoint),o=new URL(origin);
if(u.protocol!=='https:'||u.pathname!=='/updates'||!/^rumbo-yjs-experiment\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname)||o.protocol!=='https:'||o.origin!==origin||origin==='https://rumbo-moderno-pruebas.pages.dev'||origin.endsWith('.vercel.app')||!token||token.length<32)throw Error('Isolated lab configuration required');
const fetcher=(url,options={})=>fetch(url,{...options,redirect:'error',headers:{...options.headers,Origin:origin},signal:AbortSignal.timeout(20000)});
const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
// This smoke test needs a fresh empty synthetic relay. It never deletes existing content.
const auth={Authorization:'Bearer '+token};
assert.equal((await fetch(endpoint,{headers:{...auth,Origin:'https://rumbo-moderno-pruebas.pages.dev'},redirect:'error'})).status,403);
assert.equal((await fetcher(endpoint)).status,401);
const initial=await fetcher(endpoint,{headers:auth});
assert.equal(initial.status,200);
const first=await initial.json();
assert.equal(first.updates.length,0,'Use a fresh dedicated laboratory, never an existing vault');
const pre=await fetcher(endpoint,{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
assert.equal(pre.status,204);assert.equal(pre.headers.get('Access-Control-Allow-Origin'),origin);
const a=new Y.Doc(),b=new Y.Doc();
try{
 const ca=createClient({doc:a,key,token,endpoint,fetcher}),cb=createClient({doc:b,key,token,endpoint,fetcher});
 a.getMap('synthetic').set('pc','sample-pc');await ca.sync();await cb.sync();
 assert.equal(b.getMap('synthetic').get('pc'),'sample-pc');
 b.getMap('synthetic').set('mobile','sample-mobile');await cb.sync();await ca.sync();
 assert.equal(a.getMap('synthetic').get('mobile'),'sample-mobile');
 assert.equal((await fetcher(endpoint,{method:'DELETE',headers:auth})).status,405);
 console.log('PASS isolated Cloudflare relay: authenticated encrypted bidirectional transfer, forbidden origins and deletion.');
}finally{a.destroy();b.destroy();}
