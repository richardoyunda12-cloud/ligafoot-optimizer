'use strict';
const assert = require('assert');
const path = require('path');

global.window = global;
for (const f of ['config', 'utils', 'conditions', 'tactics', 'tactics_matchup', 'tactics_training', 'economy', 'roster', 'scout', 'club_audits','club', 'quant', 'quant_lances']) {
  require(path.join(__dirname, '..', 'js', 'engine', f + '.js'));
}

const C = LFEngine.config;
const T = LFEngine.tactics;

function mkP(id, pos, force, opts = {}) {
  return {
    id,
    name: opts.name || `P_${id}`,
    pos,
    adaptedPos: opts.adaptedPos || null,
    age: opts.age ?? 22,
    force,
    potCap: opts.potCap ?? Math.max(force, 85),
    foot: opts.foot || (pos === 'LE' ? 'E' : 'D'),
    nationality: opts.nat || 'EN',
    s1: opts.s1 || '',
    s2: opts.s2 || '',
    skill1: opts.s1 || '',
    skill2: opts.s2 || '',
    sk: opts.sk || null,
    skv: opts.skv || 0,
    sks: opts.sks || 0,
    skn: opts.skn ?? null,
    injured: Boolean(opts.injured),
    injuryDays: opts.injuryDays || 0,
    suspended: Boolean(opts.suspended),
    natDuty: Boolean(opts.natDuty),
    energy: opts.energy ?? 100,
    growthFrac: 0,
    star: false,
    top: false,
  };
}

// 1. Legalitas POSITION_SKILL_POOLS & checkSkillPlanStatus
assert.strictEqual(T.canStartSkillReason(mkP('cb1', 'ZD', 80), 5, 0, 7, 'FIN', 1).code, 'pool', 'CB tidak boleh melatih FIN');
assert.strictEqual(T.canStartSkillReason(mkP('cm1', 'MC', 80), 5, 0, 7, 'DRI', 1).code, 'pool', 'CM tidak boleh melatih DRI');
assert.strictEqual(T.canStartSkillReason(mkP('cm2', 'MC', 80), 5, 0, 7, 'VEL', 1).code, 'pool', 'CM tidak boleh melatih VEL');
assert.strictEqual(T.canStartSkillReason(mkP('gk1', 'G', 80), 5, 0, 7, 'DES', 1).code, 'pool', 'GK tidak boleh melatih DES');
assert.strictEqual(T.canStartSkillReason(mkP('fb1', 'LD', 80), 5, 0, 7, 'CAB', 1).code, 'pool', 'FB tidak boleh melatih CAB');
assert.strictEqual(T.canStartSkillReason(mkP('cb2', 'ZD', 80), 5, 0, 7, 'CAB', 1).ok, true, 'CB boleh melatih CAB');
assert.strictEqual(T.canStartSkillReason(mkP('cb3', 'ZD', 80, { injured: true, injuryDays: 10 }), 5, 0, 7, 'CAB', 1).ok, true, 'Pemain cedera tetap legal dimulai namun berjeda');

assert.strictEqual(T.checkSkillPlanStatus(mkP('p_full', 'ZD', 80), 4, 1, 7, 'CAB', 1).planGroup, 'planned');
assert.strictEqual(T.checkSkillPlanStatus(mkP('p_seas', 'ZD', 80, { skn: 7 }), 5, 0, 7, 'CAB', 1).planGroup, 'planned');
assert.strictEqual(T.checkSkillPlanStatus(mkP('p_busy', 'ZD', 80, { sk: 'VEL', skv: 40, sks: 1 }), 5, 1, 7, 'CAB', 2).planGroup, 'planned');
assert.strictEqual(T.checkSkillPlanStatus(mkP('p_old', 'ZD', 80, { age: 34 }), 5, 0, 7, 'CAB', 1).planGroup, 'unavailable');
assert.strictEqual(T.checkSkillPlanStatus(mkP('p_pool', 'ZD', 80), 5, 0, 7, 'FIN', 1).planGroup, 'unavailable');

