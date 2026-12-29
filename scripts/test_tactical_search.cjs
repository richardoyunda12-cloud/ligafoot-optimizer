'use strict';
const assert=require('assert'); global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','tactics_matchup','tactics_training','quant','quant_lances']) require('../js/engine/'+f+'.js');
const T=LFEngine.tactics,Q=LFEngine.quant,C=LFEngine.config;
// Wilson bounds contain the observed rate and remain defined at the edges.
for(const [wins,n] of [[0,100],[50,100],[100,100]]) {
 const ci=Q.winInterval(wins,n);
 assert(ci.low<=wins/n*100 && ci.high>=wins/n*100 && ci.n===n);
}
assert.equal(Q.winInterval(0,0),null);
// Each formation receives two finalist slots even if the initial top ranks
// all belong to the same formation; an extra saved recommendation is retained.
const screened=['A','A','A','B','B','C'].map((fk,i)=>({cb:{fk,isWarRec:i===2},rank:i}));
assert.deepStrictEqual(Q.pickFormationFinalists(screened).map(x=>x.rank),[0,1,3,4,5,2]);
assert.equal(Q.pairedWinDifference([1,0],[1,0]).low,null);
const delta=Q.pairedWinDifference(Array(100).fill(1),Array(100).fill(0));
assert.equal(delta.delta,100);assert.equal(delta.discordant,100);
assert.equal(Q.pairedWinDifference([1],[1,0]),null);
const paired=Q.pairedWinDifference(Array.from({length:100},(_,i)=>i<55?1:0),Array.from({length:100},(_,i)=>i>=30&&i<75?1:0));
assert.equal(paired.delta,10);assert(paired.low<paired.delta && paired.high>paired.delta && paired.discordant===50);
const saturated={shotProb:1,convLt3:1,conv34:1,conv5:1,conv69:1,conv69Lead8:1,convUnderdog:1,convUnderdogLead8:1};
assert.equal(Q.simulateMatchOnceMC(saturated,{...saturated,shotProb:0},0,0,()=>0).gf,15,'MC must allow native ordinary-goal cap of 15');
const none={...saturated,shotProb:0};
const comeback=Q.simulateMatchOnceMC(none,saturated,0,0,()=>0,null,null,{userBehind:{u:saturated,o:saturated},oppBehind:{u:none,o:saturated}});
assert(comeback.gf>0,'second-half losing rates must activate after the score changes');
assert.equal(Q.simulateMatchOnceMC(none,saturated,0,0,()=>0).gf,0,'without a comeback effect no goals are scored');
// A strong out-of-position player must not get a second invented -30 penalty.
C._activeRealScale=false;
const pos=['G','LD','ZD','ZE','LE','VOL','MC','MA','PD','ATA','PE'];
const roster=pos.map((p,i)=>({id:'p'+i,pos:p,force:p==='ATA'?20:50,age:25,foot:'D',energy:100,nationality:'ID',s1:'',s2:''}));
roster.push({id:'star',pos:'MC',force:100,age:25,foot:'D',energy:100,nationality:'ID',s1:'',s2:''});
const xi=T.solveBestXi(roster,'4-3-3',11,'ID');
assert(xi.valid); assert(xi.xi.some(x=>x.player.id==='star')); assert(!xi.xi.some(x=>x.player.id==='p9'));
assert(xi.xi.some(x=>x.fitStatus==='oop'));
// The 3-4-3 X slot and a fourth attacker do not enter sector totals.
const l=pos.map((p,i)=>({id:'weak'+i,pos:p,force:i===0?50:(i===10?10:80),age:25,foot:'D',energy:100,nationality:'ID',s1:'',s2:''}));
const bugXi=T.solveBestXi(l,'3-4-3',11,'ID');
assert.equal(bugXi.xi.find(x=>x.sectorCode==='X').player.id,'weak10');

