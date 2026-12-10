// Separate authenticated local container. The vault key remains nonextractable.
const obsLocalFormat='rumbo-observatory-modern-v1';
const obsLocalEnc=new TextEncoder(),obsLocalDec=new TextDecoder('utf-8',{fatal:true});
const obsLocalScope=/^[a-f0-9]{32}:[a-f0-9]{64}$/;
function obsLocal64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function obsLocalBytes(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0));}
function obsLocalContext(key,scope){
 if(!obsLocalScope.test(scope)||key?.type!=='secret'||key.extractable!==false||key.algorithm?.name!=='AES-GCM'||key.algorithm.length!==256||!key.usages.includes('encrypt')||!key.usages.includes('decrypt'))throw Error('Clave moderna no disponible');
 return obsLocalEnc.encode(obsLocalFormat+':'+scope);
}
export async function sealModernObservatory({key,scope,state,crypto=globalThis.crypto}){
 const aad=obsLocalContext(key,scope),data=obsLocalEnc.encode(JSON.stringify(state));
 if(data.length>3*1024*1024)throw Error('Contenedor demasiado grande; conserva la copia anterior');
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,data);
 return JSON.stringify({format:obsLocalFormat,scope,iv:obsLocal64(iv),cipher:obsLocal64(new Uint8Array(cipher))});
}
export async function openModernObservatory({key,scope,raw,crypto=globalThis.crypto}){
 const aad=obsLocalContext(key,scope);
 if(typeof raw!=='string'||raw.length>5*1024*1024)throw Error('Contenedor incompatible');
 const row=JSON.parse(raw);
 if(row.format!==obsLocalFormat||row.scope!==scope||typeof row.iv!=='string'||row.iv.length!==16||typeof row.cipher!=='string'||row.cipher.length<24)throw Error('Contenedor de otro acceso');
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:obsLocalBytes(row.iv),additionalData:aad},key,obsLocalBytes(row.cipher));
 return JSON.parse(obsLocalDec.decode(data));
}
