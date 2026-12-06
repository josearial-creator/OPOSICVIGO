import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planHistory} from './production-history-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64);
const entry={id:'reflection:sample',kind:'reflection',date:'2026-12-06',title:'Fictional',payload:{summary:'Fictional note'}};
const plan=(entries,revisions=[],deviceId=a)=>planHistory({entries,revisions,deviceId,crypto});
test('append-only history receives entries and deduplicates identical roots',async()=>{
 const first=await plan([entry]),second=await plan([entry],[],b);
 assert.equal(first.outgoing.length,1);
 const received=await plan([],[...first.outgoing,...second.outgoing],b);
 assert.deepEqual(received.incoming,[entry]);assert.equal(received.conflicts.length,0);
 assert.equal((await plan([entry],first.outgoing)).outgoing.length,0);
});
test('divergent historical versions are preserved and blocked',async()=>{
 const first=await plan([entry]),second=await plan([{...entry,title:'Different'}],[],b);
 const result=await plan([entry],[...first.outgoing,...second.outgoing]);
 assert.equal(result.conflicts.length,1);assert.deepEqual(result.incoming,[]);assert.deepEqual(result.outgoing,[]);
});
test('oversized history stays in the source rather than truncating',async()=>{
 const result=await plan([{...entry,payload:{summary:'x'.repeat(70000)}}]);
 assert.equal(result.conflicts.length,1);assert.equal(result.outgoing.length,0);
});
