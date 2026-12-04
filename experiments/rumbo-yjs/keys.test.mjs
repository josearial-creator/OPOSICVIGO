import test from 'node:test';
import assert from 'node:assert/strict';
import {newKeyMetadata,deriveEncryptionKey} from './keys.mjs';
test('two devices derive compatible non-exportable keys from shared public metadata',async()=>{
 const metadata=newKeyMetadata(),pass='synthetic passphrase for testing only';
 const a=await deriveEncryptionKey(pass,metadata),b=await deriveEncryptionKey(pass,JSON.parse(JSON.stringify(metadata)));
 assert.equal(a.extractable,false);assert.equal(b.extractable,false);
 const iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode('SYNTHETIC PRIVATE DATA');
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},a,plain);
 assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},b,cipher)),plain);
 const wrong=await deriveEncryptionKey('different synthetic passphrase',metadata);
 await assert.rejects(crypto.subtle.decrypt({name:'AES-GCM',iv},wrong,cipher));
 assert.equal(JSON.stringify(metadata).includes(pass),false);
});
test('invalid metadata and weak short passphrases fail closed',async()=>{
 const metadata=newKeyMetadata();
 await assert.rejects(deriveEncryptionKey('short',metadata));
 await assert.rejects(deriveEncryptionKey('synthetic passphrase for testing only',{...metadata,iterations:1}));
 await assert.rejects(deriveEncryptionKey('synthetic passphrase for testing only',{...metadata,salt:[1]}));
});
