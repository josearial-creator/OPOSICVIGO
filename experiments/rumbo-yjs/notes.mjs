const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const valid=n=>n&&typeof n.id==='string'&&n.id.length>0&&typeof n.text==='string'&&n.text.trim().length>0&&n.text.length<=10000&&date(n.createdAt)&&date(n.updatedAt)&&[undefined,null,'bien','regular','mal'].includes(n.mood);
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
async function digest(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,'0')).join('');}
export function notesAdapter(runtime){
 const versions=runtime.doc.getMap('notes:versions'),deleted=runtime.doc.getMap('notes:deleted');
 const all=id=>[...versions.values()].filter(v=>v.note.id===id);
 function heads(id){const rows=all(id),parents=new Set(rows.flatMap(r=>r.parents));return rows.filter(r=>!parents.has(r.revision)).sort((a,b)=>a.revision.localeCompare(b.revision));}
 async function prepare(note,parents){const row={note:structuredClone(note),parents:[...parents].sort()};return {...row,revision:await digest(row)};}
 const append=row=>versions.set(row.revision,row);
 return {
 read(){const notes=[],conflicts=[];for(const id of new Set([...versions.values()].map(v=>v.note.id))){if(deleted.get(id))continue;const h=heads(id);if(h.length===1)notes.push(structuredClone(h[0].note));else conflicts.push({id,versions:structuredClone(h)});}notes.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));return {notes,conflicts};},
 history(id){return structuredClone(all(id));},
 async importInitial(items){if(versions.size||deleted.size||!Array.isArray(items)||!items.every(valid)||new Set(items.map(n=>n.id)).size!==items.length)throw Error('Invalid initial notes');const rows=await Promise.all(items.map(n=>prepare(n,[])));await runtime.save(()=>{if(versions.size||deleted.size)throw Error('Initial notes changed');for(const r of rows)append(r);});},
 async add(n){if(!valid(n)||all(n.id).length||deleted.has(n.id))throw Error('Invalid or duplicate note');const row=await prepare(n,[]);await runtime.save(()=>{if(all(n.id).length||deleted.has(n.id))throw Error('Note already exists');append(row);});},
 async edit(id,expected,patch){const h=heads(id);if(deleted.has(id)||h.length!==1||h[0].revision!==expected)throw Error('Note changed; preserve draft');if(!patch||Object.keys(patch).some(k=>!['text','mood','updatedAt'].includes(k)))throw Error('Invalid patch');const n={...h[0].note,...patch};if(!valid(n))throw Error('Invalid note');const row=await prepare(n,[expected]);await runtime.save(()=>{const latest=heads(id);if(deleted.has(id)||latest.length!==1||latest[0].revision!==expected)throw Error('Note changed; preserve draft');append(row);});},
 async resolve(id,expected,n){const h=heads(id);if(deleted.has(id)||h.length<2||!Array.isArray(expected)||canonical([...expected].sort())!==canonical(h.map(v=>v.revision))||!valid(n)||n.id!==id||h.some(v=>v.note.createdAt!==n.createdAt))throw Error('Invalid conflict resolution');const row=await prepare(n,expected);await runtime.save(()=>{if(deleted.has(id)||canonical(heads(id).map(v=>v.revision))!==canonical([...expected].sort()))throw Error('Conflict changed');append(row);});},
 heads(id){return structuredClone(heads(id));},
 async remove(id){if(!all(id).length)throw Error('Unknown note');await runtime.save(()=>deleted.set(id,true));}
 };
}
