'use strict';
const assert = require('assert');
global.window = global;
for (const f of ['config', 'utils', 'conditions', 'economy', 'tactics', 'tactics_matchup', 'tactics_training', 'roster', 'scout']) {
  require('../js/engine/' + f + '.js');
}

const C = LFEngine.config;
const U = LFEngine.utils;
const E = LFEngine.economy;
const R = LFEngine.roster;
const S = LFEngine.scout;

// 1. Sponsor slot shares total 0.63 (master+secundario+material+manga+costas+calcao)
const slotTotal = Object.values(C.SLOT_SHARE).reduce((a, b) => a + b, 0);
assert(Math.abs(slotTotal - 0.63) < 1e-9, `SLOT_SHARE total expected 0.63, got ${slotTotal}`);
assert.strictEqual(C.LOAN_REQUEST.abroadChance, 0.5);
assert.strictEqual(C.PRECONTRACT_BOARD_MONTHS, 12);
assert.strictEqual(C.PRECONTRACT_SOLD_LOCK_DAYS, 365);
assert.strictEqual(C.PRECONTRACT_SEASON_MAX, 6);

// 2. Renewal role & tiers
const rStarter = U.renewalWithBonus(100000, 30, 2, 0, { role: 'starter' });
const rReserve = U.renewalWithBonus(100000, 30, 2, 0, { role: 'reserve' });
assert(rStarter.minimum < rReserve.minimum, 'starter role must ask lower salary than reserve');
assert.strictEqual(rStarter.roleAdj, -0.06);
assert.strictEqual(rReserve.roleAdj, 0.04);
const tiers = U.renewalTierSalaries(100000, 100000);
assert.strictEqual(tiers.length, 5);
assert.strictEqual(tiers[0], 100000);
assert(tiers[4] >= tiers[0] && tiers[4] <= 500000, 'tier 5 must be capped at 5x salary');

// 3. Naming popularity, ticket fan growth, scout dynamic price, mando fee, loan buy chance
assert.strictEqual(E.namingPopularity({ fanConfidence: 60 }, 10000, 10000), 1);
assert(E.namingPopularity({ fanConfidence: 100 }, 50000, 10000) > 1.05);
assert(Math.abs(E.ticketFanGrowth(1.5, { gameRulesV: 1 }) - Math.pow(1.5, 0.3)) < 1e-9);
assert.strictEqual(E.ticketFanGrowth(1.5, { online: true }), 1);
assert.strictEqual(E.scoutPriceNext(100000, 0), 100000);
assert(E.scoutPriceNext(100000, 1) > 100000);
assert.strictEqual(E.scoutPriceNext(100000, 50), 300000, 'scout price must cap at 3x');
assert.deepStrictEqual(E.mandoSaleFee(1000000), { fee: 600000, fanHit: 2 });
assert.strictEqual(E.loanBuyChance(80, 100), 0.75);
assert.strictEqual(E.loanBuyChance(100, 100), 0.55);
assert.strictEqual(E.loanBuyChance(120, 100), 0.35);
assert.strictEqual(E.loanBuyChance(150, 100), 0.2);

// 4. Pre-contract board check, early fee & soldByUserLockUntil
assert.strictEqual(E.preContractBoardCheck(1200000, 100000).allowed, true);
assert.strictEqual(E.preContractBoardCheck(1199999, 100000).allowed, false);
assert.strictEqual(E.preContractEarlyFee(1000000, 90, 0.6, true), 375000);
const lock = S.soldByUserLockUntil(
  { clubHistory: [{ clubId: 'my-club', club: 'My Club', date: '2026-08-01' }] },
  'my-club',
  '2026-12-25'
);
assert.strictEqual(lock, '2027-08-01');
const loanOnly = S.soldByUserLockUntil(
  { clubHistory: [{ clubId: 'my-club', club: 'My Club (emp.)', date: '2026-08-01' }] },
  'my-club',
  '2026-12-25'
);
assert.strictEqual(loanOnly, null, 'loan entries must not trigger sold lock');
assert.strictEqual(S.isAdaptingAbroad({ nationality: 'BR', ent: [40, 2] }, 'ES'), true);
assert.strictEqual(S.isAdaptingAbroad({ nationality: 'ES', ent: [40, 2] }, 'ES'), false);

