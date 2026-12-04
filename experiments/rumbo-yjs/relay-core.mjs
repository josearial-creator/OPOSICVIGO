// Pure HTTP handler for an append-only encrypted relay, shared with local SQLite tests.
export function initialize(sql){sql.exec('CREATE TABLE IF NOT EXISTS updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, envelope TEXT NOT NULL)');}
export async function authorized(request,secret){
 if(typeof secret!=='string'||secret.length<32)return false;
 const supplied=request.headers.get('Authorization')||'';
 if(!supplied.startsWith('Bearer ')||supplied.length>1024)return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([supplied.slice(7),secret].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;const aa=new Uint8Array(a),bb=new Uint8Array(b);for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];return diff===0;
}
export async function handle(request,sql){
  const u=new URL(request.url);
  if(u.pathname!=='/updates')return new Response(null,{status:404});
  if(request.method==='GET'){
   const after=Number(u.searchParams.get('after')||'0');
   if(!Number.isSafeInteger(after)||after<0)return Response.json({error:'Invalid cursor'},{status:400});
   const rows=sql.exec('SELECT seq,id,envelope FROM updates WHERE seq>? ORDER BY seq LIMIT 51',after).toArray();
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
    const existing=sql.exec('SELECT seq FROM updates WHERE id=?',id).toArray();
   if(existing.length)return Response.json({id,seq:existing[0].seq});
   const usage=sql.exec('SELECT COUNT(*) AS count, COALESCE(SUM(length(envelope)),0) AS bytes FROM updates').one();
   if(usage.count>=10000||usage.bytes+Math.ceil(data.length/3)*4>64*1024*1024)return Response.json({error:'Experimental storage quota reached'},{status:507});
   sql.exec('INSERT OR IGNORE INTO updates(id,envelope) VALUES (?,?)',id,btoa(encoded));
   const row=sql.exec('SELECT seq FROM updates WHERE id=?',id).one();
   return Response.json({id,seq:row.seq});
  }
  return new Response(null,{status:405});
}
