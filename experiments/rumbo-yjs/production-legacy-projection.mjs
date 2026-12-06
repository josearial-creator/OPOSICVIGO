// Read-only projection of real legacy collections. Never infer deletion from absence.
// Stable record identifiers are independent of device and preserve every source field.
const collections={
 'rumbo-asistente-v1':{items:'id',sessions:'id'},
 'rumbo-organizacion-v1':{projects:'id',reviews:'date',plans:'week',parks:'id'}
};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const enc=new TextEncoder();
export async function projectLegacyRecords(storage,crypto=globalThis.crypto){
 const frozen=new Map(Object.keys(collections).map(k=>[k,storage.getItem(k)]));
 const records=[],unmapped=[],absent=[];
 for(const [key,raw] of frozen){
  if(raw===null){absent.push(key);continue;}
  const value=JSON.parse(raw);
  if(!value||value.version!==1)throw Error('Unsupported legacy format: '+key);
  for(const [field,idKey] of Object.entries(collections[key])){
   const rows=value[field];
   if(!Array.isArray(rows))throw Error('Invalid collection: '+field);
   const ids=new Set();
   for(const row of rows){
    const id=row?.[idKey];
    if(typeof id!=='string'||!id||ids.has(id))throw Error('Invalid or duplicate record: '+field);
    ids.add(id);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(canonical([key,field,id])))),x=>x.toString(16).padStart(2,'0')).join('');
    const payload={source:key,collection:field,sourceId:id,record:JSON.parse(canonical(row))};
    const bytes=enc.encode(canonical(payload)).length;
    records.push({recordId:'legacy:'+digest,value:payload,bytes,withinConservativeLimit:bytes<=60000});
   }
  }
  for(const field of Object.keys(value))if(field!=='version'&&!Object.hasOwn(collections[key],field))unmapped.push({source:key,field});
 }
 for(const [key,raw] of frozen)if(storage.getItem(key)!==raw)throw Error('Legacy source changed');
 return {records,unmapped,absent,readyForCutover:false};
}
