import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessMigration,REQUIRED_SOURCES} from './migration-release-gate.mjs';
function complete(){
 return {sources:REQUIRED_SOURCES.map(name=>({name,status:'verified',sourceCount:1,targetCount:1,sourceHash:'a'.repeat(64),targetHash:'a'.repeat(64),unresolvedConflicts:0})),independentRestoreVerified:true,rollbackVerified:true,physicalDeviceSyncVerified:true,offlineRecoveryVerified:true,productionAuthenticationVerified:true,capacityVerified:true,capacityInventory:{existingRows:0,existingBytes:0,maxRows:10000,maxBytes:33554432,reserveRows:100,reserveBytes:65536,envelopes:[{id:'a'.repeat(64),bytes:500}]},sourceFrozenDuringComparison:true};
}
test('missing evidence fails closed',()=>assert.equal(assessMigration({}).evidenceComplete,false));
test('complete evidence does not authorize automatic cutover',()=>assert.deepEqual(assessMigration(complete()),{evidenceComplete:true,blockers:[],automaticCutover:false}));
test('equal counts with different content are blocked',()=>{const e=complete();e.sources[0].targetHash='b'.repeat(64);assert.equal(assessMigration(e).evidenceComplete,false);});
test('unresolved conflicts and missing sources are blocked',()=>{const e=complete();e.sources[0].unresolvedConflicts=1;e.sources.pop();assert.equal(assessMigration(e).blockers.length,2);});
test('duplicate evidence and untested rollback are blocked',()=>{const e=complete();e.sources.push(e.sources[0]);e.rollbackVerified=false;assert.equal(assessMigration(e).blockers.length,2);});
test('invalid count and missing capacity evidence are blocked',()=>{const e=complete();e.sources[0].sourceCount=-1;e.sources[0].targetCount=-1;delete e.capacityVerified;assert.equal(assessMigration(e).blockers.length,2);});

test('capacity assertion without numerical inventory is blocked',()=>{const e=complete();delete e.capacityInventory;assert.ok(assessMigration(e).blockers.includes('capacityInventory'));});
test('insufficient capacity or missing reserve is blocked',()=>{const e=complete();e.capacityInventory.existingRows=10000;assert.ok(assessMigration(e).blockers.includes('capacityInventory'));e.capacityInventory.existingRows=0;e.capacityInventory.reserveRows=0;assert.ok(assessMigration(e).blockers.includes('capacityInventory'));});
