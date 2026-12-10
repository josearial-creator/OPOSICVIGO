// Read-only compatibility gateway; not enabled until explicitly wired to the active Worker.
const upstream='https://rumbo-entrenador.jose-arial.workers.dev';
const routes=new Map([
 ['/private/integrations/calendar',['/calendar/events','events']],
 ['/private/integrations/anytype',['/anytype/tasks','tareas']]
]);
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function createIntegrationReader({sessions,legacyPassword,origin,fetcher=globalThis.fetch,enabled=false}){
 return async function read(request){
  const url=new URL(request.url),route=routes.get(url.pathname);
  if(!route)return reply(404,{error:'Not found'});
  if(!enabled||typeof legacyPassword!=='string'||!legacyPassword||legacyPassword.length>4096)return reply(503,{error:'Unavailable'});
  if(request.headers.get('Origin')!==origin)return reply(403,{error:'Origin not allowed'});
  if(request.method!=='GET')return reply(405,{error:'Method not allowed'});
  if(url.search)return reply(400,{error:'Query not allowed'});
  const header=request.headers.get('Authorization')||'';
  if(!/^Bearer [a-f0-9]{64}$/.test(header))return reply(401,{error:'Unauthorized'});
  try{await sessions.authorize(header.slice(7));}catch{return reply(401,{error:'Unauthorized'});}
  try{
   const passwordBytes=new TextEncoder().encode(legacyPassword);
   const auth='Rumbo '+btoa(String.fromCharCode(...passwordBytes));
   const res=await fetcher(upstream+route[0],{method:'GET',headers:{Authorization:auth,Origin:origin,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!res.ok)return reply(502,{error:'Integration unavailable'});
   if(!res.body)return reply(502,{error:'Invalid integration response'});
   const reader=res.body.getReader(),chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4*1024*1024){await reader.cancel();return reply(502,{error:'Integration response too large'});}chunks.push(value);}
   const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
   if(!value||!Array.isArray(value[route[1]]))return reply(502,{error:'Invalid integration response'});
   return reply(200,value);
  }catch{return reply(502,{error:'Integration unavailable'});}
 };
}
