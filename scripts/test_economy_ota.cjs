'use strict';
const assert=require('assert');global.window=global;
for(const f of ['config','utils','conditions','economy','tactics','tactics_matchup','tactics_training','quant','quant_lances'])require('../js/engine/'+f+'.js');
const {execute}=require('./fixtures/ota-3.1.0/bytecode_vm.cjs');
const U=LFEngine.utils,C=LFEngine.config;
// Compare the complete OTA monthly salary path over positions, ages and clubs.
const salaryConfig={SALARY_BASE_WEEKLY:{top5:[350,750,550,500,450,450],other:[350,600,500,450,400,400]},
 SALARY_LEVEL_BONUS:{minLevel:21,bonus:50},SALARY_POSITION_ADJ:{G:-70,LAT:-30,ZAG:-40,MEI:0,ATA:-50},
 SALARY_OLD_AGE:32,SALARY_OLD_CUT_WEEKLY:300,SALARY_STAR_PER_FORCE:250,SALARY_MIN_WEEKLY:500,
 SALARY_WORLDTOP_MUL:1.4,EURO_TOP_BONUS_ATIVO:true,EURO_TOP_MIN_LEVEL:20,EURO_TOP_BONUS:1.05,SALARY_WEEKS_PER_MONTH:4};
const salaryModules=[{rulesForce:n=>Math.max(1,Math.round(n||20)),isPlayerStar:p=>Boolean(p.star||p.top||p.starAwarded)},salaryConfig,{legacyForce:n=>n}];
const salaryEnv=[id=>salaryModules[id],[0,1,2],{}];
for (const code of ['ES','EN','GB','IT','DE','FR']) assert(U.isTop5Country(code));
for (const code of ['PT','NL','ID','BR','SC']) assert(!U.isTop5Country(code));
const starPlayer={force:40,age:27,potential:45,pos:'ATA',star:true};
const starCtx={level:20,country:'PT',realScale:false};
const noEuro=U.computeMarketValue(starPlayer,{...starCtx,europeTop5:false});
assert.equal(U.computeMarketValue(starPlayer,{...starCtx,europeTop5:true}),Math.round(noEuro*1.05));
assert.equal(U.computeMarketValue(starPlayer,starCtx),noEuro);
for(const pos of ['G','LD','LAT','ZE','ZAG','MC','ATA'])for(const age of [20,32,37])for(const top of [false,true])for(const division of [0,1,3])for(const europeTop5 of [false,true]) {
 const p={position:pos,force:44,age,top},ctx={level:21,division,europeTop5,realScale:false};
 assert.equal(U.projectedMonthlySalary(p,ctx),execute(19643,[p,ctx],[salaryEnv]),JSON.stringify({p,ctx}));
}
const longCtx={level:21,division:1,europeTop5:false,realScale:false};
const longPlayer={pos:'ATA',force:40,potential:60,age:24,salary:1000};
assert.equal(U.longContractBaseSalary(longPlayer,longCtx),Math.max(1000,U.projectedMonthlySalary({...longPlayer,force:50},longCtx)));
assert.equal(U.longContractBaseSalary({...longPlayer,potential:40},longCtx),null);
assert.equal(U.longContractBaseSalary(longPlayer,{}),null);
assert.equal(U.longContractBaseSalary({...longPlayer,age:25,potential:40},longCtx),Math.max(1000,U.projectedMonthlySalary(longPlayer,longCtx)));
const lm=[];
lm[0]={RENEWAL_LONG:{projectAge:24,projection:.5}};
lm[1]={getPlayerPotential:p=>p.potential};
lm[6]={teamLevelOf:t=>t.level};
lm[7]={buildValueContext:(rep,division,country)=>({division,europeTop5:U.isTop5Country(country)}),computeMonthlySalary:(p,c)=>execute(19643,[p,c],[salaryEnv])};
lm[12]={COMPETITIONS:{league:{tier:1}}};
lm[13]={econDivisionOf:(team,tier)=>team.econDiv||tier};
const longEnv=[id=>lm[id],Array.from({length:14},(_,i)=>i)];
for(const age of [20,24,25,35])for(const potential of [50,80])for(const pos of ['G','LD','ATA'])for(const country of ['BR','ES']) {
 const p={position:pos,force:40,potential,age,salary:1000,top:true}, team={league:'league',country,level:21};
 assert.equal(U.longContractBaseSalary(p,{...longCtx,europeTop5:U.isTop5Country(country)}),execute(22807,[p,team],[longEnv]),JSON.stringify({p,team}));
}
const scaledCtx={...longCtx,realScale:true,fieldCurve:2};
const scaledModules=[salaryModules[0],salaryConfig,{legacyForce:n=>U.legacyForce(n,true,2)}];
const scaledEnv=[id=>scaledModules[id],[0,1,2],{}];
for(const force of [30,60,85,99])for(const position of ['G','ATA']) {
 const p={force,position,age:24,top:true};
 assert.equal(U.projectedMonthlySalary(p,scaledCtx),execute(19643,[p,scaledCtx],[scaledEnv]),JSON.stringify({p,scaledCtx}));
}
assert.deepStrictEqual(C.RENEWAL_TERMS_DAYS,[180,365,730,1095,1460,1825]);
assert.deepStrictEqual(C.RENEWAL_RAISE_LAST,[.25,.3,.35,.38,.4,.48]);
assert.deepStrictEqual(C.RENEWAL_RAISE_MID,[.1,.12,.15,.18,.2,.28]);
assert.deepStrictEqual(C.RENEWAL_DISCOUNT,[-.01,-.03,-.05,-.02,.03,.1]);
const nativeCfg={RENEWAL_DAYS:C.RENEWAL_TERMS_DAYS,RENEWAL_LAST_DAYS:10,RENEWAL_LONG_FROM_DAYS:1460,
  RENEWAL_LONG:{maxAge:{1460:32,1825:30}},RENEWAL_RAISE:C.RENEWAL_RAISE_MID,
  RENEWAL_NEAR_RAISE:C.RENEWAL_DISCOUNT,RENEWAL_LAST_RAISE:C.RENEWAL_RAISE_LAST};
