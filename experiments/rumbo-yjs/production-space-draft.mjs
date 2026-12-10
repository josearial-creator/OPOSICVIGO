import {createRevision,inspectRevisions} from './record-revisions.mjs';
const spaceDraftPrefix='space-draft:';
const spaceDraftDevice=/^[a-f0-9]{64}$/;
function validSpaceDraft(d){
 const obj=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
 const id=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
 const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
 return obj(d,'create,dirty,editing,text')&&typeof d.text==='string'&&d.text.length<=10000&&typeof d.dirty==='boolean'&&
  (d.editing===null||(obj(d.editing,'head,id,mood')&&id(d.editing.id)&&typeof d.editing.head==='string'&&d.editing.head.length<=200&&/^space-(create|import|edit):/.test(d.editing.head)&&(d.editing.mood===null||['bien','regular','mal'].includes(d.editing.mood))))&&
  (d.create===null||(obj(d.create,'createdAt,id,updatedAt')&&id(d.create.id)&&date(d.create.createdAt)&&date(d.create.updatedAt)&&Date.parse(d.create.updatedAt)>=Date.parse(d.create.createdAt)))&&
  !(d.editing&&d.create)&&JSON.stringify(d).length<=22000;
}
const spaceDraftCanonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function planSpaceDraft({draft,revisions,deviceId,now=new Date().toISOString()}){
 if(!spaceDraftDevice.test(deviceId)||!Array.isArray(revisions)||(draft!==null&&!validSpaceDraft(draft)))throw Error('Borrador incompatible; se conserva localmente');
 const recordId=spaceDraftPrefix+deviceId,rows=revisions.filter(r=>r.recordId===recordId);
 if(rows.some(r=>r.deviceId!==deviceId||r.deleted||r.parents.length>1||!/^space-draft-rev:[a-f0-9-]{36}$/.test(r.revisionId)||!validSpaceDraft(r.value?.draft)))throw Error('Archivo de borrador incompatible');
 const graph=inspectRevisions(recordId,rows);
 if(!['empty','current'].includes(graph.state))throw Error('Conflicto de borrador: se conservan todas las versiones');
 const head=graph.heads[0];
 if(draft===null)return {outgoing:null,restore:head?structuredClone(head.value.draft):null,head:head?.revisionId??null};
 if(head&&spaceDraftCanonical(draft)===spaceDraftCanonical(head.value.draft))return {outgoing:null,restore:null,head:head.revisionId};
 if(!head&&!draft.text&&!draft.editing&&!draft.create&&!draft.dirty)return {outgoing:null,restore:null,head:null};
 const outgoing=createRevision({recordId,revisionId:'space-draft-rev:'+crypto.randomUUID(),deviceId,parents:head?[head.revisionId]:[],at:now,value:{draft}});
 if(new TextEncoder().encode(JSON.stringify(outgoing)).length+28>65536)throw Error('Borrador demasiado grande para la copia remota; se conserva localmente');
 return {outgoing,restore:null,head:outgoing.revisionId};
}
