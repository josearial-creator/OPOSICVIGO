import {validateSharedTask} from './shared-task.mjs';
import {generateRecoveryCode} from './private-vault.mjs';
import {deriveSyncKey} from './sync-key.mjs';
import {sealRevision,openRevision,envelopeId} from './revision-envelope.mjs';
export {generateRecoveryCode};
// Dedicated synthetic transfer key; fixed domain-separated salt for one configured
// experimental vault. Recovery code is high entropy, independent of admin secret.
export async function transferKey(code,vaultId,crypto=globalThis.crypto,mode='synthetic'){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid transfer mode');
 if(!/^R1-[a-f0-9]{64}$/.test(code)||!/^([a-f0-9]{32})$/.test(vaultId))throw Error('Invalid recovery code');
 const salt=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rumbo:'+mode+':transfer:v1:'+vaultId)));
 return deriveSyncKey({secret:code,salt,crypto});
}
// Public comparison fingerprint of a randomly generated 256-bit recovery code.
// Never use this as a credential or with human-chosen passwords.
export async function keyFingerprint(code,vaultId,crypto=globalThis.crypto,mode='synthetic'){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid transfer mode');
 if(!/^R1-[a-f0-9]{64}$/.test(code)||!/^([a-f0-9]{32})$/.test(vaultId))throw Error('Invalid recovery code');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rumbo:'+mode+':compare:v2:'+vaultId+':'+code)));
 return Array.from(hash.slice(0,8),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function makeTestRecord({key,deviceId,crypto=globalThis.crypto}){
 const id=crypto.randomUUID();
 return sealRevision({recordId:id,revisionId:id,deviceId,at:new Date().toISOString(),value:{kind:'synthetic-transfer-v1',label:'PRUEBA-'+id.slice(0,8)}},key,crypto);
}
export async function readTestPage({page,after,key,crypto=globalThis.crypto}){
 if(!Array.isArray(page?.updates)||page.updates.length>20||page.cursor!==after+page.updates.length||typeof page.more!=='boolean'||(page.more&&!page.updates.length))throw Error('Invalid page');
 const records=[];
 for(const [i,row] of page.updates.entries()){
  if(row.seq!==after+i+1||typeof row.envelope!=='string'||row.envelope.length>87400)throw Error('Invalid row');
  const bytes=Uint8Array.from(atob(row.envelope),s=>s.charCodeAt(0));
  const {revision}=await openRevision(bytes,row.id,key,crypto);
  if(revision.recordId.startsWith('synthetic-task:')){records.push({seq:row.seq,id:row.id,label:'TAREA-'+revision.recordId.slice(15,23),taskRevision:validateSharedTask(revision)});continue;}
  if(revision.value?.kind!=='synthetic-transfer-v1'||!/^PRUEBA-[a-f0-9]{8}$/.test(revision.value.label))throw Error('Unexpected record');
  records.push({seq:row.seq,id:row.id,label:revision.value.label});
 }
 return records;
}

// Diagnostic-only scan: retain explicit incompatible sequence numbers. No
// deletion, no skipping silently, and no use for actual Rumbo records.
export async function inspectTestPage({page,after,key,crypto=globalThis.crypto}){
 if(!Array.isArray(page?.updates)||page.updates.length>20||page.cursor!==after+page.updates.length||typeof page.more!=='boolean'||(page.more&&!page.updates.length))throw Error('Invalid page');
 const records=[],incompatible=[];
 for(const [i,row] of page.updates.entries()){
  if(row.seq!==after+i+1||typeof row.envelope!=='string'||row.envelope.length>87400)throw Error('Invalid row');
  const bytes=Uint8Array.from(atob(row.envelope),s=>s.charCodeAt(0));
  if(await envelopeId(bytes,crypto)!==row.id)throw Error('Envelope digest mismatch');
  let revision;
  try{({revision}=await openRevision(bytes,row.id,key,crypto));}
  catch(e){if(e?.name!=='OperationError')throw e;incompatible.push(row.seq);continue;}
  if(revision.recordId.startsWith('synthetic-task:')){records.push({seq:row.seq,id:row.id,label:'TAREA-'+revision.recordId.slice(15,23),taskRevision:validateSharedTask(revision)});continue;}
  if(revision.value?.kind!=='synthetic-transfer-v1'||!/^PRUEBA-[a-f0-9]{8}$/.test(revision.value.label))throw Error('Unexpected record');
  records.push({seq:row.seq,id:row.id,label:revision.value.label});
 }
 return {records,incompatible};
}
