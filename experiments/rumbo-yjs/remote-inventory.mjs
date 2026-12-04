// Explicit, read-only remote inventory; no storage or migration writes.
export const ARCHIVES=['history','evolution','modules','favorites'];
export const COLLECTIONS={notes:'notes',training:'records'};
const BASE='https://rumbo-entrenador.jose-arial.workers.dev';
const idOk=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export function remoteReader(session,fetcher=fetch){
 if(!session?.available())throw Error('Abre el acceso privado');
 const secret=session.use();
 if(typeof secret!=='string'||!secret)throw Error('Sesión no disponible');
 const check=()=>{if(!session.available()||session.use()!==secret)throw Error('Sesión cambiada');};
 return async path=>{
  check();
  if(!/^\/(history|evolution|modules|favorites|notes|training)(\?cursor=[A-Za-z0-9%_+\-=]+)?$/.test(path))throw Error('Ruta inválida');
  const response=await fetcher(BASE+path,{method:'GET',headers:{Authorization:'Rumbo '+b64(new TextEncoder().encode(secret)),Accept:'application/json'},cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(30000)});
  check();
  if(!response.ok)throw Error('HTTP '+response.status);
  const raw=await response.text();
  if(raw.length>64*1024*1024)throw Error('Respuesta demasiado grande');
  const parsed=JSON.parse(raw);check();return parsed;
 };
}
export async function inventoryRemote(get){
 const report=[];
 for(const route of ARCHIVES){
  try{
   const ids=new Set(),cursors=new Set();let cursor=null,finished=false;
   for(let i=0;i<500;i++){
    const page=await get('/'+route+(cursor?'?cursor='+encodeURIComponent(cursor):''));
    if(!Array.isArray(page?.versions))throw Error('Listado incorrecto');
    for(const row of page.versions){if(!idOk(row?.id)||ids.has(row.id))throw Error('Identificador inválido o duplicado');ids.add(row.id);}
    cursor=page.cursor;
    if(cursor===null||cursor===undefined||cursor===''){finished=true;break;}
    if(typeof cursor!=='string'||cursor.length>1024||!/^[A-Za-z0-9+/=_-]+$/.test(cursor)||cursors.has(cursor))throw Error('Cursor inválido');
    cursors.add(cursor);
   }
   if(!finished)throw Error('Límite de páginas');
   report.push({route,status:'listed',count:ids.size,unit:'versions'});
  }catch{report.push({route,status:'unverified',count:null,unit:'versions'});}
 }
 for(const [route,field] of Object.entries(COLLECTIONS)){
  try{
   const response=await get('/'+route),rows=response?.[field];
   if(!Array.isArray(rows)||rows.length>=1000||rows.some(r=>!r||typeof r.id!=='string'||!r.id)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Colección inválida o posiblemente truncada');
   report.push({route,status:'listed',count:rows.length,unit:'records'});
  }catch{report.push({route,status:'unverified',count:null,unit:'records'});}
 }
 return {report,allListed:report.every(r=>r.status==='listed'),readyForCutover:false};
}
