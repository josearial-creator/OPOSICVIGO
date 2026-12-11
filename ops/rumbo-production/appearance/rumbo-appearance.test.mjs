import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const code=fs.readFileSync(new URL('./rumbo-appearance.js',import.meta.url),'utf8');
test('Theme preference persists, follows system only in automatic mode, and is isolated from other storage',()=>{
 const values=new Map([['private-key','untouched']]);
 function boot(dark=false){
  const root={dataset:{},style:{}},events={},mediaEvents={},groupEvents={},radios=['light','dark','system'].map(value=>({name:'rumbo-appearance',value,checked:false}));
  const status={},meta={setAttribute(){}},media={matches:dark,addEventListener:(k,v)=>mediaEvents[k]=v};
  const context={document:{documentElement:root,readyState:'complete',querySelector:()=>meta,querySelectorAll:()=>radios,getElementById:id=>id==='rumbo-appearance-options'?{addEventListener:(k,v)=>groupEvents[k]=v}:status},window:{matchMedia:()=>media,addEventListener:(k,v)=>events[k]=v},localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}};
  vm.runInNewContext(code,context);
  return {root,media,radios,choose:value=>groupEvents.change({target:radios.find(r=>r.value===value)}),changeSystem:value=>{media.matches=value;mediaEvents.change();},events};
 }
 const a=boot(true);assert.equal(a.root.dataset.rumboTheme,'dark');
 a.choose('light');assert.equal(a.root.dataset.rumboTheme,'light');
 a.changeSystem(true);assert.equal(a.root.dataset.rumboTheme,'light');
 const b=boot(true);assert.equal(b.root.dataset.rumboTheme,'light');
 b.choose('dark');assert.equal(b.root.dataset.rumboTheme,'dark');
 a.events.storage({key:'rumbo-appearance-v1'});assert.equal(a.root.dataset.rumboTheme,'dark');
 b.choose('system');b.changeSystem(false);assert.equal(b.root.dataset.rumboTheme,'light');
 assert.equal(values.get('private-key'),'untouched');
 assert.equal(values.size,2);
});
