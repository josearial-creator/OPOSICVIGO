import {deriveSyncKey,newVaultSalt} from './sync-key.mjs';
// Synthetic linking manifest. Transfer only through an authenticated channel.
// A previously trusted vault identifier is required for subsequent linking.
const enc=new TextEncoder();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
function bytes(s,n){if(typeof s!=='string'||s.length!==2*n||!/^[a-f0-9]+$/.test(s))throw Error('Invalid manifest encoding');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16));}
const aad=m=>enc.encode(JSON.stringify(['rumbo:synthetic:vault-link:v1',m.vaultId,m.salt]));
const marker=enc.encode('rumbo:synthetic:vault-key-check:v1');
export async function createVault({secret,crypto=globalThis.crypto}){
 const salt=newVaultSalt(crypto),key=await deriveSyncKey({secret,salt,crypto});
 const m={version:1,vaultId:hex(crypto.getRandomValues(new Uint8Array(16))),salt:hex(salt)};
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(m)},key,marker);
 return {manifest:{...m,iv:hex(iv),check:hex(new Uint8Array(cipher))},key};
}
export async function linkVault({manifest,expectedVaultId,secret,crypto=globalThis.crypto}){
 if(manifest?.version!==1||manifest.vaultId!==expectedVaultId)throw Error('Unexpected vault');
 bytes(expectedVaultId,16);
 const m={vaultId:manifest.vaultId,salt:manifest.salt};
 const salt=bytes(m.salt,32),iv=bytes(manifest.iv,12),cipher=bytes(manifest.check,marker.length+16);
 const key=await deriveSyncKey({secret,salt,crypto});
 const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(m)},key,cipher));
 if(plain.length!==marker.length||plain.some((v,i)=>v!==marker[i]))throw Error('Invalid vault check');
 return key;
}
