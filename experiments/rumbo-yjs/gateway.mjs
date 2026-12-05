import {authorized} from './relay-core.mjs';
// Separate synthetic environment; production secrets and bindings are never used.
export async function gateway(request,env){
 const reply=(status,message)=>new Response(message,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.EXPERIMENTAL_ENABLED!=='synthetic-only'||!env.EXPERIMENTAL_RELAY)return reply(503,'Experimental relay disabled');
 const origin=request.headers.get('Origin');
 const allowed=String(env.EXPERIMENTAL_ORIGIN||'');
 let parsed;try{parsed=new URL(allowed);}catch{return reply(503,'Origin not configured');}
 if(parsed.protocol!=='https:'||parsed.origin!==allowed||allowed==='https://rumbo-moderno-pruebas.pages.dev'||allowed.endsWith('.vercel.app')||origin!==allowed)return reply(403,'Origin not allowed');
 const url=new URL(request.url);
 if(url.pathname!=='/updates')return reply(404,'Not found');
 const cors={'Access-Control-Allow-Origin':allowed,'Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const withCors=response=>{const h=new Headers(response.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(response.body,{status:response.status,headers:h});};
 if(request.method==='OPTIONS'){
  const method=request.headers.get('Access-Control-Request-Method');
  const headers=(request.headers.get('Access-Control-Request-Headers')||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
  if(!['GET','POST'].includes(method)||headers.some(x=>!['authorization','content-type'].includes(x)))return withCors(reply(403,'Preflight denied'));
  return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'300'}});
 }
 if(!['GET','POST'].includes(request.method))return withCors(reply(405,'Method not allowed'));
 if(!await authorized(request,env.EXPERIMENTAL_RELAY_TOKEN))return withCors(reply(401,'Unauthorized'));
 if(request.method==='POST'&&request.headers.get('Content-Type')!=='application/octet-stream')return withCors(reply(415,'Unsupported media type'));
 try{
  const stub=env.EXPERIMENTAL_RELAY.get(env.EXPERIMENTAL_RELAY.idFromName('synthetic-laboratory-v2'));
  return withCors(await stub.fetch(request));
 }catch{return withCors(reply(503,'Experimental storage unavailable'));}
}
