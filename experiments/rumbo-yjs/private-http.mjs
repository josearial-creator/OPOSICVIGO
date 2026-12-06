import {createPrivateRelay} from './private-relay.mjs';
import {createDurableRegistry} from './durable-device-registry.mjs';
import {createSessionService} from './session-service.mjs';
import {authorized} from './relay-core.mjs';
// Private synthetic HTTP adapter. Intentionally not mounted on the existing Worker.
// Single configured vault, admin credential separate from device session credentials.
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function body(req,limit){
 const reader=req.body?.getReader();if(!reader)throw Error('Missing body');
 const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Body too large');}chunks.push(value);}
 const result=new Uint8Array(size);let offset=0;for(const c of chunks){result.set(c,offset);offset+=c.length;}return result;
}
const signature=s=>{if(typeof s!=='string'||!/^[a-f0-9]{128}$/.test(s))throw Error('Invalid signature');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16));};
const encode=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export function createPrivateHttp({storage,vaultId,adminSecret,enabled=false,crypto=globalThis.crypto,clock=()=>Date.now(),limits}){
 const options={storage,vaultId,crypto,clock};
 const registry=createDurableRegistry(options),sessions=createSessionService(options),relay=createPrivateRelay({...options,limits});
 return async function handle(request){
  if(!enabled||typeof adminSecret!=='string'||adminSecret.length<32)return reply(503,{error:'Disabled'});
  const url=new URL(request.url),path=url.pathname,method=request.method;
  const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
  const admin=path.startsWith('/private/admin/');
  if(admin&&!await authorized(request,adminSecret))return reply(401,{error:'Unauthorized'});
  const json=async()=>{if(request.headers.get('Content-Type')!=='application/json')throw Error('Invalid content type');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await body(request,8192)));};
  try{
   if(path==='/private/admin/enrollment-challenge'&&method==='POST')return reply(200,await registry.issueEnrollment((await json()).deviceId));
   if(path==='/private/admin/enroll'&&method==='POST'){
    const p=await json();await registry.enroll({challenge:p.challenge,publicJwk:p.publicJwk,signature:signature(p.signature),requireIssued:true});return reply(201,{ok:true});
   }
   if(path==='/private/admin/devices'&&method==='GET')return reply(200,{devices:await registry.list()});
   if(path==='/private/admin/revoke'&&method==='POST'){await registry.revoke((await json()).deviceId);return reply(200,{ok:true});}
   if(path==='/private/challenge'&&method==='POST')return reply(200,await registry.issue((await json()).deviceId));
   if(path==='/private/login'&&method==='POST'){const p=await json();return reply(200,await sessions.login({challenge:p.challenge,signature:signature(p.signature)}));}
   if(path==='/private/renew'&&method==='POST')return reply(200,await sessions.renew(token));
   if(path==='/private/logout'&&method==='POST'){await sessions.logout(token);return reply(200,{ok:true});}
   if(path==='/private/updates'&&method==='POST'){
    if(request.headers.get('Content-Type')!=='application/octet-stream')return reply(415,{error:'Unsupported media type'});
    return reply(200,await relay.append(token,await body(request,65536)));
   }
   if(path==='/private/updates'&&method==='GET'){
    const page=await relay.pull(token,Number(url.searchParams.get('after')??'0'));
    return reply(200,{...page,updates:page.updates.map(({id,seq,bytes})=>({id,seq,envelope:encode(bytes)}))});
   }
   return reply(404,{error:'Not found'});
  }catch(e){
   // Avoid exposing internal errors, credentials or registry membership details.
   const m=String(e?.message||'');
   if(/Unauthorized|not authorized|Invalid session|Invalid challenge|Expired challenge|Invalid device proof/.test(m))return reply(401,{error:'Unauthorized'});
   if(m==='Body too large')return reply(413,{error:'Too large'});
   if(m==='Experimental quota reached')return reply(507,{error:'Quota reached'});
   if(e instanceof SyntaxError||/Invalid |Missing body|Unexpected vault|Enrollment unavailable/.test(m))return reply(400,{error:'Invalid request'});
   return reply(503,{error:'Operation unavailable'});
  }
 };
}
