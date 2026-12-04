import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openRevisionStore,readRevisionStore,commitPage} from './revision-store.mjs';
const a={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic'},at:'2026-12-04T17:00:00Z'};
const b={...a,revisionId:'b',parents:['a'],value:{text:'edited'}};
function page(expectedCursor,seq,revision){
 const id=seq.toString(16).padStart(64,'0');
 return {expectedCursor,page:{updates:[{seq,id}],cursor:seq,more:false},decoded:[{envelopeId:id,revision}]};
}
test('revision and cursor persist together after reopening',async()=>{
 const factory=new IDBFactory(),db=await openRevisionStore(factory);
 await commitPage(db,page(0,1,a));db.close();
 const reopened=await openRevisionStore(factory);
 const state=await readRevisionStore(reopened);
 assert.equal(state.cursor,1);assert.equal(state.revisions[0].revisionId,'a');reopened.close();
});
test('invalid update preserves existing state and cursor',async()=>{
 const db=await openRevisionStore(new IDBFactory());
 await commitPage(db,page(0,1,a));
 const before=await readRevisionStore(db);
 await assert.rejects(commitPage(db,page(1,2,{...a,value:{text:'collision'}})),/collision/);
 assert.deepEqual(await readRevisionStore(db),before);db.close();
});
test('concurrent clients cannot both advance from the same cursor',async()=>{
 const factory=new IDBFactory(),db=await openRevisionStore(factory),other=await openRevisionStore(factory);
 await commitPage(db,page(0,1,a));
 const results=await Promise.allSettled([commitPage(db,page(1,2,b)),commitPage(other,page(1,3,{...b,revisionId:'c'}))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.match(results.find(x=>x.status==='rejected').reason.message,/Cursor changed/);
 assert.equal((await readRevisionStore(db)).revisions.length,2);
 db.close();other.close();
});
test('refuses production database names',async()=>{
 await assert.rejects(openRevisionStore(new IDBFactory(),'rumbo-production'),/isolated/);
});
