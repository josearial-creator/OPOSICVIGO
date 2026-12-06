import {signDeviceChallenge} from './device-identity.mjs';
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const experimentalBase='https://rumbo-private-sync-experiment.jose-arial.workers.dev';
const productionBase='https://rumbo-private-sync.jose-arial.workers.dev';
export function createPrivateClient({identity,vaultId,fetcher=globalThis.fetch,crypto=globalThis.crypto,clock=()=>Date.now(),mode='synthetic',baseUrl}){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid connection mode');
 const base=mode==='production'?productionBase:experimentalBase;
 if(mode==='production'&&(baseUrl!==productionBase||vaultId==='2f00d20f3309469b805214137f9fead8'))throw Error('Invalid production configuration');
 if(baseUrl!==undefined&&baseUrl!==base)throw Error('Unexpected relay endpoint');
 if(typeof vaultId!=='string'||!/^[a-f0-9]{32}$/.test(vaultId))throw Error('Invalid vault');
 let session=null,inflight=null;
 async function call(path,method='POST',data,token){
  const headers={};if(token)headers.Authorization='Bearer '+token;
  let body;if(data instanceof Uint8Array){headers['Content-Type']='application/octet-stream';body=data;}else if(data!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(data);}
  const res=await fetcher(base+path,{method,headers,body,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Private relay HTTP '+res.status);
  return res.json();
 }
 async function proof(challenge){
  if(challenge?.vaultId!==vaultId||challenge.deviceId!==identity.deviceId)throw Error('Unexpected challenge');
  return {challenge,signature:hex(await signDeviceChallenge({identity,challenge,crypto}))};
 }
 function accept(value){
  if(typeof value?.token!=='string'||!/^[a-f0-9]{64}$/.test(value.token)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=clock())throw Error('Invalid session response');
  session=value;return session;
 }
 async function login(){
  const challenge=await call('/private/challenge','POST',{deviceId:identity.deviceId});
  return accept(await call('/private/login','POST',await proof(challenge)));
 }
 async function ensure(){
  if(session&&session.expiresAt-clock()>60000)return session;
  if(session&&session.expiresAt>clock()){
   try{return accept(await call('/private/renew','POST',undefined,session.token));}
   catch(e){if(e.message!=='Private relay HTTP 401')throw e;session=null;}
  }
  return login();
 }
 async function authenticated(path,method,data){
  if(!inflight)inflight=ensure().finally(()=>{inflight=null;});
  let s=await inflight;
  try{return await call(path,method,data,s.token);}
  catch(e){
   if(e.message!=='Private relay HTTP 401')throw e;
   if(session===s)session=null;
   if(!inflight)inflight=ensure().finally(()=>{inflight=null;});
   s=await inflight;
   return call(path,method,data,s.token);
  }
 }
 return {
  // Admin secret is passed for explicit enrollment only, never persisted.
  async enroll(adminSecret){
   if(typeof adminSecret!=='string'||!/^[a-f0-9]{64}$/.test(adminSecret))throw Error('Invalid admin credential');
   const challenge=await call('/private/admin/enrollment-challenge','POST',{deviceId:identity.deviceId},adminSecret);
   await call('/private/admin/enroll','POST',{...await proof(challenge),publicJwk:identity.publicJwk},adminSecret);
  },
  async connect(){
   if(!inflight)inflight=ensure().finally(()=>{inflight=null;});
   const s=await inflight;return {expiresAt:s.expiresAt};
  },
  async append(bytes){
   if(!(bytes instanceof Uint8Array)||bytes.length<29||bytes.length>65536)throw Error('Invalid envelope');
   return authenticated('/private/updates','POST',bytes);
  },
  async pull(after=0){
   if(!Number.isSafeInteger(after)||after<0)throw Error('Invalid cursor');
   return authenticated('/private/updates?after='+after,'GET',undefined);
  },
  async disconnect(){
   if(inflight)await inflight.catch(()=>{});
   const previous=session;session=null;
   if(previous)await call('/private/logout','POST',undefined,previous.token);
  }
 };
}
