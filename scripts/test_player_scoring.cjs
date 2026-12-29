'use strict';
const assert=require('assert'),path=require('path');
const root=path.join(__dirname,'fixtures/ota-3.1.0');
const {execute,programs}=require(path.join(root,'bytecode_vm.cjs'));
global.window=global;
for(const f of ['config','utils','conditions','tactics','tactics_matchup','tactics_training','economy','roster','scout','club_audits','club','quant','quant_lances'])require('../js/engine/'+f+'.js');
const {utils:U,config:C,tactics:T}=global.LFEngine;
const arr=(a,b)=>programs[1657].ops.filter(x=>x.address>=a&&x.address<b&&Array.isArray(x.literal)).map(x=>x.literal);
const v1=arr(0x20c,0x2f6),v2=[...arr(0x302,0x37d),...v1.filter(p=>execute(18222,[p]))];
const fv1=arr(0x3a1,0x4c7),fv2=[...v2.filter(p=>execute(18223,[p])).map(p=>execute(18224,[p])),...arr(0x4f6,0x51b),...fv1.filter(p=>execute(18225,[p]))];
const env=[];env[1]=v1;env[3]=v2;env[4]=true;env[5]=fv1;env[6]=fv2;env[7]=true;env[14]=(pts,v)=>execute(18226,[pts,v]);env[16]=v=>execute(18204,[v],[env]);
for(const cv of [1,2]) { execute(18194,[cv],[env]); for(let f=1;f<=100;f+=.5)assert(Math.abs(execute(18200,[f],[env])-U.fieldForce(f,true,cv))<1e-9); }
C._activeRealScale=true;C._activeFieldCurve=2;
const score=(force,pos,foot,slot,rule,extra={},human=false)=>T.evalPlayerForSlot({force,pos,foot,energy:100,s1:'',s2:'',...extra},slot,true,3,rule,human).engineScore;
assert.strictEqual(score(80,'ZD','D','ZD',2),36);
assert.strictEqual(score(80,'LD','D','LD',1),36);
assert.strictEqual(score(80,'LD','E','LD',1),34, 'Wrong-foot penalty is multiplied and rounded, not always an exact 5% final reduction');
assert.strictEqual(score(90,'ZD','E','ZD',2),53);
assert.strictEqual(score(90,'MC','E','PD',10),53);
assert(Math.abs(score(90,'ZD','D','ZD',2,{s1:'DES',s2:'VEL'})-56.763)<1e-8);
assert.strictEqual(score(94,'ZD','D','ZD',2),63);
assert.strictEqual(score(90,'MC','D','MC',8,{star:true},true),57);
assert.strictEqual(score(90,'MC','D','MC',8,{top:true},true),59); // OTA 4.0.0 #24089: top 1.05 (rep<=3) / 1.10 (rep>3)
assert.strictEqual(score(90,'MC','D','MC',8,{top:true,clubId:'ai',clubRep:80},true),61); // repLevel=4 -> 1.10
assert.strictEqual(score(90,'MC','D','MC',8,{coachBond:'idol'},true),58);
const constants=require(path.join(root,'match_constants.json'));
// RES affects energy drain, not the current-energy multiplier (#21300).
const energyEnv=[]; energyEnv[8]=true; energyEnv[10]=constants.exports.FX;
for(const energy of [0,20,50,80,100])for(const skill of ['', 'RES']) {
  const native=execute(21300,[energy,false],[energyEnv]);
  const full=score(80,'MC','D','MC',8,{energy:100,s1:skill});
  const actual=score(80,'MC','D','MC',8,{energy,s1:skill});
  assert(Math.abs(actual/full-native)<1e-9,`energy ${energy} skill ${skill}`);
}
const forms=require(path.join(root,'formation_constants.json'));
const fenv=[];fenv[11]=forms.slots[11];fenv[13]=new Set([10,17]);
const imported=[];imported[0]=x=>x;imported[1]=[{}, {ruleSlotInfo:r=>execute(21234,[r],[fenv]),ruleFootSide:r=>execute(21235,[r],[fenv])},
 {adaptedPos:()=>null,adaptingPos:()=>null,adaptStage:()=>null,ADAPT_PARTIAL_MUL:.85},
 {getPlayerFoot:p=>p.foot,isPlayerStar:p=>execute(18156,[p])}, {fieldForce:v=>U.fieldForce(v,true,2)}];
