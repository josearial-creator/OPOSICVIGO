import {assessProductionCapacity} from './production-capacity.mjs';
// Read-only release evidence check. Never authorizes migration by itself.
export const REQUIRED_SOURCES=Object.freeze(['history','evolution','modules','favorites','notes','training','local-stores','observatory','practice','integrations']);
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function assessMigration(evidence){
 const blockers=[];
 const sources=Array.isArray(evidence?.sources)?evidence.sources:[];
 for(const name of REQUIRED_SOURCES){
  const matches=sources.filter(r=>r?.name===name);
  if(matches.length!==1){blockers.push(name+': missing or duplicate evidence');continue;}
  const r=matches[0];
  if(r.status!=='verified'||!Number.isSafeInteger(r.sourceCount)||r.sourceCount<0||r.targetCount!==r.sourceCount||!validHash(r.sourceHash)||r.sourceHash!==r.targetHash||r.unresolvedConflicts!==0)blockers.push(name+': content not verified');
 }
 for(const field of ['independentRestoreVerified','rollbackVerified','physicalDeviceSyncVerified','offlineRecoveryVerified','productionAuthenticationVerified','capacityVerified','sourceFrozenDuringComparison'])if(evidence?.[field]!==true)blockers.push(field);
 if(evidence?.capacityVerified===true){
  try{const c=evidence.capacityInventory;if(!c||!Number.isSafeInteger(c.reserveRows)||c.reserveRows<1||!Number.isSafeInteger(c.reserveBytes)||c.reserveBytes<65536||!assessProductionCapacity(c).fits)blockers.push('capacityInventory');}
  catch{blockers.push('capacityInventory');}
 }
 return {evidenceComplete:blockers.length===0,blockers,automaticCutover:false};
}
