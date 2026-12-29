'use strict';
const assert = require('assert');
global.window = global;
for (const f of ['config', 'utils', 'conditions', 'economy', 'tactics','tactics_matchup','tactics_training', 'roster', 'scout']) require('../js/engine/' + f + '.js');
const { execute } = require('./fixtures/ota-01a276dd-tickets/bytecode_vm.cjs');
const { config: C, economy: E } = LFEngine;
const keys = ['geral', 'arquibancada', 'cadeiras', 'camarotes'];
const cfg = { ...C, MEMBER_SEAT_SHARE_MAX: 0.08, BIG_MATCH_DEMAND_SLOPE: 0.2, BIG_MATCH_FILL: 0.2 };
const env = [];
env[0] = id => id === 0 ? cfg : { rnd: () => 0.499999 };
env[1] = [0, 1];
env[13] = keys;
env[19] = ctx => execute(19220, [ctx], [env]);
env[20] = () => {};
env[24] = 5;
const sections = { geral: 13440, arquibancada: 67396, cadeiras: 8064, camarotes: 700 };
const muls = { geral: 1, arquibancada: 1, cadeiras: 1.56, camarotes: 1.925 };
for (const members of [0, 888, 6081, 50000]) for (const bigMatch of [false, true]) {
  const context = { homeRep: 5, awayRep: 5, division: 1, region: 0, fanConfidence: 99,
    kind: 'league', bigMatch, priceMul: keys.map(k => muls[k]), members };
  const game = execute(19234, [sections, context], [env]);
  const sim = E.simulateStadiumV9(sections, muls, 99, 1, false, bigMatch, 0,
    { homeRepLvl: 5, kind: 'league', country: 'EN', region: 0, members });
  assert.strictEqual(sim.totalAtt, game.total, `attendance with ${members} members`);
  assert.strictEqual(sim.totalRev, game.revenue, `revenue with ${members} members`);
  assert.deepStrictEqual(keys.map(k => sim.bySector[k].att), game.perSector, `sectors with ${members} members`);
  const prices = Object.fromEntries(keys.map(k => [k, sim.bySector[k].price]));
  const savedPriceSim = E.simulateStadiumByPricesV9(sections, prices, 99, 1, false, bigMatch, 0,
    { homeRepLvl: 5, kind: 'league', country: 'EN', region: 0, members, rawMuls: muls });
  assert.strictEqual(savedPriceSim.totalAtt, game.total, 'saved raw multipliers must drive demand');
}
// The game always reads ticketMul for normal matches, even if a stray
// ticketMulBy.normal exists; other phases use their own multipliers.
const team = { ticketMul: muls, ticketMulBy: { normal: { geral: 2, arquibancada: 2, cadeiras: 2, camarotes: 2 },
  qf: { geral: 1.5, arquibancada: 1.5, cadeiras: 1.5, camarotes: 1.5 } } };
const phases = E.computeAllTicketPhases(sections, 99, 1, team.ticketMulBy, team.ticketMul,
  { homeRepLvl: 5, kind: 'league', country: 'EN', members: 6081 });
for (const phase of phases) {
  assert.deepStrictEqual(keys.map(k => phase.curMuls[k]), execute(19228, [team, phase.key], [env]),
    `game multiplier for ${phase.key}`);
}
const nativeBase = execute(19220, [{ kind: 'league', division: 1, homeRep: 5, region: 0 }], [env]);
assert.deepStrictEqual(nativeBase, [10, 15, 25, 80], 'league base prices');
const nativeNormal = execute(19228, [team, 'normal'], [env]);
const expectedNormalPrices = nativeBase.map((base, i) => Math.max(1, Math.round(base * nativeNormal[i])));
assert.deepStrictEqual(keys.map(k => phases[0].curPrices[k]), expectedNormalPrices, 'saved normal prices');
for (const roundsLeft of [null, 0, 1, 4, 5, 6]) {
  const game = execute(19226, [{ matchType: 'league', knockout: false, roundsLeft }], [env]);
  assert.strictEqual(LFEngine.scout.isTicketRunIn(roundsLeft), game === 'runin',
    `run-in selection for ${roundsLeft} remaining rounds`);
}
// The match passes only the attending fraction of paying members, not every
// member in team.members.n, to calculateSectorAttendance.
const teamWithMembers = { id: 't', members: { n: 6081 }, memberPlan: { m: 1.05, d: 0.06 } };
const audit = E.evalMemberPlan(teamWithMembers.memberPlan, teamWithMembers.members, 99, 'EN', 1, 5);
const memberCfg = { ...C, MEMBER_DISC_MAX: 0.3, MEMBER_FILL_MAX: 1, MEMBER_ANNUAL_PER_DISC: 3, MEMBER_ATTEND: 0.15 };
const modules = [{ clampNum: (n, lo, hi, def) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : def)) },
  memberCfg, null, { cleanPriceMul: (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 1)),
    priceFactor: E.priceFactorV9 }];
