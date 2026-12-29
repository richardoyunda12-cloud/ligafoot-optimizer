'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const repo=path.resolve(__dirname,'..');
global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','tactics_matchup','tactics_training','quant','quant_lances'])require(path.join(repo,'js/engine',f+'.js'));
const positions=['G','LD','ZD','ZE','LE','VOL','MC','MA','PD','ATA','PE'];
const roster=positions.map((pos,i)=>({id:'p'+i,name:'p'+i,pos,force:80,age:27,foot:'D',energy:100,nationality:'ID',s1:'',s2:'',potCap:80,ent:[40],rx:0}));
const gem={id:'gem',name:'gem',pos:'ATA',force:60,potCap:85,age:18,foot:'D',energy:100,nationality:'ID',s1:'FIN',s2:'',marketValue:1000};
const teams=[{id:'u',name:'u',isUser:true,pts:0,w:0,gf:0,ga:0},{id:'a',name:'a',pts:0,w:0,gf:0,ga:0}];
const league={teams,unplayed:[]},meta={realScale:true,fieldCurve:2,foreignCap:7,country:'ID',activeFormation:'4-3-3',repLevel:3};
const Q=global.LFEngine.quant,T=global.LFEngine.tactics,C=global.LFEngine.config;
const seen=[],formationsSeen=[];const original=T.computeEngineSectorPower;
T.computeEngineSectorPower=(xi,...args)=>{formationsSeen.push(xi.formation);seen.push(xi.xi.map(x=>({id:x.player.id,slot:x.slot,score:x.engineScore})));return original(xi,...args);};
C._activeRealScale=false;C._activeFieldCurve=1;
const main=Q.runWonderkidFarmSim(league,roster,[gem],meta,{iterations:200});
const lowGrowth=Q.runWonderkidFarmSim(league,roster,[gem],{...meta,userTeamLevel:8,ctLevel:1},{iterations:200}).gems[0];
const trainedGrowth=Q.runWonderkidFarmSim(league,roster,[gem],{...meta,userTeamLevel:21,ctLevel:10},{iterations:200,trainingIds:['gem']}).gems[0];
assert(trainedGrowth.gainF>lowGrowth.gainF,'farm scenario must respond to club level and training');
assert.equal(trainedGrowth.mvGain,trainedGrowth.mvNext-trainedGrowth.mvNow,'market value movement may be negative');
const olderGem={...gem,force:35,potCap:45,age:19,marketValue:100000};
const decliningValue=Q.runWonderkidFarmSim(league,roster,[olderGem],{...meta,realScale:false,userTeamLevel:1,ctLevel:1},{iterations:200});
assert(decliningValue.totalMvGain<0,'a modeled market-value decline must not be clipped to zero');
T.computeEngineSectorPower=original;
const placed=seen[0].find(x=>x.id==='gem');assert(placed,'fixture gem should be selected');
C._activeRealScale=true;C._activeFieldCurve=2;
const ev=T.evalPlayerForSlot(gem,placed.slot,true,3,seen[0].find(x=>x.id==='gem').slot==='ATA'?16:null,true);
assert(Number.isFinite(placed.score));assert(Math.abs(placed.score-ev.engineScore)<1e-8,'replacement keeps its own match score');
T.computeEngineSectorPower=(xi,...args)=>{formationsSeen.push(xi.formation);return original(xi,...args);};
Q.runWonderkidFarmSim(league,roster,[gem],{...meta,activeFormationRaw:'3-4-1-2~10SA'},{iterations:200});
T.computeEngineSectorPower=original;
assert(formationsSeen.some(f=>f==='3-4-1-2~10SA'), 'Farm simulation must retain the custom formation from the save');
const unavailable=Q.runWonderkidFarmSim(league,roster,[{...gem,id:'suspended',suspended:true},{...gem,id:'foreign',nationality:'BR'}],{...meta,xiForeignRule:{country:'ID',max:0}},{iterations:200});
assert(!unavailable.gems.some(g=>g.id==='suspended'||g.id==='foreign'), 'Farming must respect availability and the starter foreign limit');
let posted;
const ctx=vm.createContext({console,performance,structuredClone});ctx.self=ctx;ctx.globalThis=ctx;
ctx.postMessage=m=>{posted=m;};
ctx.importScripts=(...files)=>{for(const file of files){const p=path.resolve(repo,'js/worker',file);vm.runInContext(fs.readFileSync(p,'utf8'),ctx,{filename:p});}};
vm.runInContext(fs.readFileSync(path.join(repo,'js/worker/quant_worker.js'),'utf8'),ctx);
ctx.LFEngine.config._activeRealScale=false;ctx.LFEngine.config._activeFieldCurve=1;
ctx.onmessage({data:{reqId:'a',cmd:'runWonderkidFarmSim',args:[league,roster,[gem],meta,{iterations:200}]}});
assert(posted.ok,posted.error);assert.strictEqual(posted.result.fullXiAvg,main.fullXiAvg);assert.strictEqual(posted.result.farmXiAvg,main.farmXiAvg);
assert.strictEqual(ctx.LFEngine.config._activeFieldCurve,1);assert.strictEqual(ctx.LFEngine.config._activeRealScale,false);
ctx.onmessage({data:{reqId:'portfolio',cmd:'runTransferPortfolioOpt',args:[{roster,scoutPool:[],meta},{}]}});
assert(posted.ok,posted.error);assert.strictEqual(ctx.LFEngine.config._activeFieldCurve,1);assert.strictEqual(ctx.LFEngine.config._activeRealScale,false);
// The worker must receive the full rule, not just the legacy numeric cap.
const abroad=roster.map(p=>({...p,nationality:'BR'}));
const opts={iterationsPerForm:50,foreignCap:0,foreignRule:{country:'ID',max:0},userCountry:'ID',seed:123,realScale:true,fieldCurve:2};
const mainForms=Q.runUniversalFormationMonteCarlo(abroad,opts);
ctx.onmessage({data:{reqId:'foreign',cmd:'runUniversalFormationMonteCarlo',args:[abroad,opts]}});
assert(posted.ok,posted.error);
assert.strictEqual(posted.result.rows.length,mainForms.rows.length);
assert(mainForms.tacticalConfigsScreened>mainForms.monteCarloCandidates);
assert(mainForms.validationCandidates>0 && mainForms.rows.every(r=>r.winInterval95?.n===50));
assert.equal(mainForms.formationsValidated,mainForms.formationsScreened);
assert(mainForms.comparison && mainForms.comparison.n===50);
assert(mainForms.rows.every(r=>!Object.hasOwn(r,'_winOutcomes')));
assert.deepStrictEqual(JSON.parse(JSON.stringify(posted.result.rows.map(x=>x.winInterval95))),mainForms.rows.map(x=>x.winInterval95));
assert.deepStrictEqual(JSON.parse(JSON.stringify(posted.result.rows.map(x=>[x.formation,x.winPct]))),mainForms.rows.map(x=>[x.formation,x.winPct]));
assert.deepStrictEqual(JSON.parse(JSON.stringify(posted.result.rows.map(r=>r.simulatedXi.xi.map(a=>a.player.id)))),mainForms.rows.map(r=>r.simulatedXi.xi.map(a=>a.player.id)), 'worker and main must recommend the same XI');
const changed=abroad.map(p=>p.id==='p10'?{...p,injured:true}:p).concat([{...abroad[10],id:'backup'}]);
ctx.onmessage({data:{reqId:'changed-save',cmd:'runUniversalFormationMonteCarlo',args:[changed,opts]}});
assert(posted.ok,posted.error);
assert(posted.result.rows.every(row=>row.simulatedXi.xi.some(x=>x.player.id==='backup') && !row.simulatedXi.xi.some(x=>x.player.id==='p10')), 'new save availability must replace injured player in every formation');

