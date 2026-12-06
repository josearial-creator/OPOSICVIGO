// Isolated synthetic key store. Nonextractable CryptoKey, never recovery code.
function validate(value){
 if(!value||!/^[a-f0-9]{16}$/.test(value.fingerprint)||value.key?.type!=='secret'||value.key.extractable!==false||value.key.algorithm?.name!=='AES-GCM'||value.key.algorithm.length!==256||!value.key.usages.includes('encrypt')||!value.key.usages.includes('decrypt'))throw Error('Invalid stored transfer key');
 return {key:value.key,fingerprint:value.fingerprint,confirmed:value.confirmed===true};
}
export function createBrowserKeyStore(indexedDB,vaultId,deviceId,mode='synthetic'){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid key store mode');
 if(!/^[a-f0-9]{32}$/.test(vaultId)||!/^[a-f0-9]{64}$/.test(deviceId))throw Error('Invalid identity');
 const id=vaultId+':'+deviceId;
 async function transaction(accessMode,action){
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('rumbo-private-'+mode+'-keys-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('keys');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
   req.onblocked=()=>reject(Error('Key store blocked'));
  });
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction('keys',accessMode),req=action(tx.objectStore('keys'));
   tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??Error('Key transaction aborted'));
  });}finally{db.close();}
 }
 return {
  async load(){const value=await transaction('readonly',s=>s.get(id));return value===undefined?null:validate(value);},
  async save(value){const row=validate(value);await transaction('readwrite',s=>s.put(row,id));},
  // Atomic create-only operation: a competing tab cannot overwrite a key.
  async initialize(value){const row=validate(value);await transaction('readwrite',s=>s.add(row,id));},
  async remove(){await transaction('readwrite',s=>s.delete(id));}
 };
}
