// Pure three-way merge. Never silently choose between concurrent changes.
const absent=Symbol('absent');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const equal=(a,b)=>a===b||(a!==absent&&b!==absent&&stable(a)===stable(b));
function stable(x){if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(object(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x);}
const recordKeys={items:'id',sessions:'id',projects:'id',reviews:'date',plans:'week',parks:'id',history:'id',pauses:'at'};
export function mergeModule(base,local,remote){
 const conflicts=[];
 function merge(b,l,r,path){
  if(equal(l,r))return l;
  if(equal(b,l))return r;
  if(equal(b,r))return l;
  if(object(b)&&object(l)&&object(r)){
   const result=Object.create(null);
   for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
    const get=(o)=>Object.hasOwn(o,k)?o[k]:absent;
    const value=merge(get(b),get(l),get(r),[...path,k]);
    if(value!==absent)result[k]=value;
   }
   return result;
  }
  const field=path.at(-1),key=recordKeys[field];
  if(key&&[b,l,r].every(x=>Array.isArray(x)&&x.every(y=>object(y)&&typeof y[key]==='string')&&new Set(x.map(y=>y[key])).size===x.length)){
   const maps=[b,l,r].map(x=>new Map(x.map(y=>[y[key],y])));
   const result=[];
   for(const id of new Set([...maps[1].keys(),...maps[2].keys(),...maps[0].keys()])){
    const value=merge(...maps.map(m=>m.has(id)?m.get(id):absent),[...path,id]);
    if(value!==absent)result.push(value);
   }
   return result;
  }
  conflicts.push(path.join('.'));return l;
 }
 const value=merge(base,local,remote,[]);
 return conflicts.length?{ok:false,conflicts}:{ok:true,value};
}
