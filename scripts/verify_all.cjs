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
  global.__ORIG_CONFIG = global.LFEngine.config;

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

    // v8.38.10: Trained skills (dyn.ms), trained weak foot (dyn.fx/fp), swapped main pos (dyn.mp)
    const banuBase = R.buildPlayerRecord(
      { id: 'pl-bacau-rom-7', age: 18, force: 59, contractYears: 2, salary: 10000, marketValue: 500000 },
      sdb.players, true, 'real-zaragoza', 'Real Zaragoza', 'ES', 2, 'pl-bacau-rom-7', false
    );
    const banuTrained = R.buildPlayerRecord(
      { id: 'pl-bacau-rom-7', age: 18, force: 59, contractYears: 2, salary: 10000, marketValue: 500000, ms: 'CAB|DES', skn: 2, mp: 'ZE' },
      sdb.players, true, 'real-zaragoza', 'Real Zaragoza', 'ES', 2, 'pl-bacau-rom-7', false
    );
    assert(banuBase.s1 === 'MAR' && banuBase.s2 === 'DES' && !banuBase.ms, 'Banu baseline static skills MAR/DES');
    assert(
      banuTrained.s1 === 'CAB' && banuTrained.s2 === 'DES' && banuTrained.ms === 'CAB|DES'
      && banuTrained.pos === 'ZE' && banuTrained.swappedMain === true
      && banuTrained.stackPct === global.LFEngine.tactics.evalSkillStacking('ZE', 'CAB', 'DES').stackPct,
      'Banu trained ms=CAB|DES & mp=ZE overrides static_db + recalculates stackPct'
    );
    const perlaTrained = R.buildPlayerRecord(
      { id: 'pl-tm-6571-24', age: 17, force: 65, contractYears: 2, salary: 10000, marketValue: 500000, fx: 1, fp: 42 },
      sdb.players, true, 'real-zaragoza', 'Real Zaragoza', 'ES', 2, 'pl-tm-6571-24', false
    );
    assert(perlaTrained.foot === 'A' && perlaTrained.fx === true && perlaTrained.fp === 42, 'Perla fx=1 overrides foot->A & preserves fp');

    // v8.38.11: 4.0.0 club levels, refusal rules (Relja Obrić, rulesForce, refusesDistanceFree), & sameGender
    assert(sdb.clubs['real-zaragoza'][3] === 11 && sdb.clubs.atalanta[3] === 18, 'static_db synced club levels: real-zaragoza=11, atalanta=18');
    const prevRs = C._activeRealScale;
    const prevCv = C._activeFieldCurve;
    C._activeRealScale = true;
    C._activeFieldCurve = 3;
    const T = global.LFEngine.tactics;
    const obric = { id: 'pl-atalanta-it-24', pos: 'ZE', age: 22, force: 71, nationality: 'SI' };
    const obEx = { buyerId: 'real-zaragoza', buyerRep: 40, buyerDiv: 3, avgTop11: 31, ctLevel: 4, contSlack: 0, rankInClub: 18 };
    const obPol = T.userBuyPolicy(obric, 'IT', 'ES', 18, 13, 40, 3, [], 3, false, obEx);
    const obPers = T.buyPersuadable(obric, 'IT', 'ES', 18, 13, obPol, obEx);
    assert(obPol.status === 'REFUSE' && obPol.code === 'REFUSE_DIST' && obPers === true, 'Relja Obrić Atalanta(18)->Zaragoza(13, econDiv=3) REFUSE_DIST & PERSUADE');
    const freeFar = { id: 'pl-free-jp-1', pos: 'MC', age: 22, force: 55, nationality: 'JP' };
    const freeFarPol = T.userBuyPolicy(freeFar, 'JP', 'ES', 0, 13, 40, 3, null, 3, true, { ...obEx, isUnattached: true });
    assert(freeFarPol.status === 'REFUSE' && freeFarPol.code === 'REFUSE_DIST', 'refusesDistanceFree blocks distant FREE agent for econDiv=3');
    const ea72 = { id: 'pl-es-72', pos: 'ATA', age: 24, force: 72, nationality: 'ES' };
    const ea72Pol = T.userBuyPolicy(ea72, 'ES', 'ES', 13, 13, 40, 3, [], 3, false, obEx);
    assert(ea72Pol.status === 'OK' && ea72Pol.code === 'OK', 'fieldCurve=3: rulesForce(legacyForce(72))=44 <= ceil(45) -> OK');
    const highStar = { id: 'pl-es-80', pos: 'ATA', age: 24, force: 80, nationality: 'ES' };
    const hsPol3 = T.userBuyPolicy(highStar, 'ES', 'ES', 13, 13, 40, 3, [], 3, false, obEx);
    assert(hsPol3.status === 'REFUSE' && hsPol3.code === 'REFUSE_LVL', 'fieldCurve=3: EA 80 -> legacy 51 > ceil(45) -> REFUSE_LVL');
    C._activeFieldCurve = 2;
    const hsPol2 = T.userBuyPolicy(highStar, 'ES', 'ES', 13, 13, 40, 3, [], 3, false, obEx);
    assert(hsPol2.status === 'OK' && hsPol2.code === 'OK', 'fieldCurve=2: rulesForce(legacyForce(80))=40 <= ceil(45) -> OK');
    C._activeRealScale = prevRs;
    C._activeFieldCurve = prevCv;
    assert(
      C.AFFINITY_CLUSTERS.some(c => c.includes('IT') && c.includes('AR'))
      && !C.AFFINITY_CLUSTERS.some(c => c.includes('DE') && c.includes('NL')),
      'AFFINITY_CLUSTERS matches 4.0.0 bytecode (IT+AR/UY/BR, no DE+NL cluster)'
    );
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
  const sal3ySort = [
    Object.assign(mk('Ceil2x', 75, 100000, 1, 95000), { sal3y: 180500 }),
    Object.assign(mk('Normal', 75, 100000, 1, 110000), { sal3y: 104500 }),
  ].sort((a, b) => cmpScoutKey(a, b, 'SALARY_ASC')).map(x => x.n);
  assert(sal3ySort.join(',') === 'Normal,Ceil2x', 'Sort SALARY_ASC pakai sal3y (CEIL_2X akurat)');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(/<select id="s-sort2"[^>]*>\s*<option value="NONE"/.test(htmlSrc) && /<select id="s-sort2-mob"[^>]*>\s*<option value="NONE"/.test(htmlSrc), 'Sort 2 default NONE (opsional) di desktop & mobile');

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

  // Rekomendasi Pintar v2: starter baseline, Board guard, no foreign penalty, ETA/age priority
  global.EXACT_CAT = { G: 0, LD: 1, LE: 1, ZD: 1, ZE: 1, VOL: 2, MC: 2, MD: 2, ME: 2, MA: 2, PD: 3, PE: 3, SA: 3, ATA: 3 };
  global.SLOT_FOOT_PREF = { LD: 'D', LE: 'E', PD: 'D', PE: 'E', MD: 'D', ME: 'E' };
  global.cartOut = {}; global.cartIn = {}; global.cartInBosman = {}; global.cartBIn = {};
  global.isBosmanTarget = r => String(r[18] || '').includes('BOSMAN');
  global.getActivePlannedPlayStyle = () => 'Balanced';
  global.findBestReplacement = () => null;
  global.window = { LFEngine: { config: { DECLINE_AGE_BY_CAT: { 0: 35, 1: 33, 2: 32, 3: 32, 4: 32 }, _activeRealScale: false }, tactics: T, utils: U } };
  global.LFEngine = global.window.LFEngine;
  vm.runInThisContext(sDataSrc.slice(sDataSrc.indexOf('let _rosterCacheRef = null;'), sDataSrc.indexOf('\nfunction findBestReplacement(')));
  vm.runInThisContext(sDataSrc.slice(sDataSrc.indexOf('function enrichScoutRow('), sDataSrc.indexOf('\nfunction renderCompactScoutBadges(')));
  const esRule = T.resolveForeignRule({ country: 'ES', tier: 2, euRules: true });
  const maStarter = { id: 's1', name: 'Starter MA', pos: 'MA', age: 19, foot: 'D', force: 68, stackPct: 0 };
  const maBench = { id: 'b1', name: 'Bench MA', pos: 'MA', age: 33, foot: 'D', force: 44, stackPct: 0 };
  global.D = {
    meta: { country: 'ES', division: 2, budget: 10000000, payroll: 900000, userTeamLevel: 12, ctLevel: 2, xiForeignRule: esRule, xiForeignCap: 2, foreignCap: 2, foreignMax: 2, foreignLimitActive: true },
    roster: [maStarter, maBench],
    bestXi: { avgScore: 65, xi: [{ slotPos: 'MA', player: maStarter }] },
    holePositions: [],
  };
  assert(getStarterBaselineEff('MA') >= 65, 'Smart v2 starter baseline abaikan cadangan F44');
  const cmV2 = { projBudget: 10000000, buyingPower: 10000000, projForeign: 2 };
  const bpOk = { months: 12, monthlyNet: 0, checkSalary: () => ({ allowed: true, reqCash: 0, extraNeedMonthly: 0, cashGap: 0 }) };
  const bpNo = { months: 12, monthlyNet: 0, checkSalary: () => ({ allowed: false, reqCash: 9e7, extraNeedMonthly: 1e5, cashGap: 8e7 }) };
  const rowEU = ['EU Player', 'ZD', 20, 'D', 'FR', 66, 80, 80, 'DES', 'MAR', 5, 0, 50000, 2000000, 2000000, 365, 'Club', 50, '', 'id_eu', 0, 4000000, 5];
  const rowNonEU = ['NonEU Player', 'ZD', 20, 'D', 'BR', 66, 80, 80, 'DES', 'MAR', 5, 0, 50000, 2000000, 2000000, 365, 'Club', 50, '', 'id_ne', 0, 4000000, 5];
  const rowVet = ['Vet Player', 'ZD', 33, 'D', 'FR', 66, 66, 66, 'DES', 'MAR', 5, 0, 50000, 2000000, 2000000, 365, 'Club', 50, '', 'id_vt', 0, 2000000, 0];
  const sOk = enrichScoutRow(rowEU, cmV2, bpOk);
  const sNo = enrichScoutRow(rowEU, cmV2, bpNo);
  const sNe = enrichScoutRow(rowNonEU, cmV2, bpOk);
  const sVt = enrichScoutRow(rowVet, cmV2, bpOk);
  assert(sNo.smartScore < sOk.smartScore - 20, 'Smart v2 penalti berat Board ✗');
  assert(sOk.smartScore === sNe.smartScore, 'Smart v2 tanpa penalti kuota asing (EU === Non-EU)');
  assert(sOk.smartScore > sVt.smartScore + 20, 'Smart v2 utamakan muda ETA cepat vs veteran 33th');

  // Pitch layout parity across ALL 31 official formations (#61615 slotCoords 300x450)
  const t3Src = fs.readFileSync(path.join(ROOT, 'js/ui/tab3_tactics.js'), 'utf8');
  const C0 = global.__ORIG_CONFIG;
  global.fmtPos = p => C0.POS_EN[p] || p;
  vm.runInThisContext(t3Src.slice(t3Src.indexOf('function computeOfficialPitchLayout('), t3Src.indexOf('\nfunction renderTab3Pitch()')));
  const allForms = Object.keys(C0.FORMATIONS);
  assert(allForms.length === 31, '31 formasi resmi tersedia di config.js');
  let overlapCnt = 0, oobCnt = 0;
  for (const fk of allForms) {
    const slots = C0.FORMATIONS[fk];
    const rids = C0.FORMATION_RULE_SLOTS[fk];
    const xi = slots.map((slot, i) => {
      const rid = rids[i];
      const ri = C0.RULE_SLOT_INFO[rid] || {};
      return { slot, ruleId: rid, sectorCode: ri.sec || 'M', wildcard: Boolean(ri.wildcard) };
    });
    const pl = computeOfficialPitchLayout(fk, xi);
    if (pl.length !== 11) oobCnt++;
    for (const item of pl) {
      if (item.xPct < 12 || item.xPct > 88 || item.yPct < 8.5 || item.yPct > 92) oobCnt++;
    }
    for (let i = 0; i < pl.length; i++) {
      for (let j = i + 1; j < pl.length; j++) {
        if (Math.abs(pl[i].xPct - pl[j].xPct) < 15 && Math.abs(pl[i].yPct - pl[j].yPct) < 9.5) overlapCnt++;
      }
    }
  }
  assert(oobCnt === 0 && overlapCnt === 0, `Semua 31 formasi valid & 0 overlap (oob=${oobCnt}, ov=${overlapCnt})`);

  const buildPl = fk => computeOfficialPitchLayout(fk, C0.FORMATIONS[fk].map((slot, i) => {
    const rid = C0.FORMATION_RULE_SLOTS[fk][i];
    const ri = C0.RULE_SLOT_INFO[rid] || {};
    return { slot, ruleId: rid, sectorCode: ri.sec || 'M', wildcard: Boolean(ri.wildcard) };
  }));
  const p352 = buildPl('3-5-2');
  const byL = (arr, l) => arr.find(x => x.slotLabel === l);
  assert(byL(p352, 'CAM').yPct < byL(p352, 'LWB').yPct && byL(p352, 'LWB').yPct < byL(p352, 'CDM').yPct && byL(p352, 'CB').xPct === 50, '3-5-2: CAM < LWB/RWB < CDM & CB tengah');
  const p433 = buildPl('4-3-3');
  assert(byL(p433, 'LW').yPct > byL(p433, 'ST').yPct && byL(p433, 'RW').yPct > byL(p433, 'ST').yPct, '4-3-3: LW/RW melengkung di belakang ST');
  const p3421 = buildPl('3-4-2-1');
  assert(Math.abs(byL(p3421, 'CAM').yPct - byL(p3421, 'SS').yPct) < 1 && byL(p3421, 'ST').yPct < byL(p3421, 'CAM').yPct && Math.abs(byL(p3421, 'CDM').xPct - byL(p3421, 'CM').xPct) > 15, '3-4-2-1: CAM+SS sejajar & CDM+CM berdampingan');
  const p4312 = buildPl('4-3-1-2');
  assert(byL(p4312, 'SS').yPct > byL(p4312, 'ST').yPct, '4-3-1-2: SS di belakang duet ST');
  const p532 = buildPl('5-3-2');
  assert(byL(p532, 'LWB').yPct < byL(p532, 'CB').yPct && byL(p532, 'RWB').yPct < byL(p532, 'CB').yPct, '5-3-2: LWB/RWB maju di depan 3 CB');
  const pAlas = buildPl('4-2-3-1 Alas');
  assert(Boolean(byL(pAlas, 'LM')) && Boolean(byL(pAlas, 'RM')), '4-2-3-1 Alas: label LM/RM');
  // All 2-CB formations must split CBs left & right (never stacked vertically at x=35%)
  let cbSplitBad = 0;
  for (const fk of allForms) {
    const pl = buildPl(fk);
    const cbs = pl.filter(x => x.pos === 'ZD' || x.pos === 'ZE');
    if (cbs.length === 2 && Math.abs(cbs[0].xPct - cbs[1].xPct) < 20) cbSplitBad++;
    if (cbs.length === 3 && (cbs.some(x => x.xPct < 35) === false || cbs.some(x => x.xPct > 65) === false)) cbSplitBad++;
  }
  assert(cbSplitBad === 0, `Semua 31 formasi CB terpisah kiri/kanan (bad=${cbSplitBad})`);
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
  const cssBase = fs.readFileSync(path.join(ROOT, 'css/01_base_components.css'), 'utf8');
  const cssMob = fs.readFileSync(path.join(ROOT, 'css/02_shell_mobile.css'), 'utf8');
  const coreJs = fs.readFileSync(path.join(ROOT, 'js/ui/core.js'), 'utf8');
  assert(cssBase.includes('body.has-cart-bar main') && cssBase.includes('env(safe-area-inset-bottom'), '01_base_components.css punya clearance sticky cart & safe-area');
  assert(cssMob.includes('body.has-cart-bar main') && cssMob.includes('env(safe-area-inset-bottom') && cssMob.includes('#sub-t3-squad .card'), '02_shell_mobile.css punya clearance mobile Audit Skuad & sticky cart');
  assert(coreJs.includes("classList.add('has-cart-bar')") && coreJs.includes("classList.remove('has-cart-bar')"), 'core.js toggle class has-cart-bar pada renderStickyCartBar');

  // v8.38.11: Pasar UI filter leak guards
  const sdJs = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_data.js'), 'utf8');
  const sJs = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout.js'), 'utf8');
  const scJs = fs.readFileSync(path.join(ROOT, 'js/engine/scout.js'), 'utf8');
  assert(sdJs.includes("fl.includes('SOLD_LOCK')") && sdJs.includes("fl.includes('ON_LOAN')"), 'isBlockedTransfer blocks SOLD_LOCK & ON_LOAN');
  assert(sdJs.includes('bosmanBonus <= remCash') && sdJs.includes('bpObj.budget - bosmanBonus'), 'BOSMAN checks signing bonus against cash & Board');
  assert(sJs.includes("setChk('s-only-reach', true);") && sJs.includes('!item.postBuyBoardOk'), 'BOSMAN preset keeps onlyReach & Lolos Board enforces postBuyBoardOk');
  assert(scJs.includes('isFemaleTeam(') && scJs.includes('isFemalePlayer(') && scJs.includes("flagsBuf.push('ON_LOAN')"), 'scout.js filters female clubs/players & flags ON_LOAN');

  // v8.38.12: Cross-tab leak guards (Beranda, Blueprint, Formasi) + SOLD_LOCK + preContracts Board parity
  const t1Js = fs.readFileSync(path.join(ROOT, 'js/ui/tab1_command.js'), 'utf8');
  const bpJs = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_blueprint.js'), 'utf8');
  const t3Js = fs.readFileSync(path.join(ROOT, 'js/ui/tab3_tactics.js'), 'utf8');
  const rosJs = fs.readFileSync(path.join(ROOT, 'js/engine/roster.js'), 'utf8');
  assert(t1Js.includes('isBlockedTransfer(r)') && t1Js.includes('bosmanBonus') && t1Js.includes('bp.budget - bosmanBonus'), 'tab1_command.js uses isBlockedTransfer & checks Bosman bonus/Board');
  assert(bpJs.includes('!isBlockedTransfer(r)'), 'tab7_scout_blueprint.js uses !isBlockedTransfer(r)');
  assert(t3Js.includes('isBlockedTransfer(r)') && t3Js.includes('enrichScoutRow(r, cm, bp)') && t3Js.includes('postBuyBoardOk'), 'tab3_tactics.js uses isBlockedTransfer, enrichScoutRow & Board check');
  assert(rosJs.includes('clubHistory = (Array.isArray(dyn.clubHistory)'), 'roster.js extracts clubHistory for AI players');
  assert(scJs.includes('soldByUserLockUntil(p, userId, curDateStr)') && scJs.includes("flagsBuf.push('SOLD_LOCK')"), 'scout.js computes SOLD_LOCK for AI & Free players');
  assert(sdJs.includes('pendingPreSal') && sdJs.includes('effectiveMonthlyNet'), 'tab7_scout_data.js subtracts pending preContracts salary in Board check');
}

