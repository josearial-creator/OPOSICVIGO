import * as Y from 'yjs';
import {modules} from './modules.mjs';
import {legacyArchive,LEGACY_KEYS} from './legacy-archive.mjs';
// Prepare in isolation. Never replace the original storage or mutate a live runtime.
export async function prepareMigration(storage){
 const captured=new Map(LEGACY_KEYS.map(k=>[k,storage.getItem(k)]));
 const frozen={getItem:k=>captured.get(k)??null};
 const doc=new Y.Doc();
 const runtime={doc,async save(fn){doc.transact(fn);},async close(){doc.destroy();}};
 const bridge=modules(runtime),archive=legacyArchive(runtime);
 const report=[];
 try{
  const archived=await archive.capture(frozen);
  const a=bridge.adapters;
  const parse=k=>{const raw=frozen.getItem(k);return raw===null?null:JSON.parse(raw);};
  async function attempt(key,fn){if(frozen.getItem(key)===null)return;try{await fn(parse(key));report.push({key,status:'prepared'});}catch{report.push({key,status:'blocked'});}}
  await attempt('rumbo-asistente-v1',async s=>{await a.tasks.importInitial(s.items);await a.productivity.importInitial(s.sessions);});
  await attempt('rumbo-organizacion-v1',s=>a.projects.importInitial(s.projects));
  await attempt('rumbo-evolucion-v1',s=>a.evolution.importInitial(s));
  await attempt('rumbo-rutinas-hoy-v1',s=>a.routines.importInitial(s));
  await attempt('rumbo-mi-camino-v1',s=>a.path.importInitial(s));
  await attempt('rumbo-historial-importado-v1',s=>a.history.merge(s));
  if(frozen.getItem('rumbo-replica-v1')!==null)report.push({key:'rumbo-replica-v1',status:'archive-only'});
  for(const [k,v] of captured)if(storage.getItem(k)!==v)throw Error('Legacy source changed');
  // Never publish the prepared state when any source is blocked. Even a successful
  // preparation is not cutover authorization: server-only sources remain unchecked.
  const blocked=report.some(r=>r.status==='blocked');
  return {report,archived,readyForCutover:false,update:blocked?null:Y.encodeStateAsUpdate(doc)};
 }finally{await bridge.close();}
}
