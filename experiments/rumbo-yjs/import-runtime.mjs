import * as Y from 'yjs';
import {prepareMigration} from './migrate-local.mjs';
// Explicit laboratory import into a dedicated, initially empty runtime.
// Never call on each device: one designated source prepares the initial state.
export async function importRuntime(runtime,storage,{initialAuthority=false}={}){
 if(!initialAuthority)throw Error('Initial migration requires designated authority');
 const marker=runtime.doc.getMap('migration:initial');
 if(marker.has('completed')||Y.decodeStateVector(Y.encodeStateVector(runtime.doc)).size)throw Error('Initial target must be empty');
 const prepared=await prepareMigration(storage);
 if(!prepared.update)throw Error('Migration contains blocked sources');
 // Recheck target after asynchronous preparation.
 if(marker.has('completed')||Y.decodeStateVector(Y.encodeStateVector(runtime.doc)).size)throw Error('Initial target changed during preparation');
 await runtime.save(doc=>{
  Y.applyUpdate(doc,prepared.update);
  marker.set('completed',true);
  marker.set('productionCutover',false);
 });
 return {report:prepared.report,archived:prepared.archived,archivedFields:prepared.archivedFields,remoteUnchecked:prepared.remoteUnchecked,readyForCutover:false};
}