// Bangun skuad realistis 14 pemain untuk skenario 3-5-2, 4-3-3, custom ~, & Playstyle
function makeSquad(extra = []) {
  return [
    mkP('gk', 'G', 86, { s1: 'SAI', s2: '' }),
    mkP('zd1', 'ZD', 85, { s1: 'DES', s2: 'VEL' }),
    mkP('zd2', 'ZD', 84, { s1: 'DES', s2: '' }),
    mkP('ze1', 'ZE', 85, { s1: 'MAR', s2: 'CAB' }),
    mkP('ld1', 'LD', 84, { s1: 'CRU', s2: 'DES' }), // di 3-5-2 bisa mengisi wildcard PD (sec M!)
    mkP('le1', 'LE', 84, { s1: 'PAS', s2: 'DRI' }), // di 3-5-2 mengisi wildcard PE (sec M!)
    mkP('vol1', 'VOL', 84, { s1: 'DES', s2: 'MAR' }), // DES+MAR di M tidak memberi sektor %
    mkP('mc1', 'MC', 85, { s1: 'PAS', s2: 'RES' }),
    mkP('ma1', 'MA', 85, { s1: 'ARM', s2: '' }),
    mkP('st1', 'ATA', 87, { s1: 'FIN', s2: '' }),
    mkP('st2', 'ATA', 86, { s1: 'CAB', s2: 'DRI' }),
    mkP('res1', 'MC', 72, { age: 18, potCap: 94, s1: 'DES', s2: '' }),
    mkP('res2', 'ATA', 70, { age: 19, potCap: 92, s1: '', s2: '' }),
    ...extra,
  ];
}

const baseData = {
  meta: {
    userId: 't1',
    season: 7,
    week: 10,
    currentDate: '2032-03-01',
    ctLevel: 5,
    country: 'EN',
    foreignCap: 7,
    xiForeignCap: 7,
    repLevel: 4,
    activeFormation: '3-5-2',
    activeFormationRaw: '3-5-2',
  },
  skillAudit: {
    ctLevel: 5,
    season: 7,
    slots: 2,
    usedSlots: 0,
    active: [],
    ineligible: [],
  },
  roster: makeSquad(),
  formCompare: [
    { formation: '3-5-2', totalScore: 930, hasFormationBug: false },
    { formation: '4-3-3', totalScore: 910, hasFormationBug: false },
    { formation: '3-4-1-2', totalScore: 905, hasFormationBug: false },
  ],
  upcoming: [
    {
      oppName: 'Rival FC',
      compName: 'Liga',
      roundName: 'Ronde 11',
      dateStr: '2032-03-22', // 21 hari lagi -> latihan >= 5 mgg selesai SETELAH laga!
      isHome: true,
      matchup: {
        recommended: { formation: '3-5-2' },
        playStyle: 'Possession',
        attackFocus: 'Mixed',
        top3: [{ formation: '3-5-2' }, { formation: '3-4-1-2' }, { formation: '4-3-3' }],
      },
    },
    {
      oppName: 'Final Cup FC',
      compName: 'Cup',
      roundName: 'Final',
      dateStr: '2032-06-01', // 92 hari lagi -> 8-10 mgg selesai SEBELUM laga!
      isHome: false,
      matchup: {
        recommended: { formation: '4-3-3' },
        playStyle: 'Vertical',
        attackFocus: 'Wings',
      },
    },
  ],
};

