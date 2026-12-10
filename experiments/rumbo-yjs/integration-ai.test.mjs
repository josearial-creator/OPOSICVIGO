import test from 'node:test';
import assert from 'node:assert/strict';
import {createAiGateway} from './integration-ai.mjs';
const origin='https://rumbo.example.test',token='a'.repeat(64),aiToken='b'.repeat(64),readToken='c'.repeat(64);
const request=(path='/private/ai/assistant',method='POST',auth=token,data={consent:true,payload:{question:'synthetic only'}},from=origin)=>new Request('https://worker.example.test'+path,{method,headers:{Origin:from,Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(data):undefined});
test('AI proxy is explicitly authorized, scoped, one-shot, and consent gated',async()=>{
 const calls=[];const sessions={authorize:async t=>{if(t!==token)throw Error('Unauthorized');}};
 const fetcher=async(url,opts)=>{calls.push({url,opts});return Response.json({answer:'test'});};
 const options={sessions,aiToken,readToken,origin,fetcher};
 assert.equal((await createAiGateway(options)(request())).status,503);
 assert.equal((await createAiGateway({...options,enabled:true,aiToken:readToken})(request())).status,503);
 const handle=createAiGateway({...options,enabled:true});
 for(const [req,status] of [[request(undefined,'GET'),405],[request(undefined,'POST',readToken),401],[request(undefined,'POST',aiToken),401],[request(undefined,'POST',token,{consent:false,payload:{}}),400],[request(undefined,'POST',token,{consent:true,payload:{}},'https://other.invalid'),403],[request('/private/ai/notes'),404],[request('/private/ai/assistant?x=1'),400],[request(undefined,'POST',token,{consent:true,payload:{text:'x'.repeat(19000)}}),413]])assert.equal((await handle(req)).status,status);
 assert.equal(calls.length,0);
 assert.equal((await handle(request())).status,200);
 assert.equal((await handle(request('/private/ai/voice'))).status,200);
 assert.equal(calls.length,2);
 for(const c of calls){assert.equal(c.opts.redirect,'manual');assert.equal(c.opts.headers.Authorization,'Bearer '+aiToken);assert.equal(c.opts.method,'POST');assert.deepEqual(JSON.parse(c.opts.body),{question:'synthetic only'});}
 assert.deepEqual(calls.map(c=>c.url),['https://rumbo-entrenador.jose-arial.workers.dev/rumbo-assistant','https://rumbo-entrenador.jose-arial.workers.dev/chat']);
 let count=0;const limit=createAiGateway({...options,enabled:true,fetcher:async()=>{count++;return Response.json({error:aiToken},{status:429});}});
 const limited=await limit(request());assert.equal(limited.status,429);assert.equal(count,1);assert.ok(!(await limited.text()).includes(aiToken));
});
