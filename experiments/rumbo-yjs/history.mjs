// Preserve every original imported record, including conflicting versions.
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const valid=x=>x&&typeof x==='object'&&['reflection','situation','quick'].includes(x.kind)&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=260&&typeof x.date==='string'&&typeof x.title==='string'&&x.payload&&typeof x.payload==='object'&&!Array.isArray(x.payload);
export function historyAdapter(runtime){
 const map=runtime.doc.getMap('history:imported');
 async function merge(store){
  if(store?.version!==1||!Array.isArray(store.entries)||store.entries.length>5000||!store.entries.every(valid))throw Error('Invalid imported history');
  const prepared=store.entries.map(x=>[JSON.stringify([x.id,canonical(x)]),structuredClone(x)]);
  await runtime.save(()=>{for(const [key,value] of prepared)if(!map.has(key))map.set(key,value);});
 }
 function read(){
  const grouped=new Map();
  for(const entry of map.values()){if(!grouped.has(entry.id))grouped.set(entry.id,[]);grouped.get(entry.id).push(structuredClone(entry));}
  const entries=[],conflicts=[];
  for(const [id,variants] of grouped){if(variants.length===1)entries.push(variants[0]);else conflicts.push({id,variants});}
  entries.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  return {data:{version:1,entries},conflicts,totalVariants:map.size};
 }
 return {merge,read};
}
