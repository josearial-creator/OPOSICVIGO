import {openRuntime} from './runtime.mjs';
import {newKeyMetadata} from './keys.mjs';
import {legacyArchive,LEGACY_KEYS} from './legacy-archive.mjs';
import {prepareMigration} from './migrate-local.mjs';
import {verifyLocalMigration} from './verify-local-migration.mjs';
import * as Y from 'yjs';
import {makeRecoveryPackage,verifyRecoveryPackage} from './recovery-package.mjs';
// Explicit local-only rehearsal. The source is frozen, never changed or transmitted.
// Keep the original encrypted vaults intact even when semantic migration is blocked.
export async function rehearseMigration({storage,passphrase,win=window,name='rumbo-yjs-local-rehearsal-v1',metadata=newKeyMetadata()}){
 const captured=new Map(LEGACY_KEYS.map(k=>[k,storage.getItem(k)]));
 if(![...captured.values()].some(v=>v!==null))throw Error('No local records found on this origin');
 const source={getItem:k=>captured.get(k)??null};
 const prepared=await prepareMigration(source);
 const options={name,passphrase,metadata,win,localOnly:true};
 let runtime=await openRuntime(options);
 let inventory;
 try{
  if(Y.decodeStateVector(Y.encodeStateVector(runtime.doc)).size)throw Error('Rehearsal storage already contains records; do not overwrite');
  inventory=await legacyArchive(runtime).capture(source);
  if(prepared.update)await runtime.save(doc=>Y.applyUpdate(doc,prepared.update));
  await runtime.close();runtime=null;
  runtime=await openRuntime(options);
  const archive=legacyArchive(runtime);
  for(const row of inventory)if(await archive.recover(row.key,row.digest)!==captured.get(row.key))throw Error('Reopened archive differs from source');
  const recoveryPackage=await makeRecoveryPackage({metadata,passphrase,records:[...captured].filter(([,v])=>v!==null)});
  const verified=await verifyRecoveryPackage(recoveryPackage,passphrase);
  for(const row of inventory)if(verified.records.get(row.key)!==captured.get(row.key))throw Error('Portable recovery verification failed');
  const restored={getItem:k=>verified.records.get(k)??null};
  const integrity=await verifyLocalMigration({source,target:restored});
  if(!integrity.complete)throw Error('Complete portable recovery comparison failed');
  const current=LEGACY_KEYS.every(k=>storage.getItem(k)===captured.get(k));
  return {version:1,name,metadata,inventory,report:prepared.report,archivedFields:prepared.archivedFields,remoteUnchecked:prepared.remoteUnchecked,sourceUnchanged:current,integrity,verifiedReopen:true,recoveryPackage,readyForCutover:false};
 }finally{if(runtime)await runtime.close();}
}
