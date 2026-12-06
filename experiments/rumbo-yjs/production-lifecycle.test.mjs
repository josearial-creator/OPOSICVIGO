import test from 'node:test';
import assert from 'node:assert/strict';
import {attachProductionLifecycle} from './production-lifecycle.mjs';
function fixture(){
 let available=false,timer,opens=0,closes=0,ticks=0;
 const listeners=new Set(),win=new EventTarget(),doc=new EventTarget();
 doc.hidden=false;win.setInterval=fn=>{timer=fn;return 1;};win.clearInterval=()=>{timer=null;};
 const legacySession={available:()=>available,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
 const set=value=>{available=value;for(const fn of listeners)fn(value);};
 const open=async()=>{opens++;return {async tick(){ticks++;return {state:'synced'};},async close(){closes++;},async queue(){return 'queued';},async read(){return {cursor:0};}};};
 return {win,doc,legacySession,set,open,fire:()=>timer?.(),counts:()=>({opens,closes,ticks})};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('existing session controls start, periodic tick, reconnect and safe close',async()=>{
 const f=fixture(),l=attachProductionLifecycle(f);
 await l.ready();assert.deepEqual(f.counts(),{opens:0,closes:0,ticks:0});
 f.set(true);await l.ready();await settle();assert.equal(f.counts().ticks,1);
 f.doc.hidden=true;f.fire();await settle();assert.equal(f.counts().ticks,1);
 f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));await settle();assert.equal(f.counts().ticks,2);
 f.win.dispatchEvent(new Event('online'));await settle();assert.equal(f.counts().ticks,3);
 assert.equal(await l.queue({}),'queued');await settle();
 f.set(false);await assert.rejects(l.queue({}),/unavailable/);await l.ready();assert.equal(f.counts().closes,1);
 await l.close();f.set(true);f.fire();await settle();assert.equal(f.counts().opens,1);
});
test('late session open after logout is closed without sync',async()=>{
 const f=fixture();let release,started;
 const began=new Promise(r=>started=r);
 const open=async()=>{started();await new Promise(r=>release=r);return f.open();};
 const l=attachProductionLifecycle({...f,open});
 f.set(true);await began;f.set(false);release();await l.ready();await settle();
 assert.deepEqual(f.counts(),{opens:1,closes:1,ticks:0});await l.close();
});
test('rapid relogin cannot use previous session while transition pending',async()=>{
 const f=fixture(),l=attachProductionLifecycle(f);f.set(true);await l.ready();await settle();
 f.set(false);f.set(true);await assert.rejects(l.queue({}),/unavailable/);
 await l.ready();assert.equal(await l.queue({}),'queued');await l.close();assert.equal(f.counts().closes,2);
});
