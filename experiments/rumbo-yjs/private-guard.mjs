// Synthetic-only gateway guard. Host must supply trusted platform identity;
// never derive rate-limit identity from arbitrary client headers.
const reply=(status,error,extra={})=>Response.json({error},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
const routes=new Map([
 ['/private/admin/enrollment-challenge',['POST']],['/private/admin/enroll',['POST']],['/private/admin/devices',['GET']],['/private/admin/revoke',['POST']],
 ['/private/challenge',['POST']],['/private/login',['POST']],['/private/renew',['POST']],['/private/logout',['POST']],['/private/updates',['GET','POST']]
]);
export function createPrivateGuard({storage,handler,allowedOrigin,enabled=false,production=false,clock=()=>Date.now(),windowMs=60000,maxRequests=120,maxAuthRequests=20}){
 let origin;try{origin=new URL(allowedOrigin);}catch{}
 const configured=origin?.protocol==='https:'&&origin.origin===allowedOrigin&&(production?allowedOrigin==='https://rumbo-moderno-pruebas.pages.dev':allowedOrigin!=='https://rumbo-moderno-pruebas.pages.dev'&&!allowedOrigin.endsWith('.vercel.app'));
 if(!Number.isSafeInteger(windowMs)||windowMs<1000||windowMs>300000||!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>1000||!Number.isSafeInteger(maxAuthRequests)||maxAuthRequests<1||maxAuthRequests>maxRequests)throw Error('Invalid rate policy');
 const cors={'Access-Control-Allow-Origin':allowedOrigin,'Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const withCors=res=>{const h=new Headers(res.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(res.body,{status:res.status,headers:h});};
 return async function guard(request){
  if(!enabled||!configured)return reply(503,'Disabled');
  if(request.headers.get('Origin')!==allowedOrigin)return reply(403,'Origin not allowed');
  const path=new URL(request.url).pathname,methods=routes.get(path);
  if(!methods)return withCors(reply(404,'Not found'));
  if(request.method==='OPTIONS'){
   const method=request.headers.get('Access-Control-Request-Method');
   const headers=(request.headers.get('Access-Control-Request-Headers')??'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
   if(!methods.includes(method)||headers.some(x=>!['authorization','content-type'].includes(x)))return withCors(reply(403,'Preflight denied'));
   return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':methods.join(', '),'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'300'}});
  }
  if(!methods.includes(request.method))return withCors(reply(405,'Method not allowed'));
  // Bounded global counters for a single synthetic vault; no unbounded per-IP state.
  // Deliberately conservative; public exposure requires edge limits too.
  try{
   const allowed=await storage.transaction(async tx=>{
    const now=clock(),bucket=Math.floor(now/windowMs);
    const previous=await tx.get('experimental-private-rate:v1');
    const state=previous?.bucket===bucket?previous:{bucket,total:0,auth:0};
    const sensitive=path!=='/private/updates';
    if(state.total>=maxRequests||(sensitive&&state.auth>=maxAuthRequests))return false;
    state.total++;if(sensitive)state.auth++;
    await tx.put('experimental-private-rate:v1',state);return true;
   });
   if(!allowed)return withCors(reply(429,'Too many requests',{'Retry-After':String(Math.ceil(windowMs/1000))}));
   return withCors(await handler(request));
  }catch{return withCors(reply(503,'Operation unavailable'));}
 };
}
