import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const tasks=d=>d.getMap('tasks');
function add(d,id,text){const m=new Y.Map();m.set('text',text);m.set('done',false);m.set('deleted',false);tasks(d).set(id,m);}
function connect(a,b){const x=Y.encodeStateAsUpdate(a,Y.encodeStateVector(b));const y=Y.encodeStateAsUpdate(b,Y.encodeStateVector(a));Y.applyUpdate(a,y);Y.applyUpdate(b,x);}
function pair(){const a=new Y.Doc(),b=new Y.Doc();add(a,'a','Ficticia A');connect(a,b);return [a,b];}
test('PC to mobile and back',()=>{const [a,b]=pair();add(b,'b','Ficticia B');connect(a,b);assert.equal(tasks(a).get('b').get('text'),'Ficticia B');assert.deepEqual(tasks(a).toJSON(),tasks(b).toJSON());});
test('offline independent edits converge',()=>{const [a,b]=pair();tasks(a).get('a').set('done',true);tasks(b).get('a').set('text','Editada');connect(a,b);assert.equal(tasks(a).get('a').get('done'),true);assert.equal(tasks(a).get('a').get('text'),'Editada');assert.deepEqual(tasks(a).toJSON(),tasks(b).toJSON());});
test('repeated and reordered updates converge',()=>{const a=new Y.Doc(),b=new Y.Doc(),u=[];a.on('update',x=>u.push(x));add(a,'a','A');tasks(a).get('a').set('done',true);for(const x of [...u].reverse().concat(u))Y.applyUpdate(b,x);assert.deepEqual(tasks(a).toJSON(),tasks(b).toJSON());});
test('tombstone preserved during concurrent edit',()=>{const [a,b]=pair();tasks(a).get('a').set('deleted',true);tasks(b).get('a').set('text','Editada offline');connect(a,b);assert.equal(tasks(a).get('a').get('deleted'),true);assert.equal(tasks(b).get('a').get('deleted'),true);});
test('encrypted update roundtrip and authentication failure',async()=>{const [a]=pair(),raw=Y.encodeStateAsUpdate(a);const key=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);const iv=webcrypto.getRandomValues(new Uint8Array(12));const ciphertext=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,raw);const restored=new Y.Doc();Y.applyUpdate(restored,new Uint8Array(await webcrypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext)));assert.deepEqual(tasks(a).toJSON(),tasks(restored).toJSON());const corrupted=new Uint8Array(ciphertext);corrupted[0]^=1;await assert.rejects(webcrypto.subtle.decrypt({name:'AES-GCM',iv},key,corrupted));});
