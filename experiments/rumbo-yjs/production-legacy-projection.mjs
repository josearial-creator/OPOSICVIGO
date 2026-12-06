// Read-only projection of real legacy collections. Never infer deletion from absence.
// Stable record identifiers are independent of device and preserve every source field.
const collections={
 'rumbo-asistente-v1':{items:'id',sessions:'id'},
 'rumbo-organizacion-v1':{projects:'id',reviews:'date',plans:'week',parks:'id'},
 'rumbo-evolucion-v1':{real:'id',sessions:'id',goals:'id'},
 'rumbo-historial-importado-v1':{entries:'id'},
 'rumbo-rutinas-hoy-v1':{days:'map'},
 'rumbo-mi-camino-v1':{days:'map'},
 'rumbo-preparacion-v1':{units:'observation',totals:'map'},
 'rumbo-replica-v1':{notes:'map',favorites:'string'}
};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const enc=new TextEncoder();
export async function projectLegacyRecords(storage,crypto=globalThis.crypto){
 const frozen=new Map(Object.keys(collections).map(k=>[k,storage.getItem(k)]));
 const records=[],unmapped=[],absent=[],layouts=[];
 for(const [key,raw] of frozen){
  if(raw===null){absent.push(key);continue;}
  const value=JSON.parse(raw);
  if(!value||typeof value!=='object'||Array.isArray(value)||(!['rumbo-preparacion-v1','rumbo-replica-v1'].includes(key)&&value.version!==1))throw Error('Unsupported legacy format: '+key);
  const layout={source:key,fields:Object.keys(value),metadata:Object.entries(value).filter(([field])=>!Object.hasOwn(collections[key],field)),collections:[]};
  layouts.push(layout);
  for(const [field,idKey] of Object.entries(collections[key])){
   const rows=value[field];
   let pairs;
   if(idKey==='map'){
    if(!rows||typeof rows!=='object'||Array.isArray(rows))throw Error('Invalid map: '+field);
    pairs=Object.entries(rows);
   }else{
    if(!Array.isArray(rows))throw Error('Invalid collection: '+field);
    pairs=rows.map(row=>[idKey==='observation'?canonical(row):idKey==='string'?row:row?.[idKey],row]);
   }
   const ids=new Set(),order=[];
   layout.collections.push({field,map:idKey==='map',order});
   for(const [id,row] of pairs){
    if(typeof id!=='string'||!id||ids.has(id))throw Error('Invalid or duplicate record: '+field);
    if(idKey==='observation'&&(!row||typeof row!=='object'||Array.isArray(row)))throw Error('Invalid observation');
    if(idKey==='string'&&typeof row!=='string')throw Error('Invalid string record');
    ids.add(id);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(canonical([key,field,id])))),x=>x.toString(16).padStart(2,'0')).join('');
    const payload={source:key,collection:field,sourceId:id,record:JSON.parse(canonical(row))};
    const bytes=enc.encode(canonical(payload)).length;
    order.push({id,recordId:'legacy:'+digest});
    records.push({recordId:'legacy:'+digest,value:payload,bytes,withinConservativeLimit:bytes<=60000});
   }
  }
  for(const field of Object.keys(value))if(field!=='version'&&!Object.hasOwn(collections[key],field))unmapped.push({source:key,field});
 }
 for(const [key,raw] of frozen)if(storage.getItem(key)!==raw)throw Error('Legacy source changed');
 return {records,unmapped,absent,layouts,readyForCutover:false};
}

 // Rebuild every top-level field and array order; never apply to live storage.
export function reconstructLegacyRecords(projection){
 const index=new Map(projection.records.map(r=>[r.recordId,r.value]));
 if(index.size!==projection.records.length)throw Error('Duplicate projection record');
 const used=new Set(),result=Object.create(null);
 for(const layout of projection.layouts){
  if(!Object.hasOwn(collections,layout.source)||Object.hasOwn(result,layout.source))throw Error('Invalid layout source');
  const fields=new Map(layout.metadata);
  for(const c of layout.collections){
   if(fields.has(c.field)||!Object.hasOwn(collections[layout.source],c.field)||c.map!==(collections[layout.source][c.field]==='map'))throw Error('Invalid layout collection');
   const pairs=c.order.map(({id,recordId})=>{
    const v=index.get(recordId);
    if(!v||used.has(recordId)||v.source!==layout.source||v.collection!==c.field||v.sourceId!==id)throw Error('Missing or mismatched record');
    used.add(recordId);return [id,structuredClone(v.record)];
   });
   fields.set(c.field,c.map?Object.fromEntries(pairs):pairs.map(p=>p[1]));
  }
  if(new Set(layout.fields).size!==fields.size||layout.fields.length!==fields.size||layout.fields.some(f=>!fields.has(f)))throw Error('Incomplete layout');
  result[layout.source]=Object.fromEntries(layout.fields.map(f=>[f,structuredClone(fields.get(f))]));
 }
 if(used.size!==index.size)throw Error('Unreferenced record');
 return result;
}
