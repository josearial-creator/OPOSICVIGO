import {tasksAdapter} from './tasks.mjs';
import {projectsAdapter} from './projects.mjs';
import {evolutionAdapter} from './evolution.mjs';
import {productivityAdapter} from './productivity.mjs';
import {routinesAdapter} from './routines.mjs';
import {pathAdapter} from './path.mjs';
import {notesAdapter} from './notes.mjs';
import {historyAdapter} from './history.mjs';
import {studyAdapter} from './study.mjs';
import {preparationAdapter} from './preparation.mjs';
import {observatoryAdapter} from './observatory.mjs';
// Shared application bridge; does not replace or write legacy localStorage.
export function modules(runtime){
 const adapters=Object.freeze({
 tasks:tasksAdapter(runtime),projects:projectsAdapter(runtime),evolution:evolutionAdapter(runtime),
 productivity:productivityAdapter(runtime),routines:routinesAdapter(runtime),path:pathAdapter(runtime),
 notes:notesAdapter(runtime),observatory:observatoryAdapter(runtime),history:historyAdapter(runtime),preparation:preparationAdapter(runtime),study:studyAdapter(runtime)
 });
 const snapshot=()=>structuredClone({version:1,tasks:adapters.tasks.list(),projects:adapters.projects.list(),evolution:adapters.evolution.read(),productivity:adapters.productivity.read(),routines:adapters.routines.read(),path:adapters.path.read(),notes:adapters.notes.read(),observatory:adapters.observatory.read(),history:adapters.history.read(),preparation:adapters.preparation.read(),study:adapters.study.read()});
 const listeners=new Set();
 let closed=false;
 const update=()=>{for(const listener of listeners){try{listener(snapshot());}catch{/* UI subscriber must not interrupt persistence */}}};
 runtime.doc.on('afterTransaction',update);
 return {adapters,snapshot,subscribe(listener){if(closed||typeof listener!=='function')throw Error('Invalid subscription');listeners.add(listener);return ()=>listeners.delete(listener);},async close(){if(closed)return;closed=true;runtime.doc.off('afterTransaction',update);listeners.clear();await runtime.close();}};
}