// 5. Weak foot retraining & mentoring
const fYoung = R.evaluateFootRetrain({ pos: 'MC', foot: 'D', age: 20 }, 1, 0);
assert.strictEqual(fYoung.canStart, true);
assert.strictEqual(fYoung.baseWeeks, 10);
assert.strictEqual(fYoung.weeksLeft, 10);
assert.strictEqual(fYoung.maxSlots, 1);
const fCt5 = R.evaluateFootRetrain({ pos: 'MC', foot: 'D', age: 20 }, 5, 1);
assert.strictEqual(fCt5.canStart, true, 'CT level 5 unlocks 2nd weak-foot slot');
assert.strictEqual(fCt5.maxSlots, 2);
const fGk = R.evaluateFootRetrain({ pos: 'G', foot: 'D', age: 20 }, 5, 0);
assert.strictEqual(fGk.canStart, false);
assert.strictEqual(fGk.blockReason, 'keeper');
const fInj = R.evaluateFootRetrain({ pos: 'MC', foot: 'D', age: 26, fp: 30, injured: true }, 1, 0);
assert.strictEqual(fInj.pausedByInjury, true);

const pairs = R.findMentorPairs([
  { id: 'v1', pos: 'ZD', age: 32, potGap: 0 },
  { id: 'y1', pos: 'LD', age: 19, potGap: 8, potCap: 90 },
  { id: 'y2', pos: 'ZE', age: 20, potGap: 6, potCap: 88 },
  { id: 'y3', pos: 'LE', age: 18, potGap: 5, potCap: 85 },
  { id: 'y4', pos: 'ATA', age: 18, potGap: 12, potCap: 92 },
]);
assert.strictEqual(pairs.length, 1);
assert.strictEqual(pairs[0].sector, 'D');
assert.strictEqual(pairs[0].mentees.length, 2, 'max 2 mentees per veteran');
assert.deepStrictEqual(pairs[0].mentees.map(m => m.id), ['y1', 'y2']);

// 6. OTA 4.0.0 / fac5fb1f additions (HOME_TIE, SCOUT_STAFF_JEWEL, CONTRACT_EARLY_DAYS, STAFF_EX_PLAYERS)
assert.strictEqual(C.CONTRACT_EARLY_DAYS, 210);
assert.strictEqual(C.FEM_SUPERCUP_PRIZE, 400000);
assert.deepStrictEqual(U.homeTieWageMul({ formedAtClub: true, age: 24 }), { tie: 'born', wageMul: 0.8, persuadeBonus: 0.25 });
assert.deepStrictEqual(U.homeTieWageMul({ games: 80, age: 28 }), { tie: 'back', wageMul: 0.9, persuadeBonus: 0.25 });
assert.deepStrictEqual(U.homeTieWageMul({ seasons: 3, age: 32 }), { tie: 'back', wageMul: 0.7, persuadeBonus: 0.25 });
assert.deepStrictEqual(U.homeTieWageMul({ games: 10, seasons: 1, age: 25 }), { tie: null, wageMul: 1, persuadeBonus: 0 });
assert.deepStrictEqual(E.scoutJewelChanceBonus(0), { bonus: 0, maxAge: 23 });
assert.deepStrictEqual(E.scoutJewelChanceBonus(3), { bonus: 0.75, maxAge: 23 });

console.log('PASS: OTA 4.0.0 (e3de7030 + fac5fb1f) constants, economy, renewal, Bosman, weak foot, mentoring, HOME_TIE & scout jewel');
