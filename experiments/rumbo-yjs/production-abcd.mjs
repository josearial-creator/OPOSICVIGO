import {createRevision,inspectRevisions} from './record-revisions.mjs';
// Modern ABCD records. All durable storage goes through the encrypted production session.
const abcdFields=['situacion','pensamiento','emocion','conducta'];
const abcdId=/^[a-f0-9-]{36}$/;
const abcdPrefix='abcd-record:';
function abcdValidate(entry){
 if(!entry||!abcdId.test(entry.id)||typeof entry.date!=='string'||!Number.isFinite(Date.parse(entry.date))||
 Object.keys(entry).sort().join(',')!==['id','date',...abcdFields].sort().join(',')||
 !abcdFields.every(k=>typeof entry[k]==='string'&&entry[k].trim().length>0&&entry[k].length<=3000))throw Error('Registro ABCD no válido');
 return entry;
}
export function abcdSnapshot(revisions){
 const groups=new Map(),entries=[],conflicts=[];
 for(const r of revisions){
  if(!r.recordId.startsWith(abcdPrefix))continue;
  const id=r.recordId.slice(abcdPrefix.length);
  if(!abcdId.test(id))throw Error('Identificador ABCD no válido');
  if(!r.deleted&&abcdValidate(r.value?.entry).id!==id)throw Error('Identidad ABCD incompatible');
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(r);
 }
 for(const [id,rows] of groups){
  const graph=inspectRevisions(abcdPrefix+id,rows);
  if(graph.state==='current')entries.push({entry:graph.heads[0].value.entry,head:graph.heads[0].revisionId});
  else if(graph.state!=='deleted')conflicts.push(id);
 }
 return {entries:entries.sort((a,b)=>b.entry.date.localeCompare(a.entry.date)),conflicts};
}
export function abcdOperation({action,entry,id,head,revisions,deviceId}){
 const snapshot=abcdSnapshot(revisions);
 if(snapshot.conflicts.includes(id??entry?.id))throw Error('Conflicto ABCD: se conservan las versiones');
 if(action==='save'){
  abcdValidate(entry);
  const recordId=abcdPrefix+entry.id,existing=revisions.filter(r=>r.recordId===recordId);
  if(existing.length){
   const same=snapshot.entries.find(r=>r.entry.id===entry.id);
   if(same&&['id','date',...abcdFields].every(k=>same.entry[k]===entry[k]))return null;
   throw Error('Identificador ya utilizado; no se sobrescribe');
  }
  return createRevision({recordId,revisionId:'abcd-save:'+entry.id,deviceId,at:entry.date,value:{entry}});
 }
 if(action==='delete'){
  if(!abcdId.test(id))throw Error('Identificador ABCD no válido');
  const current=snapshot.entries.find(r=>r.entry.id===id);
  if(!current||current.head!==head)throw Error('El registro cambió; recarga antes de eliminar');
  return createRevision({recordId:abcdPrefix+id,revisionId:'abcd-delete:'+crypto.randomUUID(),deviceId,parents:[head],deleted:true,at:new Date().toISOString()});
 }
 throw Error('Operación no disponible');
}