const env=[];env[0]=id=>id===0?nativeCfg:{getContractDays:p=>p.contractDays};env[1]=[0,1];
env[172]=(p,team)=>team ? Math.max(p.salary,team.projectedSalary) : p.salary;
env[173]=(p,term,team)=>execute(22808,[p,term,team],[env]);
env[174]=C.RENEW_BONUS;
for(const age of [0,29,30,31,32,33,45])for(const term of C.RENEWAL_TERMS_DAYS) {
 assert.equal(U.contractLengthAllowed(age,term),execute(22805,[{age},term],[env]),JSON.stringify({age,term}));
}
for(const salary of [0,1,999,100000])for(const days of [0,10,11,59,60,365])for(let i=0;i<6;i++)for(let bonus=0;bonus<4;bonus++) {
 const p={salary,contractDays:days},team={projectedSalary:salary*1.7},term=C.RENEWAL_TERMS_DAYS[i];
 const expected=execute(22809,[p,term,team,bonus],[env]);
 const actual=U.renewalWithBonus(salary,days,i,bonus,{longBaseSalary:env[172](p,team)});
 assert.equal(actual.termDays,term);assert.equal(actual.minimum,expected.minimum);assert.equal(actual.bonus,expected.bonus);
}
const pending=U.renewalWithBonus(1000,10,4,0);
assert.equal(pending.termDays,1460);assert.equal(pending.minimum,null);assert(pending.requiresLongBase);
for(const salary of [0,1,999,25000,1000001]) {
 assert.equal(U.preContractBonus(salary),execute(22788,[],[],{start:0x32a,stop:0x331,resultReg:0,initialRegs:{8:salary}}));
}
assert.equal(U.preContractBonus(-1),null);
// Expansion uses the price tier at the final sector capacity.
const stadiumEnv=[()=>({SEAT_COST_TIERS:C.STADIUM_SEAT_TIERS,SEAT_COST_MUL:C.SEAT_COST_MUL}),[0]];
for(const sector of Object.keys(C.STADIUM_SEAT_TIERS))for(const current of [0,999,1000,2499,10000])for(const added of [1,100,1000])for(const div of [0,1,2,3,4]) {
 const unit=execute(18796,[sector,current+added,C.STADIUM_COST_DIV_MUL[div]],[stadiumEnv]);
 assert.equal(LFEngine.economy.calcExpansionCost(sector,current,added,div,false),unit*added,JSON.stringify({sector,current,added,div}));
}
// The member recommendation must improve modeled revenue, including caps,
// rather than merely maximize an uncapped yield index.
const memberCfg={MEMBER_ELAST:C.MEMBER_ELAST,MEMBER_LOYAL:C.MEMBER_LOYAL,MEMBER_ANNUAL_SHARE_MAX:C.MEMBER_ANNUAL_SHARE_MAX,MEMBER_ANNUAL_PER_DISC:3};
const memberModules=[];memberModules[1]=memberCfg;memberModules[3]={priceFactor:LFEngine.economy.priceFactorV9};
const memberEnv=[id=>memberModules[id],[0,1,2,3]];
for(const m of [.5,.85,1,1.05,1.2,2])for(const d of [0,.03,.06,.15,.3]) {
 const demand=execute(23167,[{m,d}],[memberEnv]);
 const result=LFEngine.economy.evalMemberPlan({m,d},10000,70,'BR',1,3);
 const nativeIndex=U.roundTo(demand*m*(1-d*Math.min(.8,d*3))*100,2);
 assert.equal(result.cur_yield,nativeIndex,JSON.stringify({m,d}));
}
for (const n of [0,1,1000,40000,200000]) for (const m of [.5,1,1.37,2]) {
 const result=LFEngine.economy.evalMemberPlan({priceMul:m,discount:0},n,70,'BR',1,3);
 assert(result.opt_parcel >= result.cur_parcel, JSON.stringify({n,m,result}));
 for (const row of result.grid_sample) assert(result.opt_parcel >= row.estParcel, JSON.stringify({n,m,row,result}));
}
const instCfg={TRANSFER_INSTALLMENTS:{downShare:.25,interest:{6:.03,12:.08,24:.18}}};
const instEnv=[()=>instCfg,[0]];
for(const price of [0,1,2,99,100,101,1000001,123456789])for(const months of [6,12,24]) {
 const native=execute(23027,[price,months],[instEnv]);
 const actual=LFEngine.economy.computeInstallmentPlan(price,months);
 assert.deepStrictEqual([actual.dp,actual.principal,actual.interestCost,actual.totalFinanced,actual.totalPay,actual.monthly],
   [native.down,native.financed,native.interest,native.owed,native.total,native.parcel],JSON.stringify({price,months}));
}
// Equivalent legacy force should not be valued as the displayed 100-scale rating.
const classic=U.computeMarketValue({force:40,potential:40,age:27,pos:'MC'},{level:15,country:'ID',realScale:false});
const displayed=U.toScale100(40,2);
const scaled=U.computeMarketValue({force:displayed,potential:displayed,age:27,pos:'MC'},{level:15,country:'ID',realScale:true,fieldCurve:2});
assert.equal(scaled,classic);
// Native monthly bank-loan payment, including last installment and interest-only.
for(const balance of [1,1000,100001])for(const rate of [0,.03,.12])for(const installment of [0,50,1000000])for(const monthsLeft of [0,1,2]) {
 const loan={balance,rate,installment,monthsLeft};
 const native=execute(23246,[],[],{start:0x5e,stop:0xe5,resultReg:13,initialRegs:{9:global,15:loan,16:loan,5:0,7:1}});
 const actual=LFEngine.economy.computeMonthlyLoanDue({loans:[loan]});
 assert.equal(actual,native,JSON.stringify(loan));
}
// Goalkeeper staff boost is additive before unhappy-player scaling.
for(const pos of ['G','MC'])for(const boost of [-.012,0,.01,.02]) {
 const native=execute(21827,[],[],{start:0x4f0,stop:0x516,resultReg:13,initialRegs:{12:{gkBoost:boost},15:{position:pos},16:.1}});
 const base=U.estimateWeeklyGrowthRate({pos,age:22,force:20},{clubLevel:19,ctLevel:1,played:false,country:'',unhappy:false});
 const actual=U.estimateWeeklyGrowthRate({pos,age:22,force:20},{clubLevel:19,ctLevel:1,played:false,country:'',gkBoost:boost,unhappy:false});
 assert(Math.abs((actual-base)-(native-.1))<1e-9,JSON.stringify({pos,boost}));
}
// Primary standings criteria (H2H/fair-play after exact ties remain separate).
for(const a of [{pts:1,away:0},{pts:3,away:2},{pts:3,away:0}])for(const b of [{pts:1,away:0},{pts:3,away:2},{pts:3,away:0}]) {
 const map=new Map([['a',a],['b',b]]);
 assert.equal(LFEngine.quant.comparePlHead(a,b),execute(59200,[{teamId:'a'},{teamId:'b'}],[{0:map},{3:'pl'}],{stop:0x23f,resultReg:2}));
}
for(const mode of ['efl','nl','fr','sc'])for(const a of [
 {pts:3,gd:1,gf:2,totalGF:8,won:3,totalAway:2,yc:1,rc:0},
 {pts:3,gd:1,gf:2,totalGF:8,won:3,totalAway:2,yc:2,rc:1},
 {pts:4,gd:0,gf:1,totalGF:5,won:2,totalAway:1,yc:0,rc:0}
])for(const b of [
 {pts:3,gd:1,gf:2,totalGF:8,won:3,totalAway:2,yc:1,rc:0},
 {pts:3,gd:1,gf:2,totalGF:8,won:3,totalAway:2,yc:2,rc:1},
 {pts:4,gd:0,gf:1,totalGF:5,won:2,totalAway:1,yc:0,rc:0}
]) {
 const heads=new Map([['a',a],['b',b]]), away=new Map([['a',a.totalAway],['b',b.totalAway]]);
 const first={teamId:'a',gf:a.totalGF,won:a.won,yc:a.yc,rc:a.rc};
 const second={teamId:'b',gf:b.totalGF,won:b.won,yc:b.yc,rc:b.rc};
 const native=execute(59200,[first,second],[{0:heads},{3:mode,5:away,6:()=>{}}],{stop:0x23f,resultReg:2});
 assert.equal(LFEngine.quant.compareLeagueHead(a,b,mode),native,JSON.stringify({mode,a,b}));
}
for(const mode of ['pt','it','tr'])for(const a of [
 {pts:3,gd:1,gf:2,totalGD:4,totalGF:8,won:3},
 {pts:3,gd:1,gf:3,totalGD:2,totalGF:7,won:4},
 {pts:4,gd:0,gf:1,totalGD:3,totalGF:5,won:2}
])for(const b of [
 {pts:3,gd:1,gf:2,totalGD:4,totalGF:8,won:3},
 {pts:3,gd:1,gf:3,totalGD:2,totalGF:7,won:4},
 {pts:4,gd:0,gf:1,totalGD:3,totalGF:5,won:2}
]) {
 const heads=new Map([['a',a],['b',b]]);
 const first={teamId:'a',gd:a.totalGD,gf:a.totalGF,won:a.won};
 const second={teamId:'b',gd:b.totalGD,gf:b.totalGF,won:b.won};
 const native=execute(59197,[first,second],[{0:heads},{3:mode}],{stop:0xd5,resultReg:0});
 assert.equal(LFEngine.quant.compareLeagueHead(a,b,mode),native,JSON.stringify({mode,a,b}));
}
for(const mode of ['pl','efl','nl','fr','sc'])for(const a of [{points:10,won:3,gd:4,gf:8},{points:10,won:4,gd:2,gf:6},{points:10,won:2,gd:4,gf:8}])for(const b of [{points:10,won:3,gd:4,gf:8},{points:10,won:4,gd:2,gf:6},{points:10,won:2,gd:4,gf:8}]) {
 const native=execute(40311,[a,b],[{3:mode}],{stop:0x74,resultReg:0});
 assert.equal(LFEngine.quant.compareLeagueRows(a,b,mode),native,JSON.stringify({mode,a,b}));
}
for(const a of [{points:10,won:3,gd:4,gf:8,ga:4},{points:10,won:4,gd:2,gf:6,ga:4}])for(const b of [{points:10,won:3,gd:4,gf:8,ga:4},{points:10,won:4,gd:2,gf:6,ga:4}]) {
 const native=execute(40304,[a,b],[],{stop:0x62,resultReg:2});
 assert.equal(LFEngine.quant.compareLeagueRows(a,b,'lc'),native,JSON.stringify({a,b}));
}
for(const a of [{yc:0,rc:1},{yc:4,rc:0},{yc:2,rc:2}])for(const b of [{yc:0,rc:1},{yc:4,rc:0},{yc:2,rc:2}]) {
 const base={points:10,won:3,gd:4,gf:8,ga:4};
 const native=execute(40304,[{...base,...a},{...base,...b}],[{5:()=>{}}],{stop:0xd3,resultReg:2});
 assert.equal(LFEngine.quant.compareLeagueHead(a,b,'lc'),native,JSON.stringify({a,b}));
}
for(const a of [{yc:0,rc:1},{yc:4,rc:0},{yc:2,rc:2}])for(const b of [{yc:0,rc:1},{yc:4,rc:0},{yc:2,rc:2}]) {
 const native=execute('40307_card',[],[],{start:0x177,stop:0x1ae,resultReg:6,initialRegs:{3:a,2:b}});
 assert.equal(LFEngine.quant.compareLeagueHead(a,b,'br',3),native,JSON.stringify({a,b}));
}
for(const mode of ['br','uefa'])for(const a of [{points:10,won:3,gd:4,gf:8},{points:10,won:4,gd:2,gf:6},{points:10,won:3,gd:4,gf:9}])for(const b of [{points:10,won:3,gd:4,gf:8},{points:10,won:4,gd:2,gf:6},{points:10,won:3,gd:4,gf:9}]) {
 const native=execute(40307,[a,b],[{1:mode}],{stop:0xac,resultReg:1});
 const local=LFEngine.quant.compareLeagueRows(a,b,mode);
 assert.equal(local,native,JSON.stringify({mode,a,b}));
}
// A pre-contract is not an immediate XI upgrade; financed debt includes interest.
const positions=['G','LD','ZD','ZE','LE','VOL','MC','MA','PD','ATA','PE','MC','ZD','MA','G','MC'];
const roster=positions.map((pos,i)=>({id:'r'+i,name:'R'+i,pos,force:60,age:25,foot:'D',energy:100,nationality:'ID',s1:'',s2:''}));
function scout(flags,price) {const r=[];Object.assign(r,{0:'Target',1:'ATA',2:22,3:'D',4:'ID',5:95,6:95,7:95,8:'',9:'',10:0,11:0,12:1000,13:price,14:price,15:365,16:'Club',18:flags,19:'target',20:0,21:5000000});return r;}
const meta={country:'ID',foreignCap:7,foreignMax:9,budget:300000,transferDebtRoom:800000,activeFormation:'4-3-3',repLevel:3};
const portfolio=(r,m=meta)=>LFEngine.quant.runTransferPortfolioOpt({roster,scoutPool:[r],meta:m},{mode:'WIN',maxSells:0,includeInstallments:true});
assert.deepStrictEqual(portfolio(scout('BOSMAN',1000001)),[],'pre-contract must not become an immediate XI upgrade');
assert.deepStrictEqual(portfolio(scout('',1000001)),[],'interest-inclusive debt must fit the available room');
const bundle=portfolio(scout('',1000001),{...meta,transferDebtRoom:900000});
assert(bundle.length>0,'an affordable immediate transfer remains available');
assert.equal(bundle[0].cashOut,250001);assert.equal(bundle[0].totalDebtAdd,885000);
// Cart keeps delayed Bosman targets visible without counting them as arrived.
const vm=require('vm'),fs=require('fs'),path=require('path');
const bos=scout('BOSMAN',1000001),direct=scout('',1000001);direct[19]='direct';
const ui=vm.createContext({D:{meta:{country:'ID',budget:2000000},roster:[]},cartIn:{target:bos,direct},cartInBosman:{target:true},cartOut:{},cartBIn:{},LFEngine:global.LFEngine});
ui.window=ui;ui.globalThis=ui;
for (const sf of ['tab7_scout_data.js','tab7_scout_blueprint.js','tab7_scout.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/ui',sf),'utf8'),ui);
const cart=ui.getCartMetrics();
assert.equal(cart.pendingBosman.length,1);assert.equal(cart.immediateIn.length,1);
assert.equal(cart.inCount,1);assert.equal(cart.cashOut,1000001);
ui.fmtM=n=>String(n);
const out={textContent:''}, input={value:'12500',parentElement:{querySelector:()=>out}};
ui.updatePreContractBonus(input);assert.equal(out.textContent,'Bonus tanda tangan: 25000');
input.value='';ui.updatePreContractBonus(input);assert.equal(out.textContent,'Masukkan gaji tawaran.');
console.log('PASS: OTA renewal, installment, bank, growth and standings fixtures; member and transfer safeguards');
