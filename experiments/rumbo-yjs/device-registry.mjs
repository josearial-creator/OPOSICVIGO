import {createDeviceChallenge,verifyDeviceChallenge} from './device-identity.mjs';
// Isolated reference policy. Host must authenticate admin calls and persist state
// transactionally before use on a real relay. No HTTP endpoints are exposed.
export function createDeviceRegistry({vaultId,clock=()=>Date.now(),crypto=globalThis.crypto,ttl=60000,maxDevices=32}){
 if(!/^[a-f0-9]{32}$/.test(vaultId)||!Number.isSafeInteger(ttl)||ttl<1000||ttl>300000||!Number.isSafeInteger(maxDevices)||maxDevices<1||maxDevices>128)throw Error('Invalid registry configuration');
 const devices=new Map(),challenges=new Map();
 function active(id){const d=devices.get(id);if(!d||d.revoked)throw Error('Device not authorized');return d;}
 return {
  // Trusted administrative caller only; proof binds public key to the claimed ID.
  async enroll({challenge,publicJwk,signature}){
   if(challenge.vaultId!==vaultId)throw Error('Unexpected vault');
   if(devices.has(challenge.deviceId)||devices.size>=maxDevices)throw Error('Enrollment unavailable');
   const jwk=JSON.parse(JSON.stringify(publicJwk));
   if(!await verifyDeviceChallenge({challenge,publicJwk:jwk,signature,crypto}))throw Error('Invalid device proof');
   if(devices.has(challenge.deviceId)||devices.size>=maxDevices)throw Error('Enrollment unavailable');
   devices.set(challenge.deviceId,{publicJwk:jwk,revoked:false});
  },
  issue(deviceId){
   active(deviceId);
   const challenge=createDeviceChallenge({vaultId,deviceId,crypto});
   challenges.set(deviceId,{challenge,expiresAt:clock()+ttl});
   return {...challenge};
  },
  async authenticate({challenge,signature}){
   const d=active(challenge.deviceId),entry=challenges.get(challenge.deviceId);
   if(!entry||challenge.vaultId!==vaultId||challenge.nonce!==entry.challenge.nonce)throw Error('Invalid challenge');
   // Consume before asynchronous verification, preventing concurrent replay.
   challenges.delete(challenge.deviceId);
   if(clock()>=entry.expiresAt)throw Error('Expired challenge');
   if(!await verifyDeviceChallenge({challenge:entry.challenge,publicJwk:d.publicJwk,signature,crypto}))throw Error('Invalid device proof');
   active(challenge.deviceId);
   if(clock()>=entry.expiresAt)throw Error('Expired challenge');
   return {vaultId,deviceId:challenge.deviceId};
  },
  revoke(deviceId){const d=active(deviceId);d.revoked=true;challenges.delete(deviceId);},
  list(){return [...devices].map(([deviceId,d])=>({deviceId,revoked:d.revoked}));}
 };
}
