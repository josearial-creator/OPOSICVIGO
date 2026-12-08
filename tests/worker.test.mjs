import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../rumbo-worker/worker.mjs';
const token='test-only-password-not-for-production-0000';
const env={ALLOWED_ORIGIN:'https://example.test',FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:'unit-test-placeholder',RUMBO_ACCESS_TOKEN:token};
const payload={scenario:'Una crítica laboral',skill:'Escucha activa',criteria:['Resume','Pregunta'],response:'¿Puedes darme un ejemplo?',history:[]};
const request=(body=payload,extra={})=>new Request('https://worker.test/chat',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+token,'Content-Type':'application/json',...extra},body:typeof body==='string'?body:JSON.stringify(body)});
const result={evaluable:true,criteria:[3,4],positive:'Pide ejemplos',improve:'Resume primero',alternative:'Entiendo la preocupación; ¿qué ejemplo revisamos?',practice:'Resume y pregunta',reply:'¿Qué dirías si te interrumpe?'};
test('CORS rechaza origen ajeno sin consultar Gemini',async()=>{assert.equal((await worker.fetch(request(payload,{Origin:'https://evil.test'}),env)).status,403);});
test('confirmación de gratuidad y secretos obligatorios',async()=>{assert.equal((await worker.fetch(request(),{...env,FREE_TIER_CONFIRMED:'false'})).status,503);assert.equal((await worker.fetch(request(),{...env,GEMINI_API_KEY:''})).status,503);});
test('autenticación necesaria',async()=>{assert.equal((await worker.fetch(request(payload,{Authorization:'Bearer incorrecto'}),env)).status,401);});
test('preflight permitido sin claves ni consulta externa',async()=>{assert.equal((await worker.fetch(new Request('https://worker.test/chat',{method:'OPTIONS',headers:{Origin:env.ALLOWED_ORIGIN}}),{})).status,403);assert.equal((await worker.fetch(new Request('https://worker.test/chat',{method:'OPTIONS',headers:{Origin:env.ALLOWED_ORIGIN}}),env)).status,204);});
test('rechaza tamaños, JSON inválido e historial excesivo',async()=>{assert.equal((await worker.fetch(request('x'.repeat(18001)),env)).status,413);assert.equal((await worker.fetch(request('{invalid'),env)).status,400);assert.equal((await worker.fetch(request({...payload,history:Array(7).fill({role:'user',text:'x'})}),env)).status,400);});
test('Gemini JSON válido, sin filtración de clave, petición única sin reintentos',async()=>{const original=globalThis.fetch;let calls=0;try{globalThis.fetch=async(url,init)=>{calls++;assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');assert.equal(init.headers['x-goog-api-key'],env.GEMINI_API_KEY);assert.equal(JSON.parse(init.body).generationConfig.responseMimeType,'application/json');return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]});};const res=await worker.fetch(request(),env);assert.equal(res.status,200);const output=await res.json();assert.equal(output.provider,'Gemini');assert.deepEqual(output.criteria,[3,4]);assert.ok(!JSON.stringify(output).includes(env.GEMINI_API_KEY));assert.equal(calls,1);}finally{globalThis.fetch=original;}});
test('cuota, bloqueo y salida inválida nunca producen puntuaciones ficticias',async()=>{const original=globalThis.fetch;try{for(const [upstream,expected] of [[new Response('',{status:429}),429],[new Response('',{status:403}),502],[Response.json({candidates:[]}),502],[Response.json({candidates:[{content:{parts:[{text:JSON.stringify({...result,criteria:[5,4]})}]}}]}),502]]){globalThis.fetch=async()=>upstream;const res=await worker.fetch(request(),env);assert.equal(res.status,expected);assert.equal((await res.json()).criteria,undefined);}}finally{globalThis.fetch=original;}});
test('contraseña UTF-8 larga viaja sin alteraciones en cabecera ASCII',async()=>{const original=globalThis.fetch;const password='contraseña-larga-á-é-í-ó-ú-'.repeat(4);try{globalThis.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]});const header='Rumbo '+Buffer.from(password,'utf8').toString('base64');assert.equal((await worker.fetch(request(payload,{Authorization:header}),{...env,RUMBO_ACCESS_TOKEN:password})).status,200);assert.equal((await worker.fetch(request(payload,{Authorization:'Rumbo !malformado!'}),env)).status,401);}finally{globalThis.fetch=original;}});
test('CORS permite solo la lista explícita de orígenes',async()=>{
 const config={...env,ALLOWED_ORIGIN:'https://example.test,https://oposicvigo.vercel.app'};
 const request=origin=>new Request('https://worker.test/notes',{method:'OPTIONS',headers:{Origin:origin}});
 const r=await worker.fetch(request('https://oposicvigo.vercel.app'),config);assert.equal(r.status,204);
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),'https://oposicvigo.vercel.app');
 assert.equal((await worker.fetch(request('https://oposicvigo.vercel.app.evil.test'),config)).status,403);
});

test('Rumbo validation alias permits preflight but never bypasses private authentication',async()=>{
 const {readFile}=await import('node:fs/promises');
 const toml=await readFile(new URL('../rumbo-worker/wrangler.toml',import.meta.url),'utf8');
 const allowed=toml.match(/^ALLOWED_ORIGIN = "([^"\n]+)"$/m)?.[1];
 assert.ok(allowed);
 const origin='https://rumbo-validacion-final.rumbo-moderno-pruebas.pages.dev';
 const config={ALLOWED_ORIGIN:allowed,RUMBO_ACCESS_TOKEN:token};
 for(const route of ['/notes','/training','/calendar/events','/anytype/tasks']){
  const url='https://worker.test'+route;
  const pre=await worker.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization,content-type'}}),config);
  assert.equal(pre.status,204);assert.equal(pre.headers.get('Access-Control-Allow-Origin'),origin);
  assert.match(pre.headers.get('Access-Control-Allow-Headers'),/Authorization/i);
  const denied=await worker.fetch(new Request(url,{headers:{Origin:origin}}),config);
  assert.equal(denied.status,401);
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'),origin);
  const foreign=await worker.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:origin+'.invalid'}}),config);
  assert.equal(foreign.status,403);assert.equal(foreign.headers.get('Access-Control-Allow-Origin'),null);
 }
});
