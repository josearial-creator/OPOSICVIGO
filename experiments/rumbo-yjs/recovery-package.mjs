import {deriveEncryptionKey} from './keys.mjs';
import {LEGACY_KEYS} from './legacy-archive.mjs';
const utf8=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const from64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const hash=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');
const MAX=48*1024*1024;
// Export only the explicitly inventoried stores. No credentials, device IDs or remote requests.
export async function makeRecoveryPackage({metadata,passphrase,records}){
 const key=await deriveEncryptionKey(passphrase,metadata);
 const rows=[];
 for(const [name,raw] of records){
  if(!LEGACY_KEYS.includes(name)||typeof raw!=='string'||utf8.encode(raw).length>4*1024*1024)throw Error('Invalid recovery source');
  rows.push({name,raw,digest:await hash(raw)});
 }
 if(!rows.length||new Set(rows.map(r=>r.name)).size!==rows.length)throw Error('Invalid recovery inventory');
 const plain=utf8.encode(JSON.stringify({version:1,rows}));
 if(plain.length>MAX)throw Error('Recovery package too large');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode('rumbo-local-recovery-v1')},key,plain);
 return {format:'rumbo-local-recovery-v1',metadata,iv:b64(iv),cipher:b64(new Uint8Array(cipher))};
}
export async function verifyRecoveryPackage(bundle,passphrase){
 if(bundle?.format!=='rumbo-local-recovery-v1'||typeof bundle.cipher!=='string'||bundle.cipher.length>Math.ceil((MAX+16)/3)*4||typeof bundle.iv!=='string'||bundle.iv.length!==16)throw Error('Invalid recovery package');
 const key=await deriveEncryptionKey(passphrase,bundle.metadata);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(bundle.iv),additionalData:utf8.encode(bundle.format)},key,from64(bundle.cipher));
 const value=JSON.parse(decoder.decode(plain));
 if(value.version!==1||!Array.isArray(value.rows)||!value.rows.length||value.rows.length>LEGACY_KEYS.length)throw Error('Invalid recovery contents');
 const seen=new Set(),records=new Map(),inventory=[];
 for(const row of value.rows){
  if(!LEGACY_KEYS.includes(row.name)||seen.has(row.name)||typeof row.raw!=='string'||utf8.encode(row.raw).length>4*1024*1024||await hash(row.raw)!==row.digest)throw Error('Invalid recovery record');
  seen.add(row.name);records.set(row.name,row.raw);inventory.push({key:row.name,bytes:utf8.encode(row.raw).length,digest:row.digest});
 }
 return {records,inventory};
}
