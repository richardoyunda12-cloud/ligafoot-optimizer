'use strict';
const assert=require('assert');global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','tactics_matchup','tactics_training','roster','scout'])require('../js/engine/'+f+'.js');
const S=LFEngine.scout;
const forces=[90,89,88,87,86,85,84,84,84,83,82,80];
const roster=forces.map((force,i)=>({id:'p'+String(i).padStart(2,'0'),force,age:i===10?24:23}));
roster.push({id:'loan',force:99,age:21,loanedFrom:'other'});
const keys=S.precontractKeyIds(roster);
assert(keys.has('p07'),'young player ranked eighth is protected');
assert(keys.has('p08'),'young player within six force of the best is protected');
assert(!keys.has('p09'),'young player outside top eight and seven force behind is not protected');
assert(!keys.has('p10'),'age 24 is not protected by the young-player condition');
assert(!keys.has('loan'),'loaned-outside roster must not distort ranking');
const weak=roster.map(p=>p.id==='p00'?{...p,force:83}:p);
assert.notDeepStrictEqual([...S.precontractKeyIds(weak)].sort(),[...keys].sort(),'changing squad force must update protection');

// Run the new OTA callback directly across boundary ranks, ages and force gaps.
const {execute}=require('./fixtures/ota-3.1.0/bytecode_vm.cjs');
const cfg=LFEngine.config.PRECONTRACT_YOUNG_KEY;
for(const age of [20,23,24]) for(const gap of [5,6,7]) for(const rank of [0,2,4,7,8,11]) {
  const all=Array.from({length:12},(_,i)=>({id:'z'+String(i).padStart(2,'0'),force:i===0?90:(i<=rank?90-gap:70-i),age:30}));
  all[rank].age=age;
  const nativeSet=new Set(all.slice(0,3).map(p=>p.id));
  const parent=[()=>({PRECONTRACT_YOUNG_KEY:cfg}),[0]];
  all.forEach((p,i)=>execute(44042,[p,i],[[nativeSet,90],parent]));
  const actual=S.precontractKeyIds(all);
  assert.equal(actual.has(all[rank].id),nativeSet.has(all[rank].id),JSON.stringify({age,gap,rank}));
}
console.log('PASS: OTA young-player pre-contract protections');
