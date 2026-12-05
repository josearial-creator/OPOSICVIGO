import {createPrivateHttp} from './private-http.mjs';
import {createPrivateGuard} from './private-guard.mjs';
const unavailable=()=>Response.json({error:'Disabled or unavailable'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function configured(env){
 return env.PRIVATE_ENABLED==='synthetic-only'&&typeof env.PRIVATE_VAULT_ID==='string'&&/^[a-f0-9]{32}$/.test(env.PRIVATE_VAULT_ID)&&typeof env.PRIVATE_ADMIN_SECRET==='string'&&/^[a-f0-9]{64}$/.test(env.PRIVATE_ADMIN_SECRET)&&env.PRIVATE_ORIGIN==='https://rumbo-sync-lab.pages.dev';
}
export async function privateGateway(request,env){
 if(!configured(env)||!env.PRIVATE_RELAY)return unavailable();
 if(request.headers.get('Origin')!==env.PRIVATE_ORIGIN)return new Response('Origin not allowed',{status:403,headers:{'Cache-Control':'no-store'}});
 try{return await env.PRIVATE_RELAY.get(env.PRIVATE_RELAY.idFromName('private-synthetic-v1:'+env.PRIVATE_VAULT_ID)).fetch(request);}
 catch{return unavailable();}
}
export function privateObjectHandler(storage,env){
 if(!configured(env))return async()=>unavailable();
 const handler=createPrivateHttp({storage,vaultId:env.PRIVATE_VAULT_ID,adminSecret:env.PRIVATE_ADMIN_SECRET,enabled:true});
 return createPrivateGuard({storage,handler,allowedOrigin:env.PRIVATE_ORIGIN,enabled:true});
}
