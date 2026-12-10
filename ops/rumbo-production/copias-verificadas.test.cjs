'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');

async function main(){
  const source=fs.readFileSync(process.argv[2]||'docs/rumbo/copias.js','utf8');
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:'',type:'password',checked:false,disabled:false,files:[],textContent:'',handlers:{},addEventListener(n,f){this.handlers[n]=f;}});
    return elements.get(id);
  };
  const fixture={'rumbo-asistente-v1':{version:1,items:[],sessions:[]}};
  const blobs=[];
  let downloads=0,writes=0,confirmations=0,reloads=0;
  let protectedHistory=0;
  const context={
    document:{getElementById:element,createElement:()=>({click(){downloads++;}})},
    localStorage:{getItem:k=>Object.hasOwn(fixture,k)?JSON.stringify(fixture[k]):null,setItem(){writes++;},removeItem(){writes++;}},
    window:{RumboHistoryVault:{status:async()=>({archived:0,current:0}),protectCurrent:async()=>{protectedHistory++;}}},
    location:{reload(){reloads++;}},
    confirm(){confirmations++;return false;},
    TextEncoder,TextDecoder,crypto:webcrypto,Blob,atob,btoa,
    URL:{createObjectURL(b){blobs.push(b);return 'blob:test';},revokeObjectURL(){}},
    setTimeout(){},
    console
  };
  vm.runInNewContext(source,context);
  const a=element('backup-pass'),b=element('backup-repeat'),restore=element('backup-restore-pass'),exporter=element('backup-export'),status=element('backup-status');
  const set=(el,value)=>{el.value=value;el.handlers.input?.();};
  const pass='Prueba aislada 2026 con espacios';
  assert.equal(exporter.disabled,true);
  set(a,pass);set(b,'incorrecta');
  assert.equal(exporter.disabled,true);
  assert.match(element('backup-match').textContent,/no coinciden/);
  set(b,pass);
  assert.equal(exporter.disabled,false);
  element('backup-show').checked=true;
  element('backup-show').handlers.change();
  assert.equal(a.type,'text');assert.equal(restore.type,'text');
  element('backup-show').checked=false;
  element('backup-show').handlers.change();
  assert.equal(a.type,'password');
  await exporter.handlers.click();
  assert.equal(downloads,1);
  assert.equal(protectedHistory,1);
  assert.match(status.textContent,/descifrado comprobado automáticamente/);
  assert.equal(a.value,'');assert.equal(b.value,'');
  const file=blobs[0];
  const pack=JSON.parse(await file.text());
  const bytes=s=>Buffer.from(s,'base64');
  const material=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(pack.salt),iterations:250000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
  const plaintext=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:bytes(pack.iv)},key,bytes(pack.data));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(plaintext)).stores,fixture);
  element('backup-file').files=[file];restore.value=pass;
  await element('backup-verify').handlers.click();
  assert.match(status.textContent,/Copia verificada: cifrado y estructura correctos/);
  assert.equal(writes,0);assert.equal(confirmations,0);assert.equal(reloads,0);
  restore.value='contraseña diferente';
  await element('backup-verify').handlers.click();
  assert.match(status.textContent,/no permite descifrar/);
  assert.equal(writes,0);assert.equal(confirmations,0);
  restore.value=pass;
  await element('backup-import').handlers.click();
  assert.equal(confirmations,1);assert.equal(writes,0);assert.equal(reloads,0);
  const corrupted=bytes(pack.data);corrupted[0]^=1;
  element('backup-file').files=[new Blob([JSON.stringify({...pack,data:corrupted.toString('base64')})])];
  await element('backup-verify').handlers.click();
  assert.match(status.textContent,/no permite descifrar/);
  assert.equal(writes,0);
  fixture['rumbo-asistente-v1']={version:1,items:[]};
  set(a,pass);set(b,pass);
  await exporter.handlers.click();
  assert.equal(downloads,2);
  assert.match(status.textContent,/estructura no válida para restauración/);
  console.log('OK: coincidencia, visibilidad, exportación con autodescifrado, verificación independiente, frase incorrecta, archivo alterado, cancelación sin escrituras y aviso de estructura.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
