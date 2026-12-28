#!/usr/bin/env node
/**
 * LigaFoot Optimizer PWA — Automated Save-Sync & Regression Test Suite (`verify_e2e.js`)
 * Pemakaian:
 *   node scripts/verify_e2e.js [path/to/save.ligafoot] [--skip-ui]
 *
 * 3 Tahap Verifikasi:
 *   1. Syntax check (`node --check`) pada seluruh berkas JS engine, UI, SW & skrip tes.
 *   2. Engine E2E & Save-Sync Parity (termasuk simulasi multi-save berantai 3 snapshot).
 *   3. Playwright Desktop (1280x800) & Mobile (390x844, 0px overflow di 19 view) via `scripts/verify_ui.py`.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');
const { execFileSync, spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');

function resolveSavePath(cliArg) {
  const candidates = [
    cliArg,
    process.env.LIGAFOOT_SAVE,
    path.resolve(REPO_ROOT, '..', 'ligafoot_slot1.ligafoot'),
    path.resolve(REPO_ROOT, 'ligafoot_slot1.ligafoot'),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return path.resolve(p);
  }
  throw new Error(
    `File save .ligafoot tidak ditemukan. Berikan path sebagai argumen atau set LIGAFOOT_SAVE.\n` +
    `Kandidat diperiksa:\n  - ${candidates.join('\n  - ')}`
  );
}

function collectJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectJsFiles(full, out);
    else if (ent.isFile() && ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function addDaysIso(isoDate, deltaDays) {
  const s = String(isoDate || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  assert(m, `Tanggal save tidak valid untuk simulasi multi-save: ${isoDate}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + deltaDays * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function runStage1Syntax() {
  console.log('\n[Stage 1/3] Syntax Check (`node --check`)...');
  const files = [
    ...collectJsFiles(path.join(REPO_ROOT, 'js')),
    ...collectJsFiles(path.join(REPO_ROOT, 'scripts')),
    path.join(REPO_ROOT, 'sw.js'),
  ].filter(f => fs.existsSync(f));

  for (const f of files) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
  console.log(`  PASS: ${files.length} file JavaScript lolos node --check.`);
  for (const test of ['test_player_scoring.cjs','test_xi_assignment.cjs','test_tactical_search.cjs','test_match_alignment.cjs','test_economy_ota.cjs','test_ticket_members.cjs','test_ota_season_cap.cjs','test_force97_boundary.cjs','test_ota_cache.cjs','test_save_stream_strip.cjs','test_fast_league.cjs','test_worker_responsiveness.cjs','test_drive_responsiveness.cjs','test_player_worker.cjs','test_cache_context.cjs','test_ota_precontract.cjs','test_ota_skill_adapt.cjs','test_skill_recommendations.cjs','test_tahap3_squad_decisions.cjs','test_tahap4_market_budget_tickets.cjs','test_ota_400.cjs']) {
    execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts', test)], { stdio: 'inherit' });
  }

}

function checkVersionParity() {
  const idx = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const club = fs.readFileSync(path.join(REPO_ROOT, 'js', 'engine', 'club.js'), 'utf8');
  const tab8 = fs.readFileSync(path.join(REPO_ROOT, 'js', 'ui', 'tab8_tools.js'), 'utf8');
  const sw = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
  const storage = fs.readFileSync(path.join(REPO_ROOT, 'js', 'storage.js'), 'utf8');

  const mClub = /version:\s*'((v\d+\.\d+\.\d+)[^']*)'/.exec(club);
  assert(mClub, 'Version metadata tidak ditemukan di js/engine/club.js');
  const ver = mClub[2];
  const swVer = ver.replace(/\./g, '-');

  assert(idx.includes(ver), `index.html harus memuat versi ${ver}`);
  assert(tab8.includes(ver), `js/ui/tab8_tools.js harus memuat versi ${ver}`);
  assert(sw.includes(`ligafoot-opt-pwa-${swVer}`), `sw.js CACHE_NAME harus sinkron dengan ${ver}`);
  const mOta = /OTA_ID:\s*'([a-zA-Z0-9-]+)'/.exec(storage);
  const mDbVer = /STATIC_DB:\s*'static_db_v(\d+)'/.exec(storage);
  assert(mOta && mDbVer, 'storage.js harus memiliki OTA_ID dan STATIC_DB');
  const expectedSwTag = `-ota-${mOta[1].slice(0, 8)}-db${mDbVer[1]}`;
  assert(sw.includes(expectedSwTag), `sw.js CACHE_NAME harus menyertakan ${expectedSwTag}`);
  return ver;
}

function runStage2Engine(savePath) {
  console.log(`\n[Stage 2/3] Engine E2E & Save-Sync Parity (${path.basename(savePath)})...`);
  const expectedVer = checkVersionParity();
  console.log(`  Version parity OK: ${expectedVer}`);

  const parityPy = path.join(REPO_ROOT, 'scripts', 'check_bytecode_parity.py');
  if (!fs.existsSync(parityPy)) throw new Error(`Bytecode parity script tidak ditemukan: ${parityPy}`);
  const pyRunners = process.platform === 'win32' ? [['python', []], ['py', ['-3']]] : [['python3', []], ['python', []]];
  let parityRan = false;
  for (const [cmd, prefix] of pyRunners) {
    const pr = spawnSync(cmd, [...prefix, parityPy, '--strict'], { cwd: REPO_ROOT, stdio: 'inherit' });
    if (pr.error && pr.error.code === 'ENOENT') continue;
    if (pr.error) throw pr.error;
    if (pr.status !== 0) {
      throw new Error(`Bytecode parity check gagal (exit code ${pr.status})`);
    }
    parityRan = true;
    break;
  }
  if (!parityRan) throw new Error('Python tidak ditemukan; bytecode parity check wajib dijalankan.');

  global.window = global;
  for (const f of ['config', 'utils', 'conditions', 'tactics', 'economy', 'roster', 'scout', 'club', 'quant']) {
    require(path.join(REPO_ROOT, 'js', 'engine', f + '.js'));
  }

  const dbPath = path.join(REPO_ROOT, 'data', 'static_db.min.json.gz');
  assert(fs.existsSync(dbPath), `Static DB tidak ditemukan: ${dbPath}`);
  const db = JSON.parse(zlib.gunzipSync(fs.readFileSync(dbPath)));

  // Regresi v8.10.1: detectSquadHoles tidak boleh crash ReferenceError saat skuad kurang starter natural
  const sparseHoles = global.LFEngine.tactics.detectSquadHoles([{ pos: 'G', force: 45, foot: 'D', injured: false }], '4-3-3');
  assert(sparseHoles && Array.isArray(sparseHoles.holes) && sparseHoles.holes.some(h => h.kind === 'NO_STARTER' && h.desc.includes('4-3-3')),
    'detectSquadHoles gagal membentuk deskripsi NO_STARTER dengan spec.key');
  // Unit regression OTA 2.1.0: releaseClauseOf regional (BR 1.5x, EU 3.0x, Other 2.0x) & realScale declineStartAge
  assert.strictEqual(global.LFEngine.utils.releaseClauseOf(1000000, 'BR', 0).amount, 1500000, 'Release clause BR harus 1.5x');
  assert.strictEqual(global.LFEngine.utils.releaseClauseOf(1000000, 'ES', 0).amount, 3000000, 'Release clause EU harus 3.0x');
  assert.strictEqual(global.LFEngine.utils.releaseClauseOf(1000000, 'ID', 0).amount, 2000000, 'Release clause Other harus 2.0x');
  assert.strictEqual(global.LFEngine.utils.releaseClauseOf(1000000, 'BR', 2400000).amount, 2400000, 'Release clause harus respect paidIn floor');
  assert.strictEqual(global.LFEngine.utils.getDeclineAge('G', true), 35, 'RealScale GK decline harus 35');
  assert.strictEqual(global.LFEngine.utils.getDeclineAge('ATA', true), 33, 'RealScale outfield decline harus 33');
  assert.strictEqual(global.LFEngine.utils.getDeclineAge('ATA', false), 31, 'Classic ATA decline harus 31');
  const save = JSON.parse(fs.readFileSync(savePath, 'utf8'));
  const uTeam = save.compactTeams && save.compactTeams[save.userTeamId];
  assert(uTeam, 'userTeamId tidak ditemukan di save.compactTeams');

  const res1 = global.LFEngine.club.analyzeSave(save, db, {});
  const D = res1.data;
  const uid = D.meta.userId;
  assert.deepStrictEqual(D.stadium.ticketSections,
    global.LFEngine.economy.ticketSectionsDuringWork(uTeam, D.stadium.sections),
    'kapasitas saat pembangunan harus diteruskan ke simulasi tiket');
  assert.strictEqual(D.stadium.membersAttending, global.LFEngine.economy.ticketMembersAttending(D.member.cur_paying),
    'jumlah anggota yang hadir harus diteruskan ke simulasi tiket');
  if (D.stadium.membersAttending > 0) {
    const withoutMembers = global.LFEngine.economy.simulateStadiumV9(
      D.stadium.ticketSections, D.stadium.curMul, D.meta.fanConf, D.meta.division,
      false, false, 0, { homeRepLvl: D.meta.repLevel, country: D.meta.country, kind: 'league', members: 0 });
    assert(D.stadium.curSim.totalAtt >= withoutMembers.totalAtt,
      'anggota tidak boleh menurunkan total keterisian stadion');
  }

  // OTA computeTable receives the current stage's meta.tb, not the cup's
  // knockout tiebreak setting. Exercise the complete save-to-worker input.
  const leagueComp = save.world?.comps?.[String(save.league || uTeam.league || '')];
  const leagueStage = leagueComp?.stages?.[Number(leagueComp.stageIdx || 0)] || leagueComp?.stages?.[0];
  if (D.quantInputs?.league && leagueStage) {
    if (['uefa','lc','pl','efl','nl','fr','sc','pt','it','tr','br'].includes(leagueStage.meta?.tb))
      assert.strictEqual(D.quantInputs.league.tieBreakMode, leagueStage.meta.tb, 'save competition tiebreak must reach league simulator');
    const matchList = [...(leagueStage.matches || []), ...(leagueStage.rounds || []).flatMap(r => Array.isArray(r) ? r : (r.matches || []))];
    const playedResult = matchList.find(m => m.played && Number.isFinite(m.result?.homeGoals) && Number.isFinite(m.result?.awayGoals));
    if (playedResult) {
      const teamId = playedResult.home;
      const ownMatches = matchList.filter(m => m.played && Number.isFinite(m.result?.homeGoals ?? m.hg ?? m.homeGoals ?? m.scoreH) && Number.isFinite(m.result?.awayGoals ?? m.ag ?? m.awayGoals ?? m.scoreA) && (m.home === teamId || m.away === teamId));
      const expectedGF = ownMatches.reduce((n,m)=>n+(m.home === teamId ? (m.result?.homeGoals ?? m.hg ?? m.homeGoals ?? m.scoreH) : (m.result?.awayGoals ?? m.ag ?? m.awayGoals ?? m.scoreA)),0);
      assert.strictEqual(D.quantInputs.league.teams.find(t=>t.id===teamId).gf,expectedGF,'played scores in result must reach the projected standings');
    }
    const previousMeta = leagueStage.meta;
    const previousResult = playedResult?.result;
    leagueStage.meta = { ...(previousMeta || {}), tb: 'lc' };
    if (playedResult && playedResult.hg == null && playedResult.homeGoals == null && playedResult.scoreH == null) playedResult.result = null;
    try {
      const changed = global.LFEngine.club.analyzeSave(save, db, {}).data;
      assert.strictEqual(changed.quantInputs.league.tieBreakMode, 'lc');
      if (playedResult && playedResult.result === null) assert.strictEqual(changed.quantInputs.league.missingResultsCount, D.quantInputs.league.missingResultsCount + 1);
    } finally { leagueStage.meta = previousMeta; if (playedResult) playedResult.result = previousResult; }
  }

  // 1. Metadata & Core Sync (save 4.6k+ klub / 117k+ pemain; batas 7.0s mencegah flake beban CPU Windows)
  assert(D.meta.parseSec < 7.0, `Parse terlalu lambat: ${D.meta.parseSec}s (>= 7.0s)`);
  assert(D.meta.version.includes(expectedVer), `meta.version (${D.meta.version}) tidak cocok dengan ${expectedVer}`);
  const rawDate = String(save.currentDate || (save.world && save.world.date) || '').slice(0, 10);
  if (rawDate) assert.strictEqual(D.meta.currentDate, rawDate, 'currentDate mismatch');
  assert.strictEqual(D.meta.budget, Math.round(Number(uTeam.budget || 0)), 'budget mismatch');
  assert.strictEqual(D.meta.ctLevel, Math.max(1, Math.round(Number(uTeam.ctLevel || 1))), 'ctLevel mismatch');
  assert(D.roster.length > 0, 'roster kosong');

  // Regresi v8.10.4: False Nine hanya boleh dipasang pada ST/SS/CAM (MA/ATA/SA), tidak boleh winger (LW/RW/PE/PD)
  for (const fx of (D.upcoming || [])) {
    const f9t = fx.matchup && fx.matchup.falseNineTarget;
    if (f9t) {
      assert(!['LW', 'RW', 'PE', 'PD'].includes(String(f9t.pos || '').toUpperCase()),
        `False Nine tidak boleh merekomendasikan winger ${f9t.name} (${f9t.pos})`);
    }
  }
  const f9TestRoster = [
    { id: 'gk', name: 'GK', pos: 'G', force: 50, foot: 'D', energy: 100 },
    { id: 'd1', name: 'D1', pos: 'LD', force: 50, foot: 'D', energy: 100 },
    { id: 'd2', name: 'D2', pos: 'ZD', force: 50, foot: 'D', energy: 100 },
    { id: 'd3', name: 'D3', pos: 'ZE', force: 50, foot: 'E', energy: 100 },
    { id: 'd4', name: 'D4', pos: 'LE', force: 50, foot: 'E', energy: 100 },
    { id: 'm1', name: 'M1', pos: 'VOL', force: 50, foot: 'D', energy: 100 },
    { id: 'm2', name: 'M2', pos: 'MC', force: 50, foot: 'D', energy: 100 },
    { id: 'm3', name: 'M3', pos: 'MA', force: 50, foot: 'D', energy: 100 },
    { id: 'm4', name: 'M4', pos: 'MA', force: 50, foot: 'D', energy: 100 },
    { id: 'a1', name: 'StrikerPM', pos: 'ATA', force: 55, foot: 'D', s1: 'PAS', s2: 'FIN', energy: 100 },
    { id: 'a2', name: 'WingerPM', pos: 'PE', force: 55, foot: 'E', s1: 'PAS', s2: 'VEL', energy: 100 },
  ];
  const f9Xi = global.LFEngine.tactics.solveBestXi(f9TestRoster, '4-4-2', 9, '');
  assert.strictEqual(f9Xi.falseNine, true, 'solveBestXi harus menandai falseNine=true dengan >=2 penyerang & 1 ST PAS/ARM');
  assert.deepStrictEqual(f9Xi.falseNinePlayers, ['StrikerPM'], 'falseNinePlayers hanya boleh memuat ST/SS/CAM, bukan winger PE');

  // Regresi v8.10.3 + v8.10.11: buyerAcceptsPlayer (#24933) + findInterestedTeams (#25496) + lastInPosition (#25401)
  const topUnlocked = D.roster.find(p => !p.freeSigned && !p.loanedFrom && !p.lastInPositionLock && !(p.pos === 'G' && D.roster.filter(x => x.pos === 'G').length <= 1));
  if (topUnlocked) {
    assert(topUnlocked.estBuyersCount > 0, `Pemain utama ${topUnlocked.name} seharusnya memiliki peminat AI (estBuyersCount=${topUnlocked.estBuyersCount})`);
    assert.strictEqual(typeof topUnlocked.estAffordBuyersCount, 'number', 'estAffordBuyersCount harus ada pada roster');
    const expEffMv = topUnlocked.injured ? Math.round((topUnlocked.marketValue || 0) * (topUnlocked.injurySaleMul || 1)) : Math.round(topUnlocked.marketValue || 0);
    assert.strictEqual(topUnlocked.maxAskPrice, Math.round(expEffMv * 1.10), `maxAskPrice ${topUnlocked.name} harus 1.10x MV efektif`);
    assert(typeof topUnlocked.offerSlotsRange === 'string' && topUnlocked.offerSlotsRange.includes('–'), 'offerSlotsRange hilang');
  }
  // Regresi v8.10.11: SGEM flag di Pasar Global & superGemCount di Tim B
  assert(D.scoutPool.some(r => String(r[18] || '').split(',').includes('SGEM')), 'Pasar Global (scoutPool) harus menandai flag SGEM pada Super Gem U-22');
  assert.strictEqual(typeof D.bTeamInfo.superGemCount, 'number', 'D.bTeamInfo.superGemCount harus bertipe number');
  assert.strictEqual(typeof D.meta.maxAiBudgetOpen, 'number', 'D.meta.maxAiBudgetOpen harus bertipe number');
  // Regresi v8.11.0: forSalePrice, contSlack & index.html #webapp-dashboard-shell nesting
  assert(D.roster.every(p => typeof p.forSalePrice === 'number'), 'Semua roster harus mengekstrak angka forSalePrice');
  const idxHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const shellOpenIdx = idxHtml.indexOf('id="webapp-dashboard-shell"');
  const navBnavIdx = idxHtml.indexOf('class="mobile-bnav"');
  const gdModalIdx = idxHtml.indexOf('id="gdrive-folder-modal"');
  assert(shellOpenIdx > 0 && navBnavIdx > shellOpenIdx && gdModalIdx > navBnavIdx, 'index.html: mobile-bnav harus berada DI DALAM #webapp-dashboard-shell sebelum penutup');

  // Regresi v8.10.6 (Batch 2 Match Engine, Tactics & Formations Parity - OTA 2.1.0)
{
  const C = global.LFEngine.config;
  const T = global.LFEngine.tactics;

  assert.strictEqual(Object.keys(C.FORMATIONS).length, 31, 'OTA 4.0.0 memiliki 31 formasi resmi');
  assert.ok(C.FORMATIONS['4-3-1-2'], 'Formasi 4-3-1-2 harus terdaftar');
  assert.ok(C.FORMATIONS['3-6-1'], 'Formasi 3-6-1 harus terdaftar');
  assert.ok(C.FORMATIONS['5-2-3'], 'Formasi 5-2-3 harus terdaftar');
  assert.deepStrictEqual(C.FORMATION_MODS['4-3-1-2'], { atkMod: 2, defMod: -1 }, '4-3-1-2 mods harus +2/-1');
  assert.deepStrictEqual(C.FORMATION_MODS['3-6-1'], { atkMod: 0, defMod: 0 }, '3-6-1 mods harus 0/0');
  assert.deepStrictEqual(C.FORMATION_MODS['5-2-3'], { atkMod: 1, defMod: 1 }, '5-2-3 mods harus +1/+1');
  assert.ok(C.FORMATIONS['3-4-1-2'], 'Formasi 3-4-1-2 harus terdaftar');
  assert.ok(C.FORMATIONS['4-2-4'], 'Formasi 4-2-4 harus terdaftar');
  assert.ok(C.FORMATIONS['4-3-3 Tiki'], 'Formasi 4-3-3 Tiki harus terdaftar');
  assert.ok(C.FORMATIONS['4-3-3 Total'], 'Formasi 4-3-3 Total harus terdaftar');
  assert.ok(C.FORMATIONS['4-2-1-3 Gegen'], 'Formasi 4-2-1-3 Gegen harus terdaftar');
  assert.ok(C.FORMATIONS['3-2-2-3 WM'], 'Formasi 3-2-2-3 WM harus terdaftar');
  assert.ok(C.FORMATIONS['5-3-2 Catenaccio'], 'Formasi 5-3-2 Catenaccio harus terdaftar');
  assert.ok(C.FORMATIONS['3-5-2 Conte'], 'Formasi 3-5-2 Conte harus terdaftar');
  assert.ok(C.FORMATIONS['4-2-4 Joga'], 'Formasi 4-2-4 Joga harus terdaftar');
  assert.ok(C.FORMATIONS['4-3-3 Tridente'], 'Formasi 4-3-3 Tridente harus terdaftar');
  for (const fk of Object.keys(C.FORMATIONS)) {
    assert.strictEqual(C.FORMATIONS[fk].length, 11, `Formasi ${fk} harus punya 11 slot`);
    assert.strictEqual(C.FORMATION_RULE_SLOTS[fk].length, 11, `Rule slots ${fk} harus 11`);
    assert.ok(C.FORMATION_MODS[fk], `FORMATION_MODS ${fk} harus ada`);
    assert.ok(C.FORMATION_SHAPE[fk], `FORMATION_SHAPE ${fk} harus ada`);
  }
  assert.deepStrictEqual(C.FORMATION_MODS['3-4-1-2'], { atkMod: 2, defMod: -1 }, '3-4-1-2 mods harus +2/-1');
  assert.strictEqual(T.slotCompatFactor('LD', 'ZD', 2), 0.70, 'FB di slot CB (rule 2) harus OOP 0.70');
  assert.strictEqual(T.slotCompatFactor('ZD', 'ZD', 2), 1.00, 'CB di slot CB (rule 2) harus 1.00');
  assert.strictEqual(T.slotCompatFactor('LD', 'LE', 5), 1.00, 'RB di slot LB (rule 5) tidak OOP (hanya wrongFoot)');
  assert.strictEqual(T.evalSkillStackingForSector('G', 'REF', 'COL').stackPct, 0, 'GK REF/COL memberi 0% sector power');
  assert.strictEqual(T.evalSkillStackingForSector('D', 'DES', '').stackPct, 5, 'DEF TCK memberi +5% sector');

  const pTop = { id: 'pt', pos: 'MC', force: 20, s1: '', s2: '', top: true, star: true };
  const pStar = { id: 'ps', pos: 'MC', force: 20, s1: '', s2: '', top: false, star: true };
  const evTopH = T.evalPlayerForSlot(pTop, 'MC', false, 4, 7, true);
  const evStarH = T.evalPlayerForSlot(pStar, 'MC', false, 4, 7, true);
  const evStarAI = T.evalPlayerForSlot(pStar, 'MC', false, 4, 7, false);
  assert.ok(Math.abs(evTopH.score - evStarH.score) < 1e-9, 'p.top harus capped 1.05 sama seperti isPlayerStar');
  assert.strictEqual(evStarH.engineScore, Math.round(evStarAI.engineScore * 1.05), 'humanBoost 1.05 dibulatkan setelah bonus star');

  const bXi = ['G', 'LD', 'ZD', 'ZE', 'LE', 'VOL', 'MC', 'MD', 'PD', 'ATA', 'PE'].map((pos, idx) => ({
    slot: pos,
    sectorCode: idx === 0 ? 'G' : (idx <= 4 ? 'D' : (idx <= 7 ? 'M' : 'A')),
    score: 20,
    player: {
      id: 'p' + idx, name: 'P' + idx, pos, force: 20, age: 25,
      s1: idx === 0 ? 'REF' : (pos === 'MD' ? 'CRU' : (pos === 'PD' ? 'CRU' : '')),
      s2: idx === 0 ? 'SAI' : '',
    },
  }));
  const powLight = T.computeEngineSectorPower({ xi: bXi, formation: '4-3-3', chemistry: 100 }, '4-3-3', { marking: 'Light', cardMul: 1.0 });
  const powVh = T.computeEngineSectorPower({ xi: bXi, formation: '4-3-3', chemistry: 100 }, '4-3-3', { marking: 'Very Heavy', cardMul: 1.0 });
  assert.strictEqual(powVh.staminaDrainLabel, 'Normal', 'Marking Very Heavy tetap stamina Normal');
  assert.strictEqual(powVh.redMarkMul, 1.35, 'Very Heavy redMarkMul=1.35');
  assert.ok(powVh.DEF <= powLight.DEF, 'Marking Very Heavy tidak memberi +8% DEF');
  assert.strictEqual(powLight.gkSaveMul, 1.05, 'GK s1 REF(+4%)+s2 SAI(+1%) -> gkSaveMul 1.05');
  assert.strictEqual(powLight.wingCrossers, 1, 'Wings hanya hitung LD/LE/PD/PE (MD CRU tidak dihitung)');

  const bXiOldCap = bXi.map((it, idx) => idx === 2 ? { ...it, player: { ...it.player, age: 31 } } : it);
  const powYoung = T.computeEngineSectorPower({ xi: bXi, formation: '4-3-3', chemistry: 100 }, '4-3-3', { marking: 'Light' });
  const powOld = T.computeEngineSectorPower({ xi: bXiOldCap, formation: '4-3-3', chemistry: 100 }, '4-3-3', { marking: 'Light' });
  assert.strictEqual(powYoung.MID, powOld.MID, 'Kapten tidak memberi +3% MID pasif sebelum Babak 2 Kalah');
  const powOldCb = T.computeEngineSectorPower({ xi: bXiOldCap, formation: '4-3-3', chemistry: 100 }, '4-3-3', { marking: 'Light', secondHalf: true, losing: true });
  assert.ok(powOldCb.MID > powOld.MID, 'Kapten >=28th aktif +6% MID di Babak 2 saat kalah');

  const powAlt = T.computeEngineSectorPower({ xi: bXi, formation: '4-3-3', chemistry: 100 }, '4-3-3', { isHome: false, neutral: false, altHit: 1, style: 'Balanced' });
  assert.ok(powAlt.DEF < 16 * 0.92, 'altMul diterapkan SETELAH clamp ±8% (tidak terpotong di 0.92)');

  const sp = T.auditSetPieces([
    { id: 'c1', name: 'Old', pos: 'MC', force: 16, age: 31, s1: '', s2: 'FIN' },
    { id: 'c2', name: 'Fin1', pos: 'ATA', force: 18, age: 23, s1: 'FIN', s2: '' },
    { id: 'c3', name: 'NoFin', pos: 'ZD', force: 25, age: 25, s1: '', s2: '' },
  ]);
  assert.strictEqual(sp.takers.captain[0].id, 'c1', 'Captain urut usia murni (#22450)');
  assert.strictEqual(sp.autoPick.freeKick.id, sp.autoPick.penalty.id, 'Auto FK fallback sama dengan Auto PK');
  const aiHigh = T.predictAiTacticsDetail(30, 20, false, []);
  assert.strictEqual(aiHigh.aiStyle, 'Offensive', 'OTA 3.0.0 diff>=6 top weighted style tanpa skill cocok -> Offensive (30 vs Balanced 22)');
  const aiProbSum = (aiHigh.aiStyleProbs || []).reduce((s, x) => s + x.probPct, 0);
  assert.ok(aiProbSum >= 99.0 && aiProbSum <= 101.0, 'aiStyleProbs harus berjumlah ~100%');

  // Regresi OTA 3.0.0 (9 formasi / 4-2-4 effectiveSectors, 6 styleFx, Adaptasi ap/apv, Kaki 'A', Stadium Ads)
  {
    const xi424 = ['G', 'LD', 'ZD', 'ZE', 'LE', 'VOL', 'VOL', 'PD', 'PE', 'ATA', 'ATA'].map((pos, idx) => ({
      slot: pos,
      ruleId: C.FORMATION_RULE_SLOTS['4-2-4'][idx],
      sectorCode: idx === 0 ? 'G' : (idx <= 4 ? 'D' : (idx <= 6 ? 'M' : 'A')),
      score: idx === 10 ? 40 : 20,
      player: { id: 'f' + idx, name: 'F' + idx, pos, force: idx === 10 ? 40 : 20, age: 25, s1: '', s2: '' },
    }));
    const pow424 = T.computeEngineSectorPower({ xi: xi424, formation: '4-2-4', chemistry: 100 }, '4-2-4', { style: 'Balanced' });
    assert.ok(pow424.MID > 1.0, '4-2-4 minMid=2 tidak jatuh ke 0.01');
    assert.ok(pow424.atkCapped4 && Math.abs(pow424.ATK - 20.0) < 0.5, '4-2-4 memotong ATK slice(0,3) sehingga slot #11 (score 40) terpotong -> 60/3=20');

    const xiFitHigh = Array.from({ length: 11 }, (_, idx) => ({
      pos: idx === 0 ? 'G' : 'MC',
      s1: idx === 0 ? 'REF' : (idx <= 6 ? 'RES' : ''),
      s2: idx === 0 ? '' : (idx <= 6 ? 'VEL' : ''),
    }));
    const sfxHp = T.styleFx('High Press', xiFitHigh);
    assert.strictEqual(sfxHp.fit, 1.2, '6/10 pemain cocok >= 0.50 -> styleFit penuh 1.2');
    assert.ok(sfxHp.energy < 1.12 && sfxHp.energy > 1.0, 'RES memotong beban stamina highPress (+0.12)');
    assert.strictEqual(sfxHp.card, 1.1, 'highPress menaikkan card multiplier +10% (1.10)');

    assert.strictEqual(T.adaptSlots(4), 1, 'CT < 5 memberi 1 slot adaptasi');
    assert.strictEqual(T.adaptSlots(5), 2, 'CT >= 5 memberi 2 slot adaptasi');
    assert.strictEqual(T.slotCompatFactor('LD', 'LE', 5, null), 1.00, 'LD di LE tetap 1.00 compat (hanya wrongFoot)');
    assert.strictEqual(T.slotCompatFactor('LD', 'ZD', 2, { pos: 'LD', ap: 'ZD', apv: 100 }), 1.00, 'Adaptasi 100% memberi 1.00 compat di posisi target');
    assert.strictEqual(T.slotCompatFactor('LD', 'ZD', 2, { pos: 'LD', ap: 'ZD', apv: 40 }), 0.85, 'Adaptasi >=34% memberi partial mul 0.85 OOP');
    assert.strictEqual(T.slotCompatFactor('LD', 'ZD', 2, { pos: 'LD', ap: 'ZD', apv: 20 }), 0.70, 'Adaptasi <34% masih OOP penuh 0.70');
    assert.ok(T.adaptWeeklyGain({ pos: 'LD', age: 20, s1: 'VEL', s2: 'CRU' }, 'LE', 5) > 0, 'adaptWeeklyGain harus positif untuk pasangan valid');

    const evBothR = T.evalPlayerForSlot({ id: 'ba', pos: 'LD', foot: 'A', force: 25, s1: '', s2: '' }, 'LD', false, 3, 1, true);
    const evBothL = T.evalPlayerForSlot({ id: 'ba', pos: 'LD', foot: 'A', force: 25, s1: '', s2: '' }, 'LE', false, 3, 5, true);
    assert.strictEqual(evBothR.wrongFoot, false, 'Kaki A di LD tidak wrongFoot');
    assert.strictEqual(evBothL.wrongFoot, false, 'Kaki A di LE tidak wrongFoot');

    const E = global.LFEngine.economy;
    const adsRes = E.adsYearly({ reputation: 70, stadiumSections: { geral: 6000, arquibancada: 13000, cadeiras: 900, camarotes: 100 }, lastGate: { s: [18000], c: [20000] } }, 1, 'BR');
    assert.ok(adsRes.yearly > 0 && adsRes.parcel >= 100, 'adsYearly & adsParcel harus menghasilkan pendapatan positif');
    assert.strictEqual(adsRes.parcel, E.adsParcel({ reputation: 70, stadiumSections: { geral: 6000, arquibancada: 13000, cadeiras: 900, camarotes: 100 }, lastGate: { s: [18000], c: [20000] } }, 1, 'BR'));

    // Regresi v8.15.0: Formation Fit Tiers (#23991/#62454) + Universal & War Room Monte Carlo
    assert.strictEqual(T.classifyFormationFit(98.5, 100).fitTier, 'great', 'ratio >= 0.985 harus Great Fit');
    assert.strictEqual(T.classifyFormationFit(96.0, 100).fitTier, 'good', 'ratio >= 0.960 harus Good Fit');
    assert.strictEqual(T.classifyFormationFit(95.9, 100).fitTier, 'low', 'ratio < 0.960 harus Low Fit');

    // Regresi v8.17.0: Coaching Staff / Comissão Técnica OTA 3.0.1 (#25393/#25396) + ID squadMax
    const fxVac = E.computeStaffEffects({});
    assert.strictEqual(fxVac.injuryMul, 1.1, 'Vacant medico harus 1.10 (+10% lama cedera)');
    assert.strictEqual(fxVac.energyMul, 0.9375, 'Vacant fisico harus 0.9375 (-6.25% energi)');
    assert.strictEqual(fxVac.gkGrowth, -0.0125, 'Vacant goleiros harus -0.0125 (-1.25%/mgg)');
    assert.strictEqual(fxVac.scoutSampleMul, 0.6875, 'Vacant olheiro harus 0.6875 (-31.25% sampel)');
    assert.strictEqual(fxVac.sponsorMul, 0.95, 'Vacant marketing harus 0.95 (-5% sponsor)');
    const fx3 = E.computeStaffEffects({
      fisico: { stars: 3 }, medico: { stars: 3 }, goleiros: { stars: 3 }, olheiro: { stars: 3 }, marketing: { stars: 3 },
    });
    assert.deepStrictEqual(fx3, { injuryMul: 1, energyMul: 1, gkGrowth: 0, scoutSampleMul: 1, sponsorMul: 1 }, 'All 3★ staff harus netral 1.00× / 0');
    const fx5 = E.computeStaffEffects({
      fisico: { stars: 5 }, medico: { stars: 5 }, goleiros: { stars: 5 }, olheiro: { stars: 5 }, marketing: { stars: 5 },
    });
    assert.deepStrictEqual(fx5, { injuryMul: 0.92, energyMul: 1.05, gkGrowth: 0.01, scoutSampleMul: 1.25, sponsorMul: 1.04 }, 'All 5★ staff harus memberi puncak bonus #25396');
    const medSal3 = E.calcStaffMemberSalary('medico', 3, 'test-id', 12000000);
    assert.ok(medSal3 % 100 === 0 && medSal3 >= 2700 && medSal3 <= 3300, `Gaji 3★ medico pada payrollRef 12M harus kelipatan 100 di [2700, 3300], dapat ${medSal3}`);
    const synAudit = E.computeStaffAudit({ staff: { fisico: { id: 's1', name: 'Test Coach', stars: 5, birthYear: 1970, retireAge: 65 } } }, {}, 60000000, 2000000, [], 2034);
    assert.strictEqual(synAudit.hasSaveStaff, true);
    assert.strictEqual(synAudit.vacantRoles.length, 4, 'Synthetic staff 1 isi harus mendeteksi 4 pos kosong');
    assert.ok(synAudit.totalMonthly > 0 && synAudit.effects.energyMul === 1.05 && synAudit.effects.injuryMul === 1.1);

    // Regresi v8.18.0: OTA 3.0.2 USER_STAR_PREMIUM (#22036), STAR_SCOUT (#22185), swapMain dual-pos (#20874)
    assert.deepStrictEqual(C.USER_STAR_PREMIUM, { mul: 1.25, top: 5 }, 'USER_STAR_PREMIUM OTA 3.0.2 harus { mul: 1.25, top: 5 }');
    assert.deepStrictEqual(C.STAR_SCOUT, { chance: 0.25, top: 3, minAge: 20, maxAge: 31, minRep: 4 }, 'STAR_SCOUT OTA 3.0.2 harus cocok env[297]');
    assert.strictEqual(T.slotCompatFactor('ZD', 'ZD', 2, { pos: 'ZD', ap: 'LD', apv: 100, mp: 'LD', swappedMain: true }), 1.00, 'swapMain posisi utama baru harus 1.00');
    assert.strictEqual(T.slotCompatFactor('ZD', 'LD', 2, { pos: 'ZD', ap: 'LD', apv: 100, mp: 'LD', swappedMain: true }), 1.00, 'swapMain bekas posisi utama (ap=LD, apv=100) harus tetap 1.00');
    assert.deepStrictEqual(C.PRECONTRACT_YOUNG_KEY, { maxAge: 23, top: 5, eliteTop: 8, eliteGap: 6 }, 'PRECONTRACT_YOUNG_KEY harus cocok OTA terbaru');
    assert.strictEqual(C.PRECONTRACT_MAX_OFFLINE, 5, 'PRECONTRACT_MAX_OFFLINE harus 5');
  }
}

  // Regresi v8.21.0 + OTA 3.1.0 Contracts, Ending Sale, Coach Bond, SAF Deal, Sponsor Renew
  const U2 = global.LFEngine.utils;
  assert.strictEqual(U2.renewalSalaryDelta(5, 3), 0.38, 'Kontrak <=10d 3th harus +38% (RENEWAL_LAST_RAISE)');
  assert.strictEqual(U2.renewalSalaryDelta(30, 3), -0.02, 'Kontrak 11-59d 3th harus -2% (Golden Window OTA 3.1.0)');
  assert.strictEqual(U2.renewalSalaryDelta(30, 2), -0.05, 'Kontrak 11-59d 2th harus -5% (Golden Window terhemat)');
  assert.strictEqual(U2.renewalSalaryDelta(90, 3), 0.18, 'Kontrak >=60d 3th harus +18% (RENEWAL_RAISE_MID)');
  assert.strictEqual(U2.endingSaleFactor(90), 0.45, 'Ending sale <=90d harus 0.45x');
  assert.strictEqual(U2.endingSaleFactor(180), 0.6, 'Ending sale <=180d harus 0.60x');
  assert.strictEqual(U2.endingSaleFactor(365), 0.8, 'Ending sale <=365d harus 0.80x');
  assert.strictEqual(U2.endingSaleFactor(400), 1.0, 'Ending sale >365d harus 1.00x');
  assert.strictEqual(U2.bondWageMul('i'), 0.85, 'COACH_BOND Idol harus 0.85x');
  assert.strictEqual(U2.bondWageMul('d'), 1.3, 'COACH_BOND Foe harus 1.30x');
  const rwbTest = U2.renewalWithBonus(100000, 30, 3, 3);
  assert.strictEqual(rwbTest.baseMin, 98000, 'renewalWithBonus baseMin 30d 3th harus 98000');
  assert.strictEqual(rwbTest.minimum, 68600, 'renewalWithBonus opt3 (-30%) harus 68600');
  assert.strictEqual(rwbTest.cut, 0.3, 'renewalWithBonus opt3 cut harus 0.3');

// Regresi v8.10.5 (Batch 1 Bytecode Parity): saleFeeRate vs 0% incoming/Arab, 1.25x counter, loanBuyPrice, stadium tier single-rate, shop clubHistory[0], kindScale=1.0, loanLimit repLvl=0, installment ceil/floor
  assert.strictEqual(global.LFEngine.roster.calcNetSaleProceeds(1000000, 365, false), 700000, 'Jual manual >180d harus kena 30% fee (#25088)');
  assert.strictEqual(global.LFEngine.roster.calcNetSaleProceeds(1000000, 365, true), 1000000, 'Incoming/Arab offer harus 0% fee (#25025)');
  assert.strictEqual(global.LFEngine.config.COUNTER_AVG_REALIZED, 1.25, 'COUNTER_AVG_REALIZED harus 1.25 (#25089)');
  assert.strictEqual(global.LFEngine.economy.calcExpansionCost('cadeiras', 5000, 1000, 1, false), 3600000, 'Cadeiras 5000+1000 div1 harus single tier 6000->1200*3*1000 (#20282)');
  assert.strictEqual(global.LFEngine.economy.calcExpansionCost('geral', 800, 500, 1, false), 240000, 'Geral 800+500 harus single tier 1300->160*3*500 (#20282)');
  const inst24 = global.LFEngine.economy.computeInstallmentPlan(1000001, 24);
  assert.strictEqual(inst24.dp, 250001, 'DP cicilan harus Math.ceil(p*0.25) (#21875)');
  assert.strictEqual(inst24.monthly, Math.floor(inst24.totalFinanced / 24), 'Cicilan bulanan harus Math.floor(owed/m) (#21875)');
  assert.strictEqual(global.LFEngine.economy.computeLoanLimit('ES', 1, 5), global.LFEngine.economy.computeLoanLimit('ES', 1, 0), 'LoanLimit harus pakai repLvl=0 (#20258)');
  const simCont1 = global.LFEngine.economy.simulateStadiumV9({ geral: 10000, arquibancada: 30000, cadeiras: 5000, camarotes: 500 }, 1.0, 80, 1, false, false, 0, { kind: 'continental1', homeRepLvl: 3, country: 'ID' });
  const simLigaSameBonus = global.LFEngine.economy.simulateStadiumV9({ geral: 10000, arquibancada: 30000, cadeiras: 5000, camarotes: 500 }, 1.0, 80, 1, false, false, 0, { kind: 'cup', homeRepLvl: 3, country: 'ID' });
  const simLigaBase = global.LFEngine.economy.simulateStadiumV9({ geral: 10000, arquibancada: 30000, cadeiras: 5000, camarotes: 500 }, 1.0, 80, 1, false, false, 0, { kind: 'league', homeRepLvl: 3, country: 'ID' });
  assert.strictEqual(simLigaSameBonus.totalAtt, simLigaBase.totalAtt, 'cup kindScale harus 1.0 sama dengan league (#20312)');
  assert(simCont1.totalAtt > simLigaBase.totalAtt, 'continental1 harus naik karena +0.30 fillBonus');
  assert.strictEqual(global.LFEngine.utils.loanBuyDecisionChance({ loanedFrom: 'x', loanBuyPrice: 900000, marketValue: 1000000, seasonGames: 10, avgRating: 7.2, forceTo: 45, forceFrom: 42 }, 800000), 0, 'Budget < buyFee harus 0 (#21089)');
  assert.strictEqual(global.LFEngine.utils.loanBuyDecisionChance({ loanedFrom: 'x', loanBuyPrice: 900000, marketValue: 1000000, seasonGames: 10, avgRating: 7.2, forceTo: 45, forceFrom: 42 }, 1500000), 0.95, '0.75*1.3*1.15 capped 0.95 (#21089)');
  assert.strictEqual(global.LFEngine.utils.isWindowOpenOn('ES', '2032-07-15'), true, 'ES window Jul harus buka');
  assert.strictEqual(global.LFEngine.utils.isWindowOpenOn('ES', '2032-11-28'), false, 'ES window Nov harus tutup');
  if (D.shop && D.shop.hype_events) {
    assert(Array.isArray(D.shop.hype_events), 'shop.hype_events harus array');
  }
  assert.ok(D.staffAudit && Array.isArray(D.staffAudit.roles) && D.staffAudit.roles.length === 5, 'D.staffAudit harus memiliki 5 peran staf');
  assert.ok(D.safDeal && typeof D.safDeal.seasons === 'number' && typeof D.safDeal.needHits === 'number', 'D.safDeal harus tersedia dengan skema OTA 3.0.2');
  assert.ok(D.meta.preContractStatus && typeof D.meta.preContractStatus.open === 'boolean', 'D.meta.preContractStatus harus ada');
  const bosRows = (D.scoutPool || []).filter(r => String(r[18] || '').includes('BOSMAN'));
  assert.strictEqual(bosRows.filter(r => String(r[18] || '').split(',').includes('KEY_LOCK')).length, 0, 'Target BOSMAN tidak boleh bercampur KEY_LOCK');
  // Simulasi jendela tutup serentak (>180 hari sebelum akhir musim baik split maupun non-split):
  // Saat splitCalendar aktif, YYYY-07-01 berjarak 183d (non-split) & 364d (split) -> semua tutup (aiBosmanTotal === 0).
  const closedTestDate = String(D.meta.currentDate || '2034-07-14').slice(0, 4)
    + (D.meta.preContractStatus.splitCalendar ? '-07-01' : '-02-01');
  const svEarlyBos = Object.assign({}, save, { currentDate: closedTestDate });
  const resEarlyBos = global.LFEngine.club.analyzeSave(svEarlyBos, db, {}).data;
  assert.strictEqual(resEarlyBos.meta.preContractStatus.open, false, `Tanggal ${closedTestDate} (>180 hari) preContractStatus.open harus false`);
  assert.strictEqual(resEarlyBos.meta.aiBosmanTotal, 0, `Tanggal ${closedTestDate} (>180 hari) aiBosmanTotal harus 0`);
  if (D.meta.country === 'ID') {
    assert.strictEqual(D.meta.foreignSquadMax, 11, 'Liga Indonesia harus memiliki foreignSquadMax = 11 (OTA 3.0.1)');
  }

  // 2. Best XI & Rotation XI & War Room Matchup Parity
  assert.strictEqual(D.bestXi.xi.length, 11, 'Best XI harus tepat 11 pemain');
  assert.strictEqual(D.rotXi.xi.length, 11, 'Rotation XI harus tepat 11 pemain');
  for (const rSlot of D.rotXi.xi) {
    const pObj = D.roster.find(x => x.id === rSlot.id);
    if (pObj) {
      const evPure = global.LFEngine.tactics.evalPlayerForSlot(pObj, rSlot.slot, true, D.meta.repLevel, rSlot.ruleId, true);
      assert.ok(Math.abs(rSlot.score - Math.round(evPure.score * 10) / 10) < 0.11, `Rotation XI score untuk ${rSlot.name} (${rSlot.score}) tidak boleh terinflasi rotationBias (real ${evPure.score})`);
    }
  }
  if (D.upcoming.length > 0 && D.upcoming[0].matchup) {
    const fx0 = D.upcoming[0];
    const m0 = fx0.matchup;
    assert(Array.isArray(m0.styleCompare) && m0.recommended, 'Matchup styleCompare/recommended hilang');
    const recRow = m0.styleCompare.find(s => s.style === m0.recommended.optStyle);
    assert(recRow, `styleCompare tidak memuat optStyle ${m0.recommended.optStyle}`);
    assert.strictEqual(
      m0.recommended.winPct,
      recRow.winPct,
      'Matchup recommended.winPct tidak sinkron dengan styleCompare'
    );
    const Q = global.LFEngine.quant;
    const uMc = Q.runUniversalFormationMonteCarlo(D.roster, {
      iterationsPerForm: 80,
      foreignCap: D.meta.foreignCap,
      userCountry: D.meta.country,
      repLevel: D.meta.repLevel,
      activeFormationRaw: D.meta.activeFormationRaw,
    });
    assert.ok(uMc.rows.length >= 28 && uMc.bestOverall && uMc.bestOverall.fitTier, 'Universal Formation MC harus menguji >=28 formasi & fitTier');
    assert.strictEqual(uMc.markingCompare.length, 3, 'Universal MC harus mengembalikan markingCompare 3 tier');
    const oppXi0 = fx0.oppXi || { formation: fx0.oppFormation, avgScore: fx0.oppAvg, xi: [] };
    const wMc = Q.runMatchupMonteCarlo(D.roster, oppXi0, {
      iterations: 1000,
      isHome: Boolean(fx0.isHome),
      neutral: Boolean(fx0.neutral),
      foreignCap: D.meta.foreignCap,
      userCountry: D.meta.country,
      repLevel: D.meta.repLevel,
      safeRotate: Boolean(fx0.safeRotate),
      excludeIds: (fx0.safeRotate && Array.isArray(fx0.yellowRisks) && fx0.yellowRisks.length) ? fx0.yellowRisks.map(y => y.id) : null,
      activeFormationRaw: D.meta.activeFormationRaw,
      recFormation: m0.recommended.formation,
      recXi: m0.recommended.simulatedXi,
      recStyle: m0.playStyle,
      recLine: m0.defenseLine,
      recPass: m0.passStyle,
      recFocus: m0.attackFocus,
      recMarking: m0.markingKey || m0.marking || 'Heavy',
      recFalseNineId: (m0.falseNine && m0.falseNineTarget) ? m0.falseNineTarget.id : null,
      condFactors: m0.condFactors,
      morale: D.morale ? D.morale.totalMorale : 0,
    });
    assert.ok(wMc.best && Array.isArray(wMc.candidates) && wMc.candidates.length >= 1 && Array.isArray(wMc.best.topScores), 'War Room Matchup MC harus mengembalikan kandidat & topScores');
    assert.strictEqual(wMc.markingCompare.length, 3, 'War Room MC harus mengembalikan markingCompare 3 tier');
    assert.ok(wMc.warRecMc, 'War Room MC harus mengembalikan warRecMc untuk sinkronisasi Markov 1:1');
    assert.deepStrictEqual(wMc.warRecMc.simulatedXi.xi.map(x => x.player.id), m0.recommended.xi.map(x => x.id), 'MC harus menguji XI yang digunakan rekomendasi War Room');
    const parityDiff = Math.abs(wMc.warRecMc.winPct - m0.recommended.winPct);
    assert.ok(parityDiff <= 4.0, `Sinkronisasi War Room MC (${wMc.warRecMc.winPct}%) vs Markov (${m0.recommended.winPct}%) terlalu jauh: diff=${parityDiff.toFixed(1)}%`);
  }
  assert.ok(Array.isArray(D.formCompare) && D.formCompare.every(f => f.fitTier && f.fitLabel), 'Semua D.formCompare harus punya fitTier & fitLabel');

  // 3. lastLineup & B-Team Parity
  if (save.lastLineup && Array.isArray(save.lastLineup.playerIds)) {
    assert(D.lastLineup, 'lastLineup harus terisi saat save.lastLineup ada');
    assert.strictEqual(
      D.lastLineup.starterIds.length,
      Math.min(11, save.lastLineup.playerIds.filter(Boolean).length),
      'lastLineup.starterIds count mismatch'
    );
  }
  const bTeamId = D.bTeamInfo && D.bTeamInfo.bTeamId;
  if (bTeamId && save.compactTeams[bTeamId]) {
    const bt = save.compactTeams[bTeamId];
    const rawBCnt = (Array.isArray(bt.playerIds) && bt.playerIds.length)
      ? bt.playerIds.length
      : (Array.isArray(bt.extraRows) ? bt.extraRows.length : 0);
    assert.strictEqual(D.bTeamInfo.roster.length, rawBCnt, 'B-Team roster count mismatch');
  }

  // 4. MatchLog Telemetry Parity
  const expectedClubMlogCnt = (Array.isArray(save.matchLog) ? save.matchLog : []).filter(e => {
    if (!e || typeof e !== 'object') return false;
    if (String(e.comp || e.c || '').toLowerCase().startsWith('nat:')) return false;
    if (typeof e.h === 'string' && typeof e.a === 'string') return e.h === uid || e.a === uid;
    if (typeof e.home === 'string' && typeof e.away === 'string') return e.home === uid || e.away === uid;
    return true;
  }).length;
  assert.strictEqual(D.matchTelemetry.all.games, expectedClubMlogCnt, 'matchTelemetry all.games mismatch');
  assert(D.matchTelemetry.season.games <= D.matchTelemetry.all.games, 'season.games > all.games');
  assert.strictEqual(D.matchTelemetry.all.minuteBuckets.length, 6, 'minuteBuckets harus 6');
  assert(D.matchTelemetry.all.avgPos >= 0 && D.matchTelemetry.all.avgPos <= 100, 'avgPos di luar 0..100');
  const sPlayers = D.matchTelemetry.season && D.matchTelemetry.season.playerTelemetry ? D.matchTelemetry.season.playerTelemetry : null;
  if (sPlayers && Array.isArray(sPlayers.allPlayers)) {
    for (const sp of sPlayers.allPlayers) {
      assert(sp.ratedApps <= sp.apps && sp.ratedSubs <= sp.subs, `ratedApps/ratedSubs invalid untuk ${sp.name}`);
    }
    for (const up of (sPlayers.underperformers || [])) {
      if (up.ratedApps > 0) {
        assert(up.avgRating >= 4.0, `Underperformer avgRating (${up.avgRating} untuk ${up.name}) terlalu rendah — indikasi bug null rating=0`);
      }
    }
  }

  // 5. Ticket Presets & 12M Cashflow Calendar
  const rawPresets = Array.isArray(save.ticketPresets) ? save.ticketPresets : [];
  assert.strictEqual(D.stadium.presetAudit.presets.length, rawPresets.length, 'presetAudit count mismatch');
  assert.strictEqual(D.cashflowCalendar.months.length, 12, 'cashflowCalendar harus 12 bulan');
  assert(Number.isFinite(D.cashflowCalendar.endBudget12m), 'endBudget12m harus finite');

  // 6. What-If Squad Impact (Custom formation ~)
  const impact = global.LFEngine.tactics.evaluateSquadImpact(D.roster, {
    activeFormation: D.meta.activeFormation,
    activeFormationRaw: D.meta.activeFormationRaw,
    foreignCap: D.meta.foreignCap,
    userCountry: D.meta.country,
  });
  assert.strictEqual(impact.xiIds.length, 11, 'evaluateSquadImpact xiIds harus 11');
  assert(Number.isFinite(impact.chemistry), 'evaluateSquadImpact chemistry harus finite');

  // 7. National Team Non-Regressing Optimizer (jika melatih Timnas)
  if (D.nation && D.nation.iso) {
    const calledInPool = D.nation.natPool.filter(p => p.called).length;
    assert.strictEqual(calledInPool, D.nation.squadCount, 'Semua pemain timnas dipanggil harus tersimpan di natPool');
    if (D.nation.callupAudit && D.nation.callupAudit.currentXiAvg > 0) {
      assert(
        D.nation.callupAudit.optimalXiAvg >= D.nation.callupAudit.currentXiAvg,
        `Optimal Timnas XI (${D.nation.callupAudit.optimalXiAvg}) tidak boleh lebih rendah dari dipanggil (${D.nation.callupAudit.currentXiAvg})`
      );
    }
  }

  // 8. Tier 3 Single-Save Progression Baseline
  assert(D.progression, 'D.progression hilang');
  assert.strictEqual(D.progression.snapshotCount, 1, 'Single-save snapshotCount harus 1');
  assert.strictEqual(D.progression.clubTimeline.length, 1, 'clubTimeline length harus 1');
  assert(D.progression.wonderkids.length > 0, 'Harus ada minimal 1 prospek di wonderkids');
  const wk0 = D.progression.wonderkids[0];
  assert(wk0.estWeeklyRate >= 0.01, 'estWeeklyRate tidak valid');
  assert.strictEqual(wk0.projectedCurve.length, 4, 'projectedCurve harus 4 titik (Kini, +3B, +6B, +12B)');
  assert.strictEqual(wk0.paceStatus, 'BASELINE', 'Single save paceStatus harus BASELINE');

  // 9. Tier 3 Synthetic 3-Save Chain (`T-56d -> T-28d -> currentDate`)
  const curSnap = res1.updatedHistory[uid][D.meta.currentDate];
  const seniorWk = D.progression.wonderkids.find(w => w.src === 'roster') || wk0;
  const d56 = addDaysIso(D.meta.currentDate, -56);
  const d28 = addDaysIso(D.meta.currentDate, -28);
  const s56 = JSON.parse(JSON.stringify(curSnap));
  const s28 = JSON.parse(JSON.stringify(curSnap));
  s56.budget -= 5000000;
  s56.bestXiAvg = Number((Number(s56.bestXiAvg || 50) - 1.2).toFixed(2));
  s28.budget -= 2000000;
  s28.bestXiAvg = Number((Number(s28.bestXiAvg || 50) - 0.5).toFixed(2));
  if (s56.players && s56.players[seniorWk.id]) {
    s56.players[seniorWk.id].force = Math.max(1, s56.players[seniorWk.id].force - 1);
    s56.players[seniorWk.id].gf = 0.1;
  }
  if (s28.players && s28.players[seniorWk.id]) {
    const curGf = Number(s28.players[seniorWk.id].gf || 0);
    if (curGf >= 0.15) {
      s28.players[seniorWk.id].gf = Math.max(0, Number((curGf - Math.min(curGf, 0.35)).toFixed(3)));
    } else {
      s28.players[seniorWk.id].force = Math.max(1, Number(s28.players[seniorWk.id].force || 1) - 1);
      s28.players[seniorWk.id].gf = 0.85;
    }
  }
  const synthHist = { [uid]: { [d56]: s56, [d28]: s28 } };
  const res3 = global.LFEngine.club.analyzeSave(save, db, synthHist);
  const D3 = res3.data;

  assert.strictEqual(D3.deltas.prevDate, d28, '3-save prevDate mismatch');
  assert.strictEqual(D3.deltas.daysElapsed, 28, 'daysElapsed harus 28');
  assert.strictEqual(D3.deltas.weeksElapsed, 4, 'weeksElapsed harus 4');
  assert.strictEqual(D3.deltas.budgetDelta, 2000000, 'budgetDelta mismatch');
  assert.strictEqual(D3.deltas.bestXiDelta, 0.5, 'bestXiDelta mismatch');
  assert(D3.deltas.forceUpPlayers.some(x => x.id === seniorWk.id), 'forceUpPlayers harus mendeteksi peningkatan wonderkid');
  assert.strictEqual(D3.progression.snapshotCount, 3, '3-save snapshotCount harus 3');
  assert.strictEqual(D3.progression.clubTimeline.length, 3, '3-save clubTimeline length harus 3');
  const tracked3 = D3.progression.wonderkids.find(w => w.id === seniorWk.id);
  assert(tracked3, 'Wonderkid terpantau hilang di 3-save chain');
  assert.strictEqual(tracked3.obsPoints.length, 3, 'obsPoints harus 3 titik');
  assert(Number.isFinite(tracked3.obsWeeklyRate) && tracked3.obsWeeklyRate > 0, 'obsWeeklyRate harus positif');
  assert.notStrictEqual(tracked3.paceStatus, 'BASELINE', '3-save paceStatus tidak boleh BASELINE');

  // 10. Batch 3 OTA 2.1.0 Parity Unit Checks
  const U = global.LFEngine.utils;
  const T = global.LFEngine.tactics;
  const C = global.LFEngine.config;
  assert.strictEqual(Object.keys(C.COUNTRY_GROUPS).length, 6, 'COUNTRY_GROUPS harus 6 grup');
  assert.strictEqual(U.countryGroup('EN'), 0);
  assert.strictEqual(U.countryGroup('BR'), 1);
  assert.strictEqual(U.countryGroup('NZ'), 5);
  assert.strictEqual(U.countryGroup('XX_UNKNOWN'), -1);
  assert.strictEqual(U.injuryTier(28), 'moderate');
  assert.strictEqual(U.injuryTier(70), 'major');
  assert.strictEqual(U.injuryTier(71), 'severe');
  assert.strictEqual(C.MOOD_CFG.starterQuota, 0.25);
  assert.strictEqual(C.MOOD_CFG.explicitStarterQuota, 0.40);

  const synthRoster = [];
  for (let i = 0; i < 12; i++) {
    synthRoster.push({
      id: `p${i}`,
      pos: i === 0 ? 'G' : 'MC',
      age: 24,
      force: 80 - i,
      squadRole: i === 2 ? 'starter' : 'auto',
      seasonMinutes: i === 1 ? 630 : 270, // 70% vs 30% of 900m (10 games)
      gamesPlayed: 10,
      seasonInjuryDays: 0,
    });
  }
  const { moods: mTest } = T.computeSquadMoodsV9(synthRoster, false);
  assert.strictEqual(mTest.p0.reqPct, 25, 'Natural starter auto harus reqPct 25%');
  assert.strictEqual(mTest.p1.mood, 'happy', 'Natural starter 70% (>=60%) harus happy');
  assert.strictEqual(mTest.p2.reqPct, 40, 'Explicit role=starter harus reqPct 40%');
  assert.strictEqual(mTest.p2.mood, 'unhappy', 'Explicit starter 30% (<40%) harus unhappy');

  const brRate = U.estimateWeeklyGrowthRate({ age: 20, force: 25, top: true }, { clubLevel: 20, country: 'BR', played: true });
  const mxRate = U.estimateWeeklyGrowthRate({ age: 20, force: 25, top: true }, { clubLevel: 20, country: 'MX', played: true });
  assert(mxRate > brRate, 'BR harus kena penalti -0.02 sementara MX tidak');

  const polCeil = T.userBuyPolicy({ id: 'x1', pos: 'MC', force: 79, age: 25, marketValue: 1000000 }, 'ES', 'ES', 10, 10, 40, 2, null, 3, false, { avgTop11: 68 });
  assert.strictEqual(polCeil.status, 'OK');
  assert.strictEqual(polCeil.code, 'CEIL_2X');
  assert.strictEqual(polCeil.salaryMul, 2.0);
  assert.strictEqual(polCeil.ceilMult, 1.0);
  assert.strictEqual(T.refusesStatus({ force: 70, top: true }, 18, 13, 1, 0), true);
  assert.strictEqual(T.refusesDistance({ age: 35, nationality: 'IT' }, 'IT', 'JP', 15, 13, 0, 1), true);
  assert(U.computeMarketValue({ force: 60, age: 20, potCap: 75, pos: 'ATA', star: true }, { level: 21, country: 'ES', realScale: false }) > 10000000);
  assert(D.bTeamInfo.creationCost >= 2600000, 'bTeamCost minimum 2.6M tanpa cap 2M');
  assert(Array.isArray(D.rivalYouthTargets), 'D.rivalYouthTargets harus ada');

  // Regresi v8.18.2: #22775 preContractEndDate + #19578 rcOf + #19581 isSplitFolder + #22776 preContractInfo + gameOptions.ratingScale=100
  {
    assert(Array.isArray(C.SPLIT_CALENDAR_COUNTRIES) && C.SPLIT_CALENDAR_COUNTRIES.includes('UA') && C.SPLIT_CALENDAR_COUNTRIES.includes('EN') && !C.SPLIT_CALENDAR_COUNTRIES.includes('NO'),
      'SPLIT_CALENDAR_COUNTRIES harus memuat UA & EN (split) serta mengecualikan NO (non-split)');
    const synthPreSave = {
      userTeamId: 'u1',
      league: 'inglaterra3',
      currentDate: '2026-12-31',
      season: 1,
      forceScale: 2,
      gameOptions: { ratingScale: 100, fieldCurve: 2 },
      world: { year: 2026, season: 1, extra: { rc: { v: 1, splitY0: 2026, splitSeason: 1, splitMade: 2026, stFix: 1 } } },
      compactTeams: {
        u1: {
          budget: 5000000, reputation: 20, ctLevel: 4, formation: '4-3-3',
          playerIds: ['u_g', 'u_1', 'u_2', 'u_3'],
          extraRows: [
            { id: 'u_g', name: 'GK', position: 'G', age: 25, nationality: 'EN', foot: 'D', force: 65, contractDays: 500 },
            { id: 'u_1', name: 'U1', position: 'MC', age: 25, nationality: 'EN', foot: 'D', force: 67, contractDays: 500 },
            { id: 'u_2', name: 'U2', position: 'ATA', age: 25, nationality: 'EN', foot: 'D', force: 68, contractDays: 500 },
            { id: 'u_3', name: 'U3', position: 'ZD', age: 25, nationality: 'EN', foot: 'D', force: 66, contractDays: 500 },
          ],
        },
        s_ua: {
          reputation: 40, budget: 2000000, league: 'ucrania/1',
          playerIds: ['ua_t1', 'ua_t2', 'ua_t3', 'ua_t4', 'ua_t5', 'ua_t6', 'p_1796453012096_z0px3x'],
          extraRows: [
            { id: 'ua_t1', name: 'T1', position: 'MC', age: 26, nationality: 'UA', foot: 'D', force: 80, contractDays: 500 },
            { id: 'ua_t2', name: 'T2', position: 'ZD', age: 27, nationality: 'UA', foot: 'D', force: 79, contractDays: 500 },
            { id: 'ua_t3', name: 'T3', position: 'ATA', age: 25, nationality: 'UA', foot: 'D', force: 78, contractDays: 500 },
            { id: 'ua_t4', name: 'T4', position: 'LE', age: 26, nationality: 'UA', foot: 'E', force: 76, contractDays: 500 },
            { id: 'ua_t5', name: 'T5', position: 'G', age: 28, nationality: 'UA', foot: 'D', force: 75, contractDays: 500 },
            { id: 'ua_t6', name: 'T6', position: 'LD', age: 27, nationality: 'UA', foot: 'D', force: 74, contractDays: 500 },
            { id: 'p_1796453012096_z0px3x', name: 'Yevhen Kovalenko', position: 'LD', age: 19, nationality: 'UA', foot: 'D', force: 68, potCap: 92, potential: 66, contractDays: 300 },
          ],
        },
        s_no: {
          reputation: 30, budget: 2000000, league: 'noruega/1',
          playerIds: ['no_t1', 'no_t2', 'no_t3', 'no_t4'],
          extraRows: [
            { id: 'no_t1', name: 'NT1', position: 'MC', age: 26, nationality: 'NO', foot: 'D', force: 78, contractDays: 500 },
            { id: 'no_t2', name: 'NT2', position: 'ZD', age: 27, nationality: 'NO', foot: 'D', force: 77, contractDays: 500 },
            { id: 'no_t3', name: 'NT3', position: 'ATA', age: 25, nationality: 'NO', foot: 'D', force: 76, contractDays: 500 },
            { id: 'no_t4', name: 'NonSplitOpen', position: 'MC', age: 24, nationality: 'NO', foot: 'D', force: 65, contractDays: 120 },
          ],
        },
      },
    };
    const synthDb = {
      clubs: {
        u1: ['Test EN3', 'TEN', 'EN', 15, 20],
        s_ua: ['Test UA1', 'TUA', 'UA', 13, 40],
        s_no: ['Test NO1', 'TNO', 'NO', 13, 30],
      },
      players: {},
    };
    const rDec31 = global.LFEngine.club.analyzeSave(synthPreSave, synthDb, {}).data;
    assert.strictEqual(rDec31.meta.realScale, true, 'gameOptions.ratingScale===100 harus menandai meta.realScale=true');
    assert.strictEqual(rDec31.meta.preContractStatus.splitCalendar, true, 'EN+rc harus splitCalendar=true');
    assert.strictEqual(rDec31.meta.preContractStatus.endDate, '2027-06-30', '2026-12-31 split harus berujung 2027-06-30');
    assert.strictEqual(rDec31.meta.preContractStatus.daysLeft, 181, '2026-12-31 ke 2027-06-30 harus 181 hari');
    assert.strictEqual(rDec31.meta.preContractStatus.open, false, '181 > 180 hari -> window split BELUM buka');
    const kovRowDec = rDec31.scoutPool.find(r => r[19] === 'p_1796453012096_z0px3x');
    assert(kovRowDec && !String(kovRowDec[18] || '').split(',').includes('BOSMAN'),
      `Kovalenko (UA split, daysLeft=181) TIDAK boleh ditandai BOSMAN pada 2026-12-31, dapat: ${kovRowDec && kovRowDec[18]}`);
    const noRowDec = rDec31.scoutPool.find(r => r[19] === 'no_t4');
    assert(noRowDec && String(noRowDec[18] || '').split(',').includes('BOSMAN'),
      `Klub non-split NO (2026-12-31, daysLeft=0) harus tetap BOSMAN, dapat: ${noRowDec && noRowDec[18]}`);

    const synthJan01 = {
      ...synthPreSave,
      currentDate: '2027-01-01',
      world: { ...synthPreSave.world, year: 2027 },
    };
    const rJan01 = global.LFEngine.club.analyzeSave(synthJan01, synthDb, {}).data;
    assert.strictEqual(rJan01.meta.preContractStatus.daysLeft, 180, '2027-01-01 ke 2027-06-30 harus 180 hari');
    assert.strictEqual(rJan01.meta.preContractStatus.open, true, '180 <= 180 hari -> window split SUDAH buka');
    const kovRowJan = rJan01.scoutPool.find(r => r[19] === 'p_1796453012096_z0px3x');
    assert(kovRowJan && String(kovRowJan[18] || '').split(',').includes('KEY_LOCK') && !String(kovRowJan[18] || '').split(',').includes('BOSMAN'),
      `Kovalenko harus dikunci sebagai pemain muda elite saat jendela terbuka, dapat: ${kovRowJan && kovRowJan[18]}`);

    const altSlot1 = path.resolve(REPO_ROOT, '..', 'slot1.ligafoot');
    if (fs.existsSync(altSlot1)) {
      const svAlt = JSON.parse(fs.readFileSync(altSlot1, 'utf8'));
      const rAlt = global.LFEngine.club.analyzeSave(svAlt, db, {}).data;
      assert.strictEqual(rAlt.meta.realScale, true, 'slot1.ligafoot realScale harus true');
      assert.strictEqual(rAlt.meta.preContractStatus.open, false, 'slot1.ligafoot split EN window belum buka (daysLeft=181)');
      const rKov = rAlt.scoutPool.find(r => r[19] === 'p_1796453012096_z0px3x');
      assert(rKov && !String(rKov[18] || '').split(',').includes('BOSMAN'),
        `slot1.ligafoot: Yevhen Kovalenko tidak boleh BOSMAN (dapat ${rKov && rKov[18]})`);
      const mg = rAlt.youth.find(y => y.name === 'Marcus Garrett');
      const ags = rAlt.youth.find(y => y.name === 'Angus Sharp');
      assert(mg && mg.estPotCap === 85, `slot1.ligafoot: Marcus Garrett Scale-100 estPotCap harus 85, dapat ${mg && mg.estPotCap}`);
      assert(ags && ags.estPotCap === 95, `slot1.ligafoot: Angus Sharp Scale-100 estPotCap harus 95, dapat ${ags && ags.estPotCap}`);
      assert(mg.promoForceMin >= 50 && mg.promoForceMax <= 96, `slot1.ligafoot: Marcus Garrett promoForce Scale-100 harus terkonversi (~52-61), dapat ${mg.promoForceMin}-${mg.promoForceMax}`);
      assert.strictEqual(global.LFEngine.utils.getOverCapLimit(90, true, 2), 91, 'Scale-100 V2 overCap(90) -> 91');
      assert.strictEqual(global.LFEngine.utils.getOverCapLimit(96, true, 2), 97, 'Scale-100 V2 overCap(96) -> 97 cap');
      assert.strictEqual(global.LFEngine.utils.getOverCapLimit(72, true, 2), 75, 'Scale-100 V2 overCap(72) -> 75');
    }

    // Regresi Brian Madjo (#19414 ageGatedCap + #21528 multi-legacy-step scale100):
    const bm = D.roster.find(p => p.id === 'pl-astonvilla-ing-14');
    if (bm) {
      assert.strictEqual(bm.potCap, 92, 'Brian Madjo PotCap harus 92');
      assert.strictEqual(bm.ageCapForce, U.ageCapForceOf(92, bm.age, true, 2), 'Brian Madjo ageCapForce harus sesuai U.ageCapForceOf');
      if (bm.age === 18 && bm.force === 85) {
        assert.strictEqual(bm.ageCapForce, 82, 'Brian Madjo (18th, cap 92) ageCapForce harus 82');
        assert.strictEqual(bm.aheadOfAge, true, 'Brian Madjo (F85 >= 82 @18th) harus aheadOfAge=true');
        assert.strictEqual(bm.nextStepGf, 1.25, 'Scale-100 V2 F85->86 harus butuh growthFrac 1.25 (>1.00 memicu UI stalled)');
        const bmProj = U.calcGrowthProjection(bm, { clubLevel: 7, country: 'EN', ctLevel: 7, inTrain: false, played: true, unhappy: false, realScale: true, fieldCurve: 2 });
        assert.strictEqual(bmProj.aheadOfAge, true, 'calcGrowthProjection harus menandai aheadOfAge');
        assert(bmProj.weeksToCap >= 180, `Brian Madjo dengan aheadOfAge 0.5x harus >=180 pekan (dapat ${bmProj.weeksToCap})`);
      }
    }
  }

  // 11. Golden Regression Checks (False Nine, sellerStance, lastInPosition, Economy)
  const stRes = T.sellerStance(
    { id: 's1', pos: 'MC', force: 70, age: 25, forSale: true, marketValue: 1000000 },
    { id: 'c1', level: 10, division: 1, country: 'BR', budget: -100000, players: [{ id: 's1', pos: 'MC', force: 70, salary: 50000 }, { id: 's2', pos: 'MC', force: 60, salary: 40000 }] },
    { level: 10, division: 1, country: 'BR' }
  );
  assert.strictEqual(stRes.mult, 0.80, 'forSale (0%) + redCash (-20%) harus menghasilkan mult 0.80');
  const stScarce = T.sellerStance(
    { id: 's1', pos: 'MC', force: 75, age: 24, forSale: false, marketValue: 1000000 },
    { id: 'c1', level: 10, division: 1, country: 'BR', budget: 50000000, players: [{ id: 's1', pos: 'MC', force: 75, salary: 10000 }, { id: 's2', pos: 'MC', force: 60, salary: 10000 }] },
    { level: 10, division: 1, country: 'BR' }
  );
  assert(stScarce.reasons.some(r => r.key === 'scarce' && r.delta === 0.5), 'SCARCE starter harus +0.50');
  assert.strictEqual(T.lastInPosition({ id: 'only1', pos: 'PD', forSale: false }, [{ id: 'only1', pos: 'PD' }]), true, 'lastInPosition harus menolak semua posisi jika stok 1');
  const f9GateXi = {
    formation: '4-3-3',
    xi: [
      { slot: 'G', sectorCode: 'G', score: 60, player: { id: 'g1', pos: 'G', force: 60, age: 25 } },
      { slot: 'LD', sectorCode: 'D', score: 60, player: { id: 'd1', pos: 'LD', force: 60, age: 25 } },
      { slot: 'ZD', sectorCode: 'D', score: 60, player: { id: 'd2', pos: 'ZD', force: 60, age: 25 } },
      { slot: 'ZE', sectorCode: 'D', score: 60, player: { id: 'd3', pos: 'ZE', force: 60, age: 25 } },
      { slot: 'LE', sectorCode: 'D', score: 60, player: { id: 'd4', pos: 'LE', force: 60, age: 25 } },
      { slot: 'MC', sectorCode: 'M', score: 60, player: { id: 'm1', pos: 'MC', force: 60, age: 25 } },
      { slot: 'MC', sectorCode: 'M', score: 60, player: { id: 'm2', pos: 'MC', force: 60, age: 25 } },
      { slot: 'MC', sectorCode: 'M', score: 60, player: { id: 'm3', pos: 'MC', force: 60, age: 25 } },
      { slot: 'PD', sectorCode: 'A', score: 60, player: { id: 'w1', pos: 'PD', force: 60, age: 25, s1: 'PAS', s2: 'CRU' } },
      { slot: 'ATA', sectorCode: 'A', score: 60, player: { id: 'st1', pos: 'ATA', force: 60, age: 25, s1: 'PAS', s2: 'FIN' } },
      { slot: 'ATA', sectorCode: 'A', score: 60, player: { id: 'st2', pos: 'ATA', force: 60, age: 25, s1: 'FIN', s2: 'DRI' } },
    ],
  };
  const f9GateBase = T.computeEngineSectorPower(f9GateXi, '4-3-3', {});
  const f9GateWing = T.computeEngineSectorPower(f9GateXi, '4-3-3', { falseNineId: 'w1' });
  const f9GateSt = T.computeEngineSectorPower(f9GateXi, '4-3-3', { falseNineId: 'st1' });
  assert.strictEqual(f9GateWing.MID, f9GateBase.MID, 'Winger PD/PE TIDAK boleh memakai False Nine (MID harus tetap)');
  assert(f9GateSt.MID > f9GateBase.MID && f9GateSt.rawATK < f9GateBase.rawATK, 'False Nine pada ST/SS/CAM harus transfer ATK->MID');

  // Regresi v8.11.0: sellerStance (#25402) + precomputeSellerMeta zero-diff
  {
    const pTop1 = { id: 'top1', pos: 'MC', force: 70, age: 23, top: true, forSale: false, marketValue: 1000000 };
    const stPool = [pTop1, { id: 'p2', pos: 'MC', force: 60, age: 24, goals: 0 }, { id: 'p3', pos: 'ZD', force: 58, age: 25 }];
    const bigBuyFromSmall = T.sellerStance(pTop1, { level: 8, division: 2, country: 'BR', players: stPool }, { level: 14, division: 1 });
    assert(bigBuyFromSmall.reasons.some(r => r.key === 'bigBuyer'), 'Klub besar Div 1 beli dari Div 2 harus mendapat diskon bigBuyer (#25402)');
    assert.notStrictEqual(bigBuyFromSmall.refuse, 'keyPlayer', 'Klub kecil level 8 tidak boleh menolak keyPlayer ke klub level 14 Div 1');
    const smallBuyFromBig = T.sellerStance(pTop1, { level: 14, division: 1, country: 'BR', players: stPool }, { level: 10, division: 1 });
    assert.strictEqual(smallBuyFromBig.refuse, 'keyPlayer', 'Klub besar level 14 harus mengaktifkan keyPlayer buyout terhadap pembeli level 10');
    assert(smallBuyFromBig.buyout > 0, 'keyPlayer buyout harus positif');
    const sMeta = T.precomputeSellerMeta(stPool, []);
    const stanceWithMeta = T.sellerStance(pTop1, { level: 8, division: 2, country: 'BR', players: stPool, _meta: sMeta }, { level: 14, division: 1 });
    assert.deepStrictEqual(stanceWithMeta, bigBuyFromSmall, 'precomputeSellerMeta harus menghasilkan output 100% identik');
  }

  // Regresi v8.12.0: Wave 2 Quant Engine (Monte Carlo Liga, Grup CWC/AFC, Farming ROI, Bundle Solver, Loan Market)
  {
    const Q = global.LFEngine.quant;
    assert(Q && typeof Q.runLeagueMonteCarlo === 'function', 'LFEngine.quant harus termuat');
    assert(D.quantInputs && D.quantInputs.league && D.quantInputs.league.teams.length >= 10, 'D.quantInputs.league harus tersedia');
    assert(Array.isArray(D.quantInputs.tournaments), 'D.quantInputs.tournaments harus berupa array');
    const mcLg = Q.runLeagueMonteCarlo(D.quantInputs.league, { iterations: 1000 });
    const titleSum = mcLg.table.reduce((s, r) => s + r.titlePct, 0);
    assert(titleSum >= 98 && titleSum <= 102, `Total peluang juara harus ~100%, dapat ${titleSum}`);
    assert(mcLg.userSummary.p10 <= mcLg.userSummary.p50 && mcLg.userSummary.p50 <= mcLg.userSummary.p90, 'Persentil poin MC harus monoton P10<=P50<=P90');

    const trTarget = D.quantInputs.tournaments[0] || (() => {
      const lgT = D.quantInputs.league.teams;
      const uTm = lgT.find(t => t && t.isUser) || lgT[0];
      const aiT = lgT.filter(t => t && !t.isUser).slice(0, 3);
      return {
        id: 'synth_grp',
        name: 'Synthetic Group',
        advance: 2,
        teams: [uTm, ...aiT],
        unplayed: [{ h: 0, a: 1 }, { h: 2, a: 3 }],
      };
    })();
    const mcTr = Q.runGroupTournamentMonteCarlo(trTarget, { iterations: 800 });
    assert(mcTr && mcTr.baseline && mcTr.baseline.userSummary && mcTr.boost5 && mcTr.boost5.userSummary, 'Monte Carlo turnamen grup harus mengembalikan baseline & boost5');

    const farm = Q.runWonderkidFarmSim(D.quantInputs.league, D.roster, D.bTeamInfo.roster || [], D.meta, { numGems: 4, iterations: 500 });
    assert(Array.isArray(farm.policies) && farm.policies.length === 4 && Array.isArray(farm.gems), 'Wonderkid Farming Sim harus mengembalikan 4 kebijakan dan daftar pemain');
    assert(Number.isFinite(farm.totalMvGain), 'Perubahan MV farming harus berupa angka');
    if (farm.gems.length === 0) assert.strictEqual(farm.totalMvGain, 0, 'Tanpa pemain eligible, kenaikan MV harus nol');

    const foreignLim = D.meta.foreignCountSquad > D.meta.foreignCap ? Math.min(D.meta.foreignCountSquad, D.meta.foreignMax || 9) : D.meta.foreignCap;
    const bundles = Q.runTransferPortfolioOpt({ roster: D.roster, scoutPool: D.scoutPool, meta: D.meta, holePositions: D.holePositions }, { mode: 'FLIP' });
    if (D.meta.foreignCountSquad <= foreignLim || bundles.length > 0) {
      assert(Array.isArray(bundles) && bundles.length >= 1, 'Portfolio Bundle Solver (FLIP) harus menghasilkan minimal 1 paket');
      assert(bundles[0].projBudget >= 0 && bundles[0].projForeign <= foreignLim, 'Paket Bundle Solver harus mematuhi batas kas & kuota asing');
    } else {
      const capMeta = { ...D.meta, foreignCap: D.meta.foreignCountSquad, foreignMax: D.meta.foreignCountSquad };
      const capBundles = Q.runTransferPortfolioOpt({ roster: D.roster, scoutPool: D.scoutPool, meta: capMeta, holePositions: D.holePositions }, { mode: 'FLIP' });
      assert(Array.isArray(capBundles) && capBundles.length >= 1, 'Portfolio Bundle Solver (FLIP) harus menghasilkan minimal 1 paket saat kuota asing tersedia');
    }

    assert(D.loanMarket && Array.isArray(D.loanMarket.loanedOut) && Array.isArray(D.loanMarket.loanIn), 'D.loanMarket harus memiliki array loanedOut & loanIn');
  }

  // Regresi v8.19.0: Split-calendar Bosman window (#22997 world.year vs splitMade), !raiseSore lock, contractDays >= 0,
  // #1820 slot order + SLOT_COMPATIBILITY Best XI, & static_db Agustin Rossi accent-folding
  {
    const C = global.LFEngine.config;
    const T = global.LFEngine.tactics;
    const S = global.LFEngine.scout;

    // (a) Split-calendar Bosman window (#22997): Jan–Jun dengan splitMade !== world.year buka menuju YYYY-06-30
    const rcSaveDec = {
      ...save,
      currentDate: '2026-12-31',
      world: { ...(save.world || {}), year: 2026, extra: { ...((save.world && save.world.extra) || {}), rc: { v: 1, splitY0: 2026, splitSeason: 1, splitMade: 2026 } } },
    };
    const rDec31 = global.LFEngine.club.analyzeSave(rcSaveDec, db, {}).data;
    if (rDec31.meta.preContractStatus && rDec31.meta.preContractStatus.splitCalendar) {
      assert.strictEqual(rDec31.meta.preContractStatus.daysLeft, 181, '2026-12-31 menuju 2027-06-30 harus 181 hari');
      assert.strictEqual(rDec31.meta.preContractStatus.open, false, 'Window split pada 2026-12-31 (181h > 180h) harus tutup');
      assert.strictEqual(rDec31.meta.preContractStatus.openAnyNonSplit, true, 'Window non-split pada 2026-12-31 (0h <= 180h) harus buka');

      const rcSaveJan = {
        ...save,
        currentDate: '2027-01-01',
        world: { ...(save.world || {}), year: 2027, extra: { ...((save.world && save.world.extra) || {}), rc: { v: 1, splitY0: 2026, splitSeason: 1, splitMade: 2026 } } },
      };
      const rJan1 = global.LFEngine.club.analyzeSave(rcSaveJan, db, {}).data;
      assert.strictEqual(rJan1.meta.preContractStatus.daysLeft, 180, '2027-01-01 (world.year=2027, splitMade=2026) menuju 2027-06-30 harus tepat 180 hari');
      assert.strictEqual(rJan1.meta.preContractStatus.open, true, 'Window split pada 2027-01-01 (180h <= 180h) harus buka sebelum rolloverSplit');

      const rcSaveAfterRoll = {
        ...save,
        currentDate: '2027-06-15',
        world: { ...(save.world || {}), year: 2027, extra: { ...((save.world && save.world.extra) || {}), rc: { v: 1, splitY0: 2026, splitSeason: 2, splitMade: 2027 } } },
      };
      const rJun15Roll = global.LFEngine.club.analyzeSave(rcSaveAfterRoll, db, {}).data;
      assert.strictEqual(rJun15Roll.meta.preContractStatus.endDate, '2028-06-30', 'Sesudah splitMade===world.year (2027), target melompat ke 2028-06-30');
      assert.strictEqual(rJun15Roll.meta.preContractStatus.open, false, 'Sesudah splitMade===world.year, window jeda Juni tahun berjalan sudah tutup');
    }

    // (b) Key-Lock (!raiseSore #22995) & contractDays === 0 (#18002)
    const uc = D.meta.country || 'EN';
    const bosMiniSave = {
      ...save,
      season: 3,
      currentDate: '2027-02-01',
      world: { ...(save.world || {}), year: 2027, extra: { ...((save.world && save.world.extra) || {}), rc: { v: 1, splitMade: 2026 } } },
      compactTeams: {
        [uid]: save.compactTeams[uid],
        ai_bos_test: {
          name: 'Test FC',
          country: uc,
          league: D.meta.leagueId || `league:${uc}:1`,
          level: D.meta.teamLevel || 15,
          reputation: D.meta.reputation || 60,
          playerIds: ['bos_top1', 'bos_top2', 'bos_top3', 'bos_key_sore', 'bos_zero_day'],
          playerDynamic: {
            bos_top1: { id: 'bos_top1', name: 'Top One', pos: 'MC', age: 27, force: 82, potCap: 82, contractDays: 400, contractYears: 2, salary: 12000, marketValue: 2000000 },
            bos_top2: { id: 'bos_top2', name: 'Top Two', pos: 'MC', age: 27, force: 80, potCap: 80, contractDays: 400, contractYears: 2, salary: 12000, marketValue: 1800000 },
            bos_top3: { id: 'bos_top3', name: 'Top Three', pos: 'MC', age: 27, force: 78, potCap: 78, contractDays: 400, contractYears: 2, salary: 12000, marketValue: 1500000 },
            bos_key_sore: { id: 'bos_key_sore', name: 'Key Sore', pos: 'MC', age: 25, force: 84, potCap: 84, star: true, raiseSore: true, contractDays: 120, contractYears: 1, salary: 10000, marketValue: 1000000 },
            bos_zero_day: { id: 'bos_zero_day', name: 'Zero Day', pos: 'MC', age: 25, force: 60, potCap: 65, contractDays: 0, contractYears: 0, salary: 5000, marketValue: 400000 },
          },
        },
      },
    };
    const bosRes = S.buildGlobalScoutPool(bosMiniSave, db.players, db.clubs, uid, uc, [], D.meta.avgTop11Force || 70);
    const soreRow = bosRes.scoutPool.find(r => r[19] === 'bos_key_sore');
    const zeroRow = bosRes.scoutPool.find(r => r[19] === 'bos_zero_day');
    assert(soreRow && soreRow[18].split(',').includes('BOSMAN'), 'Pemain bintang/top dengan raiseSore=true harus lepas dari KEY_LOCK dan lolos BOSMAN');
    assert(zeroRow && zeroRow[18].split(',').includes('BOSMAN'), 'contractDays === 0 (>= 0) harus lolos kandidat Bosman');

    // (c) #1820 Formasi slot order (4-back LE,ZE,ZD,LD & 3-4-1-2 PD/PE) + SLOT_COMPATIBILITY Best XI
    assert.deepStrictEqual(C.FORMATIONS['4-3-3 Total'].slice(0, 5), ['G', 'LD', 'ZD', 'ZE', 'LE'], 'Urutan slot harus sama dengan data formasi OTA');
    assert.strictEqual(C.FORMATIONS['3-4-1-2'][4], 'PE', '3-4-1-2 slot #4 harus PE');
    assert.strictEqual(C.FORMATIONS['3-4-1-2'][7], 'PD', '3-4-1-2 slot #7 harus PD');
    assert.strictEqual(C.FORMATIONS['3-5-2 Conte'][4], 'PE', '3-5-2 Conte slot #4 harus PE');
    assert.strictEqual(C.FORMATIONS['3-5-2 Conte'][7], 'PD', '3-5-2 Conte slot #7 harus PD');
    assert(C.SLOT_COMPATIBILITY && !C.SLOT_COMPATIBILITY.PD.includes('ATA'), 'SLOT_COMPATIBILITY.PD tidak boleh memasukkan ATA');

    const wingRoster = [
      { id: 'gk', name: 'GK', pos: 'G', force: 75, foot: 'D', energy: 100 },
      { id: 'le', name: 'LE', pos: 'LE', force: 75, foot: 'E', energy: 100 },
      { id: 'ze', name: 'ZE', pos: 'ZE', force: 75, foot: 'E', energy: 100 },
      { id: 'zd', name: 'ZD', pos: 'ZD', force: 75, foot: 'D', energy: 100 },
      { id: 'ld', name: 'LD', pos: 'LD', force: 75, foot: 'D', energy: 100 },
      { id: 'm1', name: 'M1', pos: 'MC', force: 75, foot: 'D', energy: 100 },
      { id: 'm2', name: 'M2', pos: 'VOL', force: 75, foot: 'D', energy: 100 },
      { id: 'm3', name: 'M3', pos: 'MA', force: 75, foot: 'E', energy: 100 },
      { id: 'pd', name: 'WingerR', pos: 'PD', force: 76, foot: 'D', energy: 100 },
      { id: 'pe', name: 'WingerL', pos: 'PE', force: 76, foot: 'E', energy: 100 },
      { id: 'st1', name: 'MainST', pos: 'ATA', force: 84, foot: 'D', energy: 100 },
      { id: 'st2', name: 'SubST', pos: 'ATA', force: 82, foot: 'D', energy: 100 },
    ];
    const xiWing = T.solveBestXi(wingRoster, '4-3-3 Total', 99, '');
    const slotPd = xiWing.xi.find(s => s.slot === 'PD');
    const slotPe = xiWing.xi.find(s => s.slot === 'PE');
    assert(slotPd && slotPe, 'Kedua slot sayap harus terisi');
    assert(xiWing.xi.some(x => x.player.id === 'st1') && xiWing.xi.some(x => x.player.id === 'st2'), 'Penyerang dengan kontribusi game lebih tinggi harus ikut dipertimbangkan untuk slot depan');

    // (d) Static DB v20 OTA 3.0.2: posisi asli POSICAO_REAL (Samuel Lino PE/LW) & paritas 5 pemain Bosman vs game Search -> expiring6
    const rossi = db.players['pl-flarj-0'];
    assert(rossi && String(rossi[0]).includes('Rossi'), 'Static DB harus memuat Agustín Rossi (pl-flarj-0) dari OTA .lfdb');
    const folded = String(rossi[0]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    assert(folded.includes('agustin rossi'), `Pencarian accent-folded harus mencocokkan 'agustin rossi', dapat '${folded}'`);
    const linoDb = db.players['pl-flarj-6'];
    assert(linoDb && linoDb[1] === 'PE', `Samuel Lino (pl-flarj-6) harus berposisi PE (LW) dari POSICAO_REAL, dapat ${linoDb && linoDb[1]}`);
    const byPid = id => (D.scoutPool || []).find(r => r && r[19] === id);
    if (String(D.meta.currentDate || '').startsWith('2027-12-21') && !D.meta.preContractStatus.open && D.meta.preContractStatus.openAnyNonSplit) {
      const rLino = byPid('pl-flarj-6');
      const rGiay = byPid('pl-palmeiras-8');
      const rRossi = byPid('pl-flarj-0');
      const rAngulo = byPid('pl-penarol-uru-13');
      const rSatpaev = byPid('pl-burnley-ing-14');
      assert(rLino && rLino[1] === 'PE' && String(rLino[18]).split(',').includes('BOSMAN'), `Samuel Lino harus PE + BOSMAN, dapat ${rLino && rLino[1]} / ${rLino && rLino[18]}`);
      assert(rGiay && String(rGiay[18]).split(',').includes('BOSMAN'), `Agustín Giay harus BOSMAN (tanpa terblokir LAST_POS/REFUSE_DIST), dapat ${rGiay && rGiay[18]}`);
      assert(rRossi && String(rRossi[18]).split(',').includes('BOSMAN'), `Agustín Rossi harus BOSMAN, dapat ${rRossi && rRossi[18]}`);
      assert(rAngulo && String(rAngulo[18]).split(',').includes('BOSMAN'), `Luis Angulo harus BOSMAN, dapat ${rAngulo && rAngulo[18]}`);
      assert(rSatpaev && !String(rSatpaev[18]).split(',').includes('BOSMAN') && String(rSatpaev[18]).split(',').includes('EXP6'), `Dastan Satpaev (EN window tutup, 180d) harus EXP6 dan TIDAK BOSMAN, dapat ${rSatpaev && rSatpaev[18]}`);
      assert(rLino[17] > 20, `Samuel Lino BOSMAN 0€ tidak boleh terkena penalti flip -35 dari transfer berbayar, dapat flip=${rLino[17]}`);
    }
    // Verifikasi #22244 transferPolicy(seller, buyer): non-EU buyer='ok', EU buyer Div2 rep2 vs seller rep5 ='REFUSE'
    const polNonEu = T.transferPolicy({ id: 'x', pos: 'ATA', force: 80 }, 'ES', 'ID', 15, 20, null, 3, 5, 100, 20, 1, null, { division: 2 });
    const polEuSmall = T.transferPolicy({ id: 'x', pos: 'ATA', force: 80 }, 'ES', 'EN', 16, 20, null, 3, 5, 100, 40, 1, null, { division: 2 });
    assert.strictEqual(polNonEu.clubPolicy, 'ok', 'Buyer non-Eropa (ID) tidak boleh diblokir transferPolicy (#22244)');
    assert.strictEqual(polEuSmall.clubPolicy, 'refuse', 'Buyer Eropa div2 rep2 ke klub Eropa rep5 harus refuse (#22244)');

    // Regresi False Nine di Monte Carlo Universal (#47459 picker MA/ATA/SA, bukan slot 'CA' fiktif):
    const Q = global.LFEngine.quant;
    const f9Mc = Q.runUniversalFormationMonteCarlo(D.roster, {
      foreignCap: D.meta.foreignCap, userCountry: D.meta.country, repLevel: D.meta.repLevel, iterationsPerForm: 150,
    });
    const r433Mc = (f9Mc.rows || []).find(r => r.formation === '4-3-3');
    assert(r433Mc, 'Monte Carlo harus mengembalikan hasil formasi 4-3-3');
    assert(!r433Mc.bestFalseNine || ['MA', 'MO', 'ATA', 'A', 'SA'].includes(String(r433Mc.bestFalseNine.pos || '').toUpperCase()),
      `False Nine yang dipilih harus eligible (dapat ${JSON.stringify(r433Mc.bestFalseNine)})`);
  }

  // 14. Regresi Bytecode v9 Parity (#20962/#20975/#20988: Marking % MID, wrongFoot ZD/MC/PD, 3-5-2 rule 10/17, FX.shout, conversionMul, engineSec)
  {
    assert.strictEqual(C.RULE_SLOT_INFO[10].wildcard, true, 'rule 10 wildcard');
    assert.strictEqual(C.RULE_SLOT_INFO[17].wildcard, true, 'rule 17 wildcard');
    assert.strictEqual(T.slotCompatFactor('MC', 'LD', 10, null), 1, 'rule 10 tidak mengenakan OOP');

    const evZdWrong = T.evalPlayerForSlot({ id: 'z1', pos: 'ZD', foot: 'E', force: 85, s1: '', s2: '' }, 'ZD', false, 3, 2, true);
    const evZdRight = T.evalPlayerForSlot({ id: 'z2', pos: 'ZD', foot: 'D', force: 85, s1: '', s2: '' }, 'ZD', false, 3, 2, true);
    assert.strictEqual(evZdWrong.wrongFoot, false, 'CB tidak mendapat penalti kaki');
    assert.strictEqual(evZdRight.wrongFoot, false, 'ZD berkaki D di slot ZD (rule 2) tidak boleh wrongFoot');

    const evMcWrong = T.evalPlayerForSlot({ id: 'm1', pos: 'MC', foot: 'D', force: 85, s1: '', s2: '' }, 'MC', false, 3, 22, true);
    assert.strictEqual(evMcWrong.wrongFoot, false, 'MC tidak mendapat penalti kaki');

    const evPdWrong = T.evalPlayerForSlot({ id: 'p1', pos: 'PD', foot: 'E', force: 85, s1: '', s2: '' }, 'PD', false, 3, 19, true);
    assert.strictEqual(evPdWrong.wrongFoot, false, 'PD tidak mendapat penalti kaki');

    const powMarkL = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', marking: 'Light' });
    const powMarkVH = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', marking: 'Very Heavy' });
    assert.ok(powMarkVH.MID > powMarkL.MID * 1.07 && powMarkVH.MID < powMarkL.MID * 1.09,
      `Very Heavy marking harus +8% MID (dapat L=${powMarkL.MID}, VH=${powMarkVH.MID})`);
    assert.ok(powMarkL.engineSec && powMarkL.engineSec.MID < powMarkL.MID,
      'Scale-100 engineSec harus terkonversi ke skala raw bytecode (< Display MID)');

    const powNoSh = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', marking: 'Light' });
    const powEnc = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', marking: 'Light', shout: 'encourage' });
    const powCalm = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', marking: 'Light', shout: 'calm' });
    assert.ok(powEnc.DEF === powNoSh.DEF && powEnc.MID > powNoSh.MID && powEnc.ATK === powNoSh.ATK,
      'Encourage saat seri hanya menaikkan MID');
    assert.ok(powCalm.redProb < powNoSh.redProb && powCalm.DEF > powNoSh.DEF && powCalm.MID === powNoSh.MID && powCalm.ATK === powNoSh.ATK,
      'Calm saat seri menaikkan DEF dan mengurangi risiko kartu');

    const powCkS1 = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', cornerTaker: { pos: 'LD', s1: 'CRU', s2: '' } });
    const powCkNone = T.computeEngineSectorPower(D.bestXi, D.bestXi.formation, { style: 'Balanced', cornerTaker: { pos: 'LD', s1: '', s2: '' } });
    assert.ok(powCkS1.conversionMul > powCkNone.conversionMul * 1.02,
      'cornerTaker CRU (s1) harus memberi +3% conversionMul');
  }

  // Regresi Step 3 OTA 3.1.0: seasonPotCap pada wonderkids, trainAudit.seasonUpsideNames, & guard target 99
  {
    const zavoli = D.roster.find(p => /Zavoli/i.test(p.name));
    if (zavoli && zavoli.potCap === 97 && zavoli.age <= 28 && zavoli.gamesPlayed >= 15) {
      assert.strictEqual(zavoli.seasonPotCap && zavoli.seasonPotCap.status, 'projected');
      assert.strictEqual(zavoli.seasonPotCap.projected, 98, 'Zavoli 97 dengan avg >=7 harus diproyeksikan 98');
    }
    const loris = D.roster.find(p => /Loris/i.test(p.name));
    if (loris && loris.potCap === 98 && loris.age <= 28 && loris.gamesPlayed >= 15) {
      assert.strictEqual(loris.seasonPotCap && loris.seasonPotCap.projected, 98, 'Loris 98 harus tetap 98 (target 99 belum terbukti)');
    }
    assert.ok(Array.isArray(D.trainAudit && D.trainAudit.seasonUpsideNames), 'trainAudit.seasonUpsideNames harus array');
    const upWk = D.progression.wonderkids.find(w => w.projSeasonPotCap && w.projSeasonPotCap !== w.potCap);
    if (upWk) {
      assert.ok(Array.isArray(upWk.projSeasonCurve) && upWk.projSeasonCurve.length > 0, 'wonderkid skenario naik harus punya projSeasonCurve');
    }
  }

  console.log(
    `  PASS: Parse ${D.meta.parseSec}s | Skuad ${D.roster.length} | BestXI ${D.bestXi.avgScore} | ` +
    `MatchLog ${D.matchTelemetry.all.games} | Wonderkids ${D.progression.wonderkids.length} | 3-Save Rate +${tracked3.obsWeeklyRate}/pkn (${tracked3.paceStatus}).`
  );
}

function runStage3Playwright(savePath) {
  console.log('\n[Stage 3/3] Playwright Desktop + Mobile Overflow Verification...');
  const pyScript = path.join(REPO_ROOT, 'scripts', 'verify_ui.py');
  const runners = process.platform === 'win32' ? [['python', []], ['py', ['-3']]] : [['python3', []], ['python', []]];
  let lastErr = null;
  for (const [cmd, prefix] of runners) {
    const res = spawnSync(cmd, [...prefix, pyScript, savePath], { cwd: REPO_ROOT, stdio: 'inherit' });
    if (res.error && res.error.code === 'ENOENT') {
      lastErr = res.error;
      continue;
    }
    if (res.status !== 0) {
      throw new Error(`Playwright UI verification gagal (exit code ${res.status})`);
    }
    return;
  }
  throw lastErr || new Error('Interpreter Python untuk scripts/verify_ui.py tidak ditemukan.');
}

function main() {
  const args = process.argv.slice(2);
  const skipUi = args.includes('--skip-ui');
  const fileArg = args.find(a => !a.startsWith('--'));
  const savePath = resolveSavePath(fileArg);

  runStage1Syntax();
  runStage2Engine(savePath);
  if (!skipUi) runStage3Playwright(savePath);
  else console.log('\n[Stage 3/3] Playwright UI dilewati (--skip-ui).');

  console.log('\nALL LIGAFOOT OPTIMIZER E2E CHECKS PASSED!');
}

main();
