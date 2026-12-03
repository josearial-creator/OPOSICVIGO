// A separate user encryption passphrase, never the relay token.
// Public metadata is safe to export; the passphrase and key are not persisted.
export function newKeyMetadata(){return {version:1,algorithm:'PBKDF2-SHA256',iterations:600000,salt:Array.from(crypto.getRandomValues(new Uint8Array(16)))};}
export async function deriveEncryptionKey(passphrase,metadata){
 if(typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw Error('Use a separate encryption passphrase of at least 16 characters');
 if(metadata?.version!==1||metadata.algorithm!=='PBKDF2-SHA256'||metadata.iterations!==600000||!Array.isArray(metadata.salt)||metadata.salt.length!==16||metadata.salt.some(x=>!Number.isInteger(x)||x<0||x>255))throw Error('Unsupported key metadata');
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:Uint8Array.from(metadata.salt),iterations:metadata.iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
