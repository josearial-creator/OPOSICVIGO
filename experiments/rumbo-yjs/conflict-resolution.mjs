import {createRevision,inspectRevisions} from './record-revisions.mjs';
// Conservative synthetic three-way merge. Never choose by timestamp.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function planResolution(recordId,revisions){
 const graph=inspectRevisions(recordId,revisions);
 if(graph.state!=='conflict')return {state:graph.state};
 const map=new Map(revisions.map(r=>{const x=createRevision(r);return [x.revisionId,x];}));
 const heads=graph.heads,parents=heads.map(h=>h.revisionId);
 if(heads.every(h=>h.deleted))return {state:'mergeable',parents,deleted:true};
 if(heads.some(h=>h.deleted))return {state:'manual',parents,reason:'delete-edit'};
 function ancestors(id){const result=new Set(),stack=[id];while(stack.length){const x=stack.pop();if(result.has(x))continue;result.add(x);stack.push(...map.get(x).parents);}return result;}
 const sets=heads.map(h=>ancestors(h.revisionId));
 const common=[...sets[0]].filter(x=>sets.every(s=>s.has(x)));
 const maximal=common.filter(x=>!common.some(y=>x!==y&&ancestors(y).has(x)));
 if(maximal.length!==1||map.get(maximal[0]).deleted)return {state:'manual',parents,reason:'ambiguous-base'};
 const base=map.get(maximal[0]).value,keys=new Set([...Object.keys(base),...heads.flatMap(h=>Object.keys(h.value))]);
 const value=Object.create(null),conflicts=[];
 const slot=(o,k)=>own(o,k)?[true,o[k]]:[false];
 for(const k of [...keys].sort()){
  const original=slot(base,k),changes=heads.map(h=>slot(h.value,k)).filter(x=>!equal(x,original));
  if(changes.some(x=>!equal(x,changes[0]))){conflicts.push(k);continue;}
  const chosen=changes[0]??original;if(chosen[0])value[k]=chosen[1];
 }
 if(conflicts.length)return {state:'manual',parents,reason:'overlapping-fields',fields:conflicts};
 return {state:'mergeable',parents,deleted:false,value:JSON.parse(JSON.stringify(value))};
}
export function resolveRecord({recordId,revisions,expectedHeads,revisionId,deviceId,at,choice}){
 const plan=planResolution(recordId,revisions);
 if(!['manual','mergeable'].includes(plan.state)||!Array.isArray(expectedHeads)||!equal([...expectedHeads].sort(),plan.parents))throw Error('Conflict changed');
 if(revisions.some(r=>r.revisionId===revisionId))throw Error('Revision identifier collision');
 const result=choice??(plan.state==='mergeable'?plan:null);
 if(!result)throw Error('Explicit resolution required');
 if(typeof result.deleted!=='boolean')throw Error('Invalid resolution choice');
 return createRevision({recordId,revisionId,deviceId,at,parents:plan.parents,deleted:result.deleted,value:result.value});
}
