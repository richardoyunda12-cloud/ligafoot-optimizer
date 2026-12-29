'use strict';
const assert = require('assert');
global.window = global;
for (const f of ['config', 'utils', 'conditions', 'tactics', 'tactics_matchup', 'tactics_training', 'economy', 'roster', 'scout', 'club_audits','club']) {
  require('../js/engine/' + f + '.js');
}

const CFG = LFEngine.config;
const U = LFEngine.utils;
const C = LFEngine.club;

// 1. Konversi SCALE100_CURVE_V2 (OTA 01a273a4 #22459 / #18610)
assert.strictEqual(CFG.ELITE_CAP_100, 97);
assert.strictEqual(U.legacyForce(96, true, 2), 68);
assert.strictEqual(U.legacyForce(97, true, 2), 71.5);
assert.strictEqual(Math.round(U.legacyForce(97, true, 2)), 72);
assert.strictEqual(U.legacyForce(98, true, 2), 75);
assert.strictEqual(U.legacyForce(99, true, 2), 85);

// 2. getEffectiveGrowthCap: skala 100 dibatasi 97, skala klasik tidak berubah
assert.deepStrictEqual(
  [95, 96, 97, 98, 99].map(x => U.getEffectiveGrowthCap(x, 100)),
  [95, 96, 97, 97, 97]
);
assert.deepStrictEqual(
  [95, 96, 97, 98, 99].map(x => U.getEffectiveGrowthCap(x, 1)),
  [95, 96, 97, 98, 99]
);

// 3. Uji kasus batas trainAudit: Force 96, 97, 98, 99 x PotCap 96..99 x usia 21, 32, 33, 34, 35 (outfield & GK)
const mkP = (id, name, pos, age, force, potCap) => ({
  id,
  name,
  pos,
  age,
  force,
  potCap,
  declineAge: U.getDeclineAge(pos, true),
  injured: false,
  growthFrac: 0.9,
  stackGrade: 'GOD',
  nonStack: false,
  seasonPotCap: null,
});

const roster100 = [
  mkP('p96', 'Wonder 96->98', 'CM', 21, 96, 98),   // boleh direkomendasikan naik ke plafon 97 (+1)
  mkP('p97a', 'Wonder 97->98', 'CM', 21, 97, 98), // dikeluarkan dari pertumbuhan (Force 97)
  mkP('p97b', 'Peak 97->99', 'ATA', 32, 97, 99),  // usia < 33, Force 97 -> dikeluarkan
  mkP('p98', 'Player 98->99', 'CM', 25, 98, 99),  // dikeluarkan
  mkP('p99', 'Player 99->99', 'CM', 26, 99, 99),  // dikeluarkan
  mkP('v33', 'Vet Outfield 33', 'CB', 33, 97, 99),// usia regresi >= 33 -> masuk veteranSlowNames bila di slot aktif
  mkP('gk34', 'GK Prime 34', 'G', 34, 96, 98),    // GK usia < 35 -> masih tumbuh (+1 ke 97)
  mkP('gk35', 'GK Vet 35', 'G', 35, 97, 98),      // GK usia >= 35 -> tahan regresi
];

const audit100 = C.buildTrainAudit(roster100, ['p97a', 'v33', 'gk35'], 5, 'manual', true);
const idealIds100 = audit100.ideal.map(x => x.id);

assert(idealIds100.includes('p96'), 'Force 96 potCap 98 harus tetap masuk ideal (+1 ke plafon 97)');
assert(idealIds100.includes('gk34'), 'GK usia 34 Force 96 potCap 98 harus tetap masuk ideal (declineAge GK=35)');
assert(!idealIds100.includes('p97a'), 'Force 97 potCap 98 usia 21 harus keluar dari saran pertumbuhan');
assert(!idealIds100.includes('p97b'), 'Force 97 potCap 99 usia 32 harus keluar dari saran pertumbuhan');
assert(!idealIds100.includes('p98'), 'Force 98 potCap 99 harus keluar dari saran pertumbuhan');
assert(!idealIds100.includes('p99'), 'Force 99 potCap 99 harus keluar dari saran pertumbuhan');
assert(!idealIds100.includes('v33'), 'Veteran 33 tidak masuk rekomendasi pertumbuhan');
assert(audit100.eliteCap97Names.includes('Wonder 97->98') && audit100.eliteCap97Names.includes('Peak 97->99'));
assert(audit100.eliteCap97InSlotNames.includes('Wonder 97->98'), 'Force 97 muda di slot aktif tercatat eliteCap97InSlotNames');
assert(audit100.veteranSlowNames.includes('Vet Outfield 33') && audit100.veteranSlowNames.includes('GK Vet 35'), 'Veteran di slot aktif masuk veteranSlowNames');
assert(!audit100.wastedNames.includes('Vet Outfield 33') && !audit100.wastedNames.includes('GK Vet 35'), 'Veteran di slot tidak dilabeli wastedNames');

// Pada skala klasik (isRealScale=false), Force 97 potCap 99 tetap punya ruang +2
const auditClassic = C.buildTrainAudit([mkP('c97', 'Classic 97->99', 'CM', 22, 97, 99)], [], 5, 'manual', false);
assert.strictEqual(auditClassic.ideal.length, 1);
assert.strictEqual(auditClassic.ideal[0].gap, 2);

console.log('PASS: test_force97_boundary (scale100 ELITE_CAP_100=97 + veteran TRAIN_VETERAN_MUL boundary tests)');
