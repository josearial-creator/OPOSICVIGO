/* Isolated OIDC proof of connectivity. Does not authorize the real application. */
(()=>{
'use strict';
const ORIGIN='https://rumbo-validacion-final.rumbo-moderno-pruebas.pages.dev';
const CALLBACK=ORIGIN+'/rumbo/auth-callback.html';
const AUTH='https://servidor-casa.taila6b068.ts.net:10001/authentik/application/o/';
const ISSUER=AUTH+'rumbo/';
const CLIENT='U2CqhJ2LPAVMKprRo3WQZR4Yae4pMR4D4IXC4asp';
const STATE_KEY='rumbo-oidc-probe-state-v1';
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
const decode=s=>{if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Formato JWT no válido');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));};
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const status=document.getElementById('status'),button=document.getElementById('login');
const say=t=>status.textContent=t;
async function token(form){
 let res;
 try { res=await fetch(AUTH+'token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}); }
 catch { throw Error('No se pudo completar '+(form.grant_type==='refresh_token'?'la renovación':'el intercambio del código')+' con Authentik. Comprueba la conexión del navegador a Tailscale.'); }
 if(!res.ok)throw Error('Intercambio de tokens: HTTP '+res.status);
 const v=await res.json();
 if(typeof v.access_token!=='string'||!v.access_token||String(v.token_type).toLowerCase()!=='bearer')throw Error('Respuesta de token no válida');
 return v;
}
async function verify(jwt,nonce,expectedSub){
 if(typeof jwt!=='string'||jwt.length>32768)throw Error('Falta el token de identidad');
 const parts=jwt.split('.');if(parts.length!==3)throw Error('Token de identidad no válido');
 const [h,p,s]=parts,header=JSON.parse(dec.decode(decode(h))),claims=JSON.parse(dec.decode(decode(p)));
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error('Algoritmo de firma inesperado');
 let response;
 try { response=await fetch('./auth-probe-jwks.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(15000)}); }
 catch { throw Error('No se pudo obtener la clave pública desde Cloudflare Pages. Comprueba la sesión de Cloudflare Access.'); }
 if(!response.ok)throw Error('Clave pública no disponible');
 const data=await response.json(),jwk=data.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
 if(!jwk)throw Error('Clave de firma no reconocida');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),enc.encode(h+'.'+p)))throw Error('Firma de identidad incorrecta');
 const now=Math.floor(Date.now()/1000),aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(claims.iss!==ISSUER||!aud.includes(CLIENT)||(aud.length>1&&claims.azp!==CLIENT)||(claims.azp!==undefined&&claims.azp!==CLIENT)||!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now+60))||typeof claims.sub!=='string'||!claims.sub)throw Error('Identidad, audiencia o validez incorrecta');
 if(nonce!==undefined&&claims.nonce!==nonce)throw Error('Nonce incorrecto');
 if(expectedSub!==undefined&&claims.sub!==expectedSub)throw Error('La renovación cambió el usuario');
 if(claims.preferred_username!=='akadmin')throw Error('Usuario distinto del autorizado para esta prueba');
 return claims;
}
async function revoke(v){
 if(!v)return;
 for(const [type,value] of [['refresh_token',v.refresh_token],['access_token',v.access_token]]){
  if(typeof value!=='string'||!value)continue;
  try{await fetch(AUTH+'revoke/',{method:'POST',body:new URLSearchParams({client_id:CLIENT,token:value,token_type_hint:type}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});}catch{}
 }
}
async function start(){
 if(location.origin!==ORIGIN||location.pathname!=='/rumbo/auth-callback.html')throw Error('Abre la dirección estable de Rumbo');
 const verifier=random(),state=random(),nonce=random();
 const challenge=b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
 sessionStorage.setItem(STATE_KEY,JSON.stringify({verifier,state,nonce,at:Date.now()}));
 const url=new URL(AUTH+'authorize/');
 url.search=new URLSearchParams({client_id:CLIENT,redirect_uri:CALLBACK,response_type:'code',scope:'openid profile email offline_access',state,nonce,code_challenge:challenge,code_challenge_method:'S256'}).toString();
 location.assign(url.href);
}
async function finish(){
 const q=new URLSearchParams(location.search);
 if(!q.has('code')&&!q.has('error')&&!q.has('state'))return;
 const raw=sessionStorage.getItem(STATE_KEY);sessionStorage.removeItem(STATE_KEY);history.replaceState(null,'',CALLBACK);
 if(q.has('error'))throw Error('Authentik rechazó o canceló la autorización');
 const tx=JSON.parse(raw||'null');
 if(!tx||Date.now()-tx.at>600000||Date.now()<tx.at||q.getAll('state').length!==1||q.get('state')!==tx.state||q.getAll('code').length!==1||!q.get('code'))throw Error('La solicitud ha caducado o no coincide; inicia otra prueba');
 button.disabled=true;say('Intercambiando código con Authentik…');
 let first=null,next=null;
 try{
  first=await token({grant_type:'authorization_code',client_id:CLIENT,redirect_uri:CALLBACK,code:q.get('code'),code_verifier:tx.verifier});
  say('Código aceptado. Verificando firma de identidad…');
  const claims=await verify(first.id_token,tx.nonce);
  if(typeof first.refresh_token!=='string'||!first.refresh_token)throw Error('Identidad correcta, pero no se recibió token de renovación');
  say('Identidad verificada. Probando renovación…');
  next=await token({grant_type:'refresh_token',client_id:CLIENT,refresh_token:first.refresh_token});
  if(next.id_token)await verify(next.id_token,undefined,claims.sub);
  say('IDENTIFICACIÓN: OK\nUSUARIO AUTORIZADO: OK\nFIRMA Y PKCE: OK\nTOKEN DE RENOVACIÓN: OK\nRENOVACIÓN INMEDIATA: OK\nLa bóveda y los registros no se han modificado.');
 }finally{await revoke(next);await revoke(first);button.disabled=false;}
}
button.onclick=()=>{button.disabled=true;start().catch(e=>{say(e.message==='Abre la dirección estable de Rumbo'?e.message:'No se pudo iniciar la prueba. Comprueba Tailscale y el navegador.');button.disabled=false;});};
finish().catch(e=>{button.disabled=false;say('Prueba no completada. '+(e instanceof TypeError?'No se pudo conectar con Authentik; comprueba Tailscale y los permisos de red local.':e.message));});
})();