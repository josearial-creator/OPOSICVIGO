const ids=['planificar','estudiar','revisar'];
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const pause=p=>p&&typeof p.at==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(p.at)&&Number.isFinite(Date.parse(p.at))&&['seguir','cambiar'].includes(p.decision);
const valid=v=>v&&Array.isArray(v.routines)&&v.routines.every(x=>ids.includes(x))&&new Set(v.routines).size===v.routines.length&&Array.isArray(v.pauses)&&v.pauses.length<=100&&v.pauses.every(pause);
export function routinesAdapter(runtime){
 const checks=runtime.doc.getMap('routines:checks'),pauses=runtime.doc.getMap('routines:pauses'),days=runtime.doc.getMap('routines:days');
 const key=(...x)=>JSON.stringify(x);
 function putPause(d,p){pauses.set(key(d,p.at,p.decision),structuredClone(p));}
 return {
 read(){const result={version:1,days:{}};for(const d of [...days.keys()].sort()){const records=[...pauses.entries()].filter(([k])=>JSON.parse(k)[0]===d).map(([,v])=>structuredClone(v)).sort((a,b)=>a.at.localeCompare(b.at)||a.decision.localeCompare(b.decision));result.days[d]={routines:ids.filter(i=>checks.get(key(d,i))===true),pauses:records};}return result;},
 async importInitial(s){if(days.size||s?.version!==1||!s.days||typeof s.days!=='object'||Array.isArray(s.days)||Object.keys(s.days).length>730||!Object.entries(s.days).every(([d,v])=>day(d)&&valid(v)))throw Error('Invalid initial routines');await runtime.save(()=>{for(const [d,v] of Object.entries(s.days)){days.set(d,true);for(const i of v.routines)checks.set(key(d,i),true);for(const p of v.pauses)putPause(d,p);}});},
 async set(d,i,checked){if(!day(d)||!ids.includes(i)||typeof checked!=='boolean')throw Error('Invalid routine');await runtime.save(()=>{days.set(d,true);checks.set(key(d,i),checked);});},
 async appendPause(d,p){if(!day(d)||!pause(p))throw Error('Invalid pause');await runtime.save(()=>{days.set(d,true);putPause(d,p);});}
 };
}
