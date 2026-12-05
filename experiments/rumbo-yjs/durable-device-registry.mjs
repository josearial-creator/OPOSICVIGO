import {createDeviceChallenge,verifyDeviceChallenge} from './device-identity.mjs';
// Storage contract: Durable Object storage with transaction(callback), get, put.
// One instance per vault, with an authenticated admin adapter still required.
export function createDurableRegistry({storage,vaultId,clock=()=>Date.now(),crypto=globalThis.crypto,ttl=60000,maxDevices=32}){
 if(typeof vaultId!=='string'||!/^[a-f0-9]{32}$/.test(vaultId)||!Number.isSafeInteger(ttl)||ttl<1000||ttl>300000||!Number.isSafeInteger(maxDevices)||maxDevices<1||maxDevices>128)throw Error('Invalid registry configuration');
 const key='experimental-device-registry:'+vaultId;
 const read=async s=>await s.get(key)??{devices:[]};
 const active=(state,id)=>{const d=state.devices.find(d=>d.id===id);if(!d||d.revoked)throw Error('Device not authorized');return d;};
 return {
  async issueEnrollment(deviceId){
   const challenge=createDeviceChallenge({vaultId,deviceId,crypto});
   await storage.transaction(async tx=>{
    const state=await read(tx);
    if(state.devices.length>=maxDevices||state.devices.some(d=>d.id===deviceId))throw Error('Enrollment unavailable');
    const now=clock(),pending=(state.enrollment??[]).filter(p=>p.expiresAt>now&&p.deviceId!==deviceId);
    if(pending.length>=maxDevices)throw Error('Enrollment unavailable');
    pending.push({deviceId,nonce:challenge.nonce,expiresAt:now+ttl});
    state.enrollment=pending;await tx.put(key,state);
   });return challenge;
  },
  async enroll({challenge,publicJwk,signature,requireIssued=false}){
   if(challenge.vaultId!==vaultId)throw Error('Unexpected vault');
   let expiresAt;
   if(requireIssued){
    expiresAt=await storage.transaction(async tx=>{
     const state=await read(tx),pending=state.enrollment??[];
     const entry=pending.find(p=>p.deviceId===challenge.deviceId&&p.nonce===challenge.nonce);
     if(!entry)throw Error('Invalid challenge');
     state.enrollment=pending.filter(p=>p!==entry);await tx.put(key,state);return entry.expiresAt;
    });
    if(clock()>=expiresAt)throw Error('Expired challenge');
   }
   const jwk=JSON.parse(JSON.stringify(publicJwk));
   if(!await verifyDeviceChallenge({challenge,publicJwk:jwk,signature,crypto}))throw Error('Invalid device proof');
   await storage.transaction(async tx=>{
    const state=await read(tx);
    if(state.devices.length>=maxDevices||state.devices.some(d=>d.id===challenge.deviceId))throw Error('Enrollment unavailable');
    if(requireIssued&&clock()>=expiresAt)throw Error('Expired challenge');
    state.devices.push({id:challenge.deviceId,publicJwk:jwk,revoked:false,challenge:null});
    await tx.put(key,state);
   });
  },
  async issue(deviceId){
   const challenge=createDeviceChallenge({vaultId,deviceId,crypto});
   await storage.transaction(async tx=>{
    const state=await read(tx),d=active(state,deviceId);
    d.challenge={nonce:challenge.nonce,expiresAt:clock()+ttl};
    await tx.put(key,state);
   });
   return challenge;
  },
  async authenticate({challenge,signature}){
   if(challenge.vaultId!==vaultId)throw Error('Unexpected vault');
   const proof=await storage.transaction(async tx=>{
    const state=await read(tx),d=active(state,challenge.deviceId),entry=d.challenge;
    if(!entry||entry.nonce!==challenge.nonce)throw Error('Invalid challenge');
    d.challenge=null;await tx.put(key,state);
    return {entry,publicJwk:d.publicJwk};
   });
   if(clock()>=proof.entry.expiresAt)throw Error('Expired challenge');
   if(!await verifyDeviceChallenge({challenge,publicJwk:proof.publicJwk,signature,crypto}))throw Error('Invalid device proof');
   await storage.transaction(async tx=>{active(await read(tx),challenge.deviceId);if(clock()>=proof.entry.expiresAt)throw Error('Expired challenge');});
   return {vaultId,deviceId:challenge.deviceId};
  },
  async revoke(deviceId){await storage.transaction(async tx=>{const state=await read(tx),d=active(state,deviceId);d.revoked=true;d.challenge=null;await tx.put(key,state);});},
  async list(){return (await read(storage)).devices.map(d=>({deviceId:d.id,revoked:d.revoked}));}
 };
}
