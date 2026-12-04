// Study notes retain all revisions, including concurrent edits and explicit clearing.
const validKey=k=>typeof k==='string'&&k.length>0&&k.length<=2000;
const validText=t=>typeof t==='string'&&t.length<=20000;
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
export function studyAdapter(runtime){
 const notes=runtime.doc.getMap('study:revisions'),favorites=runtime.doc.getMap('study:favorites');
 const heads=k=>{const rows=[...notes.values()].filter(r=>r.key===k),parents=new Set(rows.flatMap(r=>r.parents));return rows.filter(r=>!parents.has(r.id)).sort((a,b)=>a.id.localeCompare(b.id));};
 async function revision(key,text,parents){const row={key,text,parents:[...parents].sort()};return {...row,id:await digest(row)};}
 async function write(key,text,expected){
  if(!validKey(key)||!validText(text))throw Error('Invalid study note');
  const current=heads(key).map(r=>r.id);
  if(current.length>1&&!expected)throw Error('Resolve conflicting notes explicitly');
  if(expected&&(!Array.isArray(expected)||JSON.stringify([...expected].sort())!==JSON.stringify(current)))throw Error('Study note changed');
  const row=await revision(key,text,current);
  await runtime.save(()=>{if(JSON.stringify(heads(key).map(r=>r.id))!==JSON.stringify(current))throw Error('Study note changed');notes.set(row.id,row);});
 }
 async function favorite(key,enabled){if(!validKey(key)||typeof enabled!=='boolean')throw Error('Invalid favorite');await runtime.save(()=>favorites.set(key,enabled));}
 async function importInitial(s){
  if(notes.size||favorites.size||!s||!Array.isArray(s.favorites)||!s.favorites.every(validKey)||!s.notes||typeof s.notes!=='object'||Array.isArray(s.notes)||!Object.entries(s.notes).every(([k,v])=>validKey(k)&&validText(v)))throw Error('Invalid initial study store');
  const rows=await Promise.all(Object.entries(s.notes).map(([k,v])=>revision(k,v,[])));
  await runtime.save(()=>{if(notes.size||favorites.size)throw Error('Study store already initialized');for(const r of rows)notes.set(r.id,r);for(const k of s.favorites)favorites.set(k,true);});
 }
 function read(){const entries=[],conflicts=[];for(const k of new Set([...notes.values()].map(r=>r.key))){const h=heads(k);if(h.length&&h.every(r=>r.text===h[0].text))entries.push([k,h[0].text]);else if(h.length)conflicts.push({key:k,heads:h});}return structuredClone({notes:Object.fromEntries(entries.sort(([a],[b])=>a.localeCompare(b))),favorites:[...favorites.entries()].filter(([,v])=>v).map(([k])=>k).sort(),conflicts:conflicts.sort((a,b)=>a.key.localeCompare(b.key))});}
 return {write,favorite,importInitial,read,heads:k=>structuredClone(heads(k))};
}
