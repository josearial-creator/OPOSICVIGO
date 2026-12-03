import test from 'node:test';
import assert from 'node:assert/strict';
import {planModuleSync} from '../docs/rumbo/modulos-versiones.mjs';
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
const task={id:'one',text:'Task',done:false},other={id:'two',text:'Other',done:false};
const modules=items=>({'rumbo-asistente-v1':{version:1,items}});
const base={id:a,parents:[],modules:modules([task,other])};
test('remote deletion and independent local edit merge without resurrection',()=>{
 const remote={id:b,parents:[a],modules:modules([other])};
 const result=planModuleSync([base,remote],{parents:[a],modules:modules([task,{...other,done:true}])});
 assert.equal(result.ok,true);assert.deepEqual(JSON.parse(JSON.stringify(result.modules)),modules([{...other,done:true}]));
});
test('unknown parent rejected',()=>assert.throws(()=>planModuleSync([{...base,parents:[c]}],{parents:[],modules:{}})));
test('divergent remote heads preserved',()=>assert.equal(planModuleSync([base,{...base,id:b,parents:[a]},{...base,id:c,parents:[a]}],{parents:[a],modules:base.modules}).ok,false));
test('first device imports absent module',()=>assert.equal(planModuleSync([base],{parents:[],modules:{}}).ok,true));
test('initial incompatible states do not overwrite',()=>assert.equal(planModuleSync([base],{parents:[],modules:modules([])}).ok,false));
