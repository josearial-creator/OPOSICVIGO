import {inspectRevisions} from './record-revisions.mjs';
import {planResolution,resolveRecord} from './conflict-resolution.mjs';
const at='2026-12-05T12:00:00Z',recordId='demo-conflict';
export function demoHistory(mode){
 if(!['independent','overlap','delete'].includes(mode))throw Error('Invalid demo');
 const base={recordId,revisionId:'a',deviceId:'demo-pc',parents:[],at,value:{text:'Estudiar 15 minutos',done:false}};
 const pc={...base,revisionId:'b',parents:['a'],value:{text:'Estudiar 30 minutos',done:false}};
 const mobile={...base,deviceId:'demo-mobile',revisionId:'c',parents:['a'],...(mode==='delete'?{deleted:true,value:undefined}:{value:mode==='overlap'?{text:'Estudiar 45 minutos',done:false}:{text:base.value.text,done:true}})};
 return [base,pc,mobile];
}
export function demoState(history){return {graph:inspectRevisions(recordId,history),plan:planResolution(recordId,history)};}
export function demoResolve(history,expectedHeads,choice){
 const revision=resolveRecord({recordId,revisions:history,expectedHeads,revisionId:'d',deviceId:'demo-resolution',at,choice});
 return [...history,revision];
}
export function mountConflictDemo(doc){
 const $=id=>doc.getElementById(id);
 let history=[];
 const render=()=>{
  const {graph,plan}=demoState(history);
  $('conflict-status').textContent=graph.state==='current'?'Resuelto: ambas versiones conservadas en el historial.':graph.state==='deleted'?'Resuelto: eliminación conservada en el historial.':plan.state==='mergeable'?'Cambios compatibles: pueden combinarse.':plan.state==='manual'?'Conflicto: elige una resolución.':'Elige un escenario de prueba.';
  const versions=$('conflict-versions');versions.replaceChildren();
  for(const head of graph.heads){
   const li=doc.createElement('li');
   li.textContent=(head.deviceId==='demo-pc'?'Ordenador':head.deviceId==='demo-mobile'?'Móvil':'Resultado')+': '+(head.deleted?'Eliminado':head.value.text+' · '+(head.value.done?'Completada':'Pendiente'));
   versions.append(li);
  }
  $('conflict-merge').disabled=plan.state!=='mergeable';
  for(const id of ['conflict-pc','conflict-mobile','conflict-custom'])$(id).disabled=plan.state!=='manual';
  $('conflict-count').textContent='Revisiones conservadas: '+history.length;
 };
 $('conflict-start').addEventListener('click',()=>{history=demoHistory($('conflict-mode').value);render();});
 function finish(choice){const {plan}=demoState(history);history=demoResolve(history,plan.parents,choice);render();}
 $('conflict-merge').addEventListener('click',()=>finish());
 for(const [id,device] of [['conflict-pc','demo-pc'],['conflict-mobile','demo-mobile']]){
  $(id).addEventListener('click',()=>{const {graph}=demoState(history);const head=graph.heads.find(h=>h.deviceId===device);if(head)finish(head.deleted?{deleted:true}:{deleted:false,value:head.value});});
 }
 $('conflict-custom').addEventListener('click',()=>finish({deleted:false,value:{text:'Estudiar 35 minutos',done:true}}));
 render();
}
