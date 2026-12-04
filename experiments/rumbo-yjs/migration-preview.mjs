// Read-only inventory of legacy exports. Never writes browser storage or imports records.
const sources={
 'rumbo-asistente-v1':['items','sessions','priorityIds','energy','event','timer'],
 'rumbo-organizacion-v1':['projects','reviews','plans','parks'],
 'rumbo-evolucion-v1':['sessions','real','goals','draft'],
 'rumbo-rutinas-hoy-v1':['days'],
 'rumbo-mi-camino-v1':['days'],
 'rumbo-historial-importado-v1':['entries'],
 'rumbo-replica-v1':['favorites','notes']
};
const pending={
 'rumbo-asistente-v1':['priorityIds','energy','event','timer'],
 'rumbo-organizacion-v1':['reviews','plans','parks'],
 'rumbo-evolucion-v1':['draft'],
 'rumbo-historial-importado-v1':['entries'],
 'rumbo-replica-v1':['favorites','notes']
};
function count(v){return v===null||v===undefined?0:Array.isArray(v)?v.length:typeof v==='object'?Object.keys(v).length:1;}
async function hash(raw){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');}
export async function previewLegacy(storage){
 const rows=[];
 for(const [key,fields] of Object.entries(sources)){
  const raw=storage.getItem(key);
  if(raw===null){rows.push({key,status:'absent'});continue;}
  try{
   const value=JSON.parse(raw);
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid store');
   const counts=Object.fromEntries(fields.map(f=>[f,count(value[f])]));
   rows.push({key,status:'present',hash:await hash(raw),bytes:new TextEncoder().encode(raw).length,counts,pending:fields.filter(f=>(pending[key]||[]).includes(f)&&counts[f]>0)});
  }catch{rows.push({key,status:'invalid',hash:await hash(raw)});}
 }
 return {version:1,rows,manualSources:['Mi espacio: server notes and local encrypted drafts','Observatorio: unlocked vault export','Training and practice stores','Server-only records and synced favorites'],ready:false};
}