const memberEnv = [];
memberEnv[0] = i => modules[i]; memberEnv[1] = [0, 1, 2, 3]; memberEnv[2] = { m: 1, d: 0 };
memberEnv[6] = () => audit.cap; memberEnv[9] = team => team.members;
memberEnv[8] = team => execute(23946, [team], [memberEnv]);
assert.strictEqual(audit.cur_paying, execute(23946, [teamWithMembers], [memberEnv]), 'paying members');
assert.strictEqual(E.ticketMembersAttending(audit.cur_paying), execute(23947, [teamWithMembers], [memberEnv]),
  'match attendance must use game member attendance fraction');
memberEnv[6] = () => 0;
assert.strictEqual(execute(23947, [teamWithMembers], [memberEnv]), 888,
  'this save remains independent of the member-cap estimate');
const underConstruction = { stadiumConstruction: { sections: { arquibancada: 1000, camarotes: 25 } } };
const gameSections = { ...sections };
const workEnv = []; workEnv[0] = () => ({ WORK_CLOSED_FRAC: 0.12 }); workEnv[1] = [0];
for (const key of Object.keys(underConstruction.stadiumConstruction.sections)) {
  execute(40536, [key], [[gameSections], workEnv]);
}
assert.deepStrictEqual(E.ticketSectionsDuringWork(underConstruction, sections), gameSections,
  'ticket capacity must account for sectors under construction');
// Independently enumerated sector-price combinations: the former greedy
// search missed this maximum while trying to preserve at least 70.5% fill.
const optOptions = { homeRepLvl: 5, country: 'EN', kind: 'league', members: 888 };
const constrained = E.optimizeTicketPricesV9(sections, 70, 1, false, false, 0, 70.5, optOptions);
assert.strictEqual(constrained.sim.totalRev, 680352, 'best revenue subject to occupancy target');
assert(constrained.sim.fillPct >= 70.5, 'feasible occupancy target');
const unattainable = E.optimizeTicketPricesV9(sections, 30, 1, false, false, 0, 70.5, optOptions);
assert.strictEqual(unattainable.meetsFillTarget, false, 'unreachable occupancy target must be reported');
const base = E.getBaseTicketPrices(1, 'league', 5, 'EN');
let unconstrainedRevenue = 0;
for (const key of keys) {
  let best = 0;
  for (let price = Math.round(base[key] * 0.5); price <= base[key] * 2; price++) {
    const sim = E.simulateStadiumByPricesV9(sections, { ...base, [key]: price }, 30, 1,
      false, false, 0, optOptions);
    best = Math.max(best, sim.bySector[key].rev);
  }
  unconstrainedRevenue += best;
}
assert.strictEqual(unattainable.sim.totalRev, unconstrainedRevenue,
  'when fill cannot be achieved, avoid sacrificing revenue without reaching the target');
const continentalOpts = { homeRepLvl: 0, country: 'EN', region: 0, kind: 'continental1', members: 888 };
const continental = E.optimizeTicketPricesV9(sections, 30, 1, false, false, 0, 70.5, continentalOpts);
const continentalBase = E.getBaseTicketPrices(1, 'continental1', 0, 'EN', 0);
for (const key of keys) {
  assert.strictEqual(Math.round(continentalBase[key] * continental.muls[key]), continental.prices[key],
    `recommended multiplier must reproduce ticket price for ${key}`);
}
// Exercise the actual UI helper: division 0 is valid and must not turn into 1.
const vm = require('vm');
const fs = require('fs');
const uiSource = fs.readFileSync(require('path').join(__dirname, '../js/ui/core.js'), 'utf8');
const helperStart = uiSource.indexOf('function getSimBasePrices(');
const helperEnd = uiSource.indexOf('\nfunction simulateStadiumJS(', helperStart);
assert(helperStart >= 0 && helperEnd > helperStart, 'ticket UI helper present');
const ui = { LFEngine, window: { LFEngine }, D: { meta: { division: 0, repLevel: 0, country: 'BR' },
  cfg: { COUNTRY_GROUPS: C.COUNTRY_GROUPS }, stadium: {} }, simCompKind: 'league' };
vm.runInNewContext(uiSource.slice(helperStart, helperEnd), ui);
assert.deepStrictEqual(JSON.parse(JSON.stringify(ui.getSimBasePrices('league'))),
  E.getBaseTicketPrices(0, 'league', 0, 'BR', 1), 'division 0 ticket prices in UI');
ui.D.meta.fanConf = 0;
ui.D.stadium.sections = sections;
const simEnd = uiSource.indexOf('\nfunction optimalPricesJS(', helperEnd);
assert(simEnd > helperEnd, 'ticket UI simulation helper present');
vm.runInNewContext(uiSource.slice(helperEnd, simEnd), ui);
const zeroFanPrices = ui.getSimBasePrices('league');
const zeroFanGame = E.simulateStadiumByPricesV9(sections, zeroFanPrices, 0, 0, false, false, 0,
  { homeRepLvl: 0, country: 'BR', region: 1, kind: 'league', members: 0 });
assert.strictEqual(ui.simulateStadiumJS(zeroFanPrices, false, 'league').totAtt, zeroFanGame.totalAtt,
  'UI must preserve zero fan confidence and division 0');
console.log('PASS: ticket attendance, member allocation and paid gate against OTA bytecode');
