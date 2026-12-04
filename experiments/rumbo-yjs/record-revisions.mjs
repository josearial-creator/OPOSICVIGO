// Experimental immutable revision graph. No persistence or network access.
const validId=s=>typeof s==='string'&&s.length>0&&s.length<=200;
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function createRevision({recordId,revisionId,deviceId,parents=[],value,deleted=false,at}){
 if(![recordId,revisionId,deviceId].every(validId)||!Array.isArray(parents)||!parents.every(validId)||new Set(parents).size!==parents.length||parents.includes(revisionId)||typeof deleted!=='boolean'||typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw Error('Invalid revision');
 if(deleted?value!==undefined:(!value||typeof value!=='object'||Array.isArray(value)))throw Error('Invalid revision payload');
 return JSON.parse(canonical({recordId,revisionId,deviceId,parents:[...parents].sort(),deleted,at,...(deleted?{}:{value})}));
}
export function inspectRevisions(recordId,revisions){
 if(!validId(recordId)||!Array.isArray(revisions))throw Error('Invalid graph');
 const map=new Map();
 for(const input of revisions){
  const r=createRevision(input);
  if(r.recordId!==recordId)throw Error('Mixed records');
  if(map.has(r.revisionId)&&canonical(map.get(r.revisionId))!==canonical(r))throw Error('Revision identifier collision');
  map.set(r.revisionId,r);
 }
 const referenced=new Set(),missing=new Set(),visited=new Set(),active=new Set();
 function visit(id){
  if(active.has(id))throw Error('Revision cycle');
  if(visited.has(id))return;
  active.add(id);
  for(const p of map.get(id).parents){
   referenced.add(p);
   if(!map.has(p))missing.add(p);else visit(p);
  }
  active.delete(id);visited.add(id);
 }
 for(const id of map.keys())visit(id);
 const heads=[...map.keys()].filter(id=>!referenced.has(id)).sort().map(id=>map.get(id));
 const state=missing.size?'incomplete':heads.length>1?'conflict':heads.length===0?'empty':heads[0].deleted?'deleted':'current';
 return {state,heads,missing:[...missing].sort()};
}