function testV83812Parity() {
  const vm = require('vm');
  // Load engine modules in sandbox
  const sandbox = {
    console, Math, Date, Number, String, Boolean, Array, Object, Set, Map, JSON,
    Intl, RegExp, Error, isFinite, isNaN, parseInt, parseFloat,
    globalThis: null, window: null,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['config.js', 'utils.js', 'conditions.js', 'economy.js', 'tactics.js', 'tactics_matchup.js', 'tactics_training.js', 'roster.js', 'scout.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/engine', f), 'utf8'), ctx, { filename: f });
  }
  const LF = sandbox.LFEngine;

  // 1) roster.js preserves clubHistory on !isUserTeam
  const recentDyn = {
    id: 'p_sold_recent', name: 'Sold Recent', pos: 'MC', age: 23, force: 55, potCap: 70,
    contractYears: 1, contractDays: 120, salary: 20000, marketValue: 500000,
    clubHistory: [{ date: '2028-08-13', club: 'Real Zaragoza', clubId: 'real-zaragoza', fee: 700000, ct: 180 }],
  };
  const oldDyn = {
    id: 'p_sold_old', name: 'Sold Old', pos: 'MC', age: 24, force: 55, potCap: 70,
    contractYears: 1, contractDays: 120, salary: 20000, marketValue: 500000,
    clubHistory: [{ date: '2027-01-01', club: 'Real Zaragoza', clubId: 'real-zaragoza', fee: 500000, ct: 180 }],
  };
  const rRecent = LF.roster.buildPlayerRecord(recentDyn, {}, false, 'other-club', 'Other Club', 'ES');
  const rOld = LF.roster.buildPlayerRecord(oldDyn, {}, false, 'other-club', 'Other Club', 'ES');
  assert(Array.isArray(rRecent.clubHistory) && rRecent.clubHistory.length === 1, 'roster.js keeps clubHistory on !isUserTeam');

  // 2) scout.js flags SOLD_LOCK & clears BOSMAN for <365d sold players, leaves >365d unlocked
  const fakeSave = {
    season: 2,
    currentDate: '2029-01-30',
    world: { year: 2028, comps: {}, extra: { rc: { splitMade: 2027 } } },
    userTeamId: 'real-zaragoza',
    compactTeams: {
      'real-zaragoza': { id: 'real-zaragoza', name: 'Real Zaragoza', country: 'ES', league: 'laLiga2', reputation: 40, econDiv: 2.5, budget: 15000000, playerIds: [], playerDynamic: [] },
      'other-club': { id: 'other-club', name: 'Other Club', country: 'ES', league: 'laLiga2', reputation: 40, econDiv: 2.5, budget: 5000000, playerIds: ['p_sold_recent', 'p_sold_old'], playerDynamic: [recentDyn, oldDyn] },
    },
    freePlayers: [
      { ...recentDyn, id: 'p_free_sold', name: 'Free Sold Recent', clubHistory: [{ date: '2028-10-01', club: 'Real Zaragoza', clubId: 'real-zaragoza', fee: 0 }] },
    ],
    preContracts: [],
  };
  const poolRes = LF.scout.buildGlobalScoutPool(fakeSave, {}, {}, 'real-zaragoza', 'ES', [], 45, 45);
  const byId = Object.fromEntries(poolRes.scoutPool.map(r => [r[19], r]));
  const flRecent = String((byId.p_sold_recent || [])[18] || '');
  const flOld = String((byId.p_sold_old || [])[18] || '');
  const flFree = String((byId.p_free_sold || [])[18] || '');
  assert(flRecent.includes('SOLD_LOCK') && !flRecent.includes('BOSMAN'), `AI sold <365d -> SOLD_LOCK & no BOSMAN (got: ${flRecent})`);
  assert(!flOld.includes('SOLD_LOCK'), `AI sold >365d -> NOT SOLD_LOCK (got: ${flOld})`);
  assert(flFree.includes('SOLD_LOCK'), `Free sold <365d -> SOLD_LOCK (got: ${flFree})`);

  // 3) getBoardPayrollStatus subtracts pending D.preContracts salary (#26448)
  const sdSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_data.js'), 'utf8');
  const fnStart = sdSrc.indexOf('function getBoardPayrollStatus()');
  const fnEnd = sdSrc.indexOf('\nfunction enrichScoutRow(');
  const uiCtx = vm.createContext({
    Math, Number, String, Boolean, Array, Object, Set,
    window: { LFEngine: { economy: null, config: { PRECONTRACT_BOARD_MONTHS: 12 } } },
    LFEngine: { economy: null, config: { PRECONTRACT_BOARD_MONTHS: 12 } },
    D: {
      meta: { budget: 1200000 },
      cashflow: { monthlyNet: 0 },
      preContracts: [{ salary: 80000 }],
      roster: [],
      bestXi: { xi: [] },
    },
  });
  vm.runInContext(sdSrc.slice(fnStart, fnEnd), uiCtx);
  const bp = uiCtx.getBoardPayrollStatus();
  assert(bp.pendingPreSal === 80000 && bp.effectiveMonthlyNet === -80000, `pendingPreSal subtracted (got ${bp.pendingPreSal} / ${bp.effectiveMonthlyNet})`);
  assert(bp.checkSalary(25000, 1.0).allowed === false, 'Board blocks salary once pending preContracts exhaust headroom');
  assert(bp.checkSalary(15000, 1.0).allowed === true, 'Board allows salary within remaining headroom after pending preContracts');

  // 4) v8.38.13: runTransferPortfolioOpt Non-EU dynamic quota, blocked flags & Board guard
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/engine/quant.js'), 'utf8'), ctx, { filename: 'quant.js' });
  const euPositions = ['G','G','ZD','ZD','ZE','LD','LE','VOL','MC','MC','MD','ME','MA','PD','PE','ATA'];
  const qRoster = euPositions.map((pos, i) => ({
    id: `eu_${i}`, name: `EU ${i}`, pos, age: 23, foot: 'D', nationality: i < 4 ? 'ES' : 'FR',
    force: 60, potCap: 70, s1: '', s2: '', stackPct: 0, nonStack: false, salary: 10000, marketValue: 1000000, estRealSale: 1000000,
    energy: 100, integration: 90, rhythm: 1,
  })).concat([
    { id: 'ne_0', name: 'BR 0', pos: 'MC', age: 23, foot: 'D', nationality: 'BR', force: 58, potCap: 66, s1: '', s2: '', stackPct: 0, nonStack: false, salary: 10000, marketValue: 1000000, estRealSale: 1000000, energy: 100, integration: 90, rhythm: 1 },
    { id: 'ne_1', name: 'AR 1', pos: 'ATA', age: 23, foot: 'D', nationality: 'AR', force: 58, potCap: 66, s1: '', s2: '', stackPct: 0, nonStack: false, salary: 10000, marketValue: 1000000, estRealSale: 1000000, energy: 100, integration: 90, rhythm: 1 },
  ]);
  const makeRow = (id, name, pos, nat, force, price, sal, flags) => [
    name, pos, 22, 'D', nat, force, force + 10, force + 12, 'FIN', 'VEL', 8, 0, sal, price, price, 365, 'AI Club', 0, flags, id, 0, price * 2, 0, nat, 0,
  ];
  const qMeta = {
    country: 'ES', activeFormation: '4-4-2', foreignCap: 2, foreignMax: 2, foreignLimitActive: true,
    xiForeignRule: { country: 'ES', max: 2, nonEU: true, regOnly: true },
    budget: 5000000, transferDebtRoom: 0, transferBanned: false, repLevel: 3, boardMonthlyNet: -200000, boardMonths: 12,
  };
  const qScout = [
    makeRow('buy_eu', 'French Star', 'ATA', 'FR', 75, 2000000, 15000, ''),
    makeRow('buy_br_block', 'Brazil Direct', 'ATA', 'BR', 80, 2000000, 15000, ''),
    makeRow('buy_persuade', 'Persuade Only', 'ATA', 'FR', 85, 1000000, 10000, 'PERSUADE'),
    makeRow('buy_sold', 'Sold Lock', 'ATA', 'FR', 85, 1000000, 10000, 'SOLD_LOCK'),
    makeRow('buy_loan', 'On Loan', 'ATA', 'FR', 85, 1000000, 10000, 'ON_LOAN'),
    makeRow('buy_overboard', 'Huge Wage', 'ATA', 'FR', 84, 1000000, 250000, ''),
  ];
  const bundles = LF.quant.runTransferPortfolioOpt({ roster: qRoster, scoutPool: qScout, meta: qMeta, holePositions: [] }, { mode: 'WIN', maxBuys: 1, maxSells: 0, includeInstallments: false });
  assert(bundles.length >= 1, `quant Non-EU bundle found (got ${bundles.length})`);
  const topIds = bundles.flatMap(b => b.buyPlayers.map(x => x.id));
  assert(topIds.includes('buy_eu'), `quant allows EU player under Non-EU rule (got ${topIds.join(',')})`);
  assert(!topIds.includes('buy_br_block'), 'quant blocks extra Non-EU buy without selling Non-EU');
  assert(!topIds.includes('buy_persuade') && !topIds.includes('buy_sold') && !topIds.includes('buy_loan'), 'quant blocks PERSUADE/SOLD_LOCK/ON_LOAN');
  assert(!topIds.includes('buy_overboard'), 'quant blocks bundle failing boardMonthlyNet');

  // Guard checks on UI files for v8.38.13
  const bpUi = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_blueprint.js'), 'utf8');
  const coreUi = fs.readFileSync(path.join(ROOT, 'js/ui/core.js'), 'utf8');
  const t8Ui = fs.readFileSync(path.join(ROOT, 'js/ui/tab8_tools.js'), 'utf8');
  assert(!bpUi.includes('p.nationality !== hcSwap') && !bpUi.includes('x.swap.p.nationality !== hc') && !bpUi.includes('r[4] === D.meta.country'), 'tab7_scout_blueprint.js has no hardcoded nationality checks');
  assert(bpUi.includes('quickBoardAffordOk') && bpUi.includes('boardMonthlyNet'), 'tab7_scout_blueprint.js has O(1) shortlist perf & boardMonthlyNet worker pass');
  assert(coreUi.includes('getForeignRuleInfo') && coreUi.includes('frInfo.foreignLabel'), 'core.js Sticky Cart Bar uses dynamic foreign label');
  assert(t8Ui.includes('isBosmanTarget(r)') && t8Ui.includes('preContractBonus'), 'tab8_tools.js Flip calc uses isBosmanTarget & preContractBonus');

  // 5) Audit #3 parity fixes: aux staff role + .until, COACH_BOND.minGames=25, Golden Window -5%
  assert(Array.isArray(LF.config.COMMISSION_STAFF_ROLES) && LF.config.COMMISSION_STAFF_ROLES.includes('aux'), 'COMMISSION_STAFF_ROLES includes aux');
  assert(LF.config.COMMISSION_SALARY_SHARE.aux === 0.003, 'COMMISSION_SALARY_SHARE.aux === 0.003');
  assert(LF.config.COACH_BOND.minGames === 25 && LF.config.COACH_BOND.share === 0.6, 'COACH_BOND matches 4.0.0 (minGames=25, share=0.6)');
  const saWithAux = LF.economy.computeStaffAudit(
    { currentDate: '2029-01-30', staff: { fisico: { id: 'f1', role: 'fisico', name: 'F1', stars: 4, birthYear: 1985, retireAge: 65, until: '2029-05-01' }, aux: { id: 'a1', role: 'aux', name: 'Aux 1', stars: 4, birthYear: 1995, retireAge: 65, until: '2032-01-10' } } },
    {}, 20000000, 0, [], 2029
  );
  const saAuxEmpty = LF.economy.computeStaffAudit(
    { currentDate: '2029-01-30', staff: { fisico: { id: 'f1', role: 'fisico', name: 'F1', stars: 4, birthYear: 1985, retireAge: 65, until: '2032-01-10' } } },
    {}, 20000000, 0, [], 2029
  );
  const auxRole = saWithAux.roles.find(x => x.role === 'aux');
  const fisRole = saWithAux.roles.find(x => x.role === 'fisico');
  assert(Boolean(auxRole && auxRole.hired && auxRole.monthlySalary > 0 && auxRole.contractUntil === '2032-01-10'), 'staffAudit includes hired aux salary & contractUntil');
  assert(saWithAux.totalMonthly > saAuxEmpty.totalMonthly, 'staffAudit adds aux salary to totalMonthly');
  assert(!saAuxEmpty.vacantRoles.some(x => /asisten|aux/i.test(x)), 'vacant aux does NOT trigger required vacantRoles penalty');
  assert(Boolean(fisRole && fisRole.expiringSoon && saWithAux.expiringRoles.length === 1), 'staffAudit flags expiringSoon staff contract <=180d');
  const goldUiCtx = vm.createContext({
    Math, Number, String, Boolean, Array, Object, Set,
    window: { LFEngine: { economy: null, config: { PRECONTRACT_BOARD_MONTHS: 12, RENEWAL_DISCOUNT: [-0.01, -0.03, -0.05, -0.02, 0.03, 0.10] } } },
    LFEngine: { economy: null, config: { PRECONTRACT_BOARD_MONTHS: 12, RENEWAL_DISCOUNT: [-0.01, -0.03, -0.05, -0.02, 0.03, 0.10] } },
    D: { meta: { budget: 1000000 }, cashflow: { monthlyNet: 0 }, preContracts: [], roster: [{ id: 'g1', contractDays: 30, salary: 100000, loanedFrom: null }], bestXi: { xi: [] } },
  });
  vm.runInContext(sdSrc.slice(fnStart, fnEnd), goldUiCtx);
  const goldBp = goldUiCtx.getBoardPayrollStatus();
  assert(goldBp.golden.discPct === 5 && goldBp.golden.monthlySave === 5000, `Golden Window uses 5% (got ${goldBp.golden.discPct}% / ${goldBp.golden.monthlySave})`);
  const t1SrcCheck = fs.readFileSync(path.join(ROOT, 'js/ui/tab1_command.js'), 'utf8');
  assert(!t1SrcCheck.includes('Golden Window (−12%)') && t1SrcCheck.includes('bp.golden.discPct'), 'tab1_command.js no longer hardcodes Golden Window (−12%)');

  // 6) v8.38.14 QoL: Target vs Starter Compare sheet + Club Progress card
  const css5 = fs.readFileSync(path.join(ROOT, 'css/05_pitch_dark_v83.css'), 'utf8');
  assert(css5.includes('max-height: 88vh') && css5.includes('.coba-vs-grid') && css5.includes('.prog-card'), '05_pitch_dark_v83.css has QoL mobile styles');
  const t7s = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout.js'), 'utf8');
  assert(t7s.includes('⚔️ Bandingkan'), 'tab7_scout.js shows Bandingkan CTA button');

  const bgEl = { classList: { add() {}, remove() {} } };
  const bodyEl = { innerHTML: '' };
  const qolCtx = vm.createContext({
    Math, Number, String, Boolean, Array, Object, Set,
    document: { getElementById: id => (id === 'coba-xi-bg' ? bgEl : (id === 'coba-xi-body' ? bodyEl : null)) },
    window: { LFEngine: LF },
    LFEngine: LF,
    SLOT_FOOT_PREF: { ZE: 'E', ZD: 'D' },
    D: {
      meta: { country: 'ES', budget: 10000000, xiForeignCap: 2, foreignCap: 2 },
      formations: { '3-5-2': [] },
      scoutPool: [['Target Wingback', 'LE', 21, 'E', 'BR', 74, 80, 86, 'VEL', 'CRU', 8, 0, 20000, 3000000, 3000000, 365, 'Santos', 0, '', 't_wb', 0, 6000000, 0, 'BR', 0]],
      roster: [],
      bestXi: { xi: [], foreignCount: 2 },
    },
    cartIn: {},
    esc: s => String(s || ''),
    escJs: s => String(s || ''),
    fmtPos: p => p,
    fmtFoot: f => f,
    fmtSkills: (a, b) => [a, b].filter(Boolean).join('/'),
    fmtForm: f => f,
    fmtM: v => `${Math.round(v / 1000)}K`,
    isShortlisted: () => false,
    getCartMetrics: () => ({ projBudget: 10000000, projForeign: 2 }),
    getBoardPayrollStatus: () => ({ months: 12, budget: 10000000, monthlyNet: 0, effectiveMonthlyNet: 0, checkSalary: () => ({ allowed: true, extraNeedMonthly: 0 }) }),
    getForeignRuleInfo: () => ({ limitActive: true, cap: 2, foreignLabel: 'Non-EU', freeLabel: 'ES + EU' }),
    isTargetForeign: obj => (Array.isArray(obj) ? obj[4] : obj.nationality) === 'BR',
    isBlockedTransfer: () => false,
    getBenchmarkMatchContext: () => ({ base: { formation: '3-5-2' } }),
    getScoutWinImpact: () => ({ dWin: 2.5, form: '3-5-2', winPct: 62 }),
    enrichScoutRow: r => ({
      r, flags: '', isBosman: false, bosmanBonus: 0, estBuy: r[14], sal3y: 19000, affordCode: 'CASH',
      dp25: 750000, isWrongFoot: false, peakInfo: { reached: true, endForce: 86, years: 2.4 },
      boardCheck: { allowed: true, extraNeedMonthly: 0 }, postBuyBoardOk: true,
      swap: { p: { id: 's_1', name: 'Old Starter', pos: 'LE', age: 29, force: 68, potCap: 68, foot: 'D', s1: 'VEL', s2: 'DES', stackPct: 4, nonStack: false, salary: 25000, nationality: 'BR', injured: false, freeSigned: false }, deltaEff: 6.2 },
    }),
  });
  const bpUiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/tab7_scout_blueprint.js'), 'utf8');
  const osStart = bpUiSrc.indexOf('function openTryInXiSheet(');
  const osEnd = bpUiSrc.indexOf('\nfunction closeTryInXiSheet(');
  vm.runInContext(bpUiSrc.slice(osStart, osEnd), qolCtx);
  qolCtx.openTryInXiSheet('t_wb');
  assert(bodyEl.innerHTML.includes('coba-vs-grid') && bodyEl.innerHTML.includes('coba-verdict is-ok'), 'Compare sheet renders side-by-side & OK verdict');
  assert(bodyEl.innerHTML.includes('Cap ~2.4th') && bodyEl.innerHTML.includes('Swap 1-for-1 aman!'), 'Compare sheet shows ETA PotCap & 1-for-1 Non-EU swap');
  assert(bodyEl.innerHTML.includes("swapToCart('t_wb','s_1'"), 'Compare sheet includes 1-click Swap action');

  const pStart = t1SrcCheck.indexOf('let planProgressRef = ');
  const pEnd = t1SrcCheck.indexOf('\nfunction renderPlanHome(');
  const progCtx = vm.createContext({
    Math, Number, String, Boolean, Array, Object,
    esc: s => String(s || ''),
    fmtM: v => `${Math.round(v / 1000)}K`,
    renderPlanHome: () => {},
    D: { meta: { currentDate: '2029-01-30', budget: 15000000, payroll: 1000000, reputation: 40 }, bestXi: { avgScore: 74.2 }, deltas: { prevDate: null }, progression: { clubTimeline: [{ date: '2029-01-30', bestXiAvg: 74.2, budget: 15000000, payroll: 1000000, leaguePos: 1 }] } },
  });
  vm.runInContext(t1SrcCheck.slice(pStart, pEnd), progCtx);
  const baseHtml = progCtx.renderClubProgressCardHtml();
  assert(baseHtml.includes('Baseline Progres Tersimpan'), 'Progress card renders baseline state for 1 snapshot');
  progCtx.D.deltas = { prevDate: '2028-12-01', budgetDelta: 2000000, payrollDelta: -100000, bestXiDelta: 1.2, leaguePosDelta: 2, forceUpPlayers: [{ name: 'Salas', delta: 2 }] };
  progCtx.D.progression.clubTimeline = [
    { date: '2028-09-01', bestXiAvg: 70.0, budget: 10000000, payroll: 1200000, leaguePos: 6 },
    { date: '2028-12-01', bestXiAvg: 73.0, budget: 13000000, payroll: 1100000, leaguePos: 3 },
    { date: '2029-01-30', bestXiAvg: 74.2, budget: 15000000, payroll: 1000000, leaguePos: 1 },
  ];
  const prevHtml = progCtx.renderClubProgressCardHtml();
  assert(prevHtml.includes('+1.20') && prevHtml.includes('↑ naik 2') && prevHtml.includes('Salas (+2)'), 'Progress card shows prev deltas & forceUpPlayers');
  progCtx.setPlanProgressRef('first');
  const firstHtml = progCtx.renderClubProgressCardHtml();
  assert(firstHtml.includes('+4.20') && firstHtml.includes('↑ naik 5') && firstHtml.includes('2028-09-01'), 'Progress card switches cleanly to vs Awal');

  // v8.38.15: OTA 4.0.0 fieldCurve === 3 (EA ruler) & rulerToBase Bosman parity
  const U = LF.utils;
  const S = LF.scout;
  assert(Math.abs(U.rulerToBase(73, 3) - 84.357) < 0.01, 'rulerToBase(73, 3) matches #20071 EA_TO_BASE');
  assert(Math.abs(U.rulerToBase(66, 3) - 78.571) < 0.01, 'rulerToBase(66, 3) matches #20071 EA_TO_BASE');
  assert(U.rulerToBase(66, 2) === 66 && U.rulerToBase(66, 1) === 66, 'rulerToBase is identity for fieldCurve 1/2');
  const paalRoster = Array.from({ length: 12 }, (_, i) => ({ id: `se_${i}`, force: i < 4 ? 73 : 70, age: 27 }));
  paalRoster.push({ id: 'paalberg', force: 66, age: 19 });
  const keys3 = S.precontractKeyIds(paalRoster, undefined, 3);
  const keys2 = S.precontractKeyIds(paalRoster, undefined, 2);
  assert(keys3.has('paalberg') === true, 'Paalberg (F66 vs best F73, age 19, rank #13) is KEY_LOCK under fieldCurve=3');
  assert(keys2.has('paalberg') === false, 'Paalberg is not protected under fieldCurve=2 (raw gap 7 > 6)');
  const lowRoster = Array.from({ length: 12 }, (_, i) => ({ id: `lw_${i}`, force: i < 4 ? 66 : 63, age: 27 }));
  lowRoster.push({ id: 'low_u23', force: 60, age: 20 });
  assert(S.precontractKeyIds(lowRoster, undefined, 3).has('low_u23') === false, 'Lower-tier U23 (F60 vs best F66) is NOT protected under fieldCurve=3');
  assert(S.precontractKeyIds(lowRoster, undefined, 2).has('low_u23') === true, 'Lower-tier U23 (F60 vs best F66) is protected under fieldCurve=2');
  const roundTrip40 = U.fromScale100(U.toScale100(40, 3), 3);
  assert(Math.abs(roundTrip40 - 40) < 0.05, `toScale100/fromScale100 round-trip at fieldCurve=3 (got ${roundTrip40})`);
  assert(U.fieldForce(66, true, 3) > U.fieldForce(66, true, 2), 'fieldForce at fieldCurve=3 uses EA_TO_BASE -> V2');
  ok('v8.38.15 EA ruler (fieldCurve=3) & rulerToBase Bosman parity');

  // v8.38.16: Contekan Main 4.0.0 & Bosman 180d lock parity
  assert(LF.config.PRECONTRACT_FRESH_LOCK_DAYS === 180, 'PRECONTRACT_FRESH_LOCK_DAYS must be 180');
  const b3 = U.calcNetFlipMetrics({ buyPrice: 0, resaleGross: 10000000, monthlySalary: 50000, holdMonths: 3, contractDays: 730, isBosman: true, isFree: false, useCounter: true });
  const b6 = U.calcNetFlipMetrics({ buyPrice: 0, resaleGross: 10000000, monthlySalary: 50000, holdMonths: 6, contractDays: 730, isBosman: true, isFree: false, useCounter: true });
  assert(b3.canSellAtExit === false && b3.freeLockRemaining === 89, `Bosman 3m lock expected 89d remaining (got ${b3.freeLockRemaining})`);
  assert(b6.canSellAtExit === true && b6.freeLockRemaining === 0, 'Bosman 6m (182d >= 180d) should be unlocked');
  const guideMod = require(path.join(ROOT, 'js/ui/tab8_guide.js'));
  const catIds = guideMod.GUIDE_SECTIONS.map(s => s.id);
  ['match', 'shout', 'transfer', 'training', 'economy'].forEach(cid => {
    assert(catIds.includes(cid), `tab8_guide missing category: ${cid}`);
  });
  const totalGuideItems = guideMod.GUIDE_SECTIONS.reduce((n, s) => n + s.items.length, 0);
  assert(totalGuideItems >= 25, `tab8_guide expected >=25 items (got ${totalGuideItems})`);
  const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(swTxt.includes('./js/ui/tab8_guide.js'), 'sw.js must cache ./js/ui/tab8_guide.js');
  ok('v8.38.16 Contekan Main 4.0.0 & Bosman 180d lock parity');
}

(async () => {
  await testGDrive();
  await testStorage();
  testUiLogic();
  testCssIntegrity();
  testV83812Parity();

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
