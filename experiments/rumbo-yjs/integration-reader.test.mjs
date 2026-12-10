import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntegrationReader} from './integration-reader.mjs';
const origin='https://rumbo-validacion-final.rumbo-moderno-pruebas.pages.dev',token='a'.repeat(64),password='synthetic only';
const make=(path='/private/integrations/calendar',method='GET',auth='Bearer '+token,from=origin)=>new Request('https://example.test'+path,{method,headers:{Origin:from,Authorization:auth}});
test('read-only integration gateway verifies device sessions before contacting fixed upstream',async()=>{
 const calls=[];
 const sessions={authorize:async t=>{if(t!==token)throw Error('Invalid session');}};
 const fetcher=async(url,opts)=>{calls.push({url,opts});return Response.json(url.endsWith('/calendar/events')?{events:[],captured_at:null}:{tareas:[]});};
 const read=createIntegrationReader({sessions,legacyPassword:password,origin,fetcher,enabled:true});
 for(const [req,status] of [[make(undefined,'POST'),405],[make(undefined,'GET',''),401],[make(undefined,'GET','Bearer '+'b'.repeat(64)),401],[make(undefined,'GET','Bearer '+token,'https://other.example'),403],[make('/private/integrations/calendar?url=https://other.example'),400],[make('/private/integrations/notes'),404]])assert.equal((await read(req)).status,status);
 assert.equal(calls.length,0);
 const calendar=await read(make());assert.equal(calendar.status,200);assert.deepEqual(await calendar.json(),{events:[],captured_at:null});assert.equal(calendar.headers.get('cache-control'),'no-store');
 assert.equal((await read(make('/private/integrations/anytype'))).status,200);
 assert.deepEqual(calls.map(x=>x.url),['https://rumbo-entrenador.jose-arial.workers.dev/calendar/events','https://rumbo-entrenador.jose-arial.workers.dev/anytype/tasks']);
 for(const c of calls){assert.equal(c.opts.method,'GET');assert.equal(c.opts.redirect,'error');assert.equal(c.opts.headers.Authorization,'Rumbo '+btoa(password));}
 const disabled=createIntegrationReader({sessions,legacyPassword:password,origin,fetcher});assert.equal((await disabled(make())).status,503);assert.equal(calls.length,2);
});
test('upstream errors never leak credentials or arbitrary response headers',async()=>{
 const sessions={authorize:async()=>{}};
 for(const fetcher of [async()=>{throw Error(password);},async()=>new Response(password,{status:401}),async()=>Response.json({wrong:[]})]){
  const read=createIntegrationReader({sessions,legacyPassword:password,origin,fetcher,enabled:true});
  const result=await read(make());assert.equal(result.status,502);assert.ok(!(await result.text()).includes(password));
 }
});