// Specific-opponent search preserves custom formations and validates finalists
// with a separate sample in both execution paths.
const opp=T.solveBestXi(roster,'4-3-3',7,'ID');
const matchupOpts={iterations:200,foreignCap:7,userCountry:'ID',seed:123,realScale:true,fieldCurve:2,activeFormationRaw:'3-4-1-2~10SA',recFormation:'4-3-3',recXi:opp};
const matchup=Q.runMatchupMonteCarlo(roster,opp,matchupOpts);
assert(matchup.tacticalConfigsScreened>matchup.combosTested && matchup.finalistCount>0);
assert.equal(matchup.formationsValidated,matchup.formationsScreened);
assert.equal(matchup.candidates.length,matchup.formationsScreened);
assert(matchup.candidates.some(c=>c.formation==='3-4-1-2~10SA'));
assert(matchup.comparison && matchup.comparison.n===200);
assert(!matchup.candidates.some(c=>Object.hasOwn(c,'_winOutcomes')));
assert(matchup.best.winInterval95.n===200 && matchup.candidates.every(c=>c.simulatedXi.valid));
assert(matchup.warRecMc && matchup.warRecMc.isWarRec);
ctx.onmessage({data:{reqId:'matchup',cmd:'runMatchupMonteCarlo',args:[roster,opp,matchupOpts]}});
assert(posted.ok,posted.error);
assert.deepStrictEqual(JSON.parse(JSON.stringify(posted.result.candidates.map(c=>[c.formation,c.style,c.winPct,c.winInterval95]))),matchup.candidates.map(c=>[c.formation,c.style,c.winPct,c.winInterval95]));

// A stale analytical XI must not bypass exclusions or competition limits.
const extended=roster.concat(Array.from({length:4},(_,i)=>({...roster[5+i],id:'local'+i})),[{...roster[10],id:'foreign',nationality:'BR'}]);
const stale={...opp,xi:opp.xi.map(it=>it.player.id==='p10'?{...it,player:extended[extended.length-1]}:it)};
const guarded=Q.runMatchupMonteCarlo(extended,opp,{...matchupOpts,recXi:stale,foreignRule:{country:'ID',max:0},excludeIds:['p1']});
assert(guarded.warRecMc && guarded.warRecMc.simulatedXi.xi.every(it=>it.player.id!=='foreign' && it.player.id!=='p1'),
  'reused recommendation must obey current exclusions and foreign quota');

console.log('PASS: farming score, scale context and foreign-rule worker parity');