// A style that looks bad with the base marking can become best with a different
// line, pass, marking, focus and false nine; each must enter screening.
const originalPower=T.computeEngineSectorPower,originalSim=T.simulateMatchExpectation;
const seen=new Set();
T.computeEngineSectorPower=(_xi,_fk,opts)=>{seen.add([opts.style,opts.defenseLine,opts.passStyle,opts.marking,opts.falseNineId].join('|'));return opts;};
T.simulateMatchExpectation=(p,_opp,opts)=>({xPts:p.style==='Hidden'&&p.defenseLine==='low'&&p.passStyle==='long'&&p.marking==='Light'&&p.falseNineId==='f9'&&opts.focus==='Wings'?1:9,winPct:p.style==='Hidden'&&p.defenseLine==='low'&&p.passStyle==='long'&&p.marking==='Light'&&p.falseNineId==='f9'&&opts.focus==='Wings'?99:10});
try {
 const trial={xi:[{sectorCode:'A',player:{id:'f9',name:'F9',pos:'ATA'}},{sectorCode:'A',player:{id:'wing',pos:'PD'}}]};
 const result=Q.screenTacticalCombosMC(trial,'4-3-3',{}, {allStyles:['Visible','Hidden'],isHome:true,neutral:false,oppFocus:'Center',oppStyle:'Balanced',missMul:1,uCondOpts:{}});
 assert.equal(seen.size,2*9*3*2); assert.equal(result.length,4); assert.equal(result.screenedCount,2*9*3*2*2); assert.equal(result[0].st,'Hidden'); assert.equal(result[0].line,'low'); assert.equal(result[0].pass,'long'); assert.equal(result[0].marking,'Light'); assert.equal(result[0].focus,'Wings'); assert.equal(result[0].falseNine.id,'f9');
} finally { T.computeEngineSectorPower=originalPower; T.simulateMatchExpectation=originalSim; }
// A reproducible squad where the strongest-sector XI is not the best model XI.
let randomSeed=923317947;
function random() { randomSeed=(randomSeed*1664525+1013904223)>>>0; return randomSeed/4294967296; }
const diverse=pos.concat(['MC','MA','ATA','PD','VOL','ZD','G']).map((position,i)=>({
  id:'d'+i,pos:position,force:35+Math.floor(random()*55),age:20+Math.floor(random()*16),foot:random()>.5?'D':'E',
  energy:65+Math.floor(random()*36),nationality:'ID',s1:random()>.5?'FIN':'',s2:random()>.5?'ARM':'',
  ent:[25+Math.floor(random()*45)],rx:Math.floor(random()*7),potCap:90
}));
const base=T.solveBestXi(diverse,'4-3-3',11,'ID');
const opp=T.computeEngineSectorPower(base,'4-3-3',{isHome:false,style:'Balanced',marking:'Heavy'});
const opts={isHome:true,neutral:false,oppFocus:'Center',oppStyle:'Balanced',missMul:1,uCondOpts:{cardMul:1}};
const options=Q.searchLineupCandidates(diverse,'4-3-3',11,'ID',null,false,3,opp,opts);
const ids=x=>x.xi.map(a=>a.player.id).join(',');
const baseline=options.find(x=>ids(x.xi)===ids(base));
assert(baseline && options.length>1);
assert(options[0].score>baseline.score, 'A different legal XI should improve the match model over sector-only selection');
const shortlist=Q.shortlistLineups(options);
assert(shortlist.length>=2 && shortlist.includes(options[0].xi) && shortlist.includes(baseline.xi), 'Shortlist must retain alternative XI and baseline');
const absent=options[0].xi.xi.find(x=>x.player.pos!=='G').player.id;
const changed=diverse.map(p=>p.id===absent?{...p,injured:true}:p);
const after=Q.searchLineupCandidates(changed,'4-3-3',11,'ID',null,false,3,opp,opts);
assert(after.length && after.every(x=>!x.xi.xi.some(a=>a.player.id===absent)), 'Changing a save must remove unavailable players');
const excluded=new Set([diverse[2].id]);
assert(Q.searchLineupCandidates(diverse,'4-3-3',11,'ID',excluded,false,3,opp,opts).every(x=>!x.xi.xi.some(a=>a.player.id===diverse[2].id)));

// Tahap 2: classifyComparisonVerdict & cross-scenario breakdown in runUniversalFormationMonteCarlo
assert.strictEqual(Q.classifyComparisonVerdict(null).code, 'unclear');
assert.strictEqual(Q.classifyComparisonVerdict({ delta: 4.2, low: null, high: null }).code, 'unclear');
assert.strictEqual(Q.classifyComparisonVerdict({ delta: 1.8, low: -0.5, high: 4.1 }).code, 'unclear');
assert.strictEqual(Q.classifyComparisonVerdict({ delta: 1.9, low: 0.2, high: 3.6 }).code, 'small');
assert.strictEqual(Q.classifyComparisonVerdict({ delta: 3.1, low: 0.4, high: 5.8 }).code, 'clear');

const mcRes = Q.runUniversalFormationMonteCarlo(diverse, {
  foreignCap: 11, userCountry: 'ID', iterationsPerForm: 60, repLevel: 3, realScale: false,
});
assert(mcRes && mcRes.comparisonVerdict && ['unclear', 'small', 'clear'].includes(mcRes.comparisonVerdict.code),
  'runUniversalFormationMonteCarlo must include valid comparisonVerdict');
assert(mcRes.scenarioBest && mcRes.scenarioBest.strong && mcRes.scenarioBest.equal && mcRes.scenarioBest.weak && mcRes.scenarioBest.home && mcRes.scenarioBest.away,
  'runUniversalFormationMonteCarlo must include scenarioBest across all 5 scenarios');
assert(Array.isArray(mcRes.rows) && mcRes.rows.length > 0, 'runUniversalFormationMonteCarlo must return formation rows');
for (const r of mcRes.rows) {
  assert(typeof r.homeWinPct === 'number' && typeof r.awayWinPct === 'number', 'Row must have homeWinPct and awayWinPct');
  assert(typeof r.vsStrongXPts === 'number' && typeof r.vsEqualXPts === 'number' && typeof r.vsWeakXPts === 'number', 'Row must have scenario xPts');
  assert(r.sectors && typeof r.sectors.GK === 'number' && typeof r.sectors.ATK === 'number', 'Row must expose XI sectors');
}
console.log('PASS: game-score XI and tactical screening without early pruning');
