import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const origin='https://example.test',access='a'.repeat(64),read='b'.repeat(64),ai='c'.repeat(64);
const env={ALLOWED_ORIGIN:origin,RUMBO_ACCESS_TOKEN:access,RUMBO_INTEGRATION_READ_TOKEN:read,RUMBO_INTEGRATION_AI_TOKEN:ai,FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:'synthetic-never-used',OPENAI_RUMBO_CHAT_ENABLED:'false'};
const req=(path,token,method='POST',data={})=>worker.fetch(new Request('https://example.test'+path,{method,headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(data):undefined}),env);
test('AI capability cannot access archives; read credential cannot use AI; provider flags preserved',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('Network calls forbidden in this test');};
 try{
 assert.equal((await req('/rumbo-assistant',ai)).status,503);
 assert.equal((await req('/rumbo-assistant',read)).status,401);
 assert.equal((await req('/chat',ai)).status,400);
 assert.equal((await req('/chat',read)).status,401);
 for(const path of ['/notes','/history','/training','/favorites','/modules','/evolution','/calendar/events','/anytype/tasks'])assert.equal((await req(path,ai,'GET')).status,401);
 assert.equal((await req('/anytype/tasks',ai)).status,503);
 env.FREE_TIER_CONFIRMED='false';
 assert.equal((await req('/chat',ai)).status,503);
 }finally{globalThis.fetch=original;}
});
