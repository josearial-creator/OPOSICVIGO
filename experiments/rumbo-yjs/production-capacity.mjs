// Read-only preflight for ciphertext inventory. Never raises server quotas.
export function assessProductionCapacity({existingRows,existingBytes,envelopes,maxRows,maxBytes,reserveRows=0,reserveBytes=0}){
 const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
 if(!int(existingRows)||!int(existingBytes)||!int(maxRows,1)||maxRows>10000||!int(maxBytes,65536)||maxBytes>32*1024*1024||!int(reserveRows)||!int(reserveBytes)||!Array.isArray(envelopes))throw Error('Invalid capacity evidence');
 let additionalRows=0,additionalBytes=0;const ids=new Map(),blockers=[];
 for(const e of envelopes){
  if(!e||typeof e.id!=='string'||!/^[a-f0-9]{64}$/.test(e.id)||!int(e.bytes,29)||e.bytes>65536)throw Error('Invalid ciphertext inventory');
  if(ids.has(e.id)){if(ids.get(e.id)!==e.bytes)throw Error('Inconsistent envelope size');continue;}
  ids.set(e.id,e.bytes);additionalRows++;additionalBytes+=e.bytes;
 }
 // Conservatively count all inventory entries as additional, even if a
 // server might already hold identical ciphertext. Never assume deduplication.
 const projectedRows=existingRows+additionalRows,projectedBytes=existingBytes+additionalBytes;
 if(!int(projectedRows)||!int(projectedBytes)||!int(projectedRows+reserveRows)||!int(projectedBytes+reserveBytes))throw Error('Capacity arithmetic overflow');
 if(projectedRows+reserveRows>maxRows)blockers.push('rows');
 if(projectedBytes+reserveBytes>maxBytes)blockers.push('bytes');
 return {fits:blockers.length===0,blockers,additionalRows,additionalBytes,projectedRows,projectedBytes,remainingRows:maxRows-projectedRows,remainingBytes:maxBytes-projectedBytes,automaticCutover:false};
}
