import {generateRecoveryCode} from './private-vault.mjs';
import {deriveSyncKey} from './sync-key.mjs';
import {sealRevision,openRevision} from './revision-envelope.mjs';
export {generateRecoveryCode};
// Dedicated synthetic transfer key; fixed domain-separated salt for one configured
// experimental vault. Recovery code is high entropy, independent of admin secret.
export async function transferKey(code,vaultId,crypto=globalThis.crypto){
 if(!/^R1-[a-f0-9]{64}$/.test(code)||!/^([a-f0-9]{32})$/.test(vaultId))throw Error('Invalid recovery code');
 const salt=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rumbo:synthetic:transfer:v1:'+vaultId)));
 return deriveSyncKey({secret:code,salt,crypto});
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
  if(revision.value?.kind!=='synthetic-transfer-v1'||!/^PRUEBA-[a-f0-9]{8}$/.test(revision.value.label))throw Error('Unexpected record');
  records.push({seq:row.seq,id:row.id,label:revision.value.label});
 }
 return records;
}