imported[8]=true;imported[10]=constants.exports.FX;imported[13]=()=>{};imported[21]=constants.slots[21];imported[26]=()=>{};
for(const [raw,rule,slot,pos] of [[2,1,'LD','LD'],[9,5,'LE','LE'],[3,2,'ZD','ZD'],[11,21,'MC','MC'],[19,19,'PD','PD'],[10,10,'PD','MC'],[17,17,'PE','MC']]) {
  for(const force of [11,50,70,80,90,94])for(const foot of ['D','E','A']) {
    const player={id:'p',force,position:pos,foot,clubId:'ai',clubRep:60,skill1:'',skill2:''};
    const game=execute(21263,[player,raw,false,3,null,new Set(),0],[imported])*10;
    const actual=score(force,pos,foot,slot,rule);
    assert(Math.abs(game-actual)<1e-8,JSON.stringify({raw,rule,force,foot,game,actual}));
  }
}
for(const cv of [1,2])for(const force of [35,50,70,80,90,94])for(const human of [false,true])
for(const extra of [{},{star:true},{coachBond:'idol',cb:'i'},{fineSlump:.13},{mood:'unhappy'},{star:true,fineSlump:.13,mood:'unhappy',coachBond:'idol',cb:'i'}]) {
  C._activeFieldCurve=cv;
  imported[1][4].fieldForce=v=>U.fieldForce(v,true,cv);
  const player={id:'p',force,position:'MC',pos:'MC',foot:'D',clubId:'ai',clubRep:60,skill1:'',skill2:'',s1:'',s2:'',energy:100,...extra};
  const game=execute(21263,[player,12,human,3,human?'ai':null,new Set(extra.mood==='unhappy'?['p']:[]),0],[imported])*10;
  const actual=T.evalPlayerForSlot(player,'MC',true,3,8,human).engineScore;
  assert(Math.abs(game-actual)<1e-8,JSON.stringify({cv,force,human,extra,game,actual}));
}
// In-progress position adaptation has its own 0.85 branch and must not stack wrong-foot.
C._activeFieldCurve=2;imported[1][4].fieldForce=v=>U.fieldForce(v,true,2);
imported[1][2].adaptingPos=()=> 'LE';imported[1][2].adaptStage=()=> 'mid';
const adapting={id:'p',force:80,position:'MC',pos:'MC',foot:'D',clubId:'ai',clubRep:60,skill1:'',skill2:'',s1:'',s2:'',energy:100,ap:'LE',apv:50};
const nativeAdapt=execute(21263,[adapting,9,false,3,null,new Set(),0],[imported])*10;
const localAdapt=T.evalPlayerForSlot(adapting,'LE',true,3,5,false);
assert.strictEqual(localAdapt.engineScore,nativeAdapt);assert.strictEqual(localAdapt.wrongFoot,false);
// Every official formation slot is compared with the OTA player-value bytecode.
const defs=require(path.join(root,'formation_definitions.json'));
imported[1][2].adaptingPos=()=>null;imported[1][2].adaptStage=()=>null;
let checked=0;const mismatches=[];
for(const [name,def] of Object.entries(defs)) {
  assert.deepStrictEqual(C.FORMATIONS[name],def.slots,name);
  assert.deepStrictEqual(C.FORMATION_MODS[name],{atkMod:def.atkMod,defMod:def.defMod},name);
  const rawRules=forms.slots[3][name];
  for(let i=0;i<11;i++)for(const pos of ['G','LD','LE','ZD','ZE','VOL','MC','MA','PD','PE','ATA','SA'])for(const foot of ['D','E','A']) {
    const player={id:'p',force:80,position:pos,pos,foot,clubId:'ai',clubRep:60,skill1:'',skill2:'',s1:'',s2:'',energy:100};
    const native=execute(21263,[player,rawRules[i],false,3,null,new Set(),0],[imported])*10;
    const actual=T.evalPlayerForSlot(player,def.slots[i],true,3,C.FORMATION_RULE_SLOTS[name][i],false).engineScore;
    if(Math.abs(native-actual)>1e-8 && mismatches.length<12)mismatches.push({name,i,pos,foot,raw:rawRules[i],rule:C.FORMATION_RULE_SLOTS[name][i],native,actual});
    checked++;
  }
}
assert.deepStrictEqual(mismatches,[],JSON.stringify(mismatches));
console.log(`PASS: ${checked} formation-slot/player/foot cases against OTA bytecode`);
console.log('PASS: native field curves (398 inputs), slot penalties, skills, TOP and idol fixtures');
