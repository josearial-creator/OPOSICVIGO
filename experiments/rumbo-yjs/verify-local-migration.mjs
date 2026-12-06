import {LEGACY_KEYS} from './legacy-archive.mjs';
// Read-only comparison of complete original and recovered stores.
// No application writes, network requests or cutover authorization.
export async function verifyLocalMigration({source,target,crypto=globalThis.crypto}){
 const enc=new TextEncoder();
 const capture=storage=>LEGACY_KEYS.map(key=>{
  const raw=storage.getItem(key);
  if(raw!==null&&(typeof raw!=='string'||enc.encode(raw).length>4*1024*1024))throw Error('Invalid source: '+key);
  return [key,raw];
 });
 const before=capture(source),after=capture(target);
 const digest=async raw=>raw===null?null:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
 const rows=[];
 for(let i=0;i<before.length;i++){
  const [key,a]=before[i],b=after[i][1];
  const sourceHash=await digest(a),targetHash=await digest(b);
  rows.push({key,sourceHash,targetHash,status:a===b?'equal':a===null?'unexpected':b===null?'missing':'different'});
 }
 const unchanged=JSON.stringify(before)===JSON.stringify(capture(source))&&JSON.stringify(after)===JSON.stringify(capture(target));
 return {rows,unchanged,complete:unchanged&&rows.every(r=>r.status==='equal'),sourceCount:before.filter(([,v])=>v!==null).length,targetCount:after.filter(([,v])=>v!==null).length,automaticCutover:false};
}
