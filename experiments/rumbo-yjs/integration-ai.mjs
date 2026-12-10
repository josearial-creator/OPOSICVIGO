// Explicit, one-shot AI requests through the modern authenticated device session.
const routes=new Map([
 ['/private/ai/assistant','/rumbo-assistant'],
 ['/private/ai/voice','/chat']
]);
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function bounded(body,max){
 if(!body)throw Error('Missing body');
 const reader=body.getReader(),chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Body too large');}chunks.push(value);}
 const raw=new Uint8Array(size);let offset=0;for(const value of chunks){raw.set(value,offset);offset+=value.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
export function createAiGateway({sessions,aiToken,readToken,origin,fetcher,enabled=false}){
 return async function handle(request){
  const u=new URL(request.url),path=routes.get(u.pathname);
  if(!path)return reply(404,{error:'Not found'});
  if(!enabled||typeof aiToken!=='string'||!/^[a-f0-9]{64}$/.test(aiToken)||aiToken===readToken||typeof fetcher!=='function')return reply(503,{error:'AI gateway unavailable'});
  if(request.headers.get('Origin')!==origin)return reply(403,{error:'Origin not allowed'});
  if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
  if(u.search)return reply(400,{error:'Query not allowed'});
  const header=request.headers.get('Authorization')||'';
  if(!/^Bearer [a-f0-9]{64}$/.test(header))return reply(401,{error:'Unauthorized'});
  try{await sessions.authorize(header.slice(7));}catch{return reply(401,{error:'Unauthorized'});}
  if(request.headers.get('Content-Type')!=='application/json')return reply(415,{error:'JSON required'});
  let data;
  try{data=await bounded(request.body,18500);}catch(e){return reply(e.message==='Body too large'?413:400,{error:'Invalid request'});}
  if(data?.consent!==true||!data.payload||typeof data.payload!=='object'||Array.isArray(data.payload)||Object.keys(data).some(k=>!['consent','payload'].includes(k)))return reply(400,{error:'Explicit consent required'});
  try{
   const res=await fetcher('https://rumbo-entrenador.jose-arial.workers.dev'+path,{method:'POST',headers:{Authorization:'Bearer '+aiToken,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data.payload),redirect:'manual',signal:AbortSignal.timeout(30000)});
   if(!res.ok)return reply([400,413,415,429,503].includes(res.status)?res.status:502,{error:'Servicio de IA no disponible; no se reintentara automaticamente.'});
   const value=await bounded(res.body,64000);
   if(!value||typeof value!=='object'||Array.isArray(value))return reply(502,{error:'Invalid AI response'});
   return reply(200,value);
  }catch{return reply(502,{error:'Servicio de IA no disponible; no se reintentara automaticamente.'});}
 };
}
