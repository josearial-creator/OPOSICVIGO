// Preserve every study observation, even if concurrent observations disagree.
const normalized=x=>{
 if(!x||typeof x.unit!=='string'||!x.unit.trim()||x.unit.length>200||!Array.isArray(x.exams)||!x.exams.length||x.exams.some(i=>!Number.isInteger(i)||i<0||i>4)||!Number.isInteger(x.level)||x.level<0||x.level>4||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||typeof (x.notes??'')!=='string'||(x.notes??'').length>2000)throw Error('Invalid study observation');
 return {unit:x.unit.trim(),exams:[...new Set(x.exams)].sort(),level:x.level,date:x.date,notes:x.notes??''};
};
export function preparationAdapter(runtime){
 const units=runtime.doc.getMap('preparation:observations'),totals=runtime.doc.getMap('preparation:references');
 async function record(x){const value=normalized(x),id=JSON.stringify(value);await runtime.save(()=>{if(!units.has(id))units.set(id,value);});}
 // Append-only reference revisions; simultaneous incompatible totals remain visible.
 const heads=exam=>{const rows=[...totals.values()].filter(x=>x.exam===exam),parents=new Set(rows.flatMap(x=>x.parents));return rows.filter(x=>!parents.has(x.id)).sort((a,b)=>a.id.localeCompare(b.id));};
 function revision(exam,total,parents){const id=JSON.stringify([exam,total,[...parents].sort()]);return {id,exam,total,parents:[...parents].sort()};}
 async function setTotal(exam,total,expectedHeads){
  if(!Number.isInteger(exam)||exam<0||exam>4||!Number.isInteger(total)||total<1||total>100000)throw Error('Invalid total');
  const current=heads(exam).map(x=>x.id);
  if(current.length>1&&expectedHeads===undefined)throw Error('Reference conflict requires explicit resolution');
  if(expectedHeads!==undefined&&JSON.stringify([...expectedHeads].sort())!==JSON.stringify(current))throw Error('Reference changed');
  const row=revision(exam,total,current);await runtime.save(()=>{if(JSON.stringify(heads(exam).map(x=>x.id))!==JSON.stringify(current))throw Error('Reference changed');totals.set(row.id,row);});
 }
 async function importInitial(s){
  if(units.size||totals.size)throw Error('Preparation already initialized');
  if(!s||!Array.isArray(s.units)||s.units.length>20000||!s.totals||typeof s.totals!=='object'||Array.isArray(s.totals))throw Error('Invalid preparation store');
  const prepared=s.units.map(normalized),refs=Object.entries(s.totals);
  if(refs.some(([k,v])=>!/^[0-4]$/.test(k)||!Number.isInteger(v)||v<1||v>100000))throw Error('Invalid reference');
  await runtime.save(()=>{if(units.size||totals.size)throw Error('Preparation already initialized');for(const v of prepared)units.set(JSON.stringify(v),v);for(const [k,v] of refs){const row=revision(Number(k),v,[]);totals.set(row.id,row);}});
 }
 function read(){const references={},conflicts=[];for(let exam=0;exam<5;exam++){const h=heads(exam);if(h.length&&h.every(x=>x.total===h[0].total))references[exam]=h[0].total;else if(h.length)conflicts.push({exam,heads:h});}return structuredClone({units:[...units.values()].sort((a,b)=>a.date.localeCompare(b.date)||JSON.stringify(a).localeCompare(JSON.stringify(b))),totals:references,conflicts});}
 return {record,setTotal,importInitial,read};
}
