'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

global.window = global;
for (const f of ['config', 'utils', 'conditions', 'tactics', 'tactics_matchup', 'tactics_training', 'economy', 'roster', 'scout', 'club_audits','club']) {
  require(path.join(__dirname, '..', 'js', 'engine', f + '.js'));
}

const R = global.LFEngine.roster;
const C = global.LFEngine.club;
const VALID_LABELS = new Set(['Pertahankan', 'Perpanjang', 'Jual', 'Pantau']);

// 1. Starter usia 30-32 TANPA pengganti internal -> Pertahankan + alternatif cari pengganti
const starterNoSub = {
  id: 'st31', name: 'Veteran Inti', pos: 'MC', force: 92, potCap: 92, age: 31,
  contractDays: 400, isDeclining: true, squadRank: 4, endingSaleMul: 1,
};
const dec1 = R.buildSquadDecision(starterNoSub, {
  starterIds: new Set(['st31']),
  roster: [starterNoSub],
  bTeamRoster: [],
  youth: [],
  budget: 50e6,
  monthlyNet: 2e6,
  gkCount: 2,
});
assert.strictEqual(dec1.label, 'Pertahankan', 'Starter usia 31 tidak boleh dipukul rata Jual');
assert(dec1.alternative && /pengganti/i.test(dec1.alternative), 'Harus mencantumkan alternatif mencari pengganti');

// 2. Starter usia 30-32 DENGAN pelapis internal Tim B -> tetap Pertahankan & sebut nama pelapis di alternatif
const dec2 = R.buildSquadDecision(starterNoSub, {
  starterIds: new Set(['st31']),
  roster: [starterNoSub],
  bTeamRoster: [{ id: 'bt1', name: 'Muda Pelapis', pos: 'MC', force: 86, potCap: 93 }],
  youth: [],
  budget: 50e6,
  monthlyNet: 2e6,
  gkCount: 2,
});
assert.strictEqual(dec2.label, 'Pertahankan');
assert(dec2.factors.hasReplacement && dec2.factors.replacement.name === 'Muda Pelapis');
assert(dec2.alternative && dec2.alternative.includes('Muda Pelapis'));

// 3. Non-starter usia 30-32 DENGAN pelapis internal -> Jual (+ alternatif Ending Sale bila <=365h)
const subWithBackup = {
  id: 'sub31', name: 'Cadangan Senior', pos: 'ZD', force: 86, potCap: 86, age: 31,
  contractDays: 200, endingSaleMul: 0.75, squadRank: 15,
};
const dec3 = R.buildSquadDecision(subWithBackup, {
  starterIds: new Set(['st31']),
  roster: [subWithBackup, { id: 'zd_bk', name: 'Pelapis Muda', pos: 'ZD', force: 84, potCap: 92 }],
  bTeamRoster: [],
  youth: [],
  budget: 50e6,
  monthlyNet: 2e6,
  gkCount: 2,
});
assert.strictEqual(dec3.label, 'Jual');
assert(dec3.alternative && /365h|Ending Sale/i.test(dec3.alternative));

// 4. Non-starter usia 30-32 TANPA pelapis & kas sehat -> Pantau (tidak otomatis Jual)
const subNoBackup = {
  id: 'sub31_nb', name: 'Cadangan Tanpa Pelapis', pos: 'LE', force: 85, potCap: 85, age: 30,
  contractDays: 450, endingSaleMul: 1, squadRank: 14,
};
const dec4 = R.buildSquadDecision(subNoBackup, {
  starterIds: new Set(['st31']),
  roster: [subNoBackup],
  bTeamRoster: [],
  youth: [],
  budget: 50e6,
  monthlyNet: 1e6,
  gkCount: 2,
});
assert.strictEqual(dec4.label, 'Pantau');
assert(dec4.alternative && /jual/i.test(dec4.alternative));

// 5. Golden Window starter usia >= 30 -> Perpanjang + alternatif konflik
const goldVet = {
  id: 'gv30', name: 'Starter Kontrak Tipis', pos: 'ATA', force: 91, potCap: 91, age: 30,
  contractDays: 35, squadRank: 2, endingSaleMul: 0.6,
};
const dec5 = R.buildSquadDecision(goldVet, {
  starterIds: new Set(['gv30']),
  roster: [goldVet, { id: 'ata_bk', name: 'Striker B', pos: 'ATA', force: 87, potCap: 94 }],
  bTeamRoster: [],
  youth: [],
  budget: 20e6,
  monthlyNet: 1e6,
  gkCount: 2,
});
assert.strictEqual(dec5.label, 'Perpanjang');
assert(dec5.alternative && dec5.alternative.includes('Striker B'));

// 6. Injured + forSale -> Pertahankan (tarik dari jual)
const injListed = {
  id: 'inj1', name: 'Cedera Dijual', pos: 'PD', force: 84, potCap: 88, age: 25,
  contractDays: 400, injured: true, forSale: true, squadRank: 16,
};
const dec6 = R.buildSquadDecision(injListed, {
  starterIds: new Set(),
  roster: [injListed],
  budget: 10e6,
  monthlyNet: 0,
  gkCount: 2,
});
assert.strictEqual(dec6.label, 'Pertahankan');

for (const d of [dec1, dec2, dec3, dec4, dec5, dec6]) {
  assert(VALID_LABELS.has(d.label), `Label tidak dikenal: ${d.label}`);
  assert(typeof d.reason === 'string' && d.reason.length > 0);
}

// 7. Save nyata: 100% pemain memiliki p.decision yang valid
const savePath = path.resolve(__dirname, '..', '..', 'ligafoot_slot1.ligafoot');
const dbPath = path.resolve(__dirname, '..', 'data', 'static_db.min.json.gz');
if (fs.existsSync(savePath) && fs.existsSync(dbPath)) {
  const save = JSON.parse(fs.readFileSync(savePath, 'utf8'));
  const db = JSON.parse(zlib.gunzipSync(fs.readFileSync(dbPath)));
  const res = C.analyzeSave(save, db, {});
  const roster = res && res.data && res.data.roster ? res.data.roster : [];
  assert(roster.length > 0, 'Roster save nyata tidak boleh kosong');
  for (const p of roster) {
    assert(p.decision && VALID_LABELS.has(p.decision.label), `Decision invalid pada ${p.name}`);
    assert(typeof p.decision.reason === 'string' && p.decision.reason.length > 0);
  }
}

console.log('PASS: test_tahap3_squad_decisions (4 clean labels + alternatives + age 30-32 context)');
