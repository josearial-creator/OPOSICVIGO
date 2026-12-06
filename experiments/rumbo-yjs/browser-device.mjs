import {createDeviceIdentity} from './device-identity.mjs';
// Separate persistent browser identity for each environment. No admin credentials or bearer tokens stored.
export async function openBrowserIdentity(indexedDB,vaultId,crypto=globalThis.crypto,mode='synthetic'){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid identity mode');
 if(mode==='production'&&vaultId==='2f00d20f3309469b805214137f9fead8')throw Error('Laboratory vault forbidden');
 if(typeof vaultId!=='string'||!/^[a-f0-9]{32}$/.test(vaultId))throw Error('Invalid vault');
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('rumbo-private-'+mode+'-identity-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('devices');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Identity store blocked'));
 });
 try{
  const existing=await new Promise((resolve,reject)=>{
   const tx=db.transaction('devices','readonly'),req=tx.objectStore('devices').get(vaultId);
   tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
  });
  if(existing)return validate(existing);
  const candidate=await createDeviceIdentity(crypto);
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('devices','readwrite'),store=tx.objectStore('devices'),req=store.get(vaultId);
   let selected;
   req.onsuccess=()=>{selected=req.result??candidate;if(!req.result)store.add(candidate,vaultId);};
   tx.oncomplete=()=>{try{resolve(validate(selected));}catch(e){reject(e);}};
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close();}
}
function validate(id){
 if(!id||!/^([a-f0-9]{64})$/.test(id.deviceId)||id.privateKey?.type!=='private'||id.privateKey.extractable!==false||id.privateKey.algorithm?.name!=='ECDSA'||id.privateKey.algorithm.namedCurve!=='P-256'||!id.privateKey.usages.includes('sign')||id.publicJwk?.kty!=='EC'||'d' in id.publicJwk)throw Error('Invalid stored device identity');
 return id;
}
