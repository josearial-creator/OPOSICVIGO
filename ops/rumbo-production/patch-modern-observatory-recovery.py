#!/usr/bin/env python3
"""Accept the exact existing bridge record schemas in recovery; preserve old locks."""
from pathlib import Path
import sys
base=Path(sys.argv[1])
needle="function isExtra(r) {"
guard="""function isExtra(r) {
  const obs = /^obs-(entries|questionnaires|hypotheses|historySeen):[a-f0-9]{64}$/.exec(r.recordId);
  if(obs) {
    if(!new RegExp("^obs-rev-"+obs[1]+":[a-f0-9]{64}$").test(r.revisionId) ||
       r.parents.length>1) return false;
    if(r.deleted)return r.parents.length===1;
    const s=r.value?.session;
    return !!s && typeof s.id==="string" && s.id.length>0 &&
      (obs[1]==="historySeen" ? s.row===s.id && /^history-[a-f0-9]{64}-[a-z]+$/.test(s.id) : s.row?.id===s.id);
  }
  if(/^practice-event:[a-f0-9]{64}$/.test(r.recordId)) {
    const v=r.value?.entry;
    return !r.deleted && r.parents.length===0 && /^practice:[a-f0-9]{64}$/.test(r.revisionId) &&
      !!v && v.version===1 && /^[a-f0-9-]{36}$/.test(v.id) &&
      ["pause10","steps5","focus25","return"].includes(v.kind) &&
      typeof v.at==="string" && Number.isFinite(Date.parse(v.at)) &&
      (v.kind!=="pause10"||v.seconds===10) &&
      (v.kind!=="focus25"||v.seconds===1500&&typeof v.task==="string"&&v.task.length<=120) &&
      (v.kind!=="return"||typeof v.note==="string"&&v.note.length<=300);
  }
  if(/^training-envelope:[a-f0-9]{64}$/.test(r.recordId)) {
    const v=r.value?.entry;
    return !r.deleted && r.parents.length===0 && /^training-archive:[a-f0-9]{64}$/.test(r.revisionId) &&
      !!v && v.version===1 && /^[a-f0-9-]{36}$/.test(v.id) &&
      typeof v.date==="string" && Number.isFinite(Date.parse(v.date)) &&
      ["salt","iv","cipher"].every(k=>typeof v[k]==="string"&&v[k].length>0&&/^[A-Za-z0-9+/]+={0,2}$/.test(v[k])) &&
      v.salt.length<=64 && v.iv.length<=64 && v.cipher.length<=65536;
  }"""
files=[p for p in (base/"private-sync").glob("*.js") if needle in p.read_text()]
assert len(files)==12
for p in files:
 s=p.read_text()
 assert s.count(needle)==1 and "const obs = /^obs-" not in s
 p.write_text(s.replace(needle,guard,1))
 print("ADAPTADO:",p.name)
# Expose confirmed modern notes to the existing, explicitly triggered diary import.
p=base/"mi-espacio.js"
s=p.read_text()
needle="""  if(!token||$('esp-private').hidden)return null;
  return notes.filter"""
replacement="""  const modern=window.RumboModernSpace;
  if(!token&&modern?.available()){
   const snap=modern.status();
   if(!snap)return null;
   return snap.notes.filter(r=>r.confirmed).map(r=>({id:r.note.id,text:r.note.text.slice(0,10000),createdAt:r.note.createdAt,updatedAt:r.note.updatedAt}));
  }
  if(!token||$('esp-private').hidden)return null;
  return notes.filter"""
assert s.count(needle)==1
p.write_text(s.replace(needle,replacement,1))
print("Observatorio: lectura de anotaciones modernas preparada")
