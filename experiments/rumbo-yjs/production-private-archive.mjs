// Preserve exact encrypted legacy blobs in reversible, bounded fragments.
// Never decrypt, replace, or infer deletion of a legacy vault.
const keys=['rumbo-observatorio-encrypted-v1','rumbo-mi-espacio-draft-v1'];
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const hash=async (bytes,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export async function capturePrivateBlobs(storage,crypto=globalThis.crypto){
 const frozen=new Map(keys.map(k=>[k,storage.getItem(k)])),archives=[];
 for(const [key,raw] of frozen){
  if(raw===null)continue;
  const v=JSON.parse(raw),observatory=key===keys[0];
  if(!v||Object.keys(v).sort().join(',')!==(observatory?'cipher,iv,salt,version':'cipher,format,iv,salt')||(observatory?v.version!==1:v.format!==2)||typeof v.salt!=='string'||v.salt.length!==24||typeof v.iv!=='string'||v.iv.length!==16||typeof v.cipher!=='string'||v.cipher.length<24||![v.salt,v.iv,v.cipher].every(s=>/^[A-Za-z0-9+/]+={0,2}$/.test(s)))throw Error('Invalid encrypted legacy blob');
  const bytes=enc.encode(raw);
  if(bytes.length> 6*1024*1024)throw Error('Archive too large; retain original');
  const digest=await hash(bytes,crypto),parts=[];
  for(let offset=0;offset<bytes.length;offset+=36000){
   const slice=bytes.subarray(offset,offset+36000);
   const data=btoa(String.fromCharCode(...slice));
   parts.push({index:parts.length,data});
  }
  archives.push({key,digest,bytes:bytes.length,parts});
 }
 for(const [key,raw] of frozen)if(storage.getItem(key)!==raw)throw Error('Legacy source changed');
 return archives;
}
export async function restorePrivateBlob(archive,crypto=globalThis.crypto){
 if(!archive||!keys.includes(archive.key)||!/^[a-f0-9]{64}$/.test(archive.digest)||!Number.isInteger(archive.bytes)||archive.bytes<1||archive.bytes>6*1024*1024||!Array.isArray(archive.parts)||archive.parts.length!==Math.ceil(archive.bytes/36000))throw Error('Invalid archive');
 const bytes=new Uint8Array(archive.bytes);let offset=0;
 for(const [i,p] of archive.parts.entries()){
  if(p.index!==i||typeof p.data!=='string'||p.data.length>48000)throw Error('Invalid fragment');
  const part=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0));
  if(part.length!==Math.min(36000,archive.bytes-offset))throw Error('Invalid fragment length');
  bytes.set(part,offset);offset+=part.length;
 }
 if(await hash(bytes,crypto)!==archive.digest)throw Error('Archive digest mismatch');
 return dec.decode(bytes);
}
