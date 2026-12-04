// Immutable encrypted-runtime archive of explicitly allowed legacy data stores.
export const LEGACY_KEYS=Object.freeze(['rumbo-replica-v1','rumbo-asistente-v1','rumbo-organizacion-v1','rumbo-evolucion-v1','rumbo-historial-importado-v1','rumbo-rutinas-hoy-v1','rumbo-mi-camino-v1','rumbo-observatorio-encrypted-v1','rumbo-mi-espacio-draft-v1','rumbo-preparacion-v1']);
const hash=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');
export function legacyArchive(runtime){
 const map=runtime.doc.getMap('migration:legacy-archive');
 async function capture(storage){
  const prepared=[];
  for(const key of LEGACY_KEYS){
   const raw=storage.getItem(key);if(raw===null)continue;
   if(typeof raw!=='string')throw Error('Invalid legacy storage');
   const bytes=new TextEncoder().encode(raw).length;
   if(bytes>4*1024*1024)throw Error('Legacy store exceeds capture limit: '+key);
   const digest=await hash(raw);
   prepared.push({key,digest,bytes,raw});
  }
  // Reject changing source rather than silently reporting an inconsistent snapshot.
  for(const row of prepared)if(storage.getItem(row.key)!==row.raw)throw Error('Legacy source changed during capture');
  for(const key of LEGACY_KEYS)if(!prepared.some(r=>r.key===key)&&storage.getItem(key)!==null)throw Error('Legacy source changed during capture');
  await runtime.save(()=>{for(const row of prepared){const id=JSON.stringify([row.key,row.digest]);if(!map.has(id))map.set(id,row);}});
  for(const row of prepared){const stored=map.get(JSON.stringify([row.key,row.digest]));if(!stored||stored.raw!==row.raw||await hash(stored.raw)!==row.digest)throw Error('Archive verification failed');}
  return prepared.map(({raw,...summary})=>summary);
 }
 function inventory(){return [...map.values()].map(({raw,...summary})=>structuredClone(summary)).sort((a,b)=>a.key.localeCompare(b.key)||a.digest.localeCompare(b.digest));}
 async function recover(key,digest){if(!LEGACY_KEYS.includes(key))throw Error('Unsupported store');const row=map.get(JSON.stringify([key,digest]));if(!row||await hash(row.raw)!==digest)throw Error('Archive absent or invalid');return row.raw;}
 return {capture,inventory,recover};
}
