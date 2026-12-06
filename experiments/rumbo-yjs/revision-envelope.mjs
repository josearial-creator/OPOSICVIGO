import {createRevision} from './record-revisions.mjs';
// Synthetic protocol only. Caller supplies a dedicated, nonextractable AES key.
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const domainFor=mode=>{
 if(!['synthetic','production'].includes(mode))throw Error('Invalid envelope mode');
 return enc.encode('rumbo:'+mode+':revision-envelope:v1');
};
const max=262144;
function requireKey(key){
 if(key?.type!=='secret'||key.algorithm?.name!=='AES-GCM'||key.algorithm.length!==256||key.extractable||!key.usages.includes('encrypt')||!key.usages.includes('decrypt'))throw Error('Dedicated nonextractable AES-256-GCM key required');
}
export async function envelopeId(bytes,crypto=globalThis.crypto){
 if(!(bytes instanceof Uint8Array)||bytes.length<29||bytes.length>max)throw Error('Invalid envelope length');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function sealRevision(revision,key,crypto=globalThis.crypto,mode='synthetic'){
 const domain=domainFor(mode);
 requireKey(key);
 const plain=enc.encode(JSON.stringify(createRevision(revision)));
 if(plain.length+28>max)throw Error('Revision exceeds envelope limit');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:domain,tagLength:128},key,plain));
 const bytes=new Uint8Array(iv.length+cipher.length);bytes.set(iv);bytes.set(cipher,12);
 return {bytes,id:await envelopeId(bytes,crypto)};
}
export async function openRevision(bytes,expectedId,key,crypto=globalThis.crypto,mode='synthetic'){
 const domain=domainFor(mode);
 requireKey(key);
 if(typeof expectedId!=='string'||!/^[a-f0-9]{64}$/.test(expectedId))throw Error('Invalid envelope identifier');
 if(!(bytes instanceof Uint8Array)||bytes.length<29||bytes.length>max)throw Error('Invalid envelope length');
 const snapshot=new Uint8Array(bytes);
 if(await envelopeId(snapshot,crypto)!==expectedId)throw Error('Envelope digest mismatch');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:snapshot.subarray(0,12),additionalData:domain,tagLength:128},key,snapshot.subarray(12));
 return {envelopeId:expectedId,revision:createRevision(JSON.parse(dec.decode(plain)))};
}
