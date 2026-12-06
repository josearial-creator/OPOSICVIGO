import {createPrivateHttp} from './private-http.mjs';
import {createPrivateGuard} from './private-guard.mjs';
const unavailable=()=>Response.json({error:'Disabled or unavailable'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function productionLimits(env){
 const rows=env.PRIVATE_MAX_ROWS,bytes=env.PRIVATE_MAX_BYTES;
 if(typeof rows!=='string'||typeof bytes!=='string'||!/^\d+$/.test(rows)||!/^\d+$/.test(bytes))return null;
 const maxRows=Number(rows),maxBytes=Number(bytes);
 if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>10000||!Number.isSafeInteger(maxBytes)||maxBytes<65536||maxBytes>32*1024*1024)return null;
 return {maxRows,maxBytes};
}
export function configured(env){
 const synthetic=env.PRIVATE_ENABLED==='synthetic-only'&&env.PRIVATE_ORIGIN==='https://rumbo-sync-lab.pages.dev';
 const production=env.PRIVATE_ENABLED==='production'&&env.PRIVATE_ORIGIN==='https://rumbo-moderno-pruebas.pages.dev'&&env.PRIVATE_RELEASE_APPROVED==='true'&&productionLimits(env)!==null&&env.PRIVATE_VAULT_ID!=='2f00d20f3309469b805214137f9fead8';
 return (synthetic||production)&&typeof env.PRIVATE_VAULT_ID==='string'&&/^[a-f0-9]{32}$/.test(env.PRIVATE_VAULT_ID)&&typeof env.PRIVATE_ADMIN_SECRET==='string'&&/^[a-f0-9]{64}$/.test(env.PRIVATE_ADMIN_SECRET);
}
export async function privateGateway(request,env){
 if(!configured(env)||!env.PRIVATE_RELAY)return unavailable();
 if(request.headers.get('Origin')!==env.PRIVATE_ORIGIN)return new Response('Origin not allowed',{status:403,headers:{'Cache-Control':'no-store'}});
 try{return await env.PRIVATE_RELAY.get(env.PRIVATE_RELAY.idFromName((env.PRIVATE_ENABLED==='production'?'private-production-v1:':'private-synthetic-v1:')+env.PRIVATE_VAULT_ID)).fetch(request);}
 catch{return unavailable();}
}
export function privateObjectHandler(storage,env){
 if(!configured(env))return async()=>unavailable();
 const handler=createPrivateHttp({storage,vaultId:env.PRIVATE_VAULT_ID,adminSecret:env.PRIVATE_ADMIN_SECRET,enabled:true,limits:env.PRIVATE_ENABLED==='production'?productionLimits(env):undefined});
 return createPrivateGuard({storage,handler,allowedOrigin:env.PRIVATE_ORIGIN,enabled:true,production:env.PRIVATE_ENABLED==='production'});
}
