import {DatabaseSync} from 'node:sqlite';
import {initialize,handle,authorized} from './relay-core.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const url='https://example.invalid/updates',token='synthetic-only-token-not-a-production-secret';
function storage(){const db=new DatabaseSync(':memory:');const sql={exec(q,...params){const statement=db.prepare(q);if(/^SELECT/i.test(q)){const rows=statement.all(...params);return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0];}};}statement.run(...params);return {};}};initialize(sql);return {db,sql};}
const put=(sql,body)=>handle(new Request(url,{method:'POST',body}),sql);
test('authorization fails closed',async()=>{
 assert.equal(await authorized(new Request(url),token),false);
 assert.equal(await authorized(new Request(url,{headers:{Authorization:'Bearer '+token}}),undefined),false);
 assert.equal(await authorized(new Request(url,{headers:{Authorization:'Bearer wrong'}}),token),false);
 assert.equal(await authorized(new Request(url,{headers:{Authorization:'Bearer '+token}}),token),true);
});
test('SQLite deduplication and ordered pagination',async()=>{
 const {db,sql}=storage();
 try{
  const a=new Uint8Array(32).fill(1),first=await (await put(sql,a)).json(),second=await (await put(sql,a)).json();assert.deepEqual(first,second);
  for(let i=2;i<=53;i++)await put(sql,new Uint8Array(32).fill(i));
  const page=await (await handle(new Request(url),sql)).json();assert.equal(page.updates.length,50);assert.equal(page.more,true);
  const last=await (await handle(new Request(url+'?after='+page.cursor),sql)).json();assert.equal(last.updates.length,3);assert.equal(last.more,false);assert.equal(new Set([...page.updates,...last.updates].map(x=>x.id)).size,53);
  assert.equal(Buffer.from(page.updates[0].envelope,'base64').equals(Buffer.from(a)),true);
 }finally{db.close();}
});
test('invalid input rejected without saving',async()=>{
 const {db,sql}=storage();
 try{
  assert.equal((await put(sql,new Uint8Array(27))).status,400);
  assert.equal((await put(sql,new Uint8Array(262145))).status,413);
  assert.equal((await handle(new Request(url+'?after=-1'),sql)).status,400);
  assert.equal((await handle(new Request(url,{method:'DELETE'}),sql)).status,405);
  assert.equal((await (await handle(new Request(url),sql)).json()).updates.length,0);
 }finally{db.close();}
});
