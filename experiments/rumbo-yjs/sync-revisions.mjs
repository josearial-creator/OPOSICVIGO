import {createRevision,inspectRevisions} from './record-revisions.mjs';
// Pure, bounded staging of received revisions. No cursor may advance before
// the caller atomically persists the returned revisions and cursor.
export function stagePage({stored,cursor,page,decoded}){
 if(!Array.isArray(stored)||!Number.isSafeInteger(cursor)||cursor<0||!page||!Array.isArray(page.updates)||!Array.isArray(decoded)||decoded.length!==page.updates.length||decoded.length>50||typeof page.more!=='boolean')throw Error('Invalid sync page');
 if(stored.length+decoded.length>10000)throw Error('Revision staging limit');
 let next=cursor;
 const all=new Map();
 function add(raw){
  const r=createRevision(raw);
  if(all.has(r.revisionId)&&JSON.stringify(all.get(r.revisionId))!==JSON.stringify(r))throw Error('Revision collision');
  all.set(r.revisionId,r);
 }
 for(const r of stored)add(r);
 for(let i=0;i<decoded.length;i++){
  const row=page.updates[i];
  if(!row||!Number.isSafeInteger(row.seq)||row.seq<=next||typeof row.id!=='string'||!/^[a-f0-9]{64}$/.test(row.id)||decoded[i]?.envelopeId!==row.id)throw Error('Invalid sequence or envelope');
  add(decoded[i].revision);next=row.seq;
 }
 if(page.cursor!==next||(page.more&&next===cursor))throw Error('Invalid cursor progression');
 const groups=new Map();
 for(const r of all.values()){if(!groups.has(r.recordId))groups.set(r.recordId,[]);groups.get(r.recordId).push(r);}
 const records=[];
 for(const [id,revs] of groups){if(revs.length>500)throw Error('Record revision limit');const graph=inspectRevisions(id,revs);records.push({recordId:id,state:graph.state,heads:graph.heads.map(x=>x.revisionId)});}
 return {cursor:next,revisions:[...all.values()],records,more:page.more};
}
