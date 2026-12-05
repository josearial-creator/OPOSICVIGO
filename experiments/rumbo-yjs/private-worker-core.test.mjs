import test from 'node:test';
import assert from 'node:assert/strict';
import {privateGateway,privateObjectHandler} from './private-worker-core.mjs';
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
