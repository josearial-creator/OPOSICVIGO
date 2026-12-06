import test from 'node:test';
import assert from 'node:assert/strict';
import {assessProductionCapacity as assess} from './production-capacity.mjs';
const base={existingRows:0,existingBytes:0,maxRows:10000,maxBytes:32*1024*1024,envelopes:[]};
const e={id:'a'.repeat(64),bytes:65536};
test('capacity counts unique envelopes and reserves space',()=>{
 const r=assess({...base,envelopes:[e,e],reserveRows:100,reserveBytes:100000});
 assert.equal(r.additionalRows,1);assert.equal(r.additionalBytes,65536);assert.equal(r.fits,true);assert.equal(r.automaticCutover,false);
});
test('capacity rejects both row and byte exhaustion',()=>{
 const r=assess({...base,existingRows:10000,existingBytes:base.maxBytes,envelopes:[e]});
 assert.deepEqual(r.blockers,['rows','bytes']);assert.equal(r.fits,false);
});
test('capacity rejects invalid limits and inconsistent ciphertext inventory',()=>{
 assert.throws(()=>assess({...base,maxRows:10001}));
 assert.throws(()=>assess({...base,envelopes:[e,{...e,bytes:500}]}));
 assert.throws(()=>assess({...base,envelopes:[{...e,bytes:65537}]}));
});
