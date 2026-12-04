import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryRemote,remoteReader} from './remote-inventory.mjs';
test('inventory counts distinct remote versions and records without retrieving snapshot contents',async()=>{
 const paths=[];
 const report=await inventoryRemote(async path=>{paths.push(path);if(path==='/notes')return {notes:[{id:'one',text:'private synthetic'}]};if(path==='/training')return {records:[]};if(path==='/history')return {versions:[{id:'a'.repeat(64)}],cursor:'page2'};if(path==='/history?cursor=page2')return {versions:[{id:'b'.repeat(64)}],cursor:null};return {versions:[],cursor:null};});
 assert.equal(report.allListed,true);assert.equal(report.readyForCutover,false);assert.equal(report.report[0].count,2);assert.equal(report.report[4].count,1);assert.ok(!JSON.stringify(report).includes('private synthetic'));assert.equal(paths.length,7);
});
test('partial errors, duplicate versions and collection limit never count as verified',async()=>{
 const r=await inventoryRemote(async path=>{if(path==='/notes')return {notes:Array.from({length:1000},(_,i)=>({id:String(i)}))};if(path==='/training')throw Error('offline');return {versions:[{id:'a'.repeat(64)},{id:'a'.repeat(64)}],cursor:null};});
 assert.equal(r.allListed,false);assert.ok(r.report.every(x=>x.status==='unverified'&&x.count===null));
});
test('reader sends only GET to fixed origin and stops after session change',async()=>{
 let pass='synthetic';let count=0;const session={available:()=>true,use:()=>pass};
 const get=remoteReader(session,async(url,init)=>{count++;assert.equal(url,'https://rumbo-entrenador.jose-arial.workers.dev/notes');assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Rumbo '+btoa(pass));return new Response('{"notes":[]}');});
 await get('/notes');await assert.rejects(get('/notes/other'));pass='changed';await assert.rejects(get('/notes'));assert.equal(count,1);
});
