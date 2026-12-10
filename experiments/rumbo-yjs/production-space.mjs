import {createRevision,inspectRevisions} from './record-revisions.mjs';

// Notes imported from the previous private service retain their identifiers and dates.
const spacePrefix='space-note:';
const spaceId=/^[a-f0-9-]{36}$/;
const spaceDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const spaceMood=x=>x===null||['bien','regular','mal'].includes(x);
const spaceFields=['id','text','mood','createdAt','updatedAt'];
const spaceSame=(a,b)=>spaceFields.every(k=>a?.[k]===b?.[k]);
export function spaceNote(n){
 if(!n||!spaceId.test(n.id??'')||typeof n.text!=='string'||!n.text.trim()||n.text.length>10000||!spaceDate(n.createdAt)||!spaceDate(n.updatedAt)||Date.parse(n.updatedAt)<Date.parse(n.createdAt)||!spaceMood(n.mood??null))throw Error('Anotación incompatible; se conserva el original');
 return {id:n.id,text:n.text,mood:n.mood??null,createdAt:n.createdAt,updatedAt:n.updatedAt};
}
export function spaceSnapshot(revisions){
 const groups=new Map(),notes=[],conflicts=[];
 for(const r of revisions){
  if(!r.recordId.startsWith(spacePrefix))continue;
  const id=r.recordId.slice(spacePrefix.length);
  if(!spaceId.test(id))throw Error('Identificador de anotación incompatible');
  if(!r.deleted&&spaceNote(r.value?.note).id!==id)throw Error('Identidad de anotación incompatible');
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(r);
 }
 for(const [id,rows] of groups){
  const graph=inspectRevisions(spacePrefix+id,rows);
  if(graph.state==='current')notes.push({note:spaceNote(graph.heads[0].value.note),head:graph.heads[0].revisionId});
  else if(graph.state!=='deleted')conflicts.push(id);
 }
 return {notes:notes.sort((a,b)=>b.note.createdAt.localeCompare(a.note.createdAt)),conflicts};
}
export function planSpaceImport({notes,revisions,deviceId}){
 if(!Array.isArray(notes)||notes.length>1000)throw Error('Inventario de anotaciones incompatible');
 const incoming=notes.map(spaceNote);
 if(new Set(incoming.map(n=>n.id)).size!==incoming.length)throw Error('Identificadores duplicados en el archivo anterior');
 const current=spaceSnapshot(revisions),outgoing=[],conflicts=[];
 let existing=0;
 for(const note of incoming){
  const recordId=spacePrefix+note.id,rows=revisions.filter(r=>r.recordId===recordId);
  if(rows.length){
   const same=current.notes.find(r=>r.note.id===note.id);
   if(same&&spaceSame(note,same.note))existing++;
   else conflicts.push(note.id);
   continue;
  }
  outgoing.push(createRevision({recordId,revisionId:'space-import:'+note.id+':'+deviceId,deviceId,at:note.updatedAt,value:{note}}));
 }
 // Never overwrite, restore a deletion, or choose a conflicting version automatically.
 return {outgoing,existing,conflicts};
}
export function planSpaceEdit({action,note,id,head,revisions,deviceId,now=new Date().toISOString()}){
 const current=spaceSnapshot(revisions);
 const target=id??note?.id;
 if(!spaceId.test(target??'')||current.conflicts.includes(target))throw Error('Identidad o conflicto de anotación');
 const recordId=spacePrefix+target,previous=current.notes.find(r=>r.note.id===target);
 if(action==='create'){
  const value=spaceNote(note);
  if(previous&&spaceSame(previous.note,value))return null;
  if(revisions.some(r=>r.recordId===recordId))throw Error('Anotación existente: no se sobrescribe');
  return createRevision({recordId,revisionId:'space-create:'+target,deviceId,at:value.createdAt,value:{note:value}});
 }
 if(!previous||previous.head!==head)throw Error('La anotación cambió: vuelve a abrirla');
 if(action==='delete')return createRevision({recordId,revisionId:'space-delete:'+crypto.randomUUID(),deviceId,parents:[head],deleted:true,at:now});
 if(action==='edit'){
  const value=spaceNote({...previous.note,text:note.text,mood:note.mood??null,updatedAt:now});
  return createRevision({recordId,revisionId:'space-edit:'+crypto.randomUUID(),deviceId,parents:[head],at:now,value:{note:value}});
 }
 throw Error('Operación no disponible');
}
