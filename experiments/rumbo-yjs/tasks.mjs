import * as Y from 'yjs';
// Task adapter for experimental runtime. Import requires explicit initial authority.
// Tombstones are never reset by ordinary edits or repeated migration.
export function tasksAdapter(runtime){
 const map=runtime.doc.getMap('tasks');
 const cleanText=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1000;
 function validate(x){return x&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=200&&cleanText(x.text)&&typeof x.done==='boolean';}
 function insert(task){const entry=new Y.Map();for(const k of ['id','text','done','nextStep','createdAt','projectId'])if(Object.hasOwn(task,k))entry.set(k,task[k]);entry.set('deleted',false);map.set(task.id,entry);}
 return {
  list(){return [...map.values()].filter(x=>!x.get('deleted')).map(x=>x.toJSON());},
  async importInitial(items){
   if(!Array.isArray(items)||!items.every(validate)||new Set(items.map(x=>x.id)).size!==items.length)throw Error('Invalid migration');
   if(map.size)throw Error('Initial migration requires an empty task collection');
   await runtime.save(()=>{for(const task of items)insert(task);});
  },
  async add(task){if(!validate(task)||map.has(task.id))throw Error('Invalid or duplicate task');await runtime.save(()=>insert(task));},
  async edit(id,patch){
   const entry=map.get(id);if(!entry||entry.get('deleted'))throw Error('Task absent or deleted');
   const allowed=['text','done','nextStep','projectId'];
   if(!patch||Object.keys(patch).some(k=>!allowed.includes(k))||Object.hasOwn(patch,'text')&&!cleanText(patch.text)||Object.hasOwn(patch,'done')&&typeof patch.done!=='boolean'||Object.hasOwn(patch,'nextStep')&&(typeof patch.nextStep!=='string'||patch.nextStep.length>2000)||Object.hasOwn(patch,'projectId')&&patch.projectId!==null&&typeof patch.projectId!=='string')throw Error('Invalid task change');
   await runtime.save(()=>{for(const [k,v] of Object.entries(patch))entry.set(k,v);});
  },
  async remove(id){const entry=map.get(id);if(!entry)throw Error('Unknown task');await runtime.save(()=>entry.set('deleted',true));}
 };
}
