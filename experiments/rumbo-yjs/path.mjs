const limits={plan:1,start:1,study:3,stop:2,return:2,meal:1,exercise:1,family:1,rest:1};
const weights={plan:10,start:10,study:10,stop:20,return:20,meal:10,exercise:15,family:15,rest:10};
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const plan=p=>Array.isArray(p)&&p.length<=3&&p.every(x=>typeof x==='string'&&x.trim().length>0&&x.length<=180);
const valid=d=>d&&plan(d.plan)&&typeof d.difficult==='boolean'&&d.counts&&typeof d.counts==='object'&&!Array.isArray(d.counts)&&Object.entries(d.counts).every(([k,n])=>Object.hasOwn(limits,k)&&Number.isInteger(n)&&n>=0&&n<=limits[k])&&(!d.counts.plan||d.plan.length>0)&&(!d.difficult||d.counts.return>0);
export const points=d=>Math.min(100,Object.entries(weights).reduce((n,[id,w])=>n+(d.counts[id]||0)*w,0));
export function pathAdapter(runtime){
 const days=runtime.doc.getMap('path:days'),plans=runtime.doc.getMap('path:plans'),events=runtime.doc.getMap('path:events'),difficult=runtime.doc.getMap('path:difficult');
 const key=(...x)=>JSON.stringify(x);
 function readDay(d){const counts={};for(const [k,v] of events){const [date,id]=JSON.parse(k);if(date===d&&v===true)counts[id]=Math.min(limits[id],(counts[id]||0)+1);}
 const p=structuredClone(plans.get(d)||[]);return {plan:p,counts,difficult:difficult.get(d)===true};}
 return {
 read(){return {version:1,days:Object.fromEntries([...days.keys()].sort().map(d=>[d,readDay(d)]))};},
 async importInitial(s){if(days.size||s?.version!==1||!s.days||typeof s.days!=='object'||Array.isArray(s.days)||!Object.entries(s.days).every(([d,v])=>day(d)&&valid(v)))throw Error('Invalid initial path');await runtime.save(()=>{for(const [d,v] of Object.entries(s.days)){days.set(d,true);plans.set(d,structuredClone(v.plan));for(const [id,n] of Object.entries(v.counts))for(let i=0;i<n;i++)events.set(key(d,id,'legacy:'+i),true);if(v.difficult)difficult.set(d,true);}});},
 async setPlan(d,p){if(!day(d)||!plan(p)||!p.length)throw Error('Invalid plan');await runtime.save(()=>{days.set(d,true);plans.set(d,structuredClone(p));events.set(key(d,'plan','legacy:0'),true);});},
 async record(d,id,eventId){if(!day(d)||!Object.hasOwn(limits,id)||id==='plan'||typeof eventId!=='string'||!eventId||eventId.startsWith('legacy:'))throw Error('Invalid activity');const k=key(d,id,eventId);if(events.has(k))return;if((readDay(d).counts[id]||0)>=limits[id])throw Error('Daily activity limit');await runtime.save(()=>{days.set(d,true);events.set(k,true);});},
 async markDifficult(d){if(!day(d)||!readDay(d).counts.return)throw Error('Record a return first');await runtime.save(()=>difficult.set(d,true));}
 };
}
