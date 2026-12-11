const test=require('node:test');
const assert=require('node:assert/strict');
const {normalize,weekly}=require('./rumbo-dashboard.js');
test('layout rejects unknown or duplicate cards and cannot hide priority',()=>{
 const x=normalize({order:['agenda','agenda','x','focus'],hidden:['focus','x','agenda','routines','agenda']});
 assert.deepEqual(x.order,['agenda','focus','external','shortcuts','organize','inbox','review']);
 assert.deepEqual(x.hidden,['agenda','routines']);
});
test('weekly review counts only seven local days and valid recorded data',()=>{
 const now=new Date(2026,11,11,12),data={sessions:[{date:'2026-12-05',seconds:120,area:'Estudio y oposiciones'},{date:'2026-12-11',seconds:600,area:'Hogar y gestiones'},{date:'2026-12-04',seconds:900},{date:'2026-12-12',seconds:900}],items:[{done:true,doneAt:new Date(2026,11,5,12).toISOString()},{done:true,doneAt:new Date(2026,11,4,12).toISOString()},{done:false,doneAt:new Date(2026,11,11,12).toISOString()}]};
 assert.deepEqual(weekly(data,now),{minutes:12,studyMinutes:2,completed:1,days:2});
});
