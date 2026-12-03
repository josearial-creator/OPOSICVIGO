import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticSync} from './automatic.mjs';
function environment(){
 const win=new EventTarget(),document=new EventTarget();document.hidden=false;
 const timers=new Map();let id=0;
 Object.assign(win,{navigator:{onLine:true},document,setTimeout(fn){timers.set(++id,{fn,repeat:false});return id;},clearTimeout(i){timers.delete(i);},setInterval(fn){timers.set(++id,{fn,repeat:true});return id;},clearInterval(i){timers.delete(i);}});
 async function tick(repeat=false){for(const [i,t] of [...timers])if(t.repeat===repeat){if(!t.repeat)timers.delete(i);t.fn();}await new Promise(r=>setImmediate(r));}
 return {win,document,tick,timers};
}
test('automatic initial, edit, reconnect, visibility and periodic sync without button',async()=>{
 const e=environment(),doc=new Y.Doc();let calls=0;
 const a=automaticSync({doc,client:{async sync(){calls++;}},win:e.win});
 try{
  await e.tick();assert.equal(calls,1);
  doc.getMap('tasks').set('a','ficticia');await e.tick();assert.equal(calls,2);
  e.win.navigator.onLine=false;doc.getMap('tasks').set('b','offline');await e.tick();assert.equal(calls,2);
  e.win.navigator.onLine=true;e.win.dispatchEvent(new Event('online'));await e.tick();assert.equal(calls,3);
  e.document.hidden=true;doc.getMap('tasks').set('c','hidden');await e.tick();assert.equal(calls,3);
  e.document.hidden=false;e.document.dispatchEvent(new Event('visibilitychange'));await e.tick();assert.equal(calls,4);
  await e.tick(true);await e.tick();assert.equal(calls,5);
  a.stop();doc.getMap('tasks').set('d','stopped');await e.tick();assert.equal(calls,5);assert.equal(e.timers.size,0);
 }finally{a.stop();doc.destroy();}
});
test('failed synchronization retries on next periodic check',async()=>{
 const e=environment(),doc=new Y.Doc(),status=[];let calls=0;
 const a=automaticSync({doc,client:{async sync(){if(++calls===1)throw Error('offline');}},win:e.win,onStatus:s=>status.push(s)});
 try{await e.tick();assert.deepEqual(status,['syncing','pending']);await e.tick(true);await e.tick();assert.deepEqual(status,['syncing','pending','syncing','verified']);}
 finally{a.stop();doc.destroy();}
});
