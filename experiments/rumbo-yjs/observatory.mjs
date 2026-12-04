// Synthetic-only adapter. No access to existing vault or credentials.
const dimensions=['animo','ansiedad','frustracion','disfrute','ilusion','indefension','urgencia','rumiacion','incertidumbre','atencion','flexibilidad','inhibicion','evitacion','presencia','autoestima','autoeficacia','control','trabajo','familia','autocuidado'];
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const short=(v,n)=>typeof v==='string'&&v.length<=n;
const id=v=>short(v,250)&&v.length>0;
function validAnalysis(a){return a===undefined||(a&&a.method==='reglas-contextuales-1.0'&&['malestar','dificultad','recurso','ausencia referida','mixto'].includes(a.direction)&&['emoción','pensamiento','conducta','funcionamiento'].includes(a.kind)&&['pasado referido','hoy referido','no especificado'].includes(a.temporal)&&['registro original','fecha de registro','fecha de anotación'].includes(a.dateBasis)&&Number.isInteger(a.index)&&a.index>=0&&Number.isInteger(a.end)&&a.end>a.index&&a.end<=12000&&typeof a.match==='string'&&a.match.length===a.end-a.index&&(a.additionalEvidence===null||(a.additionalEvidence&&Number.isInteger(a.additionalEvidence.index)&&a.additionalEvidence.index>=0&&Number.isInteger(a.additionalEvidence.end)&&a.additionalEvidence.end>a.additionalEvidence.index&&a.additionalEvidence.end<=12000&&typeof a.additionalEvidence.match==='string'&&a.additionalEvidence.match.length===a.additionalEvidence.end-a.additionalEvidence.index)));}
const outcome=o=>o&&day(o.date)&&['util','sin cambio','peor','incierto'].includes(o.rating)&&short(o.note,500);
const validators={
 entries:e=>e&&id(e.id)&&day(e.date)&&dimensions.includes(e.dimension)&&['texto','autovaloracion'].includes(e.source)&&(e.value===null||Number.isInteger(e.value)&&e.value>=0&&e.value<=4)&&short(e.evidence,300)&&short(e.context,160)&&validAnalysis(e.analysis),
 questionnaires:q=>q&&id(q.id)&&day(q.date)&&['PHQ-9','GAD-7','WHO-5','OCI-R','WSAS'].includes(q.instrument)&&Number.isInteger(q.total)&&q.total>=0&&q.total<=150,
 hypotheses:h=>h&&id(h.id)&&short(h.text,300)&&short(h.plan,500)&&(h.outcomes===undefined||Array.isArray(h.outcomes)&&h.outcomes.length<=30&&h.outcomes.every(outcome))
};
const names=Object.keys(validators),limits={entries:2000,questionnaires:300,hypotheses:100};
const seenId=s=>typeof s==='string'&&/^history-[a-f0-9]{64}-[a-z]+$/.test(s);
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function observatoryAdapter(runtime){
 const maps=Object.fromEntries(names.map(k=>[k,runtime.doc.getMap('observatory:'+k)]));
 const outcomes=runtime.doc.getMap('observatory:outcomes'),seen=runtime.doc.getMap('observatory:seen'),deleted=runtime.doc.getMap('observatory:deleted');
 const key=(...v)=>JSON.stringify(v);
 function insert(k,v){const copy=structuredClone(v);if(k==='hypotheses'){const list=copy.outcomes||[];delete copy.outcomes;for(const [i,o] of list.entries())outcomes.set(key(v.id,'legacy:'+i,canonical(o)),structuredClone(o));}maps[k].set(key(v.id,canonical(copy)),copy);}
 function group(k){const groups=new Map();for(const v of maps[k].values()){if(!groups.has(v.id))groups.set(v.id,[]);groups.get(v.id).push(v);}return groups;}
 return {
 read(){const data={version:1,historySeen:[...seen.keys()].sort()},conflicts=[];for(const k of names){data[k]=[];for(const [rid,variants] of group(k)){if(k==='entries'&&deleted.has(rid))continue;if(variants.length!==1){conflicts.push({collection:k,id:rid,variants:structuredClone(variants)});continue;}const record=structuredClone(variants[0]);if(k==='hypotheses'){const byId=new Map();for(const [encoded,o] of outcomes){const [hid,oid]=JSON.parse(encoded);if(hid!==rid)continue;if(!byId.has(oid))byId.set(oid,[]);byId.get(oid).push(o);}record.outcomes=[];for(const [oid,values] of byId){if(values.length===1)record.outcomes.push(structuredClone(values[0]));else conflicts.push({collection:'outcomes',id:rid,outcomeId:oid,variants:structuredClone(values)});}record.outcomes.sort((a,b)=>a.date.localeCompare(b.date)||canonical(a).localeCompare(canonical(b)));}data[k].push(record);}data[k].sort((a,b)=>a.id.localeCompare(b.id));}return {data,conflicts};},
 async importInitial(d){if(names.some(k=>maps[k].size)||seen.size||deleted.size||outcomes.size||d?.version!==1||names.some(k=>!Array.isArray(d[k])||d[k].length>limits[k]||!d[k].every(validators[k])||new Set(d[k].map(v=>v.id)).size!==d[k].length)||d.historySeen!==undefined&&(!Array.isArray(d.historySeen)||d.historySeen.length>100000||!d.historySeen.every(seenId)))throw Error('Invalid initial observatory');await runtime.save(()=>{for(const k of names)for(const v of d[k])insert(k,v);for(const s of d.historySeen||[])seen.set(s,true);});},
 async add(k,v){if(!Object.hasOwn(validators,k)||!validators[k](v)||group(k).has(v.id)||k==='entries'&&deleted.has(v.id))throw Error('Invalid or duplicate record');await runtime.save(()=>insert(k,v));},
 async appendOutcome(hid,oid,o){if(group('hypotheses').get(hid)?.length!==1||!id(oid)||oid.startsWith('legacy:')||!outcome(o))throw Error('Invalid outcome');const encoded=key(hid,oid,canonical(o));if(outcomes.has(encoded))return;await runtime.save(()=>outcomes.set(encoded,structuredClone(o)));},
 async markSeen(s){if(!seenId(s))throw Error('Invalid source reference');await runtime.save(()=>seen.set(s,true));},
 async removeEntry(rid){if(!group('entries').has(rid))throw Error('Unknown entry');await runtime.save(()=>deleted.set(rid,true));}
 };
}
