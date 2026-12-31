'use strict';
const assert = require('assert');
const path = require('path');

global.window = global;
for (const f of ['config', 'utils', 'conditions', 'tactics', 'tactics_matchup', 'tactics_training', 'economy', 'roster', 'scout', 'club_audits','club', 'quant', 'quant_lances']) {
  require(path.join(__dirname, '..', 'js', 'engine', f + '.js'));
}

const C = LFEngine.config;
const U = LFEngine.utils;
const T = LFEngine.tactics;
const R = LFEngine.roster;

// === Step 4: Skill & Position Adaptation ===
assert.strictEqual(C.ADAPT_QUEUE_MAX, 10, 'ADAPT_QUEUE_MAX harus 10');
assert.strictEqual(C.ADAPT_PAIRS.MA.VOL, 2, 'ADAPT_PAIRS.MA harus menyertakan VOL: 2');
assert.strictEqual(C.SKILL_TRAIN_DONE, 100);
assert.strictEqual(C.SKILL_TRAIN_MID_AT, 34);
assert.strictEqual(C.SKILL_TRAIN_MAX_AGE, 33);

// skillWeeklyGain (#23083): 100 / (baseWeeks * max(0.5, 1 - 0.04 * (ctLevel - 1)))
assert.strictEqual(T.skillWeeklyGain({ age: 23 }, 1), 12.5, 'age 23 CT1 -> 100/8 = 12.5%/mgg');
assert.strictEqual(T.skillWeeklyGain({ age: 24 }, 1), 10, 'age 24 CT1 -> 100/10 = 10%/mgg');
assert.strictEqual(T.skillWeeklyGain({ age: 29 }, 1), 10, 'age 29 CT1 -> 100/10 = 10%/mgg');
assert.strictEqual(T.skillWeeklyGain({ age: 30 }, 1), 7.14, 'age 30 CT1 -> 100/14 = 7.14%/mgg');
assert.strictEqual(T.skillWeeklyGain({ age: 23 }, 10), 19.53, 'age 23 CT10 -> 100/(8*0.64) = 19.53%/mgg');
assert.strictEqual(T.skillWeeksLeft({ sk: 'FIN', skv: 50, age: 23 }, 1), 4);
assert.strictEqual(T.skillWeeksLeft({ sk: null, skv: 0, age: 23 }, 1), 0);

// canStartSkillReason (#23085) & canAdaptReason (#21987)
assert.strictEqual(T.canStartSkillReason({ age: 34, s1: 'FIN', s2: 'DRI' }, 5, 0, 7).code, 'age');
assert.strictEqual(T.canStartSkillReason({ age: 33, s1: 'FIN', s2: 'DRI', skn: 7 }, 5, 0, 7).code, 'season');
assert.strictEqual(T.canStartSkillReason({ age: 22, s1: 'FIN', s2: 'DRI', skn: 6 }, 5, 0, 7, 'FIN', 1).code, 'same');
assert.strictEqual(T.canStartSkillReason({ age: 22, s1: 'FIN', s2: 'DRI', skn: 6 }, 4, 1, 7, 'PAS', 1).code, 'full');
assert.strictEqual(T.canStartSkillReason({ age: 22, s1: 'FIN', s2: 'DRI', skn: 6 }, 5, 1, 7, 'PAS', 1).ok, true);
assert.strictEqual(T.canAdaptReason({ pos: 'MA', ap: null, apv: 0 }, 'VOL', 5, 1).ok, true, 'MA -> VOL diizinkan (tier 2)');
assert.strictEqual(T.canAdaptReason({ pos: 'MA', ap: null, apv: 0 }, 'ZD', 5, 1).code, 'pair');
assert.strictEqual(T.canAdaptReason({ pos: 'MA', ap: 'SA', apv: 100 }, 'SA', 5, 0).code, 'done');

