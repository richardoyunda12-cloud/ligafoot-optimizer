'use strict';
const assert=require('assert'); global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','quant']) require('../js/engine/'+f+'.js');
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
console.log('PASS: AI-fast league routing, native xG sampling, user-match separation and missing-data fallback');
