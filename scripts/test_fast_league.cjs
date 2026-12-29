'use strict';
const assert=require('assert'); global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','tactics_matchup','tactics_training','quant','quant_lances']) require('../js/engine/'+f+'.js');
const Q=LFEngine.quant,U=LFEngine.utils;
const pow={GK:40,DEF:40,MID:40,ATK:40,shooterVal:40};
const team=(id,strength,isUser=false)=>({id,name:id,isUser,fastStrength:strength,powH:pow,powA:pow,pts:0,w:0,gf:0,ga:0});
const input={teams:[team('user',40,true),team('home',50),team('away',42)],unplayed:[{h:1,a:2,cond:{weather:'rain',goalMul:1.1,altHit:0.5}}]};
const iterations=100,seed=42,result=Q.runLeagueMonteCarlo(input,{iterations,seed});
assert.equal(result.fastMatchesCount,1);
const xg=Q.fastMatchXg(50,42*(1-.12*.5),0,0,input.unplayed[0].cond),rnd=Q.makeRng(seed);let points=0,gd=0;
for(let i=0;i<iterations;i++){const h=Q.sampleFastPoisson(xg.homeXg,16,rnd),a=Q.sampleFastPoisson(xg.awayXg,16,rnd);points+=h>a?3:h===a?1:0;gd+=h-a;}
const row=result.table.find(x=>x.id==='home');
assert.equal(row.expPts,U.roundTo(points/iterations,1));assert.equal(row.expGD,U.roundTo(gd/iterations,1));
const fallback=Q.runLeagueMonteCarlo({...input,teams:[input.teams[0],{...input.teams[1],fastStrength:null},input.teams[2]]},{iterations,seed});
assert.equal(fallback.fastMatchesCount,0,'missing AI lineup falls back instead of inventing strength');
const userMatch=Q.runLeagueMonteCarlo({...input,unplayed:[{h:0,a:1}]},{iterations,seed});
assert.equal(userMatch.fastMatchesCount,0,'user match stays on separate event-based approximation');
// Same points/wins/GD is resolved using goals scored, independent of input order.
const tied=[{...team('low',40,true),pts:10,w:3,gf:5,ga:3},{...team('high',40),pts:10,w:3,gf:8,ga:6}];
for(const order of [tied,[...tied].reverse()]) {
 const out=Q.runLeagueMonteCarlo({teams:order,unplayed:[]},{iterations:100});
 assert.equal(out.table[0].id,'high');assert.equal(out.table[0].titlePct,100);
}
const different=[{...team('wins',40,true),pts:12,w:4,gf:5,ga:3},{...team('gd',40),pts:12,w:3,gf:8,ga:4}];
assert.equal(Q.runLeagueMonteCarlo({teams:different,unplayed:[]},{iterations:100}).table[0].id,'wins');
assert.equal(Q.runLeagueMonteCarlo({teams:different,unplayed:[],tieBreakMode:'uefa'},{iterations:100}).table[0].id,'gd');
// An exact draw starts from the original order in every simulated season.
const exactInput={teams:[team('first',40),team('second',40)],unplayed:[{h:0,a:1}]};
const exactSeed=42, exactRuns=100, exactRng=Q.makeRng(exactSeed);
const exactXg=Q.fastMatchXg(40,40,0,0,{});
let firstTitles=0;
for(let i=0;i<exactRuns;i++) {
 const h=Q.sampleFastPoisson(exactXg.homeXg,16,exactRng), a=Q.sampleFastPoisson(exactXg.awayXg,16,exactRng);
 if(h>=a) firstTitles++;
}
const exactResult=Q.runLeagueMonteCarlo(exactInput,{iterations:exactRuns,seed:exactSeed});
assert.equal(exactResult.table.find(t=>t.id==='first').titlePct,firstTitles);
const plTied={teams:[{...team('first',40),pts:10,w:3,gf:5,ga:3},{...team('second',40),pts:10,w:3,gf:5,ga:3}],unplayed:[],tieBreakMode:'pl'};
const h2h=Q.runLeagueMonteCarlo({...plTied,playedResults:[{h:0,a:1,hg:0,ag:1}]},{iterations:100});
assert.equal(h2h.table[0].id,'second','PL resolves exact ties on head-to-head points');
const away=Q.runLeagueMonteCarlo({...plTied,playedResults:[{h:0,a:1,hg:2,ag:1},{h:1,a:0,hg:1,ag:0}]},{iterations:100});
assert.equal(away.table[0].id,'second','PL then uses away goals in tied mini-table');
for(const mode of ['efl','nl','fr','sc','pt','it','tr']) {
 const tiedRows=mode==='fr' ? [{...plTied.teams[0],gf:5,ga:3},{...plTied.teams[1],gf:8,ga:6}] : plTied.teams;
 const sim=Q.runLeagueMonteCarlo({teams:tiedRows,unplayed:[],tieBreakMode:mode,playedResults:[{h:0,a:1,hg:0,ag:1}]},{iterations:100});
 assert.equal(sim.table[0].id,'second',`${mode} uses the tied-group head-to-head`);
}
const lcFair=Q.runLeagueMonteCarlo({...plTied,tieBreakMode:'lc',playedResults:[{h:0,a:1,hg:0,ag:0,ycH:2,rcH:0,ycA:0,rcA:0}]},{iterations:100});
assert.equal(lcFair.table[0].id,'second','LC uses cards for fair-play tie-break');
const brHead=Q.runLeagueMonteCarlo({...plTied,tieBreakMode:'br',playedResults:[{h:0,a:1,hg:0,ag:1,ycH:0,rcH:0,ycA:2,rcA:0}]},{iterations:100});
assert.equal(brHead.table[0].id,'second','BR compares two tied teams head-to-head before cards');
const third={...plTied.teams[0],id:'third',name:'third'};
const brThree=Q.runLeagueMonteCarlo({...plTied,teams:[...plTied.teams,third],tieBreakMode:'br',playedResults:[{h:0,a:1,hg:0,ag:1,ycH:0,rcH:0,ycA:2,rcA:0}]},{iterations:100});
assert.notEqual(brThree.table[0].id,'second','BR skips head-to-head for a three-team primary tie');
console.log('PASS: AI-fast league routing, native xG sampling, user-match separation and missing-data fallback');
