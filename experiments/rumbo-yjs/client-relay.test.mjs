import * as Y from 'yjs';
import {DatabaseSync} from 'node:sqlite';
import {initialize,handle,authorized} from './relay-core.mjs';
import {createClient} from './client.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const endpoint='https://example.invalid/updates',token='synthetic-only-token-not-a-production-secret';
async function fixture(){
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...params){const statement=db.prepare(q);if(/^SELECT/i.test(q)){const rows=statement.all(...params);return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0];}};}statement.run(...params);return {};}};
 initialize(sql);
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const fetcher=async(url,options)=>{const req=new Request(url,options);return await authorized(req,token)?handle(req,sql):new Response(null,{status:401});};
 const docs=[];
 function device(overrides={}){const doc=new Y.Doc();docs.push(doc);return {doc,client:createClient({doc,key,token,endpoint,fetcher,...overrides})};}
 return {db,device,key,fetcher,close(){for(const doc of docs)doc.destroy();db.close();}};
}
test('real client and SQLite relay converge in both directions',async()=>{
 const f=await fixture();try{
  const a=f.device(),b=f.device();
  a.doc.getMap('tasks').set('a','PC ficticio');await a.client.sync();await b.client.sync();
  assert.equal(b.doc.getMap('tasks').get('a'),'PC ficticio');
  b.doc.getMap('tasks').set('b','Móvil ficticio');await b.client.sync();await a.client.sync();
  assert.deepEqual(a.doc.getMap('tasks').toJSON(),b.doc.getMap('tasks').toJSON());
  const c=f.device();await c.client.sync();assert.deepEqual(c.doc.getMap('tasks').toJSON(),a.doc.getMap('tasks').toJSON());
  const stored=f.db.prepare('SELECT envelope FROM updates').all();assert.equal(stored.some(r=>Buffer.from(r.envelope,'base64').includes(Buffer.from('ficticio'))),false);
 }finally{f.close();}
});
test('lost acknowledgement retries identical encrypted envelope',async()=>{
 const f=await fixture();try{
  let dropped=false;const a=f.device({fetcher:async(url,options)=>{const r=await f.fetcher(url,options);if(options.method==='POST'&&!dropped){dropped=true;throw Error('Simulated connection loss');}return r;}});
  a.doc.getMap('tasks').set('a','Offline');await assert.rejects(a.client.sync(),/Simulated/);await a.client.sync();
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM updates').get().n,1);
  const b=f.device();await b.client.sync();assert.equal(b.doc.getMap('tasks').get('a'),'Offline');
 }finally{f.close();}
});
test('invalid acknowledgement cannot mark update as sent',async()=>{
 const f=await fixture();try{
  const a=f.device({fetcher:async(url,options)=>options.method==='POST'?Response.json({id:'invalid',seq:1}):f.fetcher(url,options)});
  a.doc.getMap('tasks').set('a','Ficticia');await assert.rejects(a.client.sync(),/Invalid acknowledgement/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM updates').get().n,0);
 }finally{f.close();}
});

test('large history survives fragment transport and interrupted acknowledgement',async()=>{
 const f=await fixture();try{
 let posts=0;const a=f.device({fetcher:async(url,options)=>{const r=await f.fetcher(url,options);if(options.method==='POST'&&++posts===2)throw Error('Interrupted second fragment');return r;}});
 const b=f.device();
 for(let i=0;i<100;i++)a.doc.getMap('history').set('synthetic-'+i,'x'.repeat(8000)+i);
 assert.ok(Y.encodeStateAsUpdate(a.doc).length>750000);
 await assert.rejects(a.client.sync(),/Interrupted/);
 await b.client.sync();assert.equal(b.doc.getMap('history').size,0);
 await a.client.sync();await b.client.sync();
 assert.deepEqual(b.doc.getMap('history').toJSON(),a.doc.getMap('history').toJSON());
 const c=f.device();await c.client.sync();assert.deepEqual(c.doc.getMap('history').toJSON(),a.doc.getMap('history').toJSON());
 const rows=f.db.prepare('SELECT envelope FROM updates').all();assert.ok(rows.every(r=>Buffer.from(r.envelope,'base64').length<=262144));
 }finally{f.close();}
});
