import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {createDeviceIdentity,createDeviceChallenge} from './device-identity.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {openProductionSession} from './production-session.mjs';
import {envelopeId} from './revision-envelope.mjs';

const vaultId='ab'.repeat(16),baseUrl='https://rumbo-private-sync.jose-arial.workers.dev';
test('production composition preserves offline queue and transfers revision to second authorized device',async()=>{
 const a=await createDeviceIdentity(crypto),b=await createDeviceIdentity(crypto);
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const rows=[],factoryA=new IDBFactory(),factoryB=new IDBFactory();
 let networkCalls=0,online=false;
 for(const [db,identity] of [[factoryA,a],[factoryB,b]])await createBrowserKeyStore(db,vaultId,identity.deviceId,'production').save({key,fingerprint:'12'.repeat(8),confirmed:true});
 const fetcher=async(url,init)=>{
  networkCalls++;assert.equal(new URL(url).origin,baseUrl);
  const u=new URL(url),p=u.pathname;
  if(p.endsWith('/challenge'))return Response.json(createDeviceChallenge({vaultId,deviceId:JSON.parse(init.body).deviceId,crypto}));
  if(p.endsWith('/login'))return Response.json({token:'ef'.repeat(32),expiresAt:Date.now()+3600000});
  assert.equal(init.headers.Authorization,'Bearer '+'ef'.repeat(32));
  if(p.endsWith('/logout'))return Response.json({ok:true});
  if(p.endsWith('/updates')&&init.method==='POST'){
   const id=await envelopeId(init.body,crypto);
   let row=rows.find(x=>x.id===id);
   if(!row){row={id,seq:rows.length+1,envelope:Buffer.from(init.body).toString('base64')};rows.push(row);}
   return Response.json({id,seq:row.seq});
  }
  if(p.endsWith('/updates')){
   const after=Number(u.searchParams.get('after')),updates=rows.slice(after,after+20);
   return Response.json({updates,cursor:after+updates.length,more:after+updates.length<rows.length});
  }
  throw Error('Unexpected request');
 };
 const opts={vaultId,baseUrl,fetcher,crypto,online:()=>online};
 let first=await openProductionSession({...opts,indexedDB:factoryA,identity:a});
 const revision={recordId:'task-1',revisionId:'a',deviceId:a.deviceId,parents:[],value:{text:'sample'},at:'2026-12-04T17:00:00Z'};
 const queued=await first.queue(revision);
 assert.equal(await first.queue(revision),queued);
 await assert.rejects(first.queue({...revision,value:{text:'collision'}}),/collision/);
 assert.equal((await first.tick()).state,'offline');assert.equal(networkCalls,0);
 await first.close();assert.equal(networkCalls,0);
 assert.throws(()=>first.tick(),/closed/);
 first=await openProductionSession({...opts,indexedDB:factoryA,identity:a});
 assert.equal(await first.queue(revision),queued);
 const second=await openProductionSession({...opts,indexedDB:factoryB,identity:b});
 try{
  online=true;assert.equal((await first.tick()).state,'synced');
  assert.equal((await second.tick()).state,'synced');
  assert.deepEqual((await second.read()).revisions[0].value,revision.value);
  assert.equal(rows.length,1);
  await first.queue(revision);
  await first.tick();assert.equal(rows.length,1);
  assert.ok(!JSON.stringify(rows).includes('sample'));
  await assert.rejects(first.queue({...revision,deviceId:b.deviceId}),/Unexpected revision device/);
  await assert.rejects(first.queue({...revision,value:{text:'x'.repeat(66000)}}),/relay limit/);
 }finally{await first.close();await second.close();}
});
test('session refuses unconfirmed key without network activity',async()=>{
 const identity=await createDeviceIdentity(crypto),indexedDB=new IDBFactory();
 await assert.rejects(openProductionSession({indexedDB,identity,vaultId,baseUrl,crypto,fetcher:()=>{throw Error('Network forbidden');}}),/Confirmed production recovery key/);
});

test('production backpressure preserves 128 offline entries and drains larger migration in bounded batches',async()=>{
 const identity=await createDeviceIdentity(crypto),indexedDB=new IDBFactory(),key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key,fingerprint:'12'.repeat(8),confirmed:true});
 let online=false,calls=0;const rows=[];
 const fetcher=async(url,init)=>{
  calls++;const u=new URL(url),p=u.pathname;
  if(p.endsWith('/challenge'))return Response.json(createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto}));
  if(p.endsWith('/login'))return Response.json({token:'ef'.repeat(32),expiresAt:Date.now()+3600000});
  if(p.endsWith('/logout'))return Response.json({ok:true});
  if(p.endsWith('/updates')&&init.method==='POST'){
   const id=await envelopeId(init.body,crypto);let row=rows.find(x=>x.id===id);
   if(!row){row={id,seq:rows.length+1,envelope:Buffer.from(init.body).toString('base64')};rows.push(row);}
   return Response.json({id,seq:row.seq});
  }
  if(p.endsWith('/updates')){
   const after=Number(u.searchParams.get('after')),updates=rows.slice(after,after+20);
   return Response.json({updates,cursor:after+updates.length,more:after+updates.length<rows.length});
  }
  throw Error('Unexpected request');
 };
 const opts={vaultId,baseUrl,fetcher,crypto,online:()=>online,indexedDB,identity};
 const revision=i=>({recordId:'migration-'+i,revisionId:'revision-'+i,deviceId:identity.deviceId,parents:[],value:{text:'fictional-'+i},at:'2026-12-06T08:00:00Z'});
 let session=await openProductionSession(opts);
 try{
  for(let i=0;i<128;i++)await session.queue(revision(i));
  await assert.rejects(session.queue(revision(128)),/Outbox full/);
  assert.equal((await session.readWithQueued()).revisions.length,128);assert.equal(calls,0);
  await session.close();session=await openProductionSession(opts);
  assert.equal((await session.readWithQueued()).revisions.length,128);
  online=true;
  for(let i=128;i<155;i++)await session.queue(revision(i));
  for(let i=0;i<10;i++){const result=await session.tick();if(result.state==='synced')break;assert.equal(result.state,'pending');}
  const final=await session.read();
  assert.equal(rows.length,155);assert.equal(final.revisions.length,155);
  assert.equal(new Set(final.revisions.map(x=>x.recordId)).size,155);
  await session.queue(revision(128));await session.tick();assert.equal(rows.length,155);
 }finally{await session.close();}
});
