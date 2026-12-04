// Synthetic key derivation only. Separate domain from existing Rumbo backups.
const enc=new TextEncoder();
const prefix=enc.encode('rumbo:synthetic:sync-key:v1:');
export async function deriveSyncKey({secret,salt,crypto=globalThis.crypto}){
 if(typeof secret!=='string'||secret.length<12||secret.length>4096)throw Error('Recovery secret length invalid');
 if(!(salt instanceof Uint8Array)||salt.length!==32)throw Error('Expected 32-byte vault salt');
 const domainSalt=new Uint8Array(prefix.length+salt.length);
 domainSalt.set(prefix);domainSalt.set(salt,prefix.length);
 const bytes=enc.encode(secret);
 try{
  const material=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
  return await crypto.subtle.deriveKey({name:'PBKDF2',salt:domainSalt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }finally{bytes.fill(0);}
}
// Never generate a fresh salt independently on an already linked device.
export function newVaultSalt(crypto=globalThis.crypto){return crypto.getRandomValues(new Uint8Array(32));}
