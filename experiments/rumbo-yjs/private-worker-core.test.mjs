import test from 'node:test';
import assert from 'node:assert/strict';
import {privateGateway,privateObjectHandler,productionLimits} from './private-worker-core.mjs';
const origin='https://rumbo-sync-lab.pages.dev',vault='ab'.repeat(16);
const req=(o=origin)=>new Request('https://worker.example.invalid/private/updates',{headers:{Origin:o}});
test('gateway fails closed and routes only configured isolated vault',async()=>{
 let calls=0;
 const env={PRIVATE_ENABLED:'synthetic-only',PRIVATE_VAULT_ID:vault,PRIVATE_ADMIN_SECRET:'cd'.repeat(32),PRIVATE_ORIGIN:origin,PRIVATE_RELAY:{idFromName(name){assert.equal(name,'private-synthetic-v1:'+vault);return name;},get(){return {async fetch(){calls++;return Response.json({ok:true});}};}}};
 for(const changes of [{PRIVATE_ENABLED:'disabled'},{PRIVATE_ADMIN_SECRET:undefined},{PRIVATE_VAULT_ID:'invalid'},{PRIVATE_ORIGIN:'https://rumbo-moderno-pruebas.pages.dev'}])assert.equal((await privateGateway(req(),{...env,...changes})).status,503);
 assert.equal((await privateGateway(req('https://other.invalid'),env)).status,403);
 assert.equal(calls,0);assert.equal((await privateGateway(req(),env)).status,200);assert.equal(calls,1);
 assert.equal((await privateObjectHandler({},{})(req())).status,503);
});

test('production routes only approved separate vault and exact configured origin',async()=>{
 const productionOrigin='https://rumbo-moderno-pruebas.pages.dev';
 let calls=0;
 const env={PRIVATE_ENABLED:'production',PRIVATE_RELEASE_APPROVED:'true',PRIVATE_MAX_ROWS:'10000',PRIVATE_MAX_BYTES:'33554432',PRIVATE_VAULT_ID:'ef'.repeat(16),PRIVATE_ADMIN_SECRET:'cd'.repeat(32),PRIVATE_ORIGIN:productionOrigin,PRIVATE_RELAY:{idFromName(name){assert.equal(name,'private-production-v1:'+env.PRIVATE_VAULT_ID);return name;},get(){return {async fetch(){calls++;return Response.json({ok:true});}};}}};
 for(const changes of [{PRIVATE_MAX_ROWS:undefined},{PRIVATE_MAX_BYTES:'33554433'},{PRIVATE_RELEASE_APPROVED:undefined},{PRIVATE_RELEASE_APPROVED:'false'},{PRIVATE_VAULT_ID:'2f00d20f3309469b805214137f9fead8'},{PRIVATE_ORIGIN:origin},{PRIVATE_ORIGIN:'https://mi-rumbo-omega.vercel.app'}])assert.equal((await privateGateway(req(productionOrigin),{...env,...changes})).status,503);
 assert.equal((await privateGateway(req(origin),env)).status,403);
 assert.equal(calls,0);
 assert.equal((await privateGateway(req(productionOrigin),env)).status,200);
 assert.equal(calls,1);
});

test('production capacity requires explicit bounded integer limits',()=>{
 assert.deepEqual(productionLimits({PRIVATE_MAX_ROWS:'10000',PRIVATE_MAX_BYTES:'33554432'}),{maxRows:10000,maxBytes:33554432});
 for(const rows of ['0','10001','1e3','1.5',undefined])assert.equal(productionLimits({PRIVATE_MAX_ROWS:rows,PRIVATE_MAX_BYTES:'33554432'}),null);
 for(const bytes of ['65535','33554433','NaN',undefined])assert.equal(productionLimits({PRIVATE_MAX_ROWS:'10000',PRIVATE_MAX_BYTES:bytes}),null);
});
