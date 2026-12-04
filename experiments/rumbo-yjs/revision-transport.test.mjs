import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openRevisionStore,readRevisionStore} from './revision-store.mjs';
import {sealRevision,envelopeId} from './revision-envelope.mjs';
import {createTransport} from './revision-transport.mjs';
const config={baseUrl:'https://synthetic.example',token:'x'.repeat(32),crypto};
const revision={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic'},at:'2026-12-04T17:00:00Z'};
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
test('retry same encrypted bytes after lost acknowledgement and pull into independent store',async()=>{
 const k=await key(),envelope=await sealRevision(revision,k,crypto),rows=[];let lost=true;
 const transport=createTransport({...config,fetcher:async(url,init)=>{
  assert.equal(init.headers.Authorization,'Bearer '+config.token);
  assert.equal(init.redirect,'error');
  if(init.method==='POST'){
   const id=await envelopeId(init.body,crypto);
   let r=rows.find(x=>x.id===id);
   if(!r){r={seq:rows.length+1,id,envelope:Buffer.from(init.body).toString('base64')};rows.push(r);}
   if(lost){lost=false;throw Error('Connection interrupted');}
   return Response.json({id,seq:r.seq});
  }
  const after=Number(new URL(url).searchParams.get('after'));
  const updates=rows.filter(r=>r.seq>after);
  return Response.json({updates,cursor:updates.at(-1)?.seq??after,more:false});
 }});
 await assert.rejects(transport.send(envelope),/interrupted/);
 assert.equal((await transport.send(envelope)).seq,1);assert.equal(rows.length,1);
 const db=await openRevisionStore(new IDBFactory());
 assert.equal((await transport.pull({db,key:k})).cursor,1);
 assert.equal((await readRevisionStore(db)).revisions.length,1);
 await transport.pull({db,key:k});assert.equal((await readRevisionStore(db)).revisions.length,1);
 db.close();
});
test('rejects invalid acknowledgement and unsafe configuration',async()=>{
 const envelope=await sealRevision(revision,await key(),crypto);
 const t=createTransport({...config,fetcher:async()=>Response.json({id:'wrong',seq:1})});
 await assert.rejects(t.send(envelope),/acknowledgement/);
 assert.throws(()=>createTransport({...config,baseUrl:'http://synthetic.example'}));
 assert.throws(()=>createTransport({...config,baseUrl:'https://rumbo-moderno-pruebas.pages.dev'}));
});
test('HTTP error leaves cursor unchanged',async()=>{
 const db=await openRevisionStore(new IDBFactory());
 const t=createTransport({...config,fetcher:async()=>new Response(null,{status:503})});
 await assert.rejects(t.pull({db,key:await key()}),/503/);
 assert.equal((await readRevisionStore(db)).cursor,0);db.close();
});
