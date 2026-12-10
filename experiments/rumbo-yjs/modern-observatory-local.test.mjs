import test from 'node:test';
import assert from 'node:assert/strict';
import {sealModernObservatory,openModernObservatory} from './modern-observatory-local.mjs';
test('Local container preserves state, rejects other keys and devices, authenticates bytes',async()=>{
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const wrong=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const scope='a'.repeat(32)+':'+ 'b'.repeat(64),state={version:1,entries:[{id:'synthetic',evidence:'Prueba ficticia'}],questionnaires:[],hypotheses:[]};
 const raw=await sealModernObservatory({key,scope,state});
 assert.ok(!raw.includes('Prueba ficticia'));
 assert.deepEqual(await openModernObservatory({key,scope,raw}),state);
 await assert.rejects(openModernObservatory({key:wrong,scope,raw}));
 await assert.rejects(openModernObservatory({key,scope:'c'.repeat(32)+':'+ 'b'.repeat(64),raw}));
 const row=JSON.parse(raw);row.cipher=(row.cipher[0]==='A'?'B':'A')+row.cipher.slice(1);
 await assert.rejects(openModernObservatory({key,scope,raw:JSON.stringify(row)}));
});
