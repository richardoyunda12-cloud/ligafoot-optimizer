'use strict';
const assert=require('assert');global.window=global;
for(const f of ['config','utils','conditions','economy','tactics'])require('../js/engine/'+f+'.js');
const T=LFEngine.tactics,U=LFEngine.utils,C=LFEngine.config;
const {execute}=require('./fixtures/ota-3.1.0/bytecode_vm.cjs');
// Energy drain primitive: native age bands, position, player ID and RES.
const energyEnv=[];
energyEnv[8]=true;energyEnv[10]=require('./fixtures/ota-3.1.0/match_constants.json').exports.FX;
energyEnv[13]=()=>{};energyEnv[32]=new Map();energyEnv[33]={ZD:.88,ZE:.88,LD:1.12,LE:1.12,VOL:1.06,MC:1.08,MD:1.12,ME:1.12,MA:1,PD:1.12,PE:1.12,SA:.96,ATA:.94};energyEnv[34]=.35;energyEnv[35]=false;
for(const age of [0,20,21,22,26,27,32,33,36,37])for(const position of ['G','MC','LD','ATA','unknown'])for(const skill of ['', 'RES'])for(const id of ['', 'p_test_1', 'other']) {
  const p={id,position,skill1:skill,skill2:''};
  assert.equal(T.energyPerDraw(age,p),execute(21313,[age,p],[energyEnv]),JSON.stringify({age,position,skill,id}));
}
energyEnv[35]=true;assert.equal(T.energyPerDraw(25,{position:'MC'},{noDrain:true}),execute(21313,[25,{position:'MC'}],[energyEnv]));
energyEnv[35]=false;energyEnv[8]=false;assert.equal(T.energyPerDraw(25,{position:'MC'},{enabled:false}),execute(21313,[25,{position:'MC'}],[energyEnv]));
// Native AI weights with matching externally supplied style fits.
for(const diff of [-5,0,5,6]) {
  const env={0:x=>x,1:{4:{styleFitOf:st=>T.styleFx(st,[]).fit}},4:()=>{}};
  const native=execute(22140,[[],diff],[env]);
  const sum=native.reduce((n,x)=>n+x[1],0);
  const actual=T.predictAiTacticsDetail(diff,0,false,[]).aiStyleProbs;
  for(const [style,w] of native)assert.equal(actual.find(p=>p.styleKey===style).probPct,U.roundTo(w/sum*100,1),`${diff}/${style}`);
}
const speedy=[{pos:'MC',s1:'VEL',s2:''},{pos:'PD',s1:'VEL',s2:''},{pos:'LE',s1:'VEL',s2:''}];
const nativeSpeedy=speedy.map(p=>({position:p.pos,skill1:p.s1,skill2:p.s2}));
for(const diff of [-5,0,6]) {
  const env={0:x=>x,1:{4:{styleFitOf:st=>T.styleFx(st,speedy).fit}},4:()=>{}};
  const native=execute(22140,[nativeSpeedy,diff],[env]);
  const sum=native.reduce((n,x)=>n+x[1],0), actual=T.predictAiTacticsDetail(diff,0,false,speedy).aiStyleProbs;
  for(const [style,w] of native)assert.equal(actual.find(p=>p.styleKey===style).probPct,U.roundTo(w/sum*100,1),`${diff}/${style}/speed`);
}
C._activeRealScale=true;C._activeFieldCurve=2;
const players=Array.from({length:14},(_,i)=>({id:'p'+i,force:70+i,injured:i===13,suspended:i===12}));
const nativeTop=players.filter(p=>execute(43061,[p])).sort((a,b)=>execute(43062,[a,b])).slice(0,11);
const env=[x=>x,[null,null,null,{fieldForce:f=>U.fieldForce(f,true,2)}]];
const nativeAverage=nativeTop.reduce((n,p)=>execute(43063,[n,p],[env]),0)/nativeTop.length;
assert(Math.abs(T.aiTopFieldAverage(players)-nativeAverage)<1e-9);
assert.equal(T.aiTopFieldAverage(Array.from({length:11},()=>({force:85}))),44);
assert.equal(T.aiTopFieldAverage(Array.from({length:11},()=>({force:80}))),36);
assert.equal(T.predictAiTacticsDetail(44,36,false,[]).diff,8);
assert(T.predictAiTacticsDetail(44,36,false,[]).aiStyleProbs.some(p=>p.styleKey==='offensive'));
// Native penalty sorting breaks equal-force ties by energy.
const nativePlayers=[{id:'low',name:'Low',position:'MC',force:50,energy:20,skill1:'FIN'}, {id:'high',name:'High',position:'MC',force:50,energy:100,skill1:'FIN'}];
const nativePick=[...nativePlayers].sort((a,b)=>execute(42392,[a,b])).find(p=>execute(42393,[p]));
const localPlayers=nativePlayers.map(p=>({...p,pos:p.position,s1:p.skill1,s2:''}));
assert.equal(T.auditSetPieces(localPlayers).autoPick.penalty.id,nativePick.id);
C._activeRealScale=false;
const xi={xi:['G',...Array(4).fill('D'),...Array(4).fill('M'),...Array(2).fill('A')].map((sectorCode,i)=>({sectorCode,score:50,engineScore:50,player:{id:'p'+i,name:'p'+i,pos:i===0?'G':'MC',force:50,energy:100,age:i===0?35:22,s1:'',s2:''}}))};
const baseOpts={style:'Balanced',marking:'Light',isHome:false,crowdOver70:false,skipRedMul:true};
const base=T.computeEngineSectorPower(xi,'4-4-2',baseOpts);
// Talk multiplier is chosen from the halftime score and affects one sector.
const talkConfig=require('./fixtures/ota-3.1.0/match_constants.json').exports.FX.talk;
const orderConfig=require('./fixtures/ota-3.1.0/match_constants.json').exports.FX.order;
for(const [kind,[def,mid,atk]] of Object.entries(orderConfig))for(const leading of [false,true])for(const skills of [[],['CAB'],['VEL'],['CRU'],['CAB','CRU']]) {
  const localEntries=[{sectorCode:'A',player:{pos:'ATA',s1:skills.includes('CAB')?'CAB':skills.includes('VEL')?'VEL':''}},{sectorCode:'D',player:{pos:'LD',s1:skills.includes('CRU')?'CRU':''}}];
  const nativeEntries=localEntries.map(e=>({rule:e.sectorCode==='A'?19:2,player:{position:e.player.pos,skill1:e.player.s1,skill2:''}}));
  const env=[];env[13]=()=>{};env[16]=()=>{};env[21]={G:0,LD:1,LE:1,ZD:2,ZE:2,VOL:3,MC:3,PD:4,PE:4,ATA:4};
  const regs={3:100,0:100,1:100,6:1,8:0,26:{orderOn:true,leading},29:{order:{kind,def,mid,atk}},23:{entries:nativeEntries},40:[nativeEntries[0]],37:{orderFitMin:.3},27:env};
  const native={DEF:execute(21322,[],[],{start:0x8e3,stop:0xa1d,resultReg:7,initialRegs:regs}),MID:execute(21322,[],[],{start:0x8e3,stop:0xa1d,resultReg:5,initialRegs:regs}),ATK:execute(21322,[],[],{start:0x8e3,stop:0xa1d,resultReg:2,initialRegs:regs})};
  const actual=T.coachOrderEffects(kind,localEntries,leading);
  for(const k of ['DEF','MID','ATK'])assert(Math.abs(100*(1+actual[k])-native[k])<1e-9,`${kind}/${leading}/${skills}/${k}`);
}
const talkSectors={praise:'M',demand:'M',calm:'D',motivate:'A'};
for(const [kind,values] of Object.entries(talkConfig))for(const [diff,index] of [[1,0],[0,1],[-1,2]]) {
  const sector=talkSectors[kind];
  const regs={29:{talk:{sector,mul:1+values[index]}},26:{secondHalf:true},3:100,0:100,1:100,34:'D',33:'A'};
  const native={DEF:execute(21322,[],[],{start:0x7c3,stop:0x84d,resultReg:2,initialRegs:regs}),MID:execute(21322,[],[],{start:0x7c3,stop:0x84d,resultReg:5,initialRegs:regs}),ATK:execute(21322,[],[],{start:0x7c3,stop:0x84d,resultReg:7,initialRegs:regs})};
  const actual=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,secondHalf:true,halftimeTalk:{kind,diff}});
  for(const key of ['DEF','MID','ATK'])assert(Math.abs(actual[key]-base[key]*native[key]/100)<0.11,`${kind}/${diff}/${key}`);
  const first=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,halftimeTalk:{kind,diff}});
  for(const key of ['DEF','MID','ATK'])assert.equal(first[key],base[key],`${kind} only applies in second half`);
}
const shoutConfig=require('./fixtures/ota-3.1.0/match_constants.json').exports.FX.shout;
for(const [name,[sector,...values]] of Object.entries(shoutConfig))for(const [state,index] of [['leading',0],['draw',1],['losing',2]]) {
  const regs={29:{shout:{sector,mul:values.map(v=>1+v)}},26:{shoutOn:true,leading:state==='leading',losing:state==='losing'},7:100,5:100,2:100,6:1,34:'D',33:'A'};
  const native={DEF:execute(21322,[],[],{start:0x84d,stop:0x8e3,resultReg:1,initialRegs:regs}),MID:execute(21322,[],[],{start:0x84d,stop:0x8e3,resultReg:0,initialRegs:regs}),ATK:execute(21322,[],[],{start:0x84d,stop:0x8e3,resultReg:3,initialRegs:regs})};
  const actual=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,shout:name,leading:state==='leading',losing:state==='losing'});
  for(const key of ['DEF','MID','ATK'])assert(Math.abs(actual[key]-base[key]*native[key]/100)<0.11,`${name}/${state}/${key}`);
}
const cap=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,captainId:'p1',secondHalf:true,losing:true});
assert.equal(cap.captainAge,22);
assert.equal(T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,captainAge:22}).captainAge,22);

for(const goal of [0,1,5.5,100])for(const other of [0,3,50.55])for(const mul of [0.65,0.8,1,1.2,1.4,10]) {
  const native=execute(20266,[goal,other,mul]);
  assert(Math.abs(T.scaleGoalWeight(goal,other,mul)-native)<1e-9,JSON.stringify({goal,other,mul}));
}
const pow={GK:50,DEF:50,MID:50,ATK:50,shooterVal:50,conversionMul:.965,gkSaveMul:1};
const goals=[0.8,1,1.2].map(goalMul=>T.simulateMatchExpectation(pow,pow,{isHome:true,cond:{weather:'clear',goalMul}}).xGF);
assert(goals[0]<goals[1] && goals[1]<goals[2],JSON.stringify(goals));
const repeat0=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,shout:'demand',leading:true,shoutCount:0});
const repeat2=T.computeEngineSectorPower(xi,'4-4-2',{...baseOpts,shout:'demand',leading:true,shoutCount:2});
assert.equal(repeat0.ATK,repeat2.ATK,'negative shout effects persist when positive repeat bonuses decay');
console.log('PASS: OTA AI probabilities, field-force averaging, taker tie-break, shout state captain and goal multiplier');
