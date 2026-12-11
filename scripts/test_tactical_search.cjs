'use strict';
const assert=require('assert'); global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','quant']) require('../js/engine/'+f+'.js');
const T=LFEngine.tactics,Q=LFEngine.quant,C=LFEngine.config;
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
T.simulateMatchExpectation=(p,_opp,opts)=>({xPts:p.style==='Hidden'&&p.defenseLine==='low'&&p.passStyle==='long'&&p.marking==='Light'&&p.falseNineId==='f9'&&opts.focus==='Wings'?9:1,winPct:0});
try {
 const trial={xi:[{sectorCode:'A',player:{id:'f9',name:'F9',pos:'ATA'}},{sectorCode:'A',player:{id:'wing',pos:'PD'}}]};
 const result=Q.screenTacticalCombosMC(trial,'4-3-3',{}, {allStyles:['Visible','Hidden'],isHome:true,neutral:false,oppFocus:'Center',oppStyle:'Balanced',missMul:1,uCondOpts:{}});
 assert.equal(seen.size,2*9*3*2); assert.equal(result[0].st,'Hidden'); assert.equal(result[0].line,'low'); assert.equal(result[0].pass,'long'); assert.equal(result[0].marking,'Light'); assert.equal(result[0].focus,'Wings'); assert.equal(result[0].falseNine.id,'f9');
} finally { T.computeEngineSectorPower=originalPower; T.simulateMatchExpectation=originalSim; }
console.log('PASS: game-score XI and tactical screening without early pruning');
