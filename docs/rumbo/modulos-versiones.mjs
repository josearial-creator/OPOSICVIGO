// Version graph for immutable encrypted snapshots; IDs are verified by the transport.
import {mergeModule} from './modulos-merge.mjs';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
export function planModuleSync(versions, local){
 const nodes=new Map();
 for(const v of versions){
  if(!validId(v.id)||nodes.has(v.id)||!Array.isArray(v.parents)||v.parents.some(p=>!validId(p)||p===v.id)||new Set(v.parents).size!==v.parents.length||!v.modules||typeof v.modules!=='object'||Array.isArray(v.modules))throw Error('Versión incompatible');
  nodes.set(v.id,v);
 }
 const visiting=new Set(),done=new Set();
 function visit(id){
  if(done.has(id))return;
  if(visiting.has(id)||!nodes.has(id))throw Error('Historial de versiones incompleto o cíclico');
  visiting.add(id);
  for(const p of nodes.get(id).parents)visit(p);
  visiting.delete(id);done.add(id);
 }
 for(const id of nodes.keys())visit(id);
 const referenced=new Set(versions.flatMap(v=>v.parents));
 const heads=versions.filter(v=>!referenced.has(v.id));
 if(!local||!Array.isArray(local.parents)||local.parents.length>1||local.parents.some(p=>!nodes.has(p)))throw Error('Base local desconocida');
 if(!heads.length)return {ok:true,modules:local.modules,parents:[]};
 // First connection: only import absent modules or accept identical state.
 if(!local.parents.length){
  if(heads.length!==1)return {ok:false,reason:'Varias ramas sin base local',heads:heads.map(v=>v.id)};
  const remote=heads[0], merged=mergeModule({},local.modules,remote.modules);
  return merged.ok?{ok:true,modules:merged.value,parents:[remote.id]}:{ok:false,reason:'Datos iniciales distintos',conflicts:merged.conflicts,heads:[remote.id]};
 }
 const base=nodes.get(local.parents[0]);
 function ancestors(id,set=new Set()){if(set.has(id))return set;set.add(id);for(const p of nodes.get(id).parents)ancestors(p,set);return set;}
 // Only merge divergent heads if each descends from the known local baseline.
 // Using the known baseline is conservative: overlapping edits may conflict.
 let combined=local.modules;
 for(const remote of heads.sort((a,b)=>a.id.localeCompare(b.id))){
  if(!ancestors(remote.id).has(base.id))return {ok:false,reason:'La versión remota no desciende de la base local',heads:heads.map(v=>v.id)};
  const merged=mergeModule(base.modules,combined,remote.modules);
  if(!merged.ok)return {ok:false,reason:'Cambios incompatibles',conflicts:merged.conflicts,heads:heads.map(v=>v.id)};
  combined=merged.value;
 }
 return {ok:true,modules:combined,parents:heads.map(v=>v.id)};
}
