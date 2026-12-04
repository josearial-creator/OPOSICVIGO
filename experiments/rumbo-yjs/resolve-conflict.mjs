import {createRevision,inspectRevisions} from './record-revisions.mjs';
// Pure resolution proposal. Caller must persist atomically against the reviewed heads.
export function resolveConflict({recordId,revisions,expectedHeads,revisionId,deviceId,at,choice}){
 const graph=inspectRevisions(recordId,revisions);
 if(graph.state!=='conflict')throw Error('No complete conflict to resolve');
 const actual=graph.heads.map(x=>x.revisionId).sort();
 if(!Array.isArray(expectedHeads)||JSON.stringify([...expectedHeads].sort())!==JSON.stringify(actual))throw Error('Conflict changed; review again');
 if(revisions.some(r=>r.revisionId===revisionId))throw Error('Revision identifier already used');
 if(!choice||typeof choice!=='object')throw Error('Explicit choice required');
 let payload;
 if(choice.kind==='select'){
  const chosen=graph.heads.find(r=>r.revisionId===choice.revisionId);
  if(!chosen)throw Error('Choose a current conflicting revision');
  if(chosen.deleted&&choice.confirmDeletion!==true)throw Error('Explicit deletion confirmation required');
  payload=chosen.deleted?{deleted:true}:{value:chosen.value};
 }else if(choice.kind==='merge'){
  payload={value:choice.value};
 }else if(choice.kind==='delete'&&choice.confirmDeletion===true){
  payload={deleted:true};
 }else throw Error('Explicit valid choice required');
 const revision=createRevision({recordId,revisionId,deviceId,parents:actual,at,...payload});
 const result=inspectRevisions(recordId,[...revisions,revision]);
 if(!['current','deleted'].includes(result.state)||result.heads[0].revisionId!==revisionId)throw Error('Resolution invalid');
 return revision;
}