// 2. Wildcard rule 10/17 pada 3-5-2 (LD di slot PD -> sektor 'M') + Custom ~ suffix
const sig = T.buildSkillContextSignature(baseData);
const ctx352 = T.resolveSkillPlanContext(baseData, { goal: 'season_xi', formation: '3-5-2', playStyle: 'possession' });
assert.strictEqual(ctx352.xiValid, true, 'XI 3-5-2 harus valid 11 pemain');
const evLdInM = T.evaluateSkillChange(baseData.roster, baseData.roster[4], 2, 'PAS', ctx352, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
if (evLdInM.role.isStarter && evLdInM.role.isWildcard) {
  assert.strictEqual(evLdInM.sector.sectorCode, 'M', 'LD di wildcard rule 10/17 3-5-2 harus dinilai di sektor M');
  assert.strictEqual(evLdInM.sector.deltaPct, 3, 'PAS di sektor M menambah +3%');
}

// Formasi custom dengan suffix '~'
const customData = {
  ...baseData,
  meta: { ...baseData.meta, activeFormationRaw: '4-3-3~8:MA', isCustomFormation: true },
};
const ctxCust = T.resolveSkillPlanContext(customData, { formation: '4-3-3~8:MA', playStyle: 'possession' });
assert.strictEqual(ctxCust.isCustom, true);
assert.strictEqual(ctxCust.formation, '4-3-3~8:MA');
assert.strictEqual(ctxCust.xiValid, true);

// 3. Pasangan NON-STACK (DES+MAR di D): diberi keterangan eksplisit + uji perbedaan ganti slot 1 vs slot 2 terhadap Counter Press
const ctxCp = T.resolveSkillPlanContext(baseData, { goal: 'season_xi', formation: '3-5-2', playStyle: 'counterPress' });
const evZdNs = T.evaluateSkillChange(baseData.roster, baseData.roster[2], 2, 'MAR', ctxCp, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.strictEqual(evZdNs.sector.afterNonStack, true, 'DES+MAR di sektor D harus ditandai nonStack');
assert.ok(/tidak menambah bonus sektor [DM] kedua/.test(evZdNs.sector.nonStackNote), 'Pesan non-stack harus eksplisit menyebut tidak menambah bonus sektor kedua');

const rosterWithNs = baseData.roster.map(p => p.id === 'zd2' ? mkP('zd2', 'ZD', 84, { s1: 'DES', s2: 'MAR' }) : p);
const ctxCpNs = T.resolveSkillPlanContext({ ...baseData, roster: rosterWithNs }, { goal: 'season_xi', formation: '3-5-2', playStyle: 'counterPress' });
const evDropDes = T.evaluateSkillChange(rosterWithNs, rosterWithNs[2], 1, 'CAB', ctxCpNs, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
const evDropMar = T.evaluateSkillChange(rosterWithNs, rosterWithNs[2], 2, 'CAB', ctxCpNs, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.strictEqual(evDropDes.playStyle.lostStyleMatch, true, 'Buang DES harus mengurangi kecocokan Counter Press');
assert.strictEqual(evDropMar.playStyle.lostStyleMatch, false, 'Buang MAR & simpan DES mempertahankan Counter Press');
assert.ok(evDropMar.optimizerScore > evDropDes.optimizerScore, 'Ganti slot 2 (MAR->CAB) harus lebih diunggulkan daripada slot 1 (DES->CAB)');

// 4. Kehilangan efek skill lama (FIN pada ATA & CRU pada LD)
const evLoseFin = T.evaluateSkillChange(baseData.roster, baseData.roster[9], 1, 'DRI', ctx352, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.ok(evLoseFin.special.lost.some(s => s.includes('FIN')), 'Mengganti slot 1 FIN harus melaporkan hilangnya efek FIN');
const evLoseCru = T.evaluateSkillChange(baseData.roster, baseData.roster[4], 1, 'PAS', ctx352, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.ok(evLoseCru.special.lost.some(s => s.includes('Wing crosser') || s.includes('Corner')), 'Mengganti slot 1 CRU di LD harus melaporkan efek crossing/corner hilang');

// 5. Kiper s1 vs s2 (#22455): SAI di s1 (+2% Save) -> REF di s2 (+2% Save) => total +4% Save (delta +2%)
// vs ganti SAI di s1 -> REF di s1 (+4% Save, delta +2%)
const evGkS2 = T.evaluateSkillChange(baseData.roster, baseData.roster[0], 2, 'REF', ctx352, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.strictEqual(evGkS2.special.gkSaveDeltaPct, 2, 'Tambah REF di s2 memberi +2% Save tanpa membuang SAI s1');
const gkWithDpe = mkP('gkDpe', 'G', 85, { s1: 'DPE', s2: 'REF' });
const evGkS1 = T.evaluateSkillChange(baseData.roster.map(p => p.id === 'gk' ? gkWithDpe : p), gkWithDpe, 1, 'COL', ctx352, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
assert.strictEqual(evGkS1.special.gkSaveDeltaPct, 4, 'Ganti s1 kosong/DPE -> COL memberi +4% Save');
assert.ok(evGkS1.special.lost.some(s => s.includes('Penalti GK')));

// 6. Playstyle jenuh (Direct 4/10 -> 1.20x) tidak memberi deltaFit palsu lagi
const directRoster = makeSquad([
  mkP('st3', 'ATA', 90, { s1: 'VEL', s2: 'FIN' }),
  mkP('zd3', 'ZD', 89, { s1: 'CAB', s2: 'DES' }),
]);
// Di directData, pastikan >=4 starter outfielder punya CAB/VEL
const directData = { ...baseData, roster: directRoster };
const ctxDir = T.resolveSkillPlanContext(directData, { formation: '4-3-3', playStyle: 'direct' });
if (ctxDir.styleStatusBefore.matchCount >= 4) {
  assert.strictEqual(ctxDir.styleStatusBefore.saturated, true, 'Direct >= 4/10 outfielder harus jenuh 1.20x');
  const starterNoVel = ctxDir.xiRes.xi.map(a => a.player).find(p => p.pos !== 'G' && p.s1 !== 'VEL' && p.s2 !== 'VEL' && p.s1 !== 'CAB' && p.s2 !== 'CAB');
  if (starterNoVel) {
    const pool = T.getSkillPoolForPosition(starterNoVel.pos);
    const velOrCab = pool.find(sk => sk === 'VEL' || sk === 'CAB');
    if (velOrCab) {
      const evSat = T.evaluateSkillChange(directRoster, starterNoVel, 2, velOrCab, ctxDir, { busyCount: 0, ctLevel: 5, currentSeason: 7 });
      assert.strictEqual(evSat.playStyle.deltaFit, 0, 'Saat gaya main sudah maksimal 1.20x, deltaFit tambahan harus 0');
    }
  }
}

// 7. Hasil MC usang terdeteksi & fallback valid + formCompare diberi disclaimer kekuatan skuad
const staleMc = { signature: 'old_save_sig', best: { formation: '4-4-2', bestStyle: 'Direct' }, rows: [] };
const ctxStale = T.resolveSkillPlanContext(baseData, { mcSnapshot: staleMc });
assert.strictEqual(ctxStale.mcStale, true, 'MC dengan signature lama harus ditandai usang');
assert.strictEqual(ctxStale.sourceType, 'warroom', 'Fallback setelah MC usang ke War Room bila ada jadwal');

const noMatchData = { ...baseData, upcoming: [] };
const ctxFc = T.resolveSkillPlanContext(noMatchData, {});
assert.strictEqual(ctxFc.sourceType, 'formcompare');
assert.strictEqual(ctxFc.isStrengthRankOnly, true, 'formCompare wajib ditandai bukan hasil MC / Win%');

// 8. XI tidak legal (tanpa kiper)
const noGkData = { ...baseData, roster: baseData.roster.filter(p => p.pos !== 'G') };
const ctxNoGk = T.resolveSkillPlanContext(noGkData, {});
assert.strictEqual(ctxNoGk.xiValid, false, 'XI tanpa kiper wajib terdeteksi tidak lengkap');
assert.ok(ctxNoGk.missingSlots.some(m => m.slot === 'G'));

// 9. Strategi laga: selesai SETELAH laga vs SEBELUM laga
const planMatchSoon = T.recommendSkillTraining(baseData, { goal: 'match_strategy', matchIdx: 0 });
const stSoon = planMatchSoon.startable.starters[0];
assert.ok(stSoon && stSoon.timing.afterMatchDeadline === true, 'Latihan ~7-9 mgg untuk laga 21 hari lagi harus ditandai selesai setelah laga');
assert.strictEqual(stSoon.timing.readyBeforeMatch, false);

const planMatchLater = T.recommendSkillTraining(baseData, { goal: 'match_strategy', matchIdx: 1 });
const stLater = planMatchLater.startable.starters[0];
assert.ok(stLater && stLater.timing.readyBeforeMatch === true && !stLater.timing.afterMatchDeadline, 'Latihan 8 mgg (56h) untuk laga 92h lagi selesai sebelum laga');

// 10. Pemisahan Starter vs Prospek di mode default vs Investasi pemain muda
const planSeason = T.recommendSkillTraining(baseData, { goal: 'season_xi' });
assert.ok(planSeason.startable.primaryTitle.includes('Starter'));
assert.ok(planSeason.startable.primary.every(x => x.role.isStarter));
assert.ok(planSeason.startable.secondary.every(x => !x.role.isStarter));

const planYouth = T.recommendSkillTraining(baseData, { goal: 'youth_invest' });
assert.ok(planYouth.startable.primaryTitle.includes('Prospek'));
assert.ok(planYouth.startable.primary.length > 0 && planYouth.startable.primary[0].potCap >= 90, 'Mode youth_invest menaruh wonderkid/prospek di daftar utama');

// Cek konsistensi cache/determinisme
assert.strictEqual(sig, T.buildSkillContextSignature(baseData));

console.log('PASS: Skill recommendation legality pools, custom/wildcard, non-stack, GK s1/s2, playstyle saturation, stale MC, illegal XI, deadline gating & goal views');
