// Pure diagnostic: never writes, deletes, or chooses a conflicting revision.
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
function index(rows,key){
 if(!Array.isArray(rows))throw Error('Invalid collection');
 const map=new Map();
 for(const row of rows){const id=row?.[key];if(typeof id!=='string'||!id||map.has(id))throw Error('Invalid or duplicate identifier');map.set(id,row);}
 return map;
}
export function compareRecords(local,remote,key='id'){
 const a=index(local,key),b=index(remote,key);
 const counts={equal:0,localOnly:0,remoteOnly:0,conflict:0};
 for(const id of new Set([...a.keys(),...b.keys()])){
  const state=!a.has(id)?'remoteOnly':!b.has(id)?'localOnly':canonical(a.get(id))===canonical(b.get(id))?'equal':'conflict';
  counts[state]++;
 }
 return counts;
}
const fields={
 'rumbo-asistente-v1':{items:'id',sessions:'id'},
 'rumbo-organizacion-v1':{projects:'id',reviews:'date',plans:'week',parks:'id'}
};
export function diagnoseModule(name,local,remote){
 if(!Object.hasOwn(fields,name))throw Error('Unsupported module');
 if(local===null||remote===null)return {state:'module-absent',collections:[],safeToApply:false};
 if(local.version!==1||remote.version!==1)throw Error('Unsupported version');
 const collections=Object.entries(fields[name]).map(([field,key])=>({field,...compareRecords(local[field],remote[field],key)}));
 const remaining=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!Object.hasOwn(fields[name],k)));
 return {state:'compared',collections,otherFieldsDiffer:canonical(remaining(local))!==canonical(remaining(remote)),safeToApply:false};
}
