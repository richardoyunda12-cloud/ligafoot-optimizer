'use strict';
const assert = require('assert');
const path = require('path');

global.window = global;
for (const f of ['config', 'utils', 'conditions', 'tactics', 'tactics_matchup', 'tactics_training', 'economy', 'roster', 'scout']) {
  require(path.join(__dirname, '..', 'js', 'engine', f + '.js'));
}

const S = global.LFEngine.scout;
const E = global.LFEngine.economy;

// 1. evaluateScoutPlayStyleFit: vertical requires PAS/LANC/CRU/PASL (check config.STYLE_EFFECTS.vertical)
const makeXi = (matchCount) => {
  const xi = [{ id: 'gk', pos: 'G', s1: 'DPE', s2: 'COL', force: 90 }];
  for (let i = 0; i < 10; i++) {
    xi.push({
      id: 'p' + i,
      pos: i < 4 ? 'ZD' : (i < 7 ? 'MC' : 'ATA'),
      s1: i < matchCount ? 'PAS' : 'CAB',
      s2: '',
      force: i === 6 ? 78 : 88,
    });
  }
  return xi;
};

const unsatXi = makeXi(2); // 2/10 matching PAS -> below saturation threshold
const addFit = S.evaluateScoutPlayStyleFit({ id: 'c1', pos: 'MC', s1: 'PAS', s2: 'FIN' }, 'vertical', unsatXi, 'p6');
assert(addFit.hasSkillReq && addFit.candidateMatches, 'Candidate with PAS must match vertical playstyle');
assert(addFit.deltaFitPct > 0, `Replacing non-matching p6 with PAS player should raise styleFit (got ${addFit.deltaFitPct})`);

const fullXi = makeXi(10); // already saturated at maxFit 1.20x
const satFit = S.evaluateScoutPlayStyleFit({ id: 'c2', pos: 'MC', s1: 'PAS', s2: 'FIN' }, 'vertical', fullXi, 'p6');
assert.strictEqual(satFit.deltaFitPct, 0, 'Saturated XI should hold 0% deltaFit when swapping matching with matching');
assert.strictEqual(satFit.saturatedAfter, true);

const dropFit = S.evaluateScoutPlayStyleFit({ id: 'c3', pos: 'MC', s1: 'CAB', s2: 'RES' }, 'vertical', makeXi(5), 'p0');
assert(dropFit.deltaFitPct < 0, `Replacing matching starter below saturation with non-matching must reduce styleFit (got ${dropFit.deltaFitPct})`);

const counterVel = S.evaluateScoutPlayStyleFit({ id: 'c4', pos: 'PD', s1: 'VEL', s2: 'DRI' }, 'counter', unsatXi);
assert.strictEqual(counterVel.candidateMatches, true);
assert(counterVel.badgeText.includes('VEL'));

const balFit = S.evaluateScoutPlayStyleFit({ id: 'c5', pos: 'MC', s1: 'PAS', s2: 'FIN' }, 'balanced', unsatXi);
assert.strictEqual(balFit.hasSkillReq, false);
assert.strictEqual(balFit.deltaFitPct, 0);

// 2. compareRecruitmentPaths
const pathsOpen = S.compareRecruitmentPaths(
  {
    name: 'Bosman Star', pos: 'MC', age: 23, force: 88, potCap: 94,
    estBuy: 12e6, netCostIfSwap: 7e6, contractDays: 150, flags: 'BOSMAN,GEM', isBosman: true,
    swap: { p: { name: 'Old CM' }, deltaEff: 4.5 },
  },
  {
    bTeamRoster: [{ name: 'Prospek B', pos: 'MC', force: 82, potCap: 92 }],
    youth: [{ name: 'Akademi MC', pos: 'MC', promoForceMin: 74, estPotCap: 90 }],
  }
);
assert.strictEqual(pathsOpen.buyNow.cost, 12e6);
assert.strictEqual(pathsOpen.internalZero.available, true);
assert.strictEqual(pathsOpen.internalZero.name, 'Prospek B');
assert.strictEqual(pathsOpen.waitBosman.availableNow, true);
assert.strictEqual(pathsOpen.waitBosman.blocked, false);
assert(/Bosman/i.test(pathsOpen.caveat));

const pathsLocked = S.compareRecruitmentPaths(
  { name: 'Locked Star', pos: 'ATA', age: 21, force: 89, potCap: 96, estBuy: 9e6, contractDays: 150, flags: 'KEY_LOCK,EXP6', isBosman: false },
  { bTeamRoster: [], youth: [] }
);
assert.strictEqual(pathsLocked.internalZero.available, false);
assert.strictEqual(pathsLocked.waitBosman.availableNow, false);
assert.strictEqual(pathsLocked.waitBosman.blocked, true);

// 3. estimateSpendableBudget
const baseFin = {
  budget: 100e6, monthlyExpense: 12e6, monthlyNet: 2e6,
  installments6m: 10e6, bankLoanDue6m: 5e6, urgentRenewWageSum: 3e6, urgentRenewCount: 2,
};
const bCons = E.estimateSpendableBudget(baseFin, 'conservative');
const bNorm = E.estimateSpendableBudget(baseFin, 'normal');
const bAggr = E.estimateSpendableBudget(baseFin, 'aggressive');
assert(bCons.estimatedSpendable <= bNorm.estimatedSpendable && bNorm.estimatedSpendable <= bAggr.estimatedSpendable,
  'conservative <= normal <= aggressive ordering failed');
assert(bNorm.disclaimer && /Belum termasuk/i.test(bNorm.disclaimer));

const deficitFin = { ...baseFin, budget: 20e6, monthlyNet: -8e6, installments6m: 30e6 };
const bDef = E.estimateSpendableBudget(deficitFin, 'conservative');
assert.strictEqual(bDef.estimatedSpendable, 0, 'Spendable budget must clamp cleanly at 0 when obligations exceed cash');
assert(bDef.deficitBuffer > 0);

// 4. Ticket goal choice via optimizeTicketPricesV9
const secs = { geral: 12000, arquibancada: 40000, cadeiras: 6000, camarotes: 600 };
const optMaxRev = E.optimizeTicketPricesV9(secs, 75, 1, false, false, 0, 0, { homeRepLvl: 4, country: 'ID', kind: 'league', members: 800 });
const optFill70 = E.optimizeTicketPricesV9(secs, 75, 1, false, false, 0, 70.5, { homeRepLvl: 4, country: 'ID', kind: 'league', members: 800 });
const optFill80 = E.optimizeTicketPricesV9(secs, 75, 1, false, false, 0, 80, { homeRepLvl: 4, country: 'ID', kind: 'league', members: 800 });
assert(optMaxRev.sim.totalRev >= optFill70.sim.totalRev - 1e-6, 'max_rev revenue must be >= target fill 70.5 revenue');
assert(optFill70.sim.totalRev >= optFill80.sim.totalRev - 1e-6, 'target 70.5 revenue must be >= stricter target 80 revenue');
assert(optFill70.meetsFillTarget && optFill70.sim.fillPct >= 70.5, 'fill_70 should reach >=70.5% when feasible');
assert(optFill80.meetsFillTarget && optFill80.sim.fillPct >= 80, 'fill_80 should reach >=80% when feasible');

console.log('PASS: test_tahap4_market_budget_tickets (styleFit, 3-path, spendable budget & ticket goals)');
