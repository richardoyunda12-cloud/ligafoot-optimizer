#!/usr/bin/env node
/**
 * LigaFoot Optimizer — Unified Verification Runner (R1)
 * Menjalankan syntax check, tes fitur v8.33–v8.37, dan suite Regresi inti.
 * Pakai:
 *   node scripts/verify_all.cjs           (cepat, ~2-5 dtk)
 *   node scripts/verify_all.cjs --full    (sertakan semua scripts/test_*.cjs)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const FULL = process.argv.includes('--full');
let passed = 0;

function ok(msg) { passed++; console.log('PASS:', msg); }
function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
  ok(msg);
}

// 1. Syntax check seluruh file JS app + Service Worker
function walkJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(fp));
    else if (ent.name.endsWith('.js')) out.push(fp);
  }
  return out;
}
const jsFiles = [...walkJs(path.join(ROOT, 'js')), path.join(ROOT, 'sw.js')];
for (const fp of jsFiles) {
  execFileSync(process.execPath, ['--check', fp], { stdio: 'inherit' });
}
ok(`syntax check lulus (${jsFiles.length} file JS)`);

// 2. Engine 4.0.0 + normalizeSkillPair + real Rooney Vanpersy
(function testEngineAndSkills() {
  global.window = global;
  global.self = global;
  ['config.js', 'utils.js', 'conditions.js', 'economy.js', 'tactics.js', 'tactics_matchup.js', 'tactics_training.js', 'roster.js'].forEach(f => {
    eval(fs.readFileSync(path.join(ROOT, 'js/engine', f), 'utf8'));
  });
  const C = global.LFEngine.config;
  const R = global.LFEngine.roster;
  global.__ORIG_TACTICS = global.LFEngine.tactics;
  global.__ORIG_UTILS = global.LFEngine.utils;

  assert(JSON.stringify(C.RED_MARK_MUL) === JSON.stringify({ light: 0.45, heavy: 0.5, veryHeavy: 1.2 }), 'RED_MARK_MUL OTA 4.0.0 eksak');
  assert(C.MAN_UP_BONUS === 0.35, 'MAN_UP_BONUS 0.35');
  assert(JSON.stringify(C.normalizeSkillPair('MA', 'ARM', 'MAR')) === '["ARM","DRI"]', 'normalizeSkillPair MA ARM/MAR -> ARM/DRI');
  assert(JSON.stringify(C.normalizeSkillPair('VOL', 'DES', 'VEL')) === '["DES","MAR"]', 'normalizeSkillPair VOL DES/VEL -> DES/MAR');
  assert(JSON.stringify(C.normalizeSkillPair('G', 'REF', 'FIN')) === '["REF","COL"]', 'normalizeSkillPair GK -> REF/COL');

  const sdbPath = path.join(ROOT, 'data/static_db.min.json.gz');
  if (fs.existsSync(sdbPath)) {
    const sdb = JSON.parse(zlib.gunzipSync(fs.readFileSync(sdbPath)).toString('utf8'));
    const rec = R.buildPlayerRecord(
      ['pl-ogol-95461-16', 19, 31, 2, 25200, 148887, { potCap: 65 }],
      sdb.players, false, 'ogol-95461', 'Sport Capixaba', 'BR', 2, 'pl-ogol-95461-16', false
    );
    assert(rec.name === 'Rooney Vanpersy' && rec.s1 === 'ARM' && rec.s2 === 'DRI', 'real Rooney Vanpersy -> PLY/DRI');
  }
})();

// 3. Google Drive multi-slot & fallback
async function testGDrive() {
  const prevWin = global.window;
  const store = {};
  global.window = { location: { origin: 'http://localhost', pathname: '/', hash: '', search: '' }, history: { replaceState() {} } };
  global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  eval(fs.readFileSync(path.join(ROOT, 'js/gdrive.js'), 'utf8'));
  const GD = global.window.LFGDrive;
  assert(GD.normalizeSlotTarget('ligafoot_slot3.ligafoot').canonical === 'ligafoot_slot3', 'GDrive normalisasi .ligafoot -> slot3');
  assert(GD.normalizeSlotTarget('slot4').canonical === 'ligafoot_slot4', 'GDrive normalisasi slot4');
  const q3 = GD.buildDriveSaveQuery('all', 'ligafoot_slot3.ligafoot');
  assert(q3.includes('ligafoot_slot3.json.gz') && q3.includes("not name contains '.zip'"), 'GDrive query slot3 dukung .json.gz & tolak .zip');
  global.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({ files: [
      { id: '1', name: 'ligafoot_slot1.json.gz', modifiedTime: '2026-12-28T10:00:00Z' },
      { id: '2', name: 'ligafoot_slot10.json.gz', modifiedTime: '2026-12-28T11:00:00Z' },
      { id: '3', name: 'ligafoot_slot1.zip', modifiedTime: '2026-12-28T12:00:00Z' },
    ] }),
  });
  const list = await GD.listSavesInFolder('tok', 'all', 'ligafoot_slot1');
  assert(list.length === 1 && list[0].id === '1', 'GDrive filter slot1 tidak salah ambil slot10/.zip');
  global.window = prevWin;
}

// 4. Storage multi-slot, non-destructive staleOta & MC cache
async function testStorage() {
  const prevWin = global.window;
  global.window = {};
  const idb = new Map();
  global.indexedDB = {
    open() {
      const req = {};
      setTimeout(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          transaction() {
            const tx = {
              error: null,
              objectStore: () => ({
                get(k) { const r = {}; setTimeout(() => { r.result = idb.get(k); r.onsuccess && r.onsuccess(); }, 0); return r; },
                put(v, k) { idb.set(k, v); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); },
                delete(k) { idb.delete(k); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); },
                getAllKeys() { const r = {}; setTimeout(() => { r.result = Array.from(idb.keys()); r.onsuccess && r.onsuccess(); }, 0); return r; },
              }),
            };
            return tx;
          },
        };
        req.onsuccess && req.onsuccess({ target: { result: db } });
      }, 0);
      return req;
    },
  };
  eval(fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8'));
  const ST = global.window.LFStorage;
  await ST.saveLastDashboard({ meta: { teamName: 'Klub A', currentDate: '2032-12-01', budget: 100 } }, { fileName: 'ligafoot_slot1.json.gz', source: 'gdrive' });
  await ST.saveLastDashboard({ meta: { teamName: 'Klub B', currentDate: '2032-12-10', budget: 250 } }, { fileName: 'ligafoot_slot3.json.gz', source: 'gdrive' });
  assert((await ST.getSlotDashboard('slot1')).data.meta.teamName === 'Klub A', 'Storage slot1 & slot3 independen');
  assert((await ST.getSlotDashboard('slot1', 'other-ota')).staleOta === true, 'Storage staleOta tidak menghapus cache');
  await ST.saveMcCache('univ', 'k1', { snapshot: { best: { formation: '3-4-1-2' } }, result: { ok: 1 } });
  assert((await ST.getMcCache('univ', 'k1')).payload.snapshot.best.formation === '3-4-1-2', 'Storage MC cache persisten');
  global.window = prevWin;
}

// 5. UI logic: resolveNavGroup, Dual Sort, Training Queue, Watchlist Triggers, Beranda sync
function testUiLogic() {
  const vm = require('vm');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/ui/core.js'), 'utf8');
  vm.runInThisContext(coreSrc.slice(coreSrc.indexOf('function resolveNavGroup'), coreSrc.indexOf('\nfunction goToView')));
  assert(resolveNavGroup('t2') === 'form' && resolveNavGroup('t3', 't3-xi') === 'form', 'Nav: t2 & t3-xi -> form');
  assert(resolveNavGroup('t3', 't3-squad') === 'squad' && resolveNavGroup('t5', 't5-ov') === 'more', 'Nav: squad & more tepat');

  const sSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout.js'), 'utf8');
  vm.runInThisContext(sSrc.slice(sSrc.indexOf('function cmpScoutKey'), sSrc.indexOf('\n  filtered.sort')));
  const mk = (n, pot, price, smart = 1, sal = 200) => ({ n, r: [n, 'MA', 20, 'D', 'CO', 50, pot, pot, 'ARM', 'DRI', 5, 0, sal, price, price, 200], estBuy: price, isBosman: false, smartScore: smart, roiPct: 1, estProfit: 1, upgradeScore: 1 });
  const sorted = [mk('A', 80, 900), mk('B', 80, 300), mk('C', 75, 100)].sort((a, b) => cmpScoutKey(a, b, 'POTCAP') || cmpScoutKey(a, b, 'CHEAP')).map(x => x.n);
  assert(sorted.join(',') === 'B,A,C', 'Dual Sort POTCAP -> CHEAP tepat');
  const cheapPot = [mk('Low', 6, 25), mk('Gem', 85, 80000), mk('Mid', 70, 200000)].sort((a, b) => cmpScoutPrimaryBucket(a, b, 'CHEAP') || cmpScoutKey(a, b, 'POTCAP')).map(x => x.n);
  assert(cheapPot.join(',') === 'Gem,Low,Mid', 'Dual Sort bucket CHEAP -> POTCAP tepat');
  const smartCheap = [mk('Exp', 80, 900000, 84.2), mk('Val', 80, 150000, 81.0), mk('Top', 85, 500000, 90.0)].sort((a, b) => cmpScoutPrimaryBucket(a, b, 'SMART') || cmpScoutKey(a, b, 'CHEAP')).map(x => x.n);
  assert(smartCheap.join(',') === 'Top,Val,Exp', 'Dual Sort bucket SMART -> CHEAP tepat');
  const salSort = [mk('Hi', 75, 100000, 1, 90000), mk('Lo', 75, 100000, 1, 15000), mk('Md', 75, 100000, 1, 40000)].sort((a, b) => cmpScoutKey(a, b, 'SALARY_ASC')).map(x => x.n);
  assert(salSort.join(',') === 'Lo,Md,Hi', 'Sort SALARY_ASC tepat');

  const ls = {};
  global.localStorage = { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); } };
  global.D = { meta: { userId: 'u1' }, roster: [], scoutPool: [] };
  global.showToast = () => {};
  global.renderTrainingAudit = () => {};
  const sqSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab4_squad.js'), 'utf8');
  vm.runInThisContext(sqSrc.slice(sqSrc.indexOf('function getTrainQueueKey()'), sqSrc.indexOf('\nfunction renderTrainingAudit()')));
  addToTrainQueue('p1', 'One', 'MC');
  addToTrainQueue('p2', 'Two', 'ATA');
  moveTrainQueue(1, -1);
  assert(getTrainQueue()[0].id === 'p2', 'Training Queue reorder bekerja');

  global.shortlistMap = { s1: { savedPrice: 500000, savedForce: 40, wasBosman: false, wasUnh: false } };
  global.D = { meta: { userId: 'u1' }, roster: [], scoutPool: [['X', 'CB', 22, 'D', 'FR', 40, 70, 70, 'DES', 'MAR', 5, 0, 1000, 0, 0, 90, 'Club', 100, 'BOSMAN', 's1']] };
  global.getCartMetrics = () => ({ projBudget: 5e6, projForeign: 1 });
  global.enrichScoutRow = r => ({ estBuy: r[14], isBosman: (r[18] || '').includes('BOSMAN'), flags: r[18] || '' });
  global.fmtM = v => '€' + v;
  const sBpSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_blueprint.js'), 'utf8');
  vm.runInThisContext(sBpSrc.slice(sBpSrc.indexOf('function getWatchlistTriggers()'), sBpSrc.indexOf('\nfunction openTryInXiSheet(')));
  assert(getWatchlistTriggers().length === 1 && getWatchlistTriggers()[0].msg.includes('Bosman'), 'Watchlist trigger Bosman terdeteksi');

  // Beranda Stage-2 sync
  global.window = { LFEngine: { config: { PLAY_STYLE_LABELS: {} }, tactics: { buildSkillContextSignature: () => 'sig' }, quant: { classifyComparisonVerdict: () => ({ label: 'T', reason: 'R' }) } } };
  global.LFEngine = global.window.LFEngine;
  global.fmtForm = f => f;
  global.D = { meta: { playStyle: 'Balanced', currentDate: '2032-12-11' }, formCompare: [] };
  global.getLatestMcSnapshot = () => ({
    signature: 'sig', totalMatches: 1000, iterationsPerForm: 200, rows: [], comparison: null, comparisonVerdict: null, scenarioBest: null,
    lancesVerification: { runsPerCandidate: 80, ordersApplied: 2, top5: [{ formation: '3-4-1-2', style: 'Offensive', winPct: 48.8, avgEndEnergy: 77.5 }, { formation: '3-5-2', style: 'Balanced', winPct: 47.1, avgEndEnergy: 81 }] },
    best: { formation: '3-4-1-2', bestStyle: 'Offensive', winPct: 48.8, xPts: 1.68, avgEndEnergy: 77.5, verifiedFullSim: true, ordersApplied: 2 },
  });
  const t1Src = fs.readFileSync(path.join(ROOT, 'js/ui/tab1_command.js'), 'utf8');
  vm.runInThisContext(t1Src.slice(t1Src.indexOf('function resolvePlanHomeStrategy()'), t1Src.indexOf('\nfunction openPlanWhyModal()')));
  const plan = resolvePlanHomeStrategy();
  assert(plan.mainForm === '3-4-1-2' && plan.altForm === '3-5-2', 'Beranda sinkron Stage-2 #1 & #2');

  // Dynamic Board Payroll Status (cheap club vs Zaragoza-scale deficit club)
  const sDataSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_data.js'), 'utf8');
  global.window = { LFEngine: { config: { PRECONTRACT_BOARD_MONTHS: 12 }, economy: { preContractBoardCheck: (b, s) => ({ allowed: b >= Math.round(s * 12), requiredReserve: Math.round(s * 12), shortfall: s, months: 12 }) } } };
  global.LFEngine = global.window.LFEngine;
  vm.runInThisContext(sDataSrc.slice(sDataSrc.indexOf('function getBoardPayrollStatus()'), sDataSrc.indexOf('\nfunction enrichScoutRow(')));
  global.D = { meta: { budget: 8587534 }, cashflow: { monthlyNet: -672307, totalPayrollAll: 1124711, adsMeta: { occPct: 49.3 }, estTickets: 388910 }, roster: [{ id: 'r1', name: 'Bench', pos: 'ATA', salary: 90000, age: 32, declineAge: 32, contractDays: 40, decision: { label: 'Evaluasi Jual' } }], bestXi: { xi: [] } };
  const bpZ = getBoardPayrollStatus();
  assert(bpZ.status === 'tight' && bpZ.headroom > 0 && !bpZ.checkSalary(70400, 1.0).allowed, 'Board Zaragoza blokir Esvin €70.4K');
  global.D = { meta: { budget: 300000 }, cashflow: { monthlyNet: -10000, totalPayrollAll: 45000, adsMeta: { occPct: 80 } }, roster: [], bestXi: { xi: [] } };
  const bpCheap = getBoardPayrollStatus();
  assert(bpCheap.status === 'open' && bpCheap.headroom === 15000 && bpCheap.checkSalary(10000, 1.2).allowed, 'Board klub murah dinamis (headroom €15K > 12% payroll)');

  // Dynamic foreign-player rule (ES Div 2/1, ID Div 1, AU Div 1)
  const T = global.__ORIG_TACTICS;
  const U = global.__ORIG_UTILS;
  global.window = { LFEngine: { tactics: T, utils: U } };
  global.LFEngine = global.window.LFEngine;
  vm.runInThisContext(sDataSrc.slice(sDataSrc.indexOf('function getForeignRuleInfo()'), sDataSrc.indexOf('\nfunction getCartMetrics()')));
  const esD2 = T.resolveForeignRule({ country: 'ES', tier: 2, euRules: true });
  global.D = { meta: { country: 'ES', division: 2, xiForeignRule: esD2, xiForeignCap: esD2.max, foreignCap: esD2.max, foreignMax: esD2.max, foreignLimitActive: true } };
  assert(getForeignRuleInfo().cap === 2 && !isTargetForeign({ nationality: 'FR' }) && isTargetForeign({ nationality: 'VE' }) && isTargetForeign({ nationality: 'EN' }), 'ES Div 2: cap 2, FR bebas EU, VE/EN Non-EU');
  const esD1 = T.resolveForeignRule({ country: 'ES', tier: 1, euRules: true });
  assert(esD1.max === 3, 'ES Div 1: cap 3');
  const idD1 = T.resolveForeignRule({ country: 'ID', tier: 1 });
  global.D = { meta: { country: 'ID', division: 1, xiForeignRule: idD1, xiForeignCap: idD1.field, foreignCap: idD1.field, foreignMax: idD1.max, foreignLimitActive: true } };
  assert(getForeignRuleInfo().cap === 7 && !isTargetForeign({ nationality: 'ID' }) && isTargetForeign({ nationality: 'FR' }), 'ID Div 1: cap 7, ID lokal, FR asing');
  const auD1 = T.resolveForeignRule({ country: 'AU', tier: 1 });
  global.D = { meta: { country: 'AU', division: 1, xiForeignRule: auD1, xiForeignCap: auD1.max, foreignCap: auD1.max, foreignMax: auD1.max, foreignLimitActive: true } };
  assert(!isTargetForeign({ nationality: 'NZ' }) && isTargetForeign({ nationality: 'BR' }), 'AU Div 1: NZ exempt bebas, BR asing');
}

// 6. CSS files existence & balanced braces check (mendukung styles.css maupun css/*.css)
function testCssIntegrity() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const links = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(m => m[1]);
  assert(links.length >= 1, `index.html memuat ${links.length} stylesheet`);
  for (const href of links) {
    const fp = path.join(ROOT, href);
    assert(fs.existsSync(fp), `CSS ada: ${href}`);
    assert(sw.includes(href), `sw.js meng-cache: ${href}`);
    const css = fs.readFileSync(fp, 'utf8');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      if (depth < 0) break;
    }
    assert(depth === 0, `CSS kurung kurawal seimbang: ${href}`);
  }
}

(async () => {
  await testGDrive();
  await testStorage();
  testUiLogic();
  testCssIntegrity();

  // Existing regression suites
  const coreSuites = ['test_ota_skill_adapt.cjs', 'test_skill_recommendations.cjs', 'test_ota_400.cjs'];
  const suites = FULL
    ? fs.readdirSync(__dirname).filter(f => f.startsWith('test_') && f.endsWith('.cjs')).sort()
    : coreSuites.filter(f => fs.existsSync(path.join(__dirname, f)));

  for (const s of suites) {
    execFileSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit' });
    ok(`suite: ${s}`);
  }

  console.log(`\nALL VERIFY_ALL CHECKS PASSED (${passed} checks)!`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
