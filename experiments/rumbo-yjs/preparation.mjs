// Preserve every study observation, even if concurrent observations disagree.
const normalized=x=>{
 if(!x||typeof x.unit!=='string'||!x.unit.trim()||x.unit.length>200||!Array.isArray(x.exams)||!x.exams.length||x.exams.some(i=>!Number.isInteger(i)||i<0||i>4)||!Number.isInteger(x.level)||x.level<0||x.level>4||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||typeof (x.notes??'')!=='string'||(x.notes??'').length>2000)throw Error('Invalid study observation');
 return {unit:x.unit.trim(),exams:[...new Set(x.exams)].sort(),level:x.level,date:x.date,notes:x.notes??''};
};
export function preparationAdapter(runtime){
 const units=runtime.doc.getMap('preparation:observations'),totals=runtime.doc.getMap('preparation:references');
 async function record(x){const value=normalized(x),id=JSON.stringify(value);await runtime.save(()=>{if(!units.has(id))units.set(id,value);});}
 async function setTotal(exam,total){if(!Number.isInteger(exam)||exam<0||exam>4||!Number.isInteger(total)||total<1||total>100000)throw Error('Invalid total');await runtime.save(()=>totals.set(String(exam),total));}
 async function importInitial(s){
  if(units.size||totals.size)throw Error('Preparation already initialized');
  if(!s||!Array.isArray(s.units)||s.units.length>20000||!s.totals||typeof s.totals!=='object'||Array.isArray(s.totals))throw Error('Invalid preparation store');
  const prepared=s.units.map(normalized),refs=Object.entries(s.totals);
  if(refs.some(([k,v])=>!/^[0-4]$/.test(k)||!Number.isInteger(v)||v<1||v>100000))throw Error('Invalid reference');
  await runtime.save(()=>{if(units.size||totals.size)throw Error('Preparation already initialized');for(const v of prepared)units.set(JSON.stringify(v),v);for(const [k,v] of refs)totals.set(k,v);});
 }
 function read(){return structuredClone({units:[...units.values()].sort((a,b)=>a.date.localeCompare(b.date)||JSON.stringify(a).localeCompare(JSON.stringify(b))),totals:Object.fromEntries(totals.entries())});}
 return {record,setTotal,importInitial,read};
}
