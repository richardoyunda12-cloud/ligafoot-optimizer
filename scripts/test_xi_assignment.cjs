'use strict';
const assert=require('assert');global.window=global;
for(const f of ['config','utils','conditions','tactics','tactics_matchup','tactics_training'])require('../js/engine/'+f+'.js');
const {tactics:T,config:C}=global.LFEngine;C._activeRealScale=false;
const positions=['G','LD','ZD','ZE','LE','VOL','MC','MA','PD','ATA','PE'];
const make=(pos,i)=>({id:'p'+i,pos,force:50,age:25,foot:'D',energy:100,nationality:'ID',s1:'',s2:''});
const roster=positions.map(make);
const full=T.solveBestXi(roster,'4-3-3',7,'ID');assert(full.valid);assert.equal(full.xi.length,11);
const injured=roster.map(x=>({...x}));injured[10].injured=true;
const partial=T.solveBestXi(injured,'4-3-3',7,'ID');assert(!partial.valid);assert.equal(partial.xi.length,10);assert(!partial.xi.some(x=>x.player.injured));assert.equal(partial.missingSlots.length,1);
const noGK=T.solveBestXi(roster.filter(p=>p.pos!=='G'),'4-3-3',7,'ID');assert(!noGK.valid);assert(noGK.missingSlots.some(x=>x.slot==='G'));
const foreign=roster.map(x=>({...x,nationality:'BR'}));const capped=T.solveBestXi(foreign,'4-3-3',1,'ID');assert(!capped.valid);assert.equal(capped.foreignCount,1);
const exempt=roster.map(x=>({...x,nationality:'PT'}));
assert(T.solveBestXi(exempt,'4-3-3',{country:'BR',field:0,exempt:['PT']},'BR').valid);
const dual=roster.map(x=>({...x,nationality:'IT'}));
dual[0].id='pl-vasco-14';
assert.equal(T.solveBestXi(dual,'4-3-3',{country:'BR',field:11},'BR').foreignCount,10);
dual[0].nationality='BR';
assert.equal(T.solveBestXi(dual,'4-3-3',{country:'IT',field:11},'IT').foreignCount,1);
const european=roster.map(x=>({...x,nationality:'FR'}));
assert(T.solveBestXi(european,'4-3-3',{country:'ES',field:0,nonEU:true},'ES').valid);
assert(T.solveBestXi(european,'4-3-3',{country:'ES',field:0,nonEU:false},'ES').valid); // game relaxes cap when no domestic players available
const mixed=roster.map((p,i)=>({...p,nationality:i<5?'BR':'ID'}));
const withDomesticBench=[...mixed,...Array.from({length:5},(_,i)=>({...make('MC',50+i),nationality:'ID'}))];
assert(T.solveBestXi(withDomesticBench,'4-3-3',{country:'ID',max:3,regOnly:true},'ID').foreignCount<=3);
assert(T.solveBestXi(foreign,'4-3-3',{country:'ID',max:3,regOnly:true},'ID').valid); // relaxed to 11
assert(!T.solveBestXi(roster.map((p,i)=>({...p,natDuty:i===1})),'4-3-3',7,'ID').valid);
assert.deepStrictEqual(T.resolveFormationSpec('4-4-2 ofe.').shape.D,4);
assert.equal(T.resolveFormationSpec('4-4-2 ofe.').shape.M,4);assert.equal(T.resolveFormationSpec('4-4-2 ofe.').shape.A,2);
assert.equal(T.resolveFormationSpec('4-2-3-1 Alas').shape.M,5);assert.equal(T.resolveFormationSpec('4-2-3-1 Alas').shape.A,1);
assert(T.resolveFormationSpec('3-4-1-2~10SA').isCustom);
const native=require('./fixtures/ota-3.1.0/formation_constants.json');
let formationsChecked=0;
for(const [name,rules] of Object.entries(native.slots['3'])) {
  if(!C.FORMATION_RULE_SLOTS[name])continue;
  const expected={G:0,D:0,M:0,A:0,X:0};
  for(const rule of rules) expected[rule===1?'G':rule>=2&&rule<=9?'D':rule>=10&&rule<=17?'M':rule>=19&&rule<=25?'A':'X']++;
  const actual={G:0,D:0,M:0,A:0,X:0};
  for(const rule of C.FORMATION_RULE_SLOTS[name]) actual[C.RULE_SLOT_INFO[rule].sec]++;
  assert.deepStrictEqual(actual,expected,name);formationsChecked++;
}
assert.equal(formationsChecked,28);
// With only one foreign place, reserve it for the only foreign outfielder;
// a stronger foreign goalkeeper must not consume the quota.
const tricky=positions.map(make).filter(p=>p.pos!=='ATA');
tricky.push({...make('G',30),id:'foreignGK',nationality:'BR',force:99});
tricky.push({...make('ATA',31),id:'foreignATA',nationality:'BR',force:99});
const result=T.solveBestXi(tricky,'4-3-3',1,'ID');assert(result.valid);assert(!result.xi.some(x=>x.player.id==='foreignGK'));assert(result.xi.some(x=>x.player.id==='foreignATA'));
require('../js/engine/economy');require('../js/engine/quant');
assert.throws(()=>global.LFEngine.quant.runUniversalFormationMonteCarlo(injured,{foreignCap:7,userCountry:'ID',iterationsPerForm:50}),/XI lengkap/);
// Compare starterCap with the extracted OTA bytecode, including absences.
const {execute}=require('./fixtures/ota-3.1.0/bytecode_vm.cjs');
const env=[]; env[3]=11; env[8]=(p,rule)=>T.isForeignForRule(p,rule);
for (const rule of [{country:'ID',max:3,field:7},{country:'ID',max:5},{country:'ID',field:0},{country:'ES',max:3,nonEU:true}]) {
  for(let locals=0;locals<=11;locals++) {
    const pool=Array.from({length:17},(_,i)=>({...make(i===0?'G':'MC',i),nationality:i<locals?'ID':'BR',injured:i===2,suspended:i===3,natDuty:i===4}));
    const nativeCap=execute(21392,[rule,pool],[env]);
    assert.equal(T.solveBestXi(pool,'4-3-3',rule,rule.country).starterForeignCap,nativeCap,JSON.stringify({rule,locals}));
  }
}
const nativeLimits=require('./fixtures/ota-3.1.0/foreign_constants.json');
for(const [type,table] of Object.entries(nativeLimits))for(const [country,entry] of Object.entries(table))for(const tier of [1,2,3])for(const year of [2026,2028,2031]) {
  const got=T.resolveForeignRule({country,tier,year,euRules:type==='FOREIGN_LIMITS_EU'});
  if(tier>entry.tiers) { assert.equal(got,null,`${country}/${tier}`); continue; }
  const override=entry.divs?.[tier];
  if(override===null) { assert.equal(got,null,`${country}/${tier}`); continue; }
  const expected=override ? {...entry,max:undefined,field:undefined,squadMax:undefined,regOnly:undefined,...override} : {...entry};
  if(!override && entry.maxFrom) for(const y of Object.keys(entry.maxFrom).map(Number).sort((a,b)=>a-b)) if(year>=y) expected.max=entry.maxFrom[y];
  for(const key of ['max','field','squadMax','regOnly','nonEU','euPlus','exempt']) assert.deepStrictEqual(got[key],expected[key],`${country}/${tier}/${year}/${key}`);
}
const resolve=T.resolveForeignRule;
assert.equal(resolve({country:'ID',tier:1,year:2031}).field,7);
assert.equal(resolve({country:'ID',tier:2,year:2031}).max,3);
assert.equal(resolve({country:'ID',tier:2,year:2031}).field,undefined);
assert.equal(resolve({country:'BR',tier:1,year:2031}).max,5);
assert.equal(resolve({country:'BR',tier:1,year:2026}).max,9);
assert.equal(resolve({country:'EN',tier:1,year:2031}),null);
assert.equal(resolve({country:'ID',tier:3,year:2031}),null);
assert.equal(resolve({country:'ES',tier:2,year:2031,euRules:true}).max,2);
assert.equal(resolve({country:'ID',tier:1,year:2031,modForeign:-1}),null);
assert.equal(resolve({country:'ID',tier:1,year:2031,modForeign:4}).max,4);
assert.equal(resolve({country:'ID',tier:2,year:2031,modForeign:4}).squadMax,undefined);
assert.equal(T.foreignRuleForMatch({country:'ID',max:3,field:2},'continental','acl','ID').max,undefined);
assert.equal(T.foreignRuleForMatch({country:'ID',max:3,field:2},'cup','cup:asean:clubes','ID').field,2);
assert.equal(T.foreignRuleForMatch({country:'ID',max:3,field:2},'cup','cup:asean:clubes','ID').max,undefined);
assert.equal(resolve({country:'ID',tier:1,year:2031,foreignLimitsOff:true}),null);
console.log('PASS: legal/partial XI, quota assignment, goalkeeper and formation mappings');