// analyzeSave: adaptQueue (Senior + Tim B) + injury pause + no skillQueue
const teamId = 't1';
const bId = 't1b';
const fakeSave = {
  season: 7,
  week: 5,
  currentDate: '2032-02-01',
  userTeamId: teamId,
  adaptQueue: [
    { id: 'p2', to: 'SA', swap: false },
    { id: 'pb1', to: 'VOL', swap: true },
  ],
  compactTeams: {
    [teamId]: {
      id: teamId, bTeamId: bId, name: 'Test FC', country: 'EN', division: 1, ctLevel: 6, budget: 50000000,
      formation: '4-3-3', reputation: 80,
      playerIds: ['p1', 'p2', 'p3'],
      playerDynamic: {
        p1: { id: 'p1', name: 'P1 Skill', pos: 'PD', age: 22, force: 85, potCap: 90, skill1: 'VEL', skill2: 'DRI', sk: 'FIN', skv: 50, sks: 2, skn: 6, injured: true, injuryDays: 14, salary: 100000, marketValue: 20000000, contractDays: 730 },
        p2: { id: 'p2', name: 'P2 Free', pos: 'MA', age: 20, force: 82, potCap: 92, skill1: 'PAS', skill2: 'ARM', ap: 'SA', apv: 40, injured: true, injuryDays: 10, freeSigned: 365, salary: 80000, marketValue: 15000000, contractDays: 180 },
        p3: { id: 'p3', name: 'P3 Old', pos: 'MC', age: 34, force: 80, potCap: 80, skill1: 'PAS', skill2: 'DES', skn: 7, salary: 70000, marketValue: 5000000, contractDays: 400 },
      },
      extraRows: [],
      youthPlayers: [],
    },
    [bId]: {
      id: bId, name: 'Test FC B', bTeamOf: teamId, country: 'EN', division: 3, ctLevel: 1,
      playerIds: ['pb1'],
      playerDynamic: {
        pb1: { id: 'pb1', name: 'PB1 Adapt', pos: 'MA', age: 19, force: 70, potCap: 88, skill1: 'PAS', skill2: 'DES', ap: 'VOL', apv: 20, apm: true, salary: 20000, marketValue: 3000000, contractDays: 730 },
      },
      extraRows: [],
    },
  },
};
const fakeDb = {
  clubs: [
    ['t1', 'TFC', 'EN', 1, 80, 'Test FC'],
    ['t1b', 'TFB', 'EN', 3, 40, 'Test FC B'],
  ],
  players: [],
};
const analyzed = LFEngine.club.analyzeSave(fakeSave, fakeDb, {});
const D = analyzed.data;
assert.strictEqual(D.skillAudit.hasQueue, false, 'Game tidak memakai skillQueue');
assert.strictEqual(D.skillAudit.slots, 2, 'CT 6 -> 2 slot skill');
assert.strictEqual(D.skillAudit.active.length, 1);
assert.strictEqual(D.skillAudit.active[0].pausedByInjury, true, 'Skill training harus ditandai pausedByInjury saat cedera');
assert.strictEqual(D.adaptAudit.queue.length, 2, 'adaptQueue Senior + Tim B harus terbaca');
assert.strictEqual(D.adaptAudit.active.length, 2, 'adaptActive gabungan Senior + Tim B');
assert.ok(D.adaptAudit.active.some(x => x.teamTag === 'Tim B' && x.targetPos === 'VOL'), 'Tim B adapt VOL harus masuk adaptAudit.active');

// === Step 5: Contracts, freeSigned vs Bosman & Net Flip Profit ===
assert.strictEqual(C.FREE_LOCK_DAYS, 365);
assert.deepStrictEqual(C.RENEWAL_TERMS_DAYS, [180, 365, 730, 1095, 1460, 1825]);
assert.strictEqual(C.RENEWAL_RAISE_LAST[3], 0.38, 'RENEWAL_RAISE_LAST[3] harus 0.38');

const freeP = D.roster.find(p => p.id === 'p2');
assert.strictEqual(freeP.freeSigned, true);
assert.strictEqual(freeP.freeSignedDays, 365);
assert.strictEqual(freeP.buyerDemandTier, 'LOCKED', 'freeSigned tetap LOCKED dan renew tidak membuka kunci');
assert.ok(freeP.buyerDemandNote.includes('TIDAK membuka'), 'Catatan harus menegaskan renew tidak membuka kunci');

// Bosman arrival (1095d, 4.0.0 #25900 arrivePreContract: 180d lock) vs Free Agent (365d lock)
const flipBosman3m = U.calcNetFlipMetrics({ buyPrice: 0, resaleGross: 25000000, monthlySalary: 100000, holdMonths: 3, contractDays: 1095, isBosman: true, isFree: false, useCounter: true });
assert.strictEqual(flipBosman3m.canSellAtExit, false, 'Bosman 4.0.0 terkunci 180 hari (hold 3 bln masih terkunci)');
assert.strictEqual(flipBosman3m.freeLockRemaining, 89, 'Bosman 3 bln (91d) menyisakan 89 hari kunci');
const flipBosman = U.calcNetFlipMetrics({ buyPrice: 0, resaleGross: 25000000, monthlySalary: 100000, holdMonths: 6, contractDays: 1095, isBosman: true, isFree: false, useCounter: true });
assert.strictEqual(flipBosman.canSellAtExit, true, 'Bosman 4.0.0 lepas kunci setelah 180 hari (~6 bln)');
assert.strictEqual(flipBosman.netProfit, 25000000 - 600000, 'Bosman flip 6 bln = 25M - 600K gaji');

const flipFree6m = U.calcNetFlipMetrics({ buyPrice: 0, signingBonus: 500000, resaleGross: 25000000, monthlySalary: 100000, holdMonths: 6, contractDays: 180, isFree: true, useCounter: true });
assert.strictEqual(flipFree6m.canSellAtExit, false, 'Free Agent terkunci <365 hari meski diperpanjang');
assert.strictEqual(flipFree6m.netProfit, 25000000 - 500000 - flipFree6m.renewBonus - flipFree6m.holdingWages);

const flipFree12m = U.calcNetFlipMetrics({ buyPrice: 0, signingBonus: 500000, resaleGross: 25000000, monthlySalary: 100000, holdMonths: 12, contractDays: 180, isFree: true, useCounter: true });
assert.strictEqual(flipFree12m.canSellAtExit, true, 'Free Agent lepas kunci setelah 365 hari (~12 bln)');

// === Step 6: Match & Skill Stacking Sanity ===
assert.strictEqual(C.EARLY_GOAL_COMP, 1.08, 'EARLY_GOAL_COMP harus 1.08');
assert.strictEqual(T.evalSkillStacking('LD', 'CRU', 'PAS').stackPct, 0, 'CRS+PAS di RB (LD) memberi +0% sektor DEF sesuai rumus engine');

console.log('PASS: OTA Step 4/5/6 skill, adaptQueue, freeSigned vs Bosman, Net Flip, and EARLY_GOAL_COMP');
