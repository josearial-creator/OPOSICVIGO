// Experimental isolated Durable Object. No production bindings or deployment.
import {DurableObject} from 'cloudflare:workers';
export class RumboExperimentalRelay extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, envelope TEXT NOT NULL)');
 }
 async fetch(request){
  const u=new URL(request.url);
  if(u.pathname!=='/updates')return new Response(null,{status:404});
  if(request.method==='GET'){
   const after=Number(u.searchParams.get('after')||'0');
   if(!Number.isSafeInteger(after)||after<0)return Response.json({error:'Invalid cursor'},{status:400});
   const rows=this.sql.exec('SELECT seq,id,envelope FROM updates WHERE seq>? ORDER BY seq LIMIT 51',after).toArray();
   const updates=rows.slice(0,50);
   return Response.json({updates,cursor:updates.at(-1)?.seq??after,more:rows.length>50});
  }
  if(request.method==='POST'){
   const reader=request.body?.getReader();
   if(!reader)return Response.json({error:'Missing body'},{status:400});
   let length=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>262144){await reader.cancel();return Response.json({error:'Too large'},{status:413});}chunks.push(value);}
   const data=new Uint8Array(length);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}
   if(length<28)return Response.json({error:'Invalid encrypted update'},{status:400});
   const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
   let encoded='';for(let i=0;i<data.length;i+=8192)encoded+=String.fromCharCode(...data.subarray(i,i+8192));
   this.sql.exec('INSERT OR IGNORE INTO updates(id,envelope) VALUES (?,?)',id,btoa(encoded));
   const row=this.sql.exec('SELECT seq FROM updates WHERE id=?',id).one();
   return Response.json({id,seq:row.seq});
  }
  return new Response(null,{status:405});
 }
}
// Deliberately disabled public entry point until authentication and deployment are reviewed.
export default {fetch(){return new Response('Experimental relay disabled',{status:503});}};
