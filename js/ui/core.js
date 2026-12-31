// ==================== STATE & HELPERS (v7.0 Exact Engine Sync) ====================
let activeTab = 't1';
let xiMode = 'best';
let warRef = 'normal';     // strict | normal | lenient | home
let warWeather = 'clear';  // clear | cloudy | rain | heat | snow
let simMode = 'normal';
let simCompKind = 'league';
let simPrices = { ...((D && D.stadium && D.stadium.optLigaPrices) || { geral: 12, arquibancada: 19, cadeiras: 47, camarotes: 160 }) };
let rosterSort = { col: 'force', dir: -1 };
let scoutPreset = 'ALL';
let scoutBlueprintTab = 'UPGRADE';
let cartOut = {}; // playerId -> { arab: bool }
let cartIn = {};  // playerId -> scoutRow
let cartInBosman = {}; // playerId -> bool (0€ Pra-Kontrak)
let cartBIn = {}; // playerId -> bTeam player object (0€ Promosi Tim B)

// Single Source of Truth dari js/engine/config.js via D.cfg
const CFG = D.cfg || {};
const EXACT_CAT = CFG.EXACT_CAT || {
  G:0,
  LD:1, LE:1, LAT:1,
  Z:2, ZD:2, ZE:2, ZAG:2,
  V:3, VOL:3, MC:3, MD:3, ME:3, MO:3, MA:3, MEI:3,
  PD:4, PE:4, SA:4, A:4, ATA:4
};
const SLOT_FOOT_PREF = CFG.SLOT_FOOT_PREF || { LE:'E', LD:'D' }; // Khusus Fullback/Wingback (#21882)
const POS_EN = CFG.POS_EN || {
  G:'GK', LD:'RB', LE:'LB', LAT:'FB',
  Z:'CB', ZD:'RCB', ZE:'LCB', ZAG:'CB',
  V:'DM', VOL:'CDM', MC:'CM', MD:'RM', ME:'LM',
  MO:'AM', MA:'CAM', MEI:'MID',
  PD:'RW', PE:'LW', SA:'SS', A:'ST', ATA:'ST'
};
const FOOT_EN = CFG.FOOT_EN || { D:'R', E:'L', A:'Both', B:'Both' };
const SKILL_EN = CFG.SKILL_EN || {
  FIN:'FIN', PAS:'PAS', ARM:'PLY', DES:'TAC', MAR:'MRK',
  CAB:'HEA', CRU:'CRO', DRI:'DRI', VEL:'PAC', RES:'STA',
  COL:'POS', REF:'REF', SAI:'OUT', PEN:'PEN', DPE:'PEN',
  FOR:'STR', LID:'LEA'
};
const FORM_EN = CFG.FORM_EN || {
  '4-4-2 def.':'4-4-2 Def', '4-4-2 ofe.':'4-4-2 Off',
  '4-3-3 def.':'4-3-3 Def', '4-3-3 ofe.':'4-3-3 Off',
  '4-2-3-1 Alas':'4-2-3-1 Wide'
};
const FORMATION_MODS = CFG.FORMATION_MODS || {};
const PITCH_COORDS = CFG.PITCH_COORDS || {
  G:[[50,91]],
  LE:[[12,74]], LD:[[88,74]],
  ZE:[[37,74]], ZD:[[63,74],[50,74]], ZAG:[[50,74]],
  VOL:[[50,56],[28,56],[72,56]],
  ME:[[14,44]], MD:[[86,44]],
  MC:[[50,44],[28,44],[72,44]],
  MA:[[50,30],[28,30],[72,30]],
  PE:[[16,12]], PD:[[84,12]],
  SA:[[50,26]], ATA:[[50,10],[28,10],[72,10]]
};

function fmtPos(c) { return POS_EN[c] || c || '-'; }
function fmtFoot(c) { return FOOT_EN[c] || c || '-'; }
function fmtSkill(c) { return SKILL_EN[c] || c || ''; }
function fmtSkills(s1, s2) { return [fmtSkill(s1), fmtSkill(s2)].filter(Boolean).join('/') || '-'; }
function fmtForm(fk) {
  const s = String(fk || '-');
  if (s.includes('~')) {
    const parts = s.split('~');
    const base = FORM_EN[parts[0]] || parts[0];
    return `${base} ★(${parts.slice(1).join('·')})`;
  }
  return FORM_EN[s] || s || '-';
}
function fmtFormShort(fk) {
  const s = String(fk || '-');
  if (s.includes('~')) {
    const base = s.split('~')[0];
    return `${FORM_EN[base] || base} ★`;
  }
  return FORM_EN[s] || s || '-';
}
function fmtMod(v) { const n = Number(v) || 0; return n > 0 ? '+' + n : String(n); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function escJs(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
function fmtM(v) {
  const n = Number(v) || 0;
  const sg = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1e6) return sg + (a / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return sg + Math.round(a / 1e3) + 'K';
  return sg + Math.round(a);
}
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window._toastT);
  window._toastT = setTimeout(() => el.classList.remove('show'), 2200);
}
function switchTab(t) {
  const legacy = { t1: ['t1', null], t2: ['t2', null], t3: ['t3', 't3-xi'], t4: ['t3', 't3-squad'], t5: ['t3', 't3-acad'], t6: ['t5', 't5-ov'], t7: ['t4', 't4-bp'], t8: ['t6', 't6-lg'] };
  const m = legacy[t] || [t, null];
  goToView(m[0], m[1]);
}

// ==================== EXACT v1.2.0 ENGINE MATH IN JS (SSOT via LFEngine) ====================
function priceFactorJS(m, lin, up, down) {
  if (window.LFEngine && LFEngine.economy && typeof LFEngine.economy.priceFactorV9 === 'function') {
    return LFEngine.economy.priceFactorV9(m, { lin, up, down });
  }
  const d = Number(m || 1) - 1.0;
  const quad = d >= 0 ? up : down;
  const raw = Math.exp(-lin * d - quad * d * d);
  return Math.max(0.10, Math.min(1.35, raw));
}

function ticketDemandJS(m, big) {
  if (window.LFEngine && LFEngine.economy && typeof LFEngine.economy.ticketDemandV9 === 'function') {
    return LFEngine.economy.ticketDemandV9(m, big);
  }
  const cm = Math.max(0.5, Math.min(2.0, m));
  const slope = big ? 0.2 : 0.7;
  return cm < 1.0 ? 1.0 + 0.4 * (1.0 - cm) : Math.max(0.25, 1.0 - slope * (cm - 1.0));
}

function getSimBasePrices(kind = simCompKind) {
  if (window.LFEngine && LFEngine.economy && typeof LFEngine.economy.getBaseTicketPrices === 'function') {
    const country = (D.meta && D.meta.country) || 'OTHER';
    const repLv = (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3;
    const div = D.meta?.division ?? 1;
    const euSet = (D.cfg && D.cfg.COUNTRY_GROUPS && D.cfg.COUNTRY_GROUPS[0]) || [];
    const region = euSet.includes(String(country).toUpperCase()) ? 0 : 1;
    return LFEngine.economy.getBaseTicketPrices(div, kind || 'league', repLv, country, region);
  }
  return (D.stadium && D.stadium.basePrices) || { geral: 10, arquibancada: 15, cadeiras: 25, camarotes: 80 };
}

function simulateStadiumJS(prices, big, kind = simCompKind, rawMuls = null) {
  const k = kind || simCompKind || 'league';
  const bp = getSimBasePrices(k);
  const secs = (D.stadium && (D.stadium.ticketSections || D.stadium.sections)) || { geral: 6000, arquibancada: 13000, cadeiras: 900, camarotes: 100 };
  if (window.LFEngine && LFEngine.economy && typeof LFEngine.economy.simulateStadiumByPricesV9 === 'function') {
    const country = (D.meta && D.meta.country) || 'OTHER';
    const euSet = (D.cfg && D.cfg.COUNTRY_GROUPS && D.cfg.COUNTRY_GROUPS[0]) || [];
    const region = euSet.includes(String(country).toUpperCase()) ? 0 : 1;
    const opts = {
      homeRepLvl: (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3,
      members: D.stadium?.membersAttending ?? 0,
      country,
      region,
      kind: k,
      rawMuls,
      koStage: big ? 'final' : null,
      isClassic: Boolean(big && k === 'league'),
    };
    const res = LFEngine.economy.simulateStadiumByPricesV9(
      secs, prices, D.meta?.fanConf ?? 80, D.meta?.division ?? 1,
      Boolean(big && k !== 'league'), Boolean(big), big ? 1 : 0, opts
    );
    const out = {};
    ['geral', 'arquibancada', 'cadeiras', 'camarotes'].forEach(s => {
      const bs = res.bySector[s];
      out[s] = {
        cap: bs.cap,
        bp: bs.basePrice,
        p: bs.price,
        mul: bs.mul,
        att: bs.att,
        demandRaw: bs.demandRaw,
        fillPct: bs.fillPct,
        rev: bs.rev,
      };
    });
    return {
      totAtt: res.totalAtt,
      totalCap: res.totalCap,
      totRev: res.totalRev,
      totMembers: Object.values(res.bySector).reduce((sum, sector) => sum + (sector.memberSeats || 0), 0),
      fillPct: res.fillPct,
      crowdFull: res.homeMidBonus,
      sectors: out,
    };
  }
  return { totAtt: 0, totRev: 0, fillPct: 0, crowdFull: false, sectors: { geral: { cap: 0, bp: bp.geral, p: bp.geral, mul: 1, att: 0, fillPct: 0, rev: 0 }, arquibancada: { cap: 0, bp: bp.arquibancada, p: bp.arquibancada, mul: 1, att: 0, fillPct: 0, rev: 0 }, cadeiras: { cap: 0, bp: bp.cadeiras, p: bp.cadeiras, mul: 1, att: 0, fillPct: 0, rev: 0 }, camarotes: { cap: 0, bp: bp.camarotes, p: bp.camarotes, mul: 1, att: 0, fillPct: 0, rev: 0 } } };
}

function optimalPricesJS(big, kind = simCompKind, goal = null) {
  const k = kind || simCompKind || 'league';
  const g = goal || (typeof simTicketGoal !== 'undefined' ? simTicketGoal : 'fill_70');
  const minFill = g === 'max_rev' ? 0 : (g === 'fill_80' ? 80 : 70.5);
  if (window.LFEngine && LFEngine.economy && typeof LFEngine.economy.optimizeTicketPricesV9 === 'function') {
    const secs = (D.stadium && (D.stadium.ticketSections || D.stadium.sections)) || { geral: 6000, arquibancada: 13000, cadeiras: 900, camarotes: 100 };
    const country = (D.meta && D.meta.country) || 'OTHER';
    const euSet = (D.cfg && D.cfg.COUNTRY_GROUPS && D.cfg.COUNTRY_GROUPS[0]) || [];
    const region = euSet.includes(String(country).toUpperCase()) ? 0 : 1;
    const opts = {
      homeRepLvl: (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3,
      members: D.stadium?.membersAttending ?? 0,
      country,
      region,
      kind: k,
      koStage: big ? 'final' : null,
      isClassic: Boolean(big && k === 'league'),
    };
    const opt = LFEngine.economy.optimizeTicketPricesV9(
      secs, D.meta?.fanConf ?? 80, D.meta?.division ?? 1,
      Boolean(big && k !== 'league'), Boolean(big), big ? 1 : 0, minFill, opts
    );
    return { ...opt.prices };
  }
  return { ...((D.stadium && (big ? D.stadium.optBigPrices : D.stadium.optLigaPrices)) || { geral: 12, arquibancada: 21, cadeiras: 48, camarotes: 160 }) };
}

function slotScoreJS(p, sl, rotMode, ruleId = null) {
  if (window.LFEngine && LFEngine.tactics && typeof LFEngine.tactics.evalPlayerForSlot === 'function') {
    const repLv = (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3;
    const ev = LFEngine.tactics.evalPlayerForSlot(p, sl, true, repLv, ruleId);
    let pickScore = ev.score;
    if (rotMode && sl !== 'G') {
      pickScore += ((p.energy ?? 100) - 80) * 0.35;
      if (p.moodTier === 1 && (p.minPct ?? 100) < 12.0) pickScore += 4.5;
      else if (p.mood === 'unhappy' || p.nearQuota || p.mood === 'warn') pickScore += 3.0;
      if ((p.potCap - p.force) >= 6 && p.age <= 22) pickScore += 2.0;
    }
    return { score: ev.score, pickScore, wf: ev.wrongFoot };
  }
  return { score: p.force || 0, pickScore: p.force || 0, wf: false };
}

function solveBestXiJS(formKey, rotMode, simulatedXi = null) {
  const rawK = String(formKey || '').trim();
  const isCustom = rawK.includes('~');
  const fk = (isCustom || (D.formations && rawK in D.formations))
    ? rawK
    : ((D.meta && (D.meta.activeFormationRaw || D.meta.activeFormation)) || '4-3-3');
  if (window.LFEngine && LFEngine.tactics && typeof LFEngine.tactics.solveBestXi === 'function') {
    const repLv = (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3;
    const rosterById = new Map((D.roster || []).map(p => [p.id, p]));
    const normalizedFk = LFEngine.tactics.resolveFormationSpec(fk).key;
    const useSim = simulatedXi && simulatedXi.formation === normalizedFk && Array.isArray(simulatedXi.xi)
      && simulatedXi.xi.length === 11 && simulatedXi.xi.every(a => { const p = a.player && rosterById.get(a.player.id); return p && !p.injured && !p.suspended && !p.natDuty; });
    const res = useSim ? { ...simulatedXi,
      xi: simulatedXi.xi.map(a => ({ ...a, player: rosterById.get(a.player.id) })),
      bench: (simulatedXi.bench || []).map(p => rosterById.get(p.id)).filter(Boolean),
    } : LFEngine.tactics.solveBestXi(
      D.roster || [], fk, D.meta?.xiForeignRule || (D.meta?.foreignCap ?? 7),
      (D.meta && D.meta.country) || '', null, Boolean(rotMode), repLv
    );
    const xi = (res.xi || []).map(a => ({
      slot: a.slot,
      ruleId: a.ruleId,
      sectorCode: a.sectorCode,
      wildcard: a.wildcard,
      droppedByBug: a.droppedByBug,
      p: a.player,
      score: a.score,
      pickScore: a.score,
      wf: a.wrongFoot,
    }));
    return {
      formation: res.formation || fk,
      baseFormation: res.baseFormation || fk.split('~')[0],
      isCustom: Boolean(res.isCustom || isCustom),
      fromSimulation: Boolean(useSim),
      valid: res.valid,
      missingSlots: res.missingSlots || [],
      foreignRuleScope: res.foreignRuleScope,
      starterForeignCap: res.starterForeignCap,
      atkMod: res.atkMod,
      defMod: res.defMod,
      xi,
      bench: res.bench || [],
      tot: res.totalScore,
      avg: res.avgScore,
      fCnt: res.foreignCount,
      wfCnt: res.wrongFootCount,
      falseNine: res.falseNine,
      chemistry: res.chemistry,
      chemMul: res.chemMul,
      sectors: res.sectors,
      engineSectors: res.engineSectors,
      hasFormationBug: res.hasFormationBug,
      formationBugInfo: res.formationBugInfo,
      setPieces: res.setPieces,
      f9Players: [],
    };
  }
  return { xi: [], bench: [], tot: 0, avg: 0, fCnt: 0, wfCnt: 0, falseNine: false, chemistry: 100, f9Players: [] };
}

// ==================== KAMUS ISTILAH & TOOLTIP OTOMATIS (SSOT dari LFEngine.config) ====================
function buildBadgeTips() {
  const C = (window.LFEngine && window.LFEngine.config) || {};
  const inj = C.INJURED_SALE || { minorMaxDays: 10, moderateMaxDays: 28, majorMaxDays: 70, minorFactor: 0.70, moderateFactor: 0.55, majorFactor: 0.40, severeFactor: 0.25 };
  const sc = (C.SELLER_STANCE && C.SELLER_STANCE.scarce) || { starter: 0.50, backup: 0.30 };
  const bp = C.BUY_PERSUADE || { levelGap: 2, forceOver: 5, wageFloor: 1.8, base: 0.25, max: 0.85 };
  const sp = C.STAR_PULL || { minGap: 5, top: 5 };
  const preDays = C.PRECONTRACT_DAYS || 180;
  const ctrPct = Math.round(((C.COUNTER_MAX_NORMAL || 1.40) - 1) * 100);
  const arabLo = C.ARAB_OFFER_MIN_MUL || 2.5;
  const arabHi = C.ARAB_OFFER_MAX_MUL || 3.0;
  const renewMin = C.RENEWAL_DISCOUNT_FROM_DAYS || 60;
  const renewLast = C.RENEWAL_LAST_DAYS || 10;
  const renewGoldLo = C.RENEW_GOLDEN_MIN || 11;
  const renewGoldHi = C.RENEW_GOLDEN_MAX || 59;
  const pctOff = (f) => Math.round((1 - (f || 1)) * 100);

  return {
    BOSMAN: `Siap Pra-Kontrak GRATIS (0€) di game (#22776): window akhir musim sedang buka (≤${preDays} hari), bukan Key Player (Top-3 klub / Top-5 usia ≤23 / Bintang), tidak menolak pindah. Di LigaFoot 4.0.0 saat tiba dikunci jual/tukar selama ${C.PRECONTRACT_FRESH_LOCK_DAYS || 180} hari (6 bulan), tapi tetap boleh dipinjamkan.`,
    EXP6: `Sisa kontrak ≤${preDays} hari, tetapi Pra-Kontrak belum bisa ditandatangani (window akhir musim >${preDays} hari atau menolak pindah) sehingga Est. Beli masih harga tebus penuh. Jika pemain berstatus KEY_LOCK, lencana KEY_LOCK ditampilkan lebih dulu.`,
    UNH: 'Pemain tidak bahagia (Unhappy) di klub AI — diskon harga beli -15% dan tuntutan gaji dipotong -50%!',
    FREE: `Free Agent (tanpa klub) — gratis biaya transfer (#2046). Catatan: terkunci freeNoSale selama ${C.FREE_LOCK_DAYS || 365} hari; perpanjang kontrak TIDAK membuka kunci ini (Bosman dikunci ${C.PRECONTRACT_FRESH_LOCK_DAYS || 180} hari).`,
    SALE: 'Pemain masuk daftar jual (For Sale) oleh klub AI — harga normal 1.0x MV tanpa markup klub penjual.',
    LOAN: 'Tersedia untuk dipinjam (Loanable) oleh klub AI.',
    SCARCE: `Klub AI hanya punya 2 stok di sektor ini — harga naik +${Math.round((sc.starter || 0.5) * 100)}% (pemain terbaik) atau +${Math.round((sc.backup || 0.3) * 100)}% (pelapis). Jika cuma 1 stok, klub menolak jual (LAST_POS).`,
    TRAP: 'Jebakan Potensi: Potential tampilan jauh lebih tinggi daripada PotCap asli (≥4 poin) — pertumbuhannya bakal mentok lebih cepat!',
    GEM: 'Hidden Gem / Permata Tersembunyi: PotCap asli lebih tinggi dari tampilan atau punya ruang tumbuh sangat besar.',
    SGEM: 'Super Gem: Wonderkid muda (≤22 thn) non-trap & non-stack-clash dengan PotCap ≥70 dan ruang tumbuh ≥15–20 Force!',
    GOD: 'Grade perkiraan optimizer untuk kombinasi skill; efek sebenarnya bergantung posisi dan situasi pertandingan.',
    LOCAL: 'Pemain domestik (satu negara dengan klubmu) — tidak memakan kuota pemain asing & adaptasi 2x lebih cepat!',
    INJ: 'Pemain sedang cedera.',
    F9: 'False Nine: pasang pada 1 pemain ST/SS/CAM di lini depan untuk turun membantu lini tengah (-40% bobot ATK-nya → +50% ke MID jika punya PAS/PLY, atau +35% tanpa PAS/PLY). Tidak tersedia untuk winger (LW/RW); ideal saat lini depan ≥2 penyerang.',
    SLUMP: 'Fine Slump: penurunan performa dinamis -(3 + 0.05×pct)% (mis. -4.1% @21%, -5.5% @50%, -8.0% @100%; total cap -20%) selama 30 hari karena denda kartu merah >20%.',
    NONSTACK: 'Skill tidak menumpuk (TCK+MRK di bek cuma +5% sekali; PAS+PLY di gelandang cuma +3% sekali).',
    ARAB: `Arab Watch: pemain Top-5 skuad usia ≥26 thn punya peluang harian 0.33%/hari (sekitar 10% per bulan) ditawar klub Arab ${arabLo}x–${arabHi}x Market Value!`,
    GOLDEN: `Golden Window (${renewGoldLo}–${renewGoldHi} hari, syarat >${renewLast} & <${renewMin} hari): perpanjang di jendela ini untuk diskon gaji gratis −5% (2Th) / −2% (3Th) (+ opsi DP potong hingga −30% ekstra)! Di <=${renewLast}h 3Th naik +38% (+25–48%), di >=${renewMin}h 3Th naik +18% (+10–28%).`,
    ENDSALE: `Jebakan Jual Kontrak Pendek (Ending Sale): pemain dengan sisa kontrak <=365h otomatis kena penalti nilai jual AI (<=90h: 0.45x, <=180h: 0.60x, <=365h: 0.80x). Perpanjang >365h dulu sebelum masuk bursa jual!`,
    BOND: `Coach Bond (Idol/Foe): mainkan >=15 laga selama 2 musim untuk status IDOL (diskon tuntutan gaji -15% tiap renew), atau waspadai FOE (+30% lebih mahal jika dijadwalkan/dikonflikkan).`,
    LOOPHOLE: 'Loophole Auto-Renew 0%: nyalakan Auto-Renew sementara untuk pemain inti ≤10 hari agar diperpanjang +180 hari dengan gaji lama (0% naik).',
    SWAP: 'Rekomendasi tukar beli target + jual pemain skuad lama (hitung net kas, selisih gaji & upgrade performa Eff).',
    FLIP: `Strategi beli pemain muda (17–21 thn) murah, latih 1–2 musim, lalu jual mahal (+${ctrPct}% counter) untuk cetak kas!`,
    REFUSEDIST: 'Menolak Pindah (#24936 refusesDistance): pemain lintas benua tanpa afiliasi/satu grup negara menolak pindah (Div 3-4 ditolak total jika tanpa afiliasi).',
    REFUSELVL: `Menolak Turun Kasta (#24939/#24938): selisih level ≥${sp.minGap} untuk Top-${sp.top}/star atau Force melewati batas plafon +${bp.forceOver}.`,
    REFUSEPOLICY: 'Kebijakan Transfer Klub (#22244 transferPolicy): klub penjual menolak transfer langsung (pembeli Eropa rep/div terlalu rendah vs klub rep ≥4 atau aturan grup negara). Pra-kontrak Bosman tetap bisa jika memenuhi syarat.',
    LASTPOS: 'Pemain Terakhir di Posisi (LAST_POS · #22244): klub AI hanya memiliki 1 pemain di posisi ini sehingga menolak jual transfer langsung.',
    PERSUADE: `Bisa Dibujuk (#24940/#24941 buyPersuadable): mau dibujuk (+${bp.levelGap} levelGap & +${bp.forceOver} forceOver di atas plafon) bila gaji >=${bp.wageFloor}x & harga cocok (peluang ${Math.round((bp.base || 0.25) * 100)}%–${Math.round((bp.max || 0.85) * 100)}%).`,
    CEIL2X: 'Di Atas Plafon Force (#24938): biaya transfer tetap normal 1.0x, tetapi pemain menuntut Gaji 2.0x (Double Salary)!',
    KEYLOCK: `Dikunci Klub AI (#22773 isKeyPlayerOf): pemain Bintang (Top/Star) + Top-${(C.SELLER_STANCE && C.SELLER_STANCE.keyTop) || 3} Force klub + Top-${(C.PRECONTRACT_YOUNG_KEY && C.PRECONTRACT_YOUNG_KEY.top) || 5} usia ≤${(C.PRECONTRACT_YOUNG_KEY && C.PRECONTRACT_YOUNG_KEY.maxAge) || 23}th terkunci dari Bosman (harus dibeli/tebus Release Clause).`,
    YSCOUT: 'Prospek U-21 (#25091): pemain senior U-21 dengan margin potensi tinggi (rawan ditawar AI ~2.0x MV). Untuk bajak akademi junior rival, cek panel Scout Akademi di Tab Akademi.',
    INJDISC: `Diskon Cedera (#23498 INJURED_SALE): harga pasar sedang terpotong -${pctOff(inj.minorFactor)}% (≤${inj.minorMaxDays}d), -${pctOff(inj.moderateFactor)}% (≤${inj.moderateMaxDays}d), -${pctOff(inj.majorFactor)}% (≤${inj.majorMaxDays}d), atau -${pctOff(inj.severeFactor)}% (>${inj.majorMaxDays}d) karena cedera.`,
    BUG343: 'Bug Engine v1.2.0 (#34992): slot ke-11 pada formasi 3-4-3 memakai rule 18 yang jatuh ke sektor X (ATK hilang -33%)!',
    ADAPT: 'Adaptasi Posisi (OTA 3.1.0 #1952): capai ≥34% untuk penalti ringan 0.85x OOP (bukan 0.70x) & 100% untuk natural penuh 1.00x! CT Lv <5 = 1 slot, CT Lv ≥5 = 2 slot; antrean maks 10 untuk Senior + Tim B (dijeda jika cedera).',
    STYLEFIT: 'Style Fit (OTA 3.0.0): gaya baru hanya memberi bonus sektor penuh (+50% s.d. 120%) jika minimal 40–50% pemain XI punya skill yang cocok!',
    ADS: 'Papan Iklan Stadion (Ads OTA 3.0.0): pendapatan bulanan dari sponsor papan stadion berdasarkan divisi, reputasi, kapasitas, & tingkat keterisian stadion.',
    FOOTA: 'Ambidextrous / Kedua Kaki (Both): bisa bermain di slot LB/RB tanpa pengali salah kaki 0,95 dan pembulatannya.',
    FORMFIT: 'Great Fit (≥98.5% skor XI terbaik) & Good Fit (≥96.0%) adalah label kecocokan pemain terhadap slot formasi di UI game (#23991/#62454) — tidak memberi bonus ekstra di Match Engine. Monte Carlo Win% adalah perkiraan untuk membandingkan kandidat, bukan hasil pasti pertandingan.',
    STAFF: 'Coaching Staff (Staf Kepelatihan · OTA 3.0.1 #25396): 5 pos pribadi manajer (Fisik, Dokter, Pelatih Kiper, Scout, Marketing). Kosong = penalti -1.25 (lebih buruk dari 1★!), 3★ = netral 1.00×, 5★ = puncak bonus. Gaji tiap tgl 2, pesangon 3× gaji.',
    AHEADAGE: 'Ahead of Age (#19413/#19414/#21528): Force pemain sudah melampaui plafon sementara untuk usianya (66% @≤17th, 72% @18th, 78% @19th, 83% @20th, 88% @21th, 93% @22th, 97% @23th dari legacy PotCap) — laju pertumbuhan mingguan dipotong ×0.5 hingga usia/plafon menyusul. PotCap asli TIDAK berubah!',
    STALLEDUI: 'UI Game "Stop improving" Palsu (#18547/#21528): di Scale-100 Force ≥84 butuh >1.00 growthFrac (mis. 1.25 di F85→86, 2.00 di F88→89, 2.25 di F90→91) untuk naik +1 Force. Saat growthFrac melewati ≥1.00 sebelum ambang tersebut, UI game salah melabeli "stalled/stop improving" padahal pertumbuhan tetap berjalan menuju PotCap aslinya!',
  };
}
const BADGE_TIPS = buildBadgeTips();
function tipFor(code) {
  const k = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return BADGE_TIPS[k] || '';
}
function openGlossary() {
  const el = document.getElementById('glossary-modal');
  if (el) el.classList.add('open');
}
function closeGlossary() {
  const el = document.getElementById('glossary-modal');
  if (el) el.classList.remove('open');
}

// ==================== NAVIGASI 6-TAB + SUB-TAB, DENSITY & CLIPBOARD (v8.0) ====================
let activeSubTabs = { t3: 't3-xi', t4: 't4-exp', t5: 't5-ov', t6: 't6-lg' };
let activeMatchIdx = 0;

function resolveNavGroup(tab, sub) {
  if (tab === 't1') return 'home';
  if (tab === 't2') return 'form';
  if (tab === 't3') return (sub === 't3-xi' || !sub) ? 'form' : 'squad';
  if (tab === 't4') return 'market';
  return 'more';
}

function goToView(tab, sub) {
  const validTabs = ['t1', 't2', 't3', 't4', 't5', 't6'];
  const t = validTabs.includes(tab) ? tab : 't1';
  activeTab = t;
  const targetSub = sub || activeSubTabs[t];
  const navGroup = resolveNavGroup(t, targetSub);
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + t));
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.nav ? (b.dataset.nav === navGroup) : (b.dataset.tab === t)));
  document.querySelectorAll('.bnav-item').forEach(b => b.classList.toggle('active', b.dataset.nav ? (b.dataset.nav === navGroup) : (b.dataset.tab === t)));

  if (targetSub) {
    activeSubTabs[t] = targetSub;
    const bar = document.querySelector(`.subtabs[data-group="${t}"]`);
    if (bar) {
      bar.querySelectorAll('.subtab').forEach(b => b.classList.toggle('active', b.dataset.sub === targetSub));
      const actSub = bar.querySelector('.subtab.active');
      if (actSub && typeof actSub.scrollIntoView === 'function' && window.innerWidth <= 900) {
        try { actSub.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (_) {}
      }
    }
    const panel = document.getElementById('panel-' + t);
    if (panel) {
      panel.querySelectorAll('.subpanel').forEach(sp => sp.classList.toggle('active', sp.id === 'sub-' + targetSub));
    }
    if (t === 't4' && typeof flushTab7Dirty === 'function') {
      try { flushTab7Dirty(targetSub); } catch (e) { console.error(e); }
    } else if (t === 't3' && targetSub === 't3-train' && typeof renderTrainingAudit === 'function') {
      const trEl = document.getElementById('t4-training');
      if (trEl && !trEl.innerHTML.trim()) { try { renderTrainingAudit(); } catch (e) { console.error(e); } }
    }
  }
  if (t === 't2' && typeof renderTab2 === 'function') {
    const am = document.getElementById('t2-active-match');
    if (!am || !am.innerHTML.trim()) { try { renderTab2(); } catch (e) { console.error(e); } }
    const mc = document.getElementById('wr-mc-box');
    if (mc && !mc.innerHTML.trim() && typeof triggerWarRoomMatchMC === 'function' && typeof warActiveFx !== 'undefined' && warActiveFx) {
      try { triggerWarRoomMatchMC(warActiveFx); } catch (e) { console.error(e); }
    }
  }
  if (t === 't3' && targetSub === 't3-xi' && typeof runTab3UniversalMC === 'function') {
    const mc = document.getElementById('t3-mc-body');
    if (mc && !mc.innerHTML.trim()) { try { runTab3UniversalMC(400); } catch (e) { console.error(e); } }
  }
  if (t === 't6' && targetSub === 't6-lg' && typeof renderQuantLab === 'function') {
    const mc = document.getElementById('t6-quant-body');
    if (mc && !mc.innerHTML.trim()) { try { renderQuantLab(); } catch (e) { console.error(e); } }
  }
  if (t === 't6') {
    const segBtns = document.querySelectorAll('#panel-t6 .v836-seg button[data-seg]');
    segBtns.forEach(b => {
      b.classList.toggle('is-active', targetSub === 't6-guide' ? b.dataset.seg === 't6-guide' : b.dataset.seg === 't6-main');
    });
    if (targetSub === 't6-guide' && typeof renderCheatGuide === 'function') {
      try { renderCheatGuide(); } catch (e) { console.error(e); }
    }
  }
  if (typeof renderStickyCartBar === 'function') renderStickyCartBar();
  if (typeof window !== 'undefined' && window.innerWidth <= 900) {
    window.scrollTo(0, 0);
  }
  try {
    localStorage.setItem('lf_opt_v8_nav', JSON.stringify({ tab: activeTab, subs: activeSubTabs }));
  } catch {}
}

function restoreLastView() {
  try {
    const raw = JSON.parse(localStorage.getItem('lf_opt_v8_nav') || 'null');
    if (raw && raw.tab) {
      if (raw.subs && typeof raw.subs === 'object') activeSubTabs = { ...activeSubTabs, ...raw.subs };
      goToView(raw.tab, activeSubTabs[raw.tab]);
    }
    const dens = localStorage.getItem('lf_opt_v8_density');
    if (dens === 'compact') {
      document.body.classList.add('compact');
      const bd = document.getElementById('btn-density');
      if (bd) bd.textContent = '↕️ Mode: Kompak';
    }
  } catch {}
}

function toggleDensity() {
  const isC = document.body.classList.toggle('compact');
  const bd = document.getElementById('btn-density');
  if (bd) bd.textContent = isC ? '↕️ Mode: Kompak' : '↕️ Mode: Lega';
  try { localStorage.setItem('lf_opt_v8_density', isC ? 'compact' : 'cozy'); } catch {}
}

function copyText(txt, label) {
  const done = () => showToast((label || 'Disalin') + ': ' + txt);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done));
  } else {
    fallbackCopy(txt, done);
  }
}

function fallbackCopy(txt, cb) {
  try {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    if (cb) cb();
  } catch {}
}

function formatPresTarget(kind, t) {
  if (typeof t === 'string') {
    const low = t.toLowerCase();
    if (low === 'safe' || low === 'stay') return 'Bertahan di Divisi';
    if (low === 'last16' || low === 'r16') return '16 Besar (R16)';
    if (low === 'qf') return 'Perempat Final (QF)';
    if (low === 'sf') return 'Semifinal (SF)';
    if (low === 'final' || low === '2') return 'Finalis (Top 2)';
    if (low === 'win' || low === 'title' || low === '1') return 'Juara (#1)';
  }
  const n = Number(t) || 1;
  if (n === 1) return 'Juara (#1)';
  if (kind === 'league') return 'Top ' + n;
  if (n === 2) return 'Finalis (Top 2)';
  if (n === 4) return 'Semifinalis (Top 4)';
  if (n === 8) return 'Perempat Final (Top 8)';
  if (n === 16) return '16 Besar (Top 16)';
  return 'Top ' + n;
}

function computeTitleStatus() {
  const st = D.standings || [];
  if (st.length < 2) return null;
  const nClubs = st.length;
  const totalRounds = (nClubs - 1) * 2;
  const user = st.find(s => s.isUser);
  if (!user) return null;
  const leader = st[0];
  const second = st[1];
  const remUser = Math.max(0, totalRounds - user.p);
  const remSecond = Math.max(0, totalRounds - second.p);

  if (user.pos === 1) {
    const lead = user.pts - second.pts;
    const maxSec = second.pts + remSecond * 3;
    // Edge Case Akhir Musim (0 laga tersisa)
    if (remSecond === 0 && (remUser === 0 || user.pts > second.pts || (user.pts === second.pts && user.gd >= second.gd))) {
      const tieMsg = lead > 0
        ? `Unggul ${lead} poin atas ${second.name}`
        : `Unggul selisih gol (${user.gd >= 0 ? '+' : ''}${user.gd}) atas ${second.name}`;
      return {
        userPos: 1, totalRounds, remUser, lead, secondName: second.name,
        clinched: true, needPts: 0,
        text: `🏆 JUARA LIGA! Musim selesai • ${tieMsg}.`
      };
    }
    if (user.pts > maxSec) {
      return {
        userPos: 1, totalRounds, remUser, lead, secondName: second.name,
        clinched: true, needPts: 0,
        text: `🏆 JUARA SECARA MATEMATIS! Unggul ${lead} poin atas ${second.name} di sisa ${remSecond} pekan.`
      };
    }
    const need = Math.max(1, maxSec - user.pts + 1);
    return {
      userPos: 1, totalRounds, remUser, lead, secondName: second.name,
      clinched: false, needPts: need,
      text: `🥇 Peringkat #1 (+${lead} poin dari ${second.name}). Butuh ${need} poin lagi dari sisa ${remUser} laga untuk kunci gelar!`
    };
  }

  const behind = leader.pts - user.pts;
  return {
    userPos: user.pos, totalRounds, remUser, lead: -behind, secondName: leader.name,
    clinched: false, needPts: null,
    text: remUser === 0
      ? `🏁 Musim selesai di Peringkat #${user.pos} (${user.pts} poin, selisih ${behind} poin dari juara ${leader.name}).`
      : `Peringkat #${user.pos} (${user.pts} poin, selisih ${behind} poin dari pemuncak ${leader.name} di sisa ${remUser} pekan).`
  };
}

function openSquadWithFilter(fltVal) {
  const inp = document.getElementById('t4-search');
  const sel = document.getElementById('t4-filter');
  if (inp) inp.value = '';
  if (sel) sel.value = fltVal || 'ALL';
  if (typeof renderRosterTable === 'function') renderRosterTable();
  goToView('t3', 't3-squad');
}

function openWarRoomOfficial(idx) {
  if (typeof warSimMode !== 'undefined') warSimMode = false;
  activeMatchIdx = Number(idx) || 0;
  if (typeof renderTab2 === 'function') renderTab2();
  goToView('t2');
}// ==================== PLAYER DRAWER (v8.0 TAHAP 2) ====================
let activeDrawer = null; // { kind: 'roster'|'youth'|'scout', id: string }

let compareSlots = []; // [{ kind: 'roster'|'bteam'|'scout', id: string }]

function closeCompareModal() {
  const el = document.getElementById('compare-modal');
  if (el) el.classList.remove('open');
}

function clearCompare() {
  compareSlots = [];
  closeCompareModal();
  if (activeDrawer) openPlayerDrawer(activeDrawer.kind, activeDrawer.id);
}

function resolveCompareRecord(kind, id) {
  if (kind === 'roster') {
    const p = (D.roster || []).find(x => x.id === id);
    if (!p) return null;
    return {
      kind, id, originLbl: 'SKUAD SENIOR', name: p.name, pos: p.pos, age: p.age, foot: p.foot, nat: p.nationality || '-', club: D.meta.teamName || 'Klub Saya',
      force: p.force, potCap: p.potCap, gap: Math.max(0, p.potCap - p.force), s1: p.s1, s2: p.s2, stackPct: p.stackPct || 0, nonStack: Boolean(p.nonStack),
      salary: p.salary || 0, marketValue: p.marketValue || 0, estCost: p.estRealSale || p.marketValue || 0, costLbl: 'Est. Jual 1.25x',
      contractDays: p.contractDays || 0, energy: p.energy ?? 100, tag: p.isSuperGem ? '⭐ SUPER GEM' : (p.isGem ? 'GEM' : (p.isTrap ? 'TRAP' : (p.stackGrade || 'STD'))),
    };
  }
  if (kind === 'bteam') {
    const bt = (D.bTeamInfo && D.bTeamInfo.roster) || [];
    const p = bt.find(x => x.id === id);
    if (!p) return null;
    return {
      kind, id, originLbl: 'TIM B (0€)', name: p.name, pos: p.pos, age: p.age, foot: p.foot, nat: p.nationality || '-', club: (D.bTeamInfo && D.bTeamInfo.bTeamName) || 'Tim B',
      force: p.force, potCap: p.potCap, gap: Math.max(0, (p.potCap || p.force) - p.force), s1: p.s1, s2: p.s2, stackPct: p.stackPct || 0, nonStack: Boolean(p.nonStack),
      salary: p.salary || 0, marketValue: p.marketValue || 0, estCost: 0, costLbl: 'Promosi 0€',
      contractDays: p.contractDays || 0, energy: p.energy ?? 100, tag: p.isSuperGem ? '⭐ SUPER GEM' : (p.isGem ? 'GEM' : (p.isTrap ? 'TRAP' : (p.stackGrade || 'STD'))),
    };
  }
  const r = (D.scoutPool || []).find(x => x[19] === id);
  if (!r) return null;
  const fl = String(r[18] || '');
  const isBos = r[15] <= 180 || fl.includes('BOSMAN');
  return {
    kind: 'scout', id, originLbl: 'SCOUT GLOBAL', name: r[0], pos: r[1], age: r[2], foot: r[3], nat: r[4] || '-', club: r[16] || 'Free Agent',
    force: r[5], potCap: r[7], gap: Math.max(0, r[7] - r[5]), s1: r[8], s2: r[9], stackPct: r[10] || 0, nonStack: Boolean(r[11]),
    salary: Math.round((r[12] || 0) * 0.95), marketValue: r[13] || 0, estCost: isBos ? 0 : (r[14] || 0), costLbl: isBos ? 'Bosman 0€' : 'Est. Beli',
    contractDays: r[15] || 0, energy: 100, tag: fl.includes('SGEM') ? '⭐ SUPER GEM' : (fl.includes('GEM') ? 'GEM' : (fl.includes('TRAP') ? 'TRAP' : (fl.includes('GOD') ? 'GOD' : 'SCOUT'))),
  };
}

function toggleComparePlayer(kind, id) {
  const idx = compareSlots.findIndex(s => s.kind === kind && s.id === id);
  if (idx >= 0) {
    compareSlots.splice(idx, 1);
    showToast('Dihapus dari daftar banding');
  } else {
    if (compareSlots.length >= 2) compareSlots.shift();
    compareSlots.push({ kind, id });
    if (compareSlots.length === 2) openCompareModal();
    else showToast('Slot Banding 1/2 dipilih — pilih 1 pemain lagi untuk membandingkan');
  }
  if (activeDrawer) openPlayerDrawer(activeDrawer.kind, activeDrawer.id);
}

function openCompareModal() {
  const modal = document.getElementById('compare-modal');
  const body = document.getElementById('compare-body');
  if (!modal || !body) return;
  const items = compareSlots.map(s => resolveCompareRecord(s.kind, s.id)).filter(Boolean);
  if (items.length < 2) {
    body.innerHTML = '<div class="c-muted">Pilih 2 pemain dari profil (Drawer) dengan tombol <b>⚖️ Bandingkan</b>.</div>';
    modal.classList.add('open');
    return;
  }
  const [a, b] = items;
  const cmpRow = (lbl, va, vb, rawA, rawB, higherBetter = true, fmtFn = x => String(x)) => {
    const winA = rawA !== rawB && (higherBetter ? rawA > rawB : rawA < rawB);
    const winB = rawA !== rawB && (higherBetter ? rawB > rawA : rawB < rawA);
    return `<tr><td class="c-muted">${lbl}</td><td class="mono ${winA ? 'c-green' : ''}"><b>${fmtFn(va)}</b></td><td class="mono ${winB ? 'c-green' : ''}"><b>${fmtFn(vb)}</b></td></tr>`;
  };
  body.innerHTML = `
    <div class="tbl-wrap"><table class="tbl" style="font-size:12px">
      <thead><tr>
        <th>Atribut</th>
        <th><a class="clickable-name" onclick="closeCompareModal();openPlayerDrawer('${escJs(a.kind)}','${escJs(a.id)}')">${esc(a.name)}</a> <span class="badge b-info">${esc(a.originLbl)}</span></th>
        <th><a class="clickable-name" onclick="closeCompareModal();openPlayerDrawer('${escJs(b.kind)}','${escJs(b.id)}')">${esc(b.name)}</a> <span class="badge b-info">${esc(b.originLbl)}</span></th>
      </tr></thead>
      <tbody>
        <tr><td class="c-muted">Pos · Kaki · Negara</td><td class="mono">${fmtPos(a.pos)} · ${fmtFoot(a.foot)} · ${esc(a.nat)}</td><td class="mono">${fmtPos(b.pos)} · ${fmtFoot(b.foot)} · ${esc(b.nat)}</td></tr>
        <tr><td class="c-muted">Klub &amp; Status</td><td>${esc(a.club)} <span class="badge b-accent">${esc(a.tag)}</span></td><td>${esc(b.club)} <span class="badge b-accent">${esc(b.tag)}</span></td></tr>
        ${cmpRow('Force Saat Ini', a.force, b.force, a.force, b.force, true)}
        ${cmpRow('PotCap (Plafon)', a.potCap, b.potCap, a.potCap, b.potCap, true)}
        ${cmpRow('Ruang Tumbuh (+Gap)', '+' + a.gap, '+' + b.gap, a.gap, b.gap, true)}
        ${cmpRow('Usia', a.age + ' th', b.age + ' th', a.age, b.age, false)}
        ${cmpRow('Skill Stack', `${fmtSkills(a.s1, a.s2)} (+${a.stackPct}%)`, `${fmtSkills(b.s1, b.s2)} (+${b.stackPct}%)`, a.nonStack ? -1 : a.stackPct, b.nonStack ? -1 : b.stackPct, true)}
        ${cmpRow('Gaji / Bulan', a.salary, b.salary, a.salary, b.salary, false, fmtM)}
        ${cmpRow('Market Value', a.marketValue, b.marketValue, a.marketValue, b.marketValue, true, fmtM)}
        ${cmpRow('Harga (Beli/Jual)', `${fmtM(a.estCost)} (${a.costLbl})`, `${fmtM(b.estCost)} (${b.costLbl})`, a.estCost, b.estCost, false)}
        ${cmpRow('Sisa Kontrak', a.contractDays + ' hari', b.contractDays + ' hari', a.contractDays, b.contractDays, true)}
      </tbody>
    </table></div>`;
  modal.classList.add('open');
}

function compareBtnHtml(kind, id) {
  const inCmp = compareSlots.some(s => s.kind === kind && s.id === id);
  const viewReady = compareSlots.length === 2
    ? `<button type="button" class="btn btn-sm btn-accent" onclick="openCompareModal()">⚖️ Hasil (2/2)</button>`
    : '';
  return `<button type="button" class="btn btn-sm ${inCmp ? 'btn-amber' : ''}" onclick="toggleComparePlayer('${escJs(kind)}','${escJs(id)}')" title="Bandingkan 2 pemain side-by-side">${inCmp ? '✓ Banding' : `⚖️ Banding (${compareSlots.length}/2)`}</button>${viewReady}`;
}

function closePlayerDrawer() {
  activeDrawer = null;
  compareSlots = [];
  if (typeof closeCompareModal === 'function') closeCompareModal();
  const bg = document.getElementById('player-drawer-bg');
  if (bg) bg.classList.remove('open');
}

function buyerDemandBadgeHtml(p, compact = false) {
  if (!p) return '';
  if (!p.buyerDemandTier) {
    return `<span class="badge b-muted" title="Muat ulang file save / klik Sync Drive agar jumlah klub peminat AI dihitung">${compact ? '↻ Sync' : '↻ Muat ulang save'}</span>`;
  }
  const tier = p.buyerDemandTier;
  const cnt = Number(p.estBuyersCount || 0);
  const aff = (p.estAffordBuyersCount !== undefined && p.estAffordBuyersCount !== null) ? Number(p.estAffordBuyersCount) : cnt;
  const tip = esc(p.buyerDemandNote || 'Estimasi klub AI yang mampu membeli');
  const affTag = (!compact && aff < cnt && aff === 0) ? ' · 💸Kas AI 0' : ((!compact && aff < cnt) ? ` · ${aff} kas cukup` : '');
  if (tier === 'LOCKED') return `<span class="badge b-muted" title="${tip}">🔒 ${compact ? 'Kunci' : 'Terkunci'}</span>`;
  if (tier === 'HOT') return `<span class="badge ${aff === 0 ? 'b-warn' : 'b-good'} mono" title="${tip}">🔥 ${compact ? cnt + ' klb' : `Ramai (${cnt} klub${affTag})`}</span>`;
  if (tier === 'WARM') return `<span class="badge ${aff === 0 ? 'b-warn' : 'b-info'} mono" title="${tip}">⚖️ ${compact ? cnt + ' klb' : `Sedang (${cnt} klub${affTag})`}</span>`;
  if (tier === 'LOW') return `<span class="badge b-warn mono" title="${tip}">🧊 ${compact ? cnt + ' klb' : `Tipis (${cnt} klub${affTag})`}</span>`;
  return `<span class="badge b-crit mono" title="${tip}">❄️ ${compact ? '0 klb' : 'Sepi (0 klub)'}</span>`;
}

function calcDrawerCounter(mv = 0, isArab = false) {
  const inp = document.getElementById('drw-ctr-inp');
  const unitSel = document.getElementById('drw-ctr-unit');
  const out = document.getElementById('drw-ctr-out');
  if (!inp || !out) return;
  const raw = Math.max(0, parseFloat(inp.value) || 0);
  const u = (unitSel && unitSel.value) || 'K';
  const fmtU = v => u === 'M' ? v.toFixed(2) + ' M' : Math.round(v).toLocaleString('id-ID') + ' K';
  const arabRef = mv > 0 ? (mv / (u === 'M' ? 1e6 : 1e3)) : raw;
  out.innerHTML = `
    <div style="margin-top:5px">Counter Aman (<b>+40%</b>): <b class="mono c-green" style="font-size:14px">${fmtU(raw * 1.40)}</b> <span class="badge b-good">0% Batal</span></div>
    <div class="c-muted mono" style="font-size:10.5px;margin-top:2px">Est. Cair (1.25x): <b>${fmtU(raw * 1.25)}</b> · Batas Batal (1.43x): <span class="c-red">${fmtU(raw * 1.43)}</span></div>
    ${isArab ? `<div class="c-purple mono" style="font-size:10.5px;margin-top:2px">💎 Tawaran Arab 2.5–3x MV: <b>${fmtU(arabRef * 2.5)} – ${fmtU(arabRef * 3.0)}</b> (0% fee, tidak bisa di-counter)</div>` : ''}`;
}

function energyPillHtml(en) {
  const v = Number(en ?? 100);
  const cls = v >= 95 ? 'en-hi' : (v >= 85 ? 'en-md' : (v >= 70 ? 'en-lo' : 'en-cr'));
  return `<span class="en-pill mono ${cls}">${v}%</span>`;
}

function growthBarHtml(gf, nearDrop, nextStepGf = 1, aheadOfAge = false) {
  const v = Number(gf) || 0;
  const isNeg = v < 0;
  const req = Math.max(1, Number(nextStepGf) || 1);
  const pct = Math.min(100, Math.round((Math.abs(v) / (isNeg ? 0.97 : req)) * 100));
  const color = isNeg ? 'var(--red)' : (v >= 1 && req > 1 ? 'var(--amber)' : 'var(--green)');
  const txtCls = isNeg ? 'c-red' : (v >= 1 && req > 1 ? 'c-amber' : 'c-green');
  const tipParts = [isNeg ? 'Progress menuju -1 Force (di -0.97)' : `Progress menuju +1 Force (butuh +${req.toFixed(2)})`];
  if (!isNeg && req > 1) tipParts.push(`Scale-100: jika gf ≥ 1.00 sebelum +${req.toFixed(2)}, UI game melabeli "stalled/stop improving" sementara`);
  if (!isNeg && aheadOfAge) tipParts.push('Ahead-of-Age (#19414): laju growth ×0.5');
  const reqSub = (!isNeg && req > 1) ? `<span class="c-muted" style="font-size:9.5px">/${req.toFixed(2)}</span>` : '';
  const suffix = nearDrop ? '⚠' : ((!isNeg && v >= 1 && req > 1) ? '⏸' : (aheadOfAge ? '⚡' : ''));
  return `<div class="mini-bar-wrap" title="${esc(tipParts.join(' · '))}">
    <div class="mini-bar-bg"><div class="mini-bar-fill" style="width:${pct}%;background:${color}"></div></div>
    <span class="mono ${txtCls}" style="font-size:11px;min-width:48px;text-align:right">${v >= 0 ? '+' : ''}${v.toFixed(2)}${reqSub}${suffix}</span>
  </div>`;
}

function minutesQuotaBarHtml(minPct, reqPct, mood) {
  const v = Math.min(100, Math.max(0, Number(minPct) || 0));
  const req = Math.min(100, Math.max(0, Number(reqPct) || 0));
  const color = mood === 'unhappy' ? 'var(--red)' : (mood === 'happy' ? 'var(--green)' : 'var(--sky)');
  return `<div class="mini-bar-wrap" title="Menit main ${v}% vs ambang minimal ${req}%">
    <div class="mini-bar-bg">
      <div class="mini-bar-fill" style="width:${v}%;background:${color}"></div>
      ${req > 0 ? `<div class="mini-bar-mark" style="left:${req}%"></div>` : ''}
    </div>
    <span class="mono" style="font-size:11px;min-width:42px;text-align:right">${v}%</span>
  </div>`;
}

function seasonPotCapDrawerHtml(p) {
  const sp = p && p.seasonPotCap;
  if (!sp) return '';
  if (sp.status === 'projected') {
    const cap98Note = (sp.current === 98 && sp.deltaInternal > 0 && sp.projected === 98)
      ? ' PotCap 98 bertahan karena pembulatan kurva (jalur menuju 99 belum terbukti).'
      : '';
    const cap99Note = sp.projected === 99
      ? ' Angka 99 berasal dari plafon save saat ini; jalur kenaikan performa ke 99 belum terbukti.'
      : '';
    return `<div class="drawer-kv"><span>Proyeksi PotCap akhir musim (OTA baru)</span><span class="mono"><b>${sp.current} → ${sp.projected}</b> · ${sp.games} laga / ${sp.ratingCount} rating · ${sp.average.toFixed(2)}</span></div><div class="c-muted" style="font-size:11px">Perkiraan dari data saat ini; hasil dapat berubah sebelum akhir musim. Perubahan internal: ${sp.deltaInternal >= 0 ? '+' : ''}${sp.deltaInternal}.${cap98Note}${cap99Note}</div>`;
  }
  if (sp.status === 'insufficient_data') {
    return `<div class="drawer-kv"><span>Proyeksi PotCap akhir musim (OTA baru)</span><span class="c-muted mono">${sp.current} → belum cukup data (${sp.games}/15 laga · ${sp.ratingCount}/15 rating)</span></div>`;
  }
  if (sp.status === 'missing_data') {
    return '<div class="c-muted" style="font-size:11px">Proyeksi PotCap akhir musim: belum cukup data laga atau rating.</div>';
  }
  return '';
}

function drawerPeakEtaHtml(p) {
  const Ueng = window.LFEngine && LFEngine.utils;
  const sp = p && p.seasonPotCap;
  const projRaw = (sp && sp.status === 'projected' && Number.isFinite(Number(sp.projected))) ? Number(sp.projected) : null;
  const projCap = projRaw !== null ? Math.min(98, projRaw) : null;
  const hasAltCap = projCap !== null && projCap !== p.potCap && projCap > p.force;
  const renderLine = (lbl, targetCap, cls = 'c-green') => {
    if (p && p.atEliteCap100) {
      return `<div class="drawer-kv"><span>${lbl}</span><span class="mono c-amber">Mentok Plafon 97 (skala 100)</span></div>`;
    }
    if (!(targetCap > p.force && p.age < p.declineAge)) return '';
    if (Ueng && Ueng.calcGrowthProjection) {
      const opts = {
        clubLevel: D.meta && D.meta.userTeamLevel,
        country: D.meta && D.meta.country,
        ctLevel: D.meta && D.meta.ctLevel,
        played: (p.gamesPlayed || 0) > 0 || (p.seasonMinutes || 0) > 0,
        gkBoost: D.trainAudit?.gkStaffBoost || 0,
        unhappy: p.mood === 'unhappy' || Boolean(p.roleSore) || Boolean(p.raiseSore),
        realScale: Boolean(D.meta && D.meta.realScale),
        fieldCurve: D.meta && D.meta.fieldCurve,
      };
      const simP = targetCap === p.potCap ? p : { ...p, potCap: targetCap };
      const pTr = Ueng.calcGrowthProjection(simP, { ...opts, inTrain: true });
      const pNr = Ueng.calcGrowthProjection(simP, { ...opts, inTrain: false });
      const trAge = Math.round((p.age + pTr.weeksToCap / 52) * 10) / 10;
      const nrAge = Math.round((p.age + pNr.weeksToCap / 52) * 10) / 10;
      const trReach = pTr.weeksToCap > 0 && pTr.weeksToCap < 520 && trAge <= p.declineAge;
      const nrReach = pNr.weeksToCap > 0 && pNr.weeksToCap < 520 && nrAge <= p.declineAge;
      const trTxt = trReach ? `<b>${trAge} thn</b> (${Math.round((pTr.weeksToCap / 52) * 10) / 10} msm)` : `Sebelum @${p.declineAge}th belum capai penuh`;
      const nrTxt = nrReach ? `${nrAge} thn` : `@${p.declineAge}th`;
      return `<div class="drawer-kv"><span>${lbl}${p.aheadOfAge ? ' (inc. 0.5×)' : ''}</span><span class="mono ${cls}">🏋️ ${trTxt} <span class="c-muted">· Tanpa Slot ${nrTxt}</span></span></div>`;
    }
    const eta = (window.LFEngine && LFEngine.roster && LFEngine.roster.estimatePeakEta)
      ? LFEngine.roster.estimatePeakEta(p.age, p.force, targetCap, p.growthFrac, D.meta && D.meta.userTeamLevel, D.meta && D.meta.ctLevel, p.declineAge)
      : null;
    if (!eta) return '';
    const trTxt = eta.train.reached ? `<b>${eta.train.peakAge} thn</b> (${eta.train.years} msm)` : `Mentok F${eta.train.endForce} @${p.declineAge}th`;
    const nrTxt = eta.normal.reached ? `${eta.normal.peakAge} thn` : `F${eta.normal.endForce}`;
    return `<div class="drawer-kv"><span>${lbl}</span><span class="mono ${cls}">🏋️ ${trTxt} <span class="c-muted">· Tanpa Slot ${nrTxt}</span></span></div>`;
  };
  return renderLine('Est. Capai PotCap saat ini', p.potCap, 'c-green')
    + (hasAltCap ? renderLine(`Skenario Akhir Musim (PotCap ${projCap})`, projCap, 'c-sky') : '');
}

function openPlayerDrawer(kind, id) {
  const bg = document.getElementById('player-drawer-bg');
  const body = document.getElementById('player-drawer-body');
  if (!bg || !body) return;
  activeDrawer = { kind, id };

  if (kind === 'roster') {
    const p = (D.roster || []).find(x => x.id === id);
    if (!p) return;
    const potSpan = Math.max(1, p.potCap - 20);
    const curFill = Math.min(100, Math.max(10, Math.round(((p.force - 20) / potSpan) * 100)));
    const gap = Math.max(0, p.potCap - p.force);
    const inSell = !!cartOut[p.id];
    const inXi = (D.bestXi && D.bestXi.xi || []).some(a => a.id === p.id);
    const toGolden = p.contractDays >= 60 ? (p.contractDays - 59) : 0;
    const actB = { crit: 'b-crit', warn: 'b-warn', good: 'b-good', accent: 'b-accent', info: 'b-info', muted: 'b-muted' }[p.actionCls] || 'b-muted';
    const cardsList = Object.entries(p.cardsByComp || {})
      .filter(([, v]) => v && ((v.y || 0) > 0 || (v.s || 0) > 0))
      .map(([cid, v]) => `${(window.LFEngine && LFEngine.utils ? LFEngine.utils.translateCompName(cid, cid) : cid)}: ${v.y || 0}🟨${v.s ? ' ' + v.s + '🟥' : ''}`);

    const isF = typeof isRosterForeign === 'function'
      ? isRosterForeign(p)
      : Boolean(D && D.meta && D.meta.country && p.nationality && String(p.nationality).toUpperCase() !== String(D.meta.country).toUpperCase());

    body.innerHTML = `
      <div class="flex-between mb-8" style="align-items:flex-start;flex-wrap:nowrap;gap:8px">
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <span class="badge b-good">SKUAD SENIOR • RANK #${p.squadRank}</span>
          ${isF ? `<span class="badge b-warn">🌐 ASING${p.nationality ? ' · ' + esc(p.nationality) : ''}</span>` : `<span class="badge b-info">🏠 LOKAL${p.nationality ? ' · ' + esc(p.nationality) : ''}</span>`}
          ${inXi ? '<span class="badge b-info">BEST XI</span>' : '<span class="badge b-muted">CADANGAN</span>'}
          ${p.isTop5Arab ? '<span class="badge b-accent">ARAB WATCH</span>' : ''}
        </div>
        <button type="button" class="btn drawer-close-btn" aria-label="Tutup" title="Tutup (ESC)" onclick="closePlayerDrawer()">✕</button>
      </div>
      <div style="font-size:19px;font-weight:900;margin-bottom:3px">
        ${esc(p.name)} ${p.top ? '👑' : (p.star ? '⭐' : '')}
      </div>
      <div class="c-muted" style="font-size:12px;margin-bottom:10px">
        <b>${fmtPos(p.pos)}</b> • ${p.age} thn (mulai turun @${p.declineAge}) • Kaki <b>${fmtFoot(p.foot)}</b> • ${esc(p.nationality || '-')}
      </div>
      <div class="pill-row">
        <span class="badge ${p.decision ? p.decision.cls : actB}">${esc(p.decision ? p.decision.label : p.action)}</span>
        ${p.coachBond === 'idol' ? `<span class="badge b-ok">💚 IDOL (−15% Gaji)</span>` : (p.coachBond === 'foe' ? `<span class="badge b-crit">💔 FOE (+30% Gaji)</span>` : (p.nearIdolGamesLeft > 0 ? `<span class="badge b-sky">💚 ${15 - p.nearIdolGamesLeft}/15 laga → Idol</span>` : ''))}
        ${(p.endingSaleMul && p.endingSaleMul < 1) ? `<span class="badge b-warn">⏳ EndSale ${Math.round(p.endingSaleMul * 100)}%</span>` : ''}
        ${p.injured ? `<span class="badge b-crit">🏥 Cedera ${p.injuryDays}d</span>` : ''}
        ${p.fineSlump > 0 ? `<span class="badge b-crit">SLUMP -${p.fineSlumpPct}% (${p.fineSlumpDays}d)</span>` : ''}
        ${p.isTrap ? `<span class="badge b-crit" title="${esc(tipFor('TRAP'))}">TRAP</span>` : ''}
        ${p.isSuperGem ? `<span class="badge b-accent" title="${esc(tipFor('SGEM'))}">💎 SUPER GEM</span>` : (p.isGem ? `<span class="badge b-good" title="${esc(tipFor('GEM'))}">GEM</span>` : '')}
        ${(p.aheadOfAge && p.force < p.potCap) ? `<span class="badge b-warn" title="${esc(tipFor('AHEADAGE'))}">⚡ AHEAD OF AGE (0.5×)</span>` : ''}
        ${p.gameUiStalled ? `<span class="badge b-info" title="${esc(tipFor('STALLEDUI'))}">⏸ UI GAME STALLED (PALSU)</span>` : ''}
        ${(p.openRaiseAsk) ? `<span class="badge b-warn" title="Permintaan naik gaji OPEN (belum dijawab)">💼 Naik Gaji +${p.openRaiseAsk.increasePct}%</span>` : ''}
        ${(window.LFEngine && LFEngine.scout && typeof LFEngine.scout.isAdaptingAbroad === 'function' && LFEngine.scout.isAdaptingAbroad(p, D.meta && D.meta.country)) ? `<span class="badge b-info" title="Masih adaptasi luar negeri (integrasi <100%) — performa & chemistry belum penuh.">🌍 ADAPT</span>` : ''}
        ${(() => {
          const u = window.LFEngine && LFEngine.utils;
          if (!u || typeof u.homeTieWageMul !== 'function') return '';
          const ht = u.homeTieWageMul({ formedAtClub: p.formedAtClub, age: p.age, seasons: p.coachBondSeasons || 0 });
          if (!ht.tie) return '';
          return `<span class="badge b-good" title="Pulang Kampung (HOME_TIE OTA fac5fb1f): pengali gaji ${ht.wageMul}× · persuasi +${Math.round(ht.persuadeBonus * 100)}%">🏠 ${ht.tie === 'born' ? 'AKADEMI' : 'IKATAN'} (${Math.round((1 - ht.wageMul) * -100)}% gaji)</span>`;
        })()}
      </div>

      ${p.decision ? `
        <div class="drawer-sec">
          <h3>🧭 Keputusan Skuad: <span class="badge ${p.decision.cls}">${esc(p.decision.label)}</span></h3>
          <div style="font-size:12px;line-height:1.45;margin-bottom:4px">${esc(p.decision.reason)}</div>
          ${p.decision.alternative ? `<div class="c-amber" style="font-size:11.5px;line-height:1.4;margin-bottom:4px">${esc(p.decision.alternative)}</div>` : ''}
          ${(p.decision.factors && p.decision.factors.replacement) ? `<div class="drawer-kv"><span>Pelapis Internal</span><b class="mono">${esc(p.decision.factors.replacement.name)} (${esc(p.decision.factors.replacement.source)} · F${p.decision.factors.replacement.force}→${p.decision.factors.replacement.potCap})</b></div>` : ''}
          <div class="drawer-kv"><span>Aksi Rinci</span><span class="badge ${actB}">${esc(p.action)}</span></div>
        </div>` : ''}

      <div class="drawer-sec">
        <h3>📊 Kekuatan, PotCap &amp; Pertumbuhan</h3>
        <div class="drawer-kv"><span>Force → PotCap saat ini</span><b class="mono"><span style="font-size:15px">${p.force}</span> → <span class="c-green">${p.potCap}</span> <span class="c-muted">(+${gap} ruang)</span></b></div>
        ${p.atEliteCap100 ? `<div class="drawer-kv" title="Terverifikasi OTA fac5fb1f #23317 weeklyEvolve (skala 100); jalur latihan lain sedang diverifikasi."><span>Plafon Pertumbuhan</span><span class="badge b-warn mono">⚠ Plafon 97 · PotCap ${p.potCap}</span></div>` : ''}
        ${seasonPotCapDrawerHtml(p)}
        <div class="mini-bar-bg" style="height:9px;margin:5px 0 8px"><div class="mini-bar-fill" style="width:${curFill}%;background:linear-gradient(90deg,var(--sky),var(--green))"></div></div>
        <div class="drawer-kv"><span>Tampilan Potential UI</span><span class="mono">${p.potential} ${p.isTrap ? '<b class="c-red">(lebih tinggi dr asli!)</b>' : ''}</span></div>
        <div class="drawer-kv"><span>Progress GrowthFrac</span>${growthBarHtml(p.growthFrac, p.nearDrop, p.nextStepGf, p.aheadOfAge)}</div>
        ${(p.force < p.potCap && (p.aheadOfAge || (p.nextStepGf || 1) > 1 || p.gameUiStalled)) ? `<div class="c-muted" style="font-size:11px;margin:-2px 0 6px;line-height:1.4">
          ${(p.nextStepGf || 1) > 1 ? `Naik <b>F${p.force}→${p.force + 1}</b> butuh <b class="mono">gf ≥ ${Number(p.nextStepGf).toFixed(2)}</b>${p.gameUiStalled ? ' — UI game melabeli <i>Stop improving</i> karena gf ≥ 1.00, padahal pertumbuhan terus lanjut!' : ' (saat gf ≥ 1.00, UI game sementara melabeli <i>Stop improving</i> #18547)'}.` : ''}
          ${p.aheadOfAge ? ` Melampaui age-cap ${p.age}th (F${p.ageCapForce}): laju growth dipotong <b>0.5×</b> (#19414).` : ''}
        </div>` : ''}
        ${drawerPeakEtaHtml(p)}
        ${(() => {
          const ta = D.trainAudit || {};
          const inTr = (ta.currentIds || []).includes(p.id);
          const recIdx = (ta.ideal || []).findIndex(x => x.id === p.id || x.name === p.name);
          const projUp = p.seasonPotCap && p.seasonPotCap.status === 'projected' && p.seasonPotCap.projected > p.potCap && p.age < p.declineAge;
          if (inTr && p.age >= p.declineAge) {
            return `<div class="drawer-kv"><span>Special Training</span><span class="badge b-info">🛡️ Veteran di Slot (Tahan Regresi)</span></div>`;
          }
          if (inTr && p.atEliteCap100) {
            return `<div class="drawer-kv"><span>Special Training</span><span class="badge b-warn">⏸ PLAFON PERTUMBUHAN 97 (PotCap save ${p.potCap})</span></div>`;
          }
          if (inTr && p.force >= p.potCap) {
            if (projUp && p.age <= 28) {
              return `<div class="drawer-kv"><span>Special Training</span><span class="badge b-warn">⏸ MENTOK S.D. AKHIR MUSIM (Proyeksi → ${p.seasonPotCap.projected})</span></div>`;
            }
            return '<div class="drawer-kv"><span>Special Training</span><span class="badge b-crit">⚠ MENTOK POTCAP — KELUARKAN!</span></div>';
          }
          if (inTr) {
            return '<div class="drawer-kv"><span>Special Training</span><span class="badge b-good">🏋️ Aktif di Slot Training</span></div>';
          }
          if (recIdx >= 0 && recIdx < (ta.slots || 4)) {
            return `<div class="drawer-kv"><span>Special Training</span><span class="badge b-info">✨ Rekomendasi Masuk (#${recIdx + 1})</span></div>`;
          }
          return '';
        })()}
        <div class="drawer-kv"><span>Skill &amp; Stacking</span><span><span class="badge ${p.nonStack ? 'b-crit' : 'b-good'}">${fmtSkills(p.s1, p.s2)} (+${p.stackPct}%)</span>${p.ms ? ` <span class="c-sky" style="font-size:10px" title="Skill diubah lewat latihan (${esc(p.ms)})">✎ terlatih</span>` : ''}</span></div>
        <div class="c-muted" style="font-size:11px;margin-top:4px">${esc(p.stackNote)}</div>
        ${(() => {
          const ctLv = (D.meta && D.meta.ctLevel) || 1;
          const tac = window.LFEngine && LFEngine.tactics;
          const lines = [];
          const plan = typeof getCurrentSkillPlan === 'function' ? getCurrentSkillPlan() : null;
          const pEntry = plan && plan.byPlayerId ? plan.byPlayerId[p.id] : null;
          const bestEv = pEntry && pEntry.best ? pEntry.best : null;
          if (p.sk) {
            const wg = tac && tac.skillWeeklyGain ? tac.skillWeeklyGain(p, ctLv) : 0;
            const wl = tac && tac.skillWeeksLeft ? tac.skillWeeksLeft(p, ctLv) : 0;
            lines.push(`<div class="drawer-kv"><span>Latihan Skill Aktif</span><span class="mono">Slot ${p.sks || 1} → <b class="c-sky">${esc(fmtSkill(p.sk))} (${Math.round(p.skv || 0)}%)</b> · +${wg}%/mgg (~${wl} mgg${p.injured ? ', <b class="c-red">jeda cedera</b>' : ''})</span></div>`);
          }
          if (pEntry) {
            const st = pEntry.baseStatus || {};
            const stCls = st.planGroup === 'startable' ? 'b-good' : (st.planGroup === 'planned' ? 'b-warn' : 'b-crit');
            const stLbl = st.planGroup === 'startable' ? 'BISA DIMULAI' : (st.planGroup === 'planned' ? 'DIRENCANAKAN' : 'TIDAK TERSEDIA');
            lines.push(`<div class="drawer-kv"><span>Status Latihan Skill</span><span class="badge ${stCls}">${stLbl}</span></div>`);
            if (!st.ok && st.reason) {
              lines.push(`<div class="c-amber" style="font-size:11px;margin:-2px 0 4px">${esc(st.reason)}</div>`);
            }
            if (Array.isArray(pEntry.pool) && pEntry.pool.length) {
              lines.push(`<div class="c-muted" style="font-size:11px;margin:2px 0">Pool legal ${esc(fmtPos(p.pos))}: <span class="mono">${pEntry.pool.map(s => esc(fmtSkill(s))).join(' · ')}</span></div>`);
            }
            if (bestEv && plan && plan.context) {
              const c = plan.context;
              const roleTxt = bestEv.role.isStarter
                ? `Starter Slot ${fmtPos(bestEv.role.slotPos)} (Sektor ${bestEv.role.sectorCode}${bestEv.role.isWildcard ? ' · Wildcard' : ''})`
                : 'Cadangan / Prospek';
              lines.push(`<div style="margin-top:6px;padding:7px 9px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;font-size:11px">
                <div class="flex-between" style="gap:6px;flex-wrap:wrap">
                  <b>✨ Saran Skill (${esc(fmtForm(c.formation))} · ${esc(c.playStyleLabel)})</b>
                  <span class="badge ${bestEv.timing.afterMatchDeadline ? 'b-crit' : 'b-info'} mono">Slot ${bestEv.slotNum}: ${esc(fmtSkill(bestEv.oldSkill) || 'Kosong')} → ${esc(fmtSkill(bestEv.newSkill))} (~${bestEv.timing.etaWeeks} mgg)</span>
                </div>
                <div class="c-muted" style="margin-top:2px">${esc(roleTxt)}</div>
                ${typeof formatSkillChangeSummaryHtml === 'function' ? formatSkillChangeSummaryHtml(bestEv) : ''}
              </div>`);
            }
          } else if (tac && tac.canStartSkillReason) {
            const skBusy = (D.skillAudit && D.skillAudit.usedSlots) || 0;
            const chk = tac.canStartSkillReason(p, ctLv, skBusy, D.meta && D.meta.season);
            if (!chk.ok) lines.push(`<div class="drawer-kv"><span>Status Latihan Skill</span><span class="c-amber mono">⛔ ${esc(chk.reason)}</span></div>`);
          }
          if (p.ap) {
            if (p.apv >= 100) {
              lines.push(`<div class="drawer-kv"><span>Adaptasi Posisi</span><span class="badge b-good">✅ Natural 100%: ${fmtPos(p.ap)}</span></div>`);
            } else {
              const wgA = tac && tac.adaptWeeklyGain ? tac.adaptWeeklyGain(p, p.ap, ctLv) : 0;
              const wlA = tac && tac.adaptWeeksLeft ? tac.adaptWeeksLeft(p, p.ap, ctLv) : 0;
              lines.push(`<div class="drawer-kv"><span>Adaptasi Posisi</span><span class="mono"><b class="c-sky">${fmtPos(p.ap)} (${Math.round(p.apv || 0)}%)</b> · +${wgA}%/mgg (~${wlA} mgg${p.injured ? ', <b class="c-red">jeda cedera</b>' : ''})</span></div>`);
            }
          }
          return lines.join('');
        })()}
      </div>

      <div class="drawer-sec">
        <h3>⚡ Kondisi, Chemistry &amp; Ruang Ganti</h3>
        <div class="drawer-kv"><span>Energi / Stamina</span>${energyPillHtml(p.energy)}</div>
        <div class="drawer-kv"><span>Chemistry Integrasi &amp; Ritme</span><span class="mono">Integrasi <b class="c-green">${p.integration ?? 100}%</b> • Ritme 3 Laga <b>${Math.round((p.rhythm ?? 1) * 100)}%</b> <span class="c-muted">(rx=${p.rx ?? 7})</span></span></div>
        <div class="drawer-kv"><span>Statistik Musim Ini</span><span class="mono"><b>${p.gamesPlayed}</b> laga (${p.seasonMinutes || 0} mnt) • <b>${p.goals}</b> gol • <b>${p.assists}</b> asis • Avg <b>${p.avgRating}</b></span></div>
        <div class="drawer-kv"><span>Mood &amp; Role v9</span><span class="badge ${p.mood === 'unhappy' ? 'b-crit' : (p.mood === 'happy' ? 'b-good' : ((p.nearQuota || p.mood === 'warn') ? 'b-warn' : 'b-info'))}">${p.mood.toUpperCase()} · ${esc(p.moodReason)}</span></div>
        <div class="drawer-kv"><span>Menit Main (Target ${p.reqPct}%)</span>${minutesQuotaBarHtml(p.minPct, p.reqPct, p.mood)}</div>
        ${(p.minsDeficit > 0 && !p.moodImmune) ? `<div class="drawer-kv"><span>Defisit Menit Main</span><b class="mono c-amber">Kurang ${p.minsDeficit} mnt (~${p.gamesDeficit} laga penuh)</b></div>` : ''}
        ${cardsList.length ? `<div class="drawer-kv"><span>Kartu Aktif</span><span class="mono c-amber">${esc(cardsList.join(' · '))}</span></div>` : ''}
      </div>

      <div class="drawer-sec">
        <h3>💰 Kontrak, Jual &amp; Mini Kalkulator Counter</h3>
        <div class="drawer-kv"><span>Sisa Kontrak</span><b class="mono ${p.contractDays <= 10 ? 'c-red' : (p.contractDays < 60 ? 'c-green' : (p.contractDays <= 90 ? 'c-amber' : ''))}">${p.contractDays} hari${toGolden > 0 ? ` <span class="c-muted">(Golden dlm ${toGolden}h)</span>` : ''}</b></div>
        <div class="drawer-kv"><span>Aksi Kontrak Instan (3Th)</span><span class="mono">${p.contractDays <= 10
          ? `<b class="c-red">Zona Terlambat (+38%) → pakai Loophole Auto-Renew 0% (${fmtM(p.salary)}/bln)</b>`
          : (p.contractDays < 60
            ? `<b class="c-green">GOLDEN 11–59h → 3Th ~${fmtM(p.renew3yrWinEst || Math.round(p.salary * 0.98 * (p.bondWageMul || 1)))}/bln (−2%, 2Th −5%${p.coachBond === 'idol' ? ' · Idol -15%' : ''})</b>`
            : `<b class="c-amber">Renew ≥60h (+18% = ${fmtM(Math.round(p.salary * 1.18 * (p.bondWageMul || 1)))}/bln)${p.contractDays <= 90 ? ' — tunggu 59h' : ''}</b>`)}</span></div>
        ${p.renewBonus30Est ? `<div class="drawer-kv"><span>Opsi DP Bonus −30% Gaji (1.2×)</span><span class="mono c-sky">Gaji jadi <b>${fmtM(p.renewBonus30Est.minimum)}/bln</b> (DP ${fmtM(p.renewBonus30Est.bonusCost)})</span></div>` : ''}
        ${(() => {
          const u = window.LFEngine && LFEngine.utils;
          if (!u || typeof u.renewalWithBonus !== 'function' || !(p.salary > 0)) return '';
          const rStart = u.renewalWithBonus(p.salary, p.contractDays, 3, 0, { role: 'starter' });
          const rRes   = u.renewalWithBonus(p.salary, p.contractDays, 3, 0, { role: 'reserve' });
          const curRole = inXi ? 'starter' : 'reserve';
          const curBase = inXi ? rStart.baseMin : rRes.baseMin;
          const tiers  = typeof u.renewalTierSalaries === 'function' ? u.renewalTierSalaries(curBase, p.salary) : [];
          const earlyDays = (LFEngine.CFG && LFEngine.CFG.CONTRACT_EARLY_DAYS) || 210;
          const earlyTag = (p.contractDays > 180 && p.contractDays <= earlyDays) ? ` <span class="badge b-sky">Dini ≤${earlyDays}h</span>` : '';
          return `
            <div class="drawer-kv" title="RENEWAL_ROLE (OTA 4.0.0): starter −6%, rotation 0%, reserve +4%."><span>Role &amp; 3Th (${inXi ? 'Starter −6%' : 'Reserve +4%'})${earlyTag}</span><span class="mono"><b class="c-green">${fmtM(rStart.baseMin)}</b> / <b class="c-amber">${fmtM(rRes.baseMin)}</b></span></div>
            ${tiers.length ? `<div class="drawer-kv"><span>5 Tier Tawaran (${curRole})</span><span class="mono c-muted" style="font-size:10.5px">${tiers.map(v => fmtM(v)).join(' · ')}</span></div>` : ''}`;
        })()}
        <div class="drawer-kv"><span>Coach Bond &amp; Kuota Gaji</span><span class="mono">${p.coachBond === 'idol' ? '<b class="c-green">IDOL (0.85× gaji)</b>' : (p.coachBond === 'foe' ? '<b class="c-red">FOE (1.30× gaji)</b>' : `<span class="c-muted">Netral (${p.coachBondSeasons || 0}/2 msm)</span>`)} · <span class="${p.salaryCutLocked ? 'c-red' : 'c-green'}">Potong ${p.salaryCuts || 0}/1</span></span></div>
        <div class="drawer-kv"><span>Gaji Bulanan (Lantai ${Math.round((p.salaryFloorFactor || 0.90) * 100)}%)</span><b class="mono">${fmtM(p.salary)}/bln</b></div>
        ${p.benchCutSave ? `<div class="drawer-kv"><span>Trik Bangku Cadangan</span><b class="mono c-sky">Cadangan -12% floor → Hemat -${fmtM(p.benchCutSave)}/bln</b></div>` : ''}
        <div class="drawer-kv"><span>Market Value &amp; Ending Sale</span><span class="mono">${fmtM(p.marketValue)}${(p.endingSaleMul && p.endingSaleMul < 1) ? ` <b class="c-amber">(≤365h: ${Math.round(p.endingSaleMul * 100)}% → ${fmtM(p.effSellDialogMV)})</b>` : ''}${p.injured ? ` <b class="c-red">(Cedera ${Math.round((p.injurySaleMul || 1) * 100)}%)</b>` : ''}</span></div>
        ${(p.endingSaleLossGross > 0) ? `<div class="drawer-kv"><span>Tip Nilai Jual (SellDialog)</span><b class="mono c-amber">Renew >365h dulu sebelum jual → selamatkan +${fmtM(p.endingSaleLossGross)} MV!</b></div>` : ''}
        <div class="drawer-kv"><span>Minat Pasar (Peminat AI)</span><span id="drw-buyer-demand">${buyerDemandBadgeHtml(p)}${p.estBuyersCount > 0 && p.offerSlotsRange ? ` <span class="c-muted mono" style="font-size:10.5px">(${esc(p.offerSlotsRange)} klub/roll)</span>` : ''}</span></div>
        <div class="drawer-kv"><span>Fixed/Offer (−${Math.round((p.termFeeRate ?? 0) * 100)}% fee) vs Ctr Masuk (0%)</span><b class="mono c-green">Net ${fmtM(p.estDirectSaleNet)} <span class="c-muted">· Ctr 1.25x: ${fmtM(p.estRealSale)}</span></b></div>
        ${(() => {
          const gkCnt = (D.roster || []).filter(x => x.pos === 'G').length;
          const effMv = p.injured ? Math.round((p.marketValue || 0) * (p.injurySaleMul || 1)) : (p.marketValue || 0);
          const maxAsk = p.maxAskPrice || Math.round(effMv * 1.10);
          const maxAuc = p.maxAuctionPrice || Math.round(effMv * 1.20);
          let stTxt = `Purchase Offers maks <b class="c-green">${fmtM(maxAsk)}</b> (1.10x MV) · Lelang maks <b class="c-sky">${fmtM(maxAuc)}</b> (+20%)`;
          if (p.loanedFrom) stTxt = '<b class="c-amber">⚠ Pemain pinjaman — tidak bisa dijual</b>';
          else if (p.freeSigned) stTxt = `<b class="c-amber">⚠ Terkunci freeNoSale (${p.freeSignedDays || 365}h tersisa — renew kontrak TIDAK membuka kunci; Bosman bebas jual)</b>`;
          else if (p.pos === 'G' && gkCnt <= 1) stTxt = '<b class="c-amber">⚠ Terkunci minimal 1 kiper</b>';
          else if (p.lastInPositionLock) stTxt = '<b class="c-amber">⚠ Terkunci lastInPosition (stok lini 1/1 — promosikan pelapis dulu)</b>';
          else {
            if (p.forSaleOverCap) stTxt += ` · <b class="c-red">⚠ Harga pasangmu >1.10x MV!</b>`;
            if (p.injured) stTxt += ' <span class="c-red">(terpotong cedera!)</span>';
          }
          return `<div class="drawer-kv" id="drw-sell-ceiling" title="Jika memasang harga di atas 1.10x MV pada Purchase Offers, game tidak memunculkan klub peminat (0 tawaran)."><span>🏷️ Batas Harga Jual</span><span class="mono">${stTxt}</span></div>`;
        })()}
        <div class="drawer-kv"><span>Biaya Putus / Fee Jual (${Math.round((p.termFeeRate ?? 0) * 100)}%)</span><span class="mono c-red">-${fmtM(p.estTerminationCost || 0)}</span></div>
        ${p.isTop5Arab ? `<div class="drawer-kv"><span>Potensi Jackpot Arab (0% Fee, No Ctr)</span><b class="mono c-purple">${fmtM(p.estArabLow)} – ${fmtM(p.estArabHigh)}</b></div>` : ''}
        <div class="drawer-calc-box">
          <b>🧮 Mini Kalkulator Counter-Offer (+40%)</b>
          <div class="drawer-calc-row">
            <input id="drw-ctr-inp" type="number" class="input mono" style="flex:1;min-width:110px;padding:4px 7px;font-size:12px" value="${Math.max(1, Math.round((p.marketValue || 0) / 1000))}" oninput="calcDrawerCounter(${p.marketValue || 0}, ${p.isTop5Arab ? 'true' : 'false'})" placeholder="Tawaran masuk..." />
            <select id="drw-ctr-unit" style="width:auto;padding:4px 7px;font-size:11.5px" onchange="calcDrawerCounter(${p.marketValue || 0}, ${p.isTop5Arab ? 'true' : 'false'})">
              <option value="K" selected>Ribu (K)</option>
              <option value="M">Juta (M)</option>
            </select>
          </div>
          <div id="drw-ctr-out"></div>
        </div>
      </div>

      <div class="pill-row mt-12">
        <button class="btn ${inSell ? 'btn-amber' : 'btn-green'}" style="flex:1" onclick="toggleCartOut('${escJs(p.id)}');openPlayerDrawer('roster','${escJs(p.id)}')">
          ${inSell ? '✓ Sudah di Cart Jual (Lepas)' : '📤 Masukkan ke Cart Jual'}
        </button>
        ${compareBtnHtml('roster', p.id)}
        <button class="btn" onclick="closePlayerDrawer();goToView('t4','t4-cart')">🛒 Buka Cart</button>
      </div>`;
  } else if (kind === 'youth') {
    const y = (D.youth || []).find(x => x.id === id);
    if (!y) return;
    const yStackHtml = typeof skillStackCellHtml === 'function'
      ? skillStackCellHtml(y)
      : `<span class="badge ${y.nonStack ? 'b-crit' : 'b-good'}">${fmtSkills(y.s1, y.s2)} (+${y.stackPct}%)</span>`;
    const hasPromo = y.promoForceMin !== undefined && y.promoForceMin !== null;
    const nowTxt = hasPromo
      ? (y.promoForceMin === y.promoForceMax ? String(y.promoForceMin) : `${y.promoForceMin}–${y.promoForceMax}`)
      : String(y.force);
    const p100Txt = (y.promo100Min !== undefined && y.promo100Min !== null)
      ? (y.promo100Min === y.promo100Max ? String(y.promo100Min) : `${y.promo100Min}–${y.promo100Max}`)
      : '-';
    const gain100 = hasPromo && y.promo100Min !== undefined ? Math.max(0, y.promo100Min - y.promoForceMin) : 0;
    body.innerHTML = `
      <div class="flex-between mb-8" style="align-items:flex-start;flex-wrap:nowrap;gap:8px">
        <div>
          <span class="badge b-accent">AKADEMI (YOUTH)</span>
          ${y.star ? '<span class="badge b-warn" style="border-color:rgba(251,191,36,.6);color:#fde68a">⭐ STAR 1%</span>' : ''}
          ${y.fillsHole ? '<span class="badge b-good">✓ TAMBAL LUBANG</span>' : ''}
        </div>
        <button type="button" class="btn drawer-close-btn" aria-label="Tutup" title="Tutup (ESC)" onclick="closePlayerDrawer()">✕</button>
      </div>
      <div style="font-size:19px;font-weight:900;margin-bottom:3px">${esc(y.name)}</div>
      <div class="c-muted" style="font-size:12px;margin-bottom:10px">
        <b>${fmtPos(y.pos)}</b> • ${y.age} thn • Kaki <b>${fmtFoot(y.foot)}</b> • Bintang <b class="c-amber">★${y.hash}</b>
      </div>
      <div class="pill-row"><span class="badge ${y.action.includes('PROMO') ? 'b-good' : 'b-info'}">${esc(y.action)}</span></div>
      <div class="drawer-sec">
        <h3>🌱 Progres Akademi</h3>
        <div class="drawer-kv"><span>Status STAR</span>${y.star ? '<b class="c-amber">⭐ YA (+3 rentang awal skala 100; +4 skala klasik)</b>' : '<span class="c-muted">Normal</span>'}</div>
        <div class="drawer-kv"><span>Force Promosi (Sekarang)</span><span><b class="mono c-sky">${nowTxt}</b> <span class="c-muted" style="font-size:11px">(${y.promoForceExact ? '100% eksak' : 'pasti ≥' + y.promoForceTarget})</span></span></div>
        <div class="drawer-kv"><span>Force Promosi (@Dev 100%)</span><span><b class="mono c-green">${p100Txt}</b> <span class="c-muted" style="font-size:11px">(pasti ≥${y.promo100Target}${gain100 > 0 ? ', +' + gain100 + 'F jika tunggu' : ''})</span></span></div>
        <div class="drawer-kv"><span>Force Akademi (Raw)</span><b class="mono">${y.force}</b></div>
        <div class="drawer-kv"><span>Est. potensi karier</span><b class="mono c-green">${y.estPotCap || y.potCap || y.force}${Array.isArray(y.estPotRange) ? ` (rentang undian ${y.estPotRange[0]}–${y.estPotRange[1]})` : ''}</b></div>
        <div class="drawer-kv"><span>Value (Market Value)</span><b class="mono">${fmtM(y.marketValue)}</b></div>
        <div class="drawer-kv"><span>Gaji Akademi</span><b class="mono">${fmtM(y.salary)}/bln</b></div>
        <div class="drawer-kv"><span>Development</span><b class="mono c-green">${y.development}%</b></div>
        <div class="mini-bar-bg" style="height:9px;margin:4px 0 8px"><div class="mini-bar-fill" style="width:${Math.min(100, y.development)}%;background:var(--green)"></div></div>
        <div class="drawer-kv"><span>Skill &amp; Stacking</span>${yStackHtml}</div>
        <div class="drawer-kv"><span>Skor Pipeline Akademi</span><b class="mono">${y.pipeScore}</b></div>
      </div>
      <div class="c-muted mt-12" style="font-size:11px">Force promosi dipengaruhi bintang, development dan rata-rata 11 senior terkuat. Rentang potensi karier adalah estimasi undian, bukan kepastian PotCap yang langsung tersimpan saat promosi; PotCap dapat berubah mengikuti usia dan performa.</div>`;
  } else if (kind === 'scout') {
    const r = (D.scoutPool || []).find(x => x[19] === id);
    if (!r) return;
    const cm = typeof getCartMetrics === 'function' ? getCartMetrics() : { projBudget: D.meta.budget, projForeign: 0 };
    const it = typeof enrichScoutRow === 'function' ? enrichScoutRow(r, cm) : null;
    const sw = it ? it.swap : null;
    const inC = !!cartIn[r[19]];
    const flags = (r[18] ? r[18].split(',') : []);
    const pidJs = escJs(r[19]);
    const repIdJs = sw ? escJs(sw.p.id) : '';
    body.innerHTML = `
      <div class="flex-between mb-8" style="align-items:flex-start;flex-wrap:nowrap;gap:8px">
        <div>
          <span class="badge b-info">TARGET AUTO-SCOUT</span>
          ${it && it.fillsHole ? '<span class="badge b-warn">★ ISI LUBANG</span>' : ''}
        </div>
        <button type="button" class="btn drawer-close-btn" aria-label="Tutup" title="Tutup (ESC)" onclick="closePlayerDrawer()">✕</button>
      </div>
      <div style="font-size:19px;font-weight:900;margin-bottom:3px">${esc(r[0])} ${r[20] === 2 ? '👑' : (r[20] === 1 ? '⭐' : '')}</div>
      <div class="c-muted" style="font-size:12px;margin-bottom:8px">
        <b>${fmtPos(r[1])}</b> • ${r[2]} thn • Kaki <b>${fmtFoot(r[3])}</b> • ${esc(r[4])} • <b>${esc(r[16])}</b>
      </div>
      <div class="pill-row">
        ${flags.map(f => {
          const cls = (f === 'SCARCE' || f === 'TRAP' || f === 'INJ') ? 'b-crit' : (f === 'SGEM' ? 'b-accent' : ((f === 'FREE' || f === 'BOSMAN' || f === 'UNH' || f === 'GEM' || f === 'GOD') ? 'b-good' : 'b-info'));
          const lbl = f === 'SGEM' ? '⭐ SUPER GEM' : f;
          return `<span class="badge ${cls}" title="${esc(tipFor(f))}">${lbl}</span>`;
        }).join('')}
      </div>
      <div class="drawer-sec">
        <h3>🔎 Profil &amp; Potensi</h3>
        <div class="drawer-kv"><span>Force → PotCap Asli</span><b class="mono">${r[5]} → <span class="c-green">${r[7]}</span> <span class="c-muted">(UI Pot: ${r[6]})</span></b></div>
        ${(() => {
          const isRs = Boolean(D.meta && D.meta.realScale);
          const decAge = (window.LFEngine && LFEngine.utils && LFEngine.utils.getDeclineAge)
            ? LFEngine.utils.getDeclineAge(r[1], isRs)
            : ((window.LFEngine && LFEngine.config && LFEngine.config.DECLINE_AGE_BY_CAT) ? (LFEngine.config.DECLINE_AGE_BY_CAT[EXACT_CAT[r[1]] ?? 3] || 32) : 32);
          const eta = (window.LFEngine && LFEngine.roster && LFEngine.roster.estimatePeakEta && r[7] > r[5] && r[2] < decAge)
            ? LFEngine.roster.estimatePeakEta(r[2], r[5], r[7], 0, D.meta && D.meta.userTeamLevel, D.meta && D.meta.ctLevel, decAge)
            : null;
          if (!eta) return '';
          const trTxt = eta.train.reached ? `<b>${eta.train.peakAge} thn</b> (${eta.train.years} msm)` : `Mentok F${eta.train.endForce} @${decAge}th`;
          const nrTxt = eta.normal.reached ? `${eta.normal.peakAge} thn` : `F${eta.normal.endForce}`;
          return `<div class="drawer-kv"><span>Est. Capai PotCap</span><span class="mono c-green">🏋️ ${trTxt} <span class="c-muted">· Tanpa Slot ${nrTxt}</span></span></div>`;
        })()}
        <div class="drawer-kv"><span>Skill &amp; Stacking</span><span class="badge ${r[11] ? 'b-crit' : 'b-good'}" title="Bonus sektor dasar posisi ini. Skill +0% di sektor utama bisa tetap berguna situasional (mis. CRU crossing/korner, VEL sprint, PAS assist).">${fmtSkills(r[8], r[9])} (+${r[10]}%)</span></div>
        ${(it && it.styleFit && it.styleFit.hasSkillReq) ? `<div class="drawer-kv"><span>Kecocokan Playstyle (${esc(it.styleFit.styleLabel)})</span><span><b class="mono">${Number(it.styleFit.beforeFit || 1).toFixed(2)}× → ${Number(it.styleFit.afterFit || 1).toFixed(2)}×</b> <span class="badge ${it.styleFit.tone === 'good' ? 'b-good' : (it.styleFit.tone === 'warn' ? 'b-warn' : (it.styleFit.candidateMatches ? 'b-info' : 'b-muted'))}">${it.styleFit.deltaFitPct > 0 ? `+${it.styleFit.deltaFitPct}%` : (it.styleFit.deltaFitPct < 0 ? `${it.styleFit.deltaFitPct}%` : (it.styleFit.candidateMatches ? (it.styleFit.saturatedAfter ? 'Cocok (Maks 1.20×)' : 'Cocok skill') : 'Netral'))}</span></span></div>` : ''}
        <div class="drawer-kv"><span>Sisa Kontrak</span><b class="mono ${flags.includes('BOSMAN') ? 'c-green' : ''}">${r[15]} hari ${flags.includes('BOSMAN') ? '(BOSMAN 0€ · Tanpa freeNoSale!)' : (flags.includes('KEY_LOCK') && r[15] <= 180 ? '(≤180h · Terkunci KEY_LOCK)' : (r[15] <= 180 ? '(≤180h · EXP6: Pra-kontrak belum buka/menolak pindah)' : ''))}</b></div>
      </div>
      <div class="drawer-sec">
        <h3>💸 Estimasi Harga &amp; Flip ROI</h3>
        <div class="drawer-kv"><span>Market Value</span><span class="mono">${fmtM(r[13])}</span></div>
        <div class="drawer-kv"><span>Estimasi Beli Riil</span><b class="mono c-amber">${fmtM(r[14])}</b></div>
        ${(() => {
          const isFree = flags.includes('FREE') || !r[16] || r[16] === 'Free Agent';
          if (isFree || !(r[13] > 0)) return '';
          const clubCountry = r[23] || '';
          const rcFn = window.LFEngine && LFEngine.utils && LFEngine.utils.releaseClauseOf;
          const rc = rcFn ? rcFn(r[13], clubCountry, 0) : { mult: 2.0, region: 'OTHER', label: 'Standar 2.0x', amount: Math.round(r[13] * 2.0) };
          const rcAmt = Number(r[24] || rc.amount || 0);
          const rcCls = rc.region === 'BR' ? 'b-good' : (rc.region === 'EU' ? 'b-warn' : 'b-info');
          const rcIco = rc.region === 'BR' ? '🇧🇷' : (rc.region === 'EU' ? '🇪🇺' : '🌍');
          return `<div class="drawer-kv" id="drw-release-clause" title="Tawaran ≥ klausul rilis otomatis diterima 100%, termasuk pemain kunci yang normalnya ditolak."><span>Klausul Rilis (Auto-Terima)</span><span class="mono"><b>${fmtM(rcAmt)}</b> <span class="badge ${rcCls}">${rcIco} ${rc.label}</span></span></div>`;
        })()}
        ${(() => {
          if (!(r[14] > 0 && r[15] > 180)) return '';
          const ecoFn = window.LFEngine && window.LFEngine.economy && window.LFEngine.economy.computeInstallmentPlan;
          const p6 = ecoFn ? ecoFn(r[14], 6) : { dp: Math.round(r[14] * 0.25), monthly: Math.ceil(r[14] * 0.75 * 1.03 / 6) };
          const p12 = ecoFn ? ecoFn(r[14], 12) : { dp: Math.round(r[14] * 0.25), monthly: Math.ceil(r[14] * 0.75 * 1.08 / 12) };
          const p24 = ecoFn ? ecoFn(r[14], 24) : { dp: Math.round(r[14] * 0.25), monthly: Math.ceil(r[14] * 0.75 * 1.18 / 24) };
          return `<div class="drawer-kv"><span>Opsi Cicilan DP 25% (${fmtM(p24.dp)})</span><span class="mono c-sky">6b(+3%): <b>${fmtM(p6.monthly)}</b> · 12b(+8%): <b>${fmtM(p12.monthly)}</b> · 24b(+18%): <b>${fmtM(p24.monthly)}</b>/bln</span></div>`;
        })()}
        ${(() => {
          const isFree = flags.includes('FREE') || !r[16] || r[16] === 'Free Agent';
          if (isFree || !(r[14] > 0) || r[15] > 180) return '';
          const eco = window.LFEngine && LFEngine.economy;
          if (!eco || typeof eco.preContractEarlyFee !== 'function') return '';
          const endMul = (window.LFEngine.utils && window.LFEngine.utils.endingSaleFactor) ? window.LFEngine.utils.endingSaleFactor(r[15]) : 0.6;
          const isElite = Boolean(r[20] > 0 || r[5] >= 85);
          const fee = eco.preContractEarlyFee(r[13] || r[14], r[15], endMul, isElite);
          return `<div class="drawer-kv" title="Rumus tebus dini pra-kontrak (OTA 4.0.0 #26681): nilai wajar × EndSale × (hari/180) × (1.25 jika elite)."><span>Est. Tebus Dini (≤180h${isElite ? ' · 1.25× Elite' : ''})</span><b class="mono c-sky">${fmtM(fee)}</b></div>`;
        })()}
        <div class="drawer-kv"><span>Gaji Kontrak 3 Tahun (-5%)</span><b class="mono">${fmtM(Math.round(r[12] * 0.95))}/bln</b></div>
        ${it ? `
        <div class="drawer-kv"><span>Proyeksi Jual (1–2 Musim)</span><b class="mono c-green">${fmtM(it.estResale)} (+${it.projGain}F)</b></div>
        <div class="drawer-kv"><span>Est. Profit Kotor &amp; ROI</span><b class="mono ${it.estProfit > 0 ? 'c-green' : 'c-muted'}">${it.estProfit >= 0 ? '+' : ''}${fmtM(it.estProfit)} (${it.roiPct}%)</b></div>
        ${it.netFlip ? `<div class="drawer-kv" title="Hasil jual dikurangi harga beli, bonus/biaya perpanjangan jika kontrak pendek, dan total gaji ditahan 12 bulan."><span>Laba Bersih Flip (12 bln, −Gaji −Renew)</span><b class="mono ${it.netFlip.netProfit > 0 ? 'c-green' : 'c-amber'}">${it.netFlip.netProfit >= 0 ? '+' : ''}${fmtM(it.netFlip.netProfit)} (${it.netFlip.roiPct}% · gaji ${fmtM(it.netFlip.holdingWages)}${it.netFlip.renewBonus ? ' · bonus ' + fmtM(it.netFlip.renewBonus) : ''})</b></div>` : ''}` : ''}
      </div>
      ${sw ? `<div class="drawer-sec">
        <h3>⇄ Cocok Menggantikan</h3>
        <div class="drawer-kv"><span>Pemain Skuad</span><b>${esc(sw.p.name)} (${fmtPos(sw.p.pos)} ${sw.p.age}th • F${sw.p.force})</b></div>
        <div class="drawer-kv"><span>Upgrade Performa (ΔEff)</span><b class="mono ${sw.deltaEff >= 0 ? 'c-green' : 'c-amber'}">${sw.deltaEff >= 0 ? '+' : ''}${sw.deltaEff}</b></div>
        <div class="drawer-kv"><span>Net Kas (Beli - Jual)</span><b class="mono">${sw.netCost <= 0 ? '+' + fmtM(-sw.netCost) : '-' + fmtM(sw.netCost)}</b></div>
        <div class="c-muted" style="font-size:11px;margin-top:4px">${esc(sw.reason)}</div>
      </div>` : ''}
      ${(() => {
        const scMod = window.LFEngine && LFEngine.scout;
        if (!scMod || typeof scMod.compareRecruitmentPaths !== 'function') return '';
        const paths = scMod.compareRecruitmentPaths({
          name: r[0], pos: r[1], age: r[2], force: r[5], potCap: r[7],
          estBuy: it ? it.estBuy : r[14], netCostIfSwap: it ? it.netCostIfSwap : r[14],
          contractDays: r[15], flags, isBosman: Boolean(it && it.isBosman), swap: sw,
        }, {
          bTeamRoster: (D && D.bTeamInfo && D.bTeamInfo.roster) || [],
          youth: (D && D.youth) || [],
          preContractStatus: D && D.meta && D.meta.preContractStatus,
          userTeamId: D && D.meta && D.meta.userId,
          currentDate: D && D.meta && D.meta.currentDate,
        });
        const lockWarn = paths.waitBosman && paths.waitBosman.soldLockUntil
          ? `<div class="c-red" style="font-size:11px;margin-top:4px">🔒 <b>SOLD_LOCK (365h):</b> eks-pemain yang kamu jual sendiri terkunci pra-kontrak s/d <b>${esc(paths.waitBosman.soldLockUntil)}</b>.</div>`
          : '';
        return `<div class="drawer-sec">
          <h3>🛤️ Perbandingan 3 Jalur</h3>
          <div class="drawer-kv"><span>1. Beli Sekarang</span><b class="mono">${fmtM(paths.buyNow.cost)} <span class="c-muted">(${esc(paths.buyNow.summary)})</span></b></div>
          <div class="drawer-kv"><span>2. Tim B / Akademi (0€)</span><span class="mono">${paths.internalZero.available ? `<b class="c-green">${esc(paths.internalZero.name)}</b> (${esc(paths.internalZero.source)} · F${paths.internalZero.force}→${paths.internalZero.potCap})` : `<span class="c-muted">${esc(paths.internalZero.note)}</span>`}</span></div>
          <div class="drawer-kv"><span>3. Tunggu Bosman (0€)</span><span class="mono ${paths.waitBosman.availableNow ? 'c-green' : (paths.waitBosman.blocked ? 'c-amber' : 'c-sky')}">${esc(paths.waitBosman.statusText)}</span></div>
          ${lockWarn}
          <div class="c-muted" style="font-size:11px;margin-top:4px">${esc(paths.caveat)} · <b>HOME_TIE</b>: born 0.8× / back 0.9× / veteran ≥32 0.7× gaji (+25% persuasi).</div>
        </div>`;
      })()}
      <div class="pill-row mt-12">
        <button class="star-btn ${isShortlisted(r[19]) ? 'pinned' : ''}" style="padding:7px 11px;font-size:13px" onclick="toggleShortlist('${pidJs}')">${isShortlisted(r[19]) ? '★ Shortlisted' : '☆ Shortlist'}</button>
        <button class="btn ${inC ? 'btn-amber' : 'btn-green'}" style="flex:1" onclick="toggleCartIn('${pidJs}', ${r[15] <= 180 ? 'true' : 'false'});openPlayerDrawer('scout','${pidJs}')">${inC ? (cartInBosman[r[19]] ? '✓ Bosman 0€' : '✓ Di Cart Beli') : (r[15] <= 180 ? '🆓 + Bosman 0€' : '+ Beli Saja')}</button>
        ${sw ? `<button class="btn" style="flex:1;border-color:rgba(56,189,248,.6)" onclick="swapToCart('${pidJs}','${repIdJs}', ${it && it.isBosman ? 'true' : 'false'});openPlayerDrawer('scout','${pidJs}')">⇄ Swap</button>` : ''}
        ${compareBtnHtml('scout', r[19])}
      </div>`;
  } else if (kind === 'bteam') {
    const bt = D.bTeamInfo || {};
    const p = (bt.roster || []).find(x => x.id === id);
    if (!p) return;
    const gap = Math.max(0, (p.potCap || p.force) - p.force);
    const curFill = Math.min(100, Math.round((p.force / Math.max(1, p.potCap || p.force)) * 100));
    const toGolden = Math.max(0, (p.contractDays || 0) - 59);
    body.innerHTML = `
      <div class="flex-between mb-8" style="align-items:flex-start;flex-wrap:nowrap;gap:8px">
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <span class="badge b-accent">🅱️ ${esc(bt.bTeamName || 'TIM B')}</span>
          ${p.fillsHole ? '<span class="badge b-good">★ ISI LUBANG UTAMA</span>' : ''}
          ${p.isForeign ? `<span class="badge b-warn">🌐 ASING${p.nationality ? ' · ' + esc(p.nationality) : ''}</span>` : `<span class="badge b-info">🏠 LOKAL${p.nationality ? ' · ' + esc(p.nationality) : ''}</span>`}
        </div>
        <button type="button" class="btn drawer-close-btn" aria-label="Tutup" title="Tutup (ESC)" onclick="closePlayerDrawer()">✕</button>
      </div>
      <div style="font-size:19px;font-weight:900;margin-bottom:3px">
        ${esc(p.name)} ${p.top ? '👑' : (p.star ? '⭐' : '')}
      </div>
      <div class="c-muted" style="font-size:12px;margin-bottom:10px">
        <b>${fmtPos(p.pos)}</b> • ${p.age} thn (turun @${p.declineAge}) • Kaki <b>${fmtFoot(p.foot)}</b> • ${esc(p.nationality || '-')}
      </div>
      <div class="pill-row">
        <span class="badge ${esc(p.bCls || 'b-info')}">${esc(p.bAction || 'TAHAN & LATIH')}</span>
        ${p.isTrap ? `<span class="badge b-crit" title="${esc(tipFor('TRAP'))}">TRAP</span>` : (p.isSuperGem ? `<span class="badge b-accent" title="${esc(tipFor('SGEM'))}">⭐ SUPER GEM</span>` : (p.isGem ? `<span class="badge b-good" title="${esc(tipFor('GEM'))}">GEM</span>` : ''))}
        ${p.stackGrade === 'GOD' ? `<span class="badge b-good" title="${esc(tipFor('GOD'))}">GOD +${p.stackPct}%</span>` : ''}
        ${p.injured ? `<span class="badge b-crit">🏥 Cedera ${p.injuryDays}d</span>` : ''}
        ${p.zeroMin ? '<span class="badge b-crit">0 Menit Main</span>' : ''}
      </div>
      <div class="drawer-sec">
        <h3>📊 Kekuatan, PotCap &amp; Pertumbuhan</h3>
        <div class="drawer-kv"><span>Force → PotCap saat ini</span><b class="mono"><span style="font-size:15px">${p.force}</span> → <span class="c-green">${p.potCap}</span> <span class="c-muted">(+${gap} ruang)</span></b></div>
        ${p.atEliteCap100 ? `<div class="drawer-kv" title="Terverifikasi OTA fac5fb1f #23317 weeklyEvolve (skala 100); jalur latihan lain sedang diverifikasi."><span>Plafon Pertumbuhan</span><span class="badge b-warn mono">⚠ Plafon 97 · PotCap ${p.potCap}</span></div>` : ''}
        ${seasonPotCapDrawerHtml(p)}
        <div class="mini-bar-bg" style="height:9px;margin:5px 0 8px"><div class="mini-bar-fill" style="width:${curFill}%;background:linear-gradient(90deg,var(--purple),var(--green))"></div></div>
        <div class="drawer-kv"><span>Progress GrowthFrac</span>${growthBarHtml(p.growthFrac, p.nearDrop, p.nextStepGf, p.aheadOfAge)}</div>
        ${drawerPeakEtaHtml(p)}
        <div class="drawer-kv"><span>Skill &amp; Stacking</span><span><span class="badge ${p.nonStack ? 'b-crit' : 'b-good'}">${fmtSkills(p.s1, p.s2)} (+${p.stackPct}%)</span>${p.ms ? ` <span class="c-sky" style="font-size:10px" title="Skill diubah lewat latihan (${esc(p.ms)})">✎ terlatih</span>` : ''}</span></div>
      </div>
      <div class="drawer-sec">
        <h3>⏱ Jam Terbang &amp; Performa Tim B</h3>
        <div class="drawer-kv"><span>Energi / Stamina</span>${energyPillHtml(p.energy)}</div>
        <div class="drawer-kv"><span>Statistik Musim Ini</span><span class="mono"><b>${p.gamesPlayed || 0}</b> laga (${p.seasonMinutes || 0} mnt) · Avg <b>${p.avgRating || '-'}</b></span></div>
        <div class="drawer-kv"><span>Gol / Asis</span><b class="mono">${p.goals || 0} gol · ${p.assists || 0} asis</b></div>
      </div>
      <div class="drawer-sec">
        <h3>💰 Kontrak &amp; Nilai Transfer</h3>
        <div class="drawer-kv"><span>Sisa Kontrak</span><b class="mono ${p.contractDays <= 10 ? 'c-red' : (p.contractDays < 60 ? 'c-green' : (p.contractDays <= 90 ? 'c-amber' : ''))}">${p.contractDays} hari</b></div>
        <div class="drawer-kv"><span>Status Golden 11–59h (2Th −5% / 3Th −2%)</span><span class="mono">${p.contractDays <= 10 ? '<b class="c-red">Zona Terlambat ≤10h (3Th +38%)</b>' : (p.contractDays < 60 ? '<b class="c-green">GOLDEN WINDOW 11–59h AKTIF!</b>' : (p.contractDays <= 90 ? `<b class="c-amber">Minta naik +18% (Golden dlm ~${toGolden}h)</b>` : `Normal +18% (Golden dlm ~${toGolden}h)`))}</span></div>
        <div class="drawer-kv"><span>Gaji Bulanan</span><b class="mono">${fmtM(p.salary)}/bln</b></div>
        <div class="drawer-kv"><span>Market Value</span><span class="mono">${fmtM(p.marketValue)}</span></div>
        <div class="drawer-kv"><span>Fixed/Offer (−${Math.round((p.termFeeRate ?? 0) * 100)}% fee) vs Ctr Masuk (0%)</span><b class="mono c-green">Net ${fmtM(p.estDirectSaleNet)} <span class="c-muted">· Ctr 1.25x: ${fmtM(p.estRealSale)}</span></b></div>
      </div>
      <div class="c-muted mt-12" style="font-size:11px">Routing Tim B ↔ Tim Utama <b>100% gratis</b> di menu Skuad game. Memindahkan pemain asing ke Tim B juga membebaskan 1 slot kuota asing di Tim Utama!</div>
      <div class="pill-row mt-12">
        <button class="btn ${cartBIn[p.id] ? 'btn-amber' : 'btn-green'}" style="flex:1" onclick="if(typeof toggleCartBIn==='function'){toggleCartBIn('${escJs(p.id)}');openPlayerDrawer('bteam','${escJs(p.id)}');}">
          ${cartBIn[p.id] ? '✓ Di Simulasi Cart (Lepas)' : '🧪 + Promosi ke Simulasi Cart (0€)'}
        </button>
        ${compareBtnHtml('bteam', p.id)}
        <button class="btn" onclick="closePlayerDrawer();goToView('t4','t4-cart')">🛒 Buka Cart</button>
      </div>`;
  }
  bg.classList.add('open');
  if (kind === 'roster') {
    const pCur = (D.roster || []).find(x => x.id === id);
    if (pCur) calcDrawerCounter(pCur.marketValue || 0, Boolean(pCur.isTop5Arab));
  }
}

let shortShowAll = false;
let skillPlanPrefs = { goal: 'season_xi', formation: 'auto', playStyle: 'auto', matchIdx: 0 };
let _skillPlanUiCache = null;

function resetSkillPlanUiState() {
  skillPlanPrefs = { goal: 'season_xi', formation: 'auto', playStyle: 'auto', matchIdx: 0 };
  _skillPlanUiCache = null;
}

function getCurrentSkillPlan(override = null) {
  const tac = window.LFEngine && LFEngine.tactics;
  if (!D || !tac || typeof tac.recommendSkillTraining !== 'function') return null;
  const mcSnap = typeof getLatestMcSnapshot === 'function' ? getLatestMcSnapshot() : null;
  const merged = { ...skillPlanPrefs, ...(override || {}), mcSnapshot: mcSnap };
  const sig = typeof tac.buildSkillContextSignature === 'function' ? tac.buildSkillContextSignature(D) : '';
  const mcKey = mcSnap ? (mcSnap.cacheKey || mcSnap.signature || '') : '';
  const cacheKey = `${sig}|${merged.goal}|${merged.formation}|${merged.playStyle}|${merged.matchIdx}|${mcKey}`;
  if (!override && _skillPlanUiCache && _skillPlanUiCache.key === cacheKey) {
    return _skillPlanUiCache.plan;
  }
  const plan = tac.recommendSkillTraining(D, merged);
  if (!override) _skillPlanUiCache = { key: cacheKey, plan };
  return plan;
}

function formatSkillChangeSummaryHtml(ev) {
  if (!ev) return '';
  const parts = [];
  const sec = ev.sector || {};
  const secDeltaTxt = sec.deltaPct > 0 ? `+${sec.deltaPct}%` : `${sec.deltaPct}%`;
  let secLine = `<b>Sektor ${esc(sec.sectorCode)}:</b> +${sec.beforePct}% → <b>+${sec.afterPct}%</b> (${secDeltaTxt})`;
  if (sec.afterNonStack && sec.nonStackNote) {
    secLine += ` · <span class="c-amber">${esc(sec.nonStackNote)}</span>`;
  } else if (sec.beforeNonStack && !sec.afterNonStack) {
    secLine += ` · <span class="c-green">lepas non-stack ${esc(sec.nonStackPair || '')}</span>`;
  }
  parts.push(`<div>${secLine}</div>`);

  const ps = ev.playStyle || {};
  if (ps.isDirectXiEffect) {
    let stLine = `<b>Playstyle (${esc(ps.styleLabel)}):</b> `;
    if (ps.skills && ps.skills.length) {
      stLine += `${ps.beforeMatch}/${ps.outCount} → <b>${ps.afterMatch}/${ps.outCount}</b>`;
      if (ps.styleKey === 'counter') {
        stLine += ` (konversi ${ps.counterBeforePct}% → <b>${ps.counterAfterPct}%</b>)`;
      } else {
        stLine += ` · Fit ${Number(ps.beforeFit).toFixed(2)}x → <b>${Number(ps.afterFit).toFixed(2)}x</b>`;
      }
      if (ps.saturatedBefore && ps.saturatedAfter) stLine += ' <span class="c-muted">(sudah maksimal 1.20x)</span>';
      if (ps.lostStyleMatch) stLine += ' <span class="c-red">⚠ kecocokan gaya turun</span>';
    } else {
      stLine += `${esc(ps.styleLabel)} tidak memakai bonus kuota skill khusus`;
    }
    parts.push(`<div>${stLine}</div>`);
  } else {
    parts.push(`<div class="c-muted"><b>Playstyle (${esc(ps.styleLabel)}):</b> Dampak langsung XI: tidak (cadangan/prospek).</div>`);
  }

  const sp = ev.special || {};
  if (sp.gained && sp.gained.length) {
    parts.push(`<div class="c-green"><b>Efek tambah:</b> ${sp.gained.map(x => esc(x)).join(' · ')}</div>`);
  }
  if (sp.lost && sp.lost.length) {
    parts.push(`<div class="c-red"><b>⚠ Efek lama hilang (${esc(fmtSkill(ev.oldSkill))}):</b> ${sp.lost.map(x => esc(x)).join(' · ')}</div>`);
  } else if (ev.oldSkill && !sp.lost?.length && sec.deltaPct <= 0 && !ps.lostStyleMatch) {
    parts.push(`<div class="c-muted">Skill lama diganti: ${esc(fmtSkill(ev.oldSkill))}</div>`);
  } else if (ev.oldSkill && ps.lostStyleMatch && (!sp.lost || !sp.lost.length)) {
    parts.push(`<div class="c-amber">Skill lama hilang: ${esc(fmtSkill(ev.oldSkill))} (mengurangi kecocokan ${esc(ps.styleLabel)})</div>`);
  }

  const tm = ev.timing || {};
  if (tm.afterMatchDeadline || tm.matchDeadlineUnknown) {
    parts.push(`<div class="c-red"><b>⏳ Laga:</b> ${esc(tm.deadlineNote)}</div>`);
  } else if (tm.deadlineNote) {
    parts.push(`<div class="c-green"><b>✅ Laga:</b> ${esc(tm.deadlineNote)}</div>`);
  }
  if (tm.pausedByInjury) {
    parts.push(`<div class="c-amber">⏸ Sedang cedera (${tm.injuryDays}h) — progres mingguan dijeda sampai pulih.</div>`);
  }

  const alt = ev.altResilience || {};
  if (alt.totalAlts > 0) {
    parts.push(`<div class="c-muted">Ketahanan alternatif: berguna/netral di <b>${alt.keptCount}/${alt.totalAlts}</b> formasi teratas (${(alt.details || []).map(d => `${esc(fmtForm(d.formation))}:${d.deltaPct >= 0 ? '+' : ''}${d.deltaPct}%`).join(', ')}).</div>`);
  }
  return `<div style="margin-top:4px;line-height:1.45">${parts.join('')}</div>`;
}

// ==================== SHORTLIST PERSISTEN & STICKY CART BAR (v8.0 TAHAP 3) ====================
function getShortlistKey() { return 'lf_opt_v8_shortlist_' + (D.meta && D.meta.userId ? D.meta.userId : 'club'); }

function loadShortlist() {
  try {
    const raw = JSON.parse(localStorage.getItem(getShortlistKey()) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch { return {}; }
}

let shortlistMap = loadShortlist();

function saveShortlist() {
  try { localStorage.setItem(getShortlistKey(), JSON.stringify(shortlistMap)); } catch {}
}

function isShortlisted(pid) { return Boolean(shortlistMap[pid]); }

function toggleShortlist(pid) {
  if (!pid) return;
  if (shortlistMap[pid]) {
    const nm = shortlistMap[pid].name || 'Target';
    delete shortlistMap[pid];
    showToast('Dihapus dari Shortlist: ' + nm);
  } else {
    const r = (D.scoutPool || []).find(x => x[19] === pid);
    shortlistMap[pid] = {
      id: pid,
      name: r ? r[0] : pid,
      pos: r ? r[1] : '',
      club: r ? r[16] : '',
      savedAt: D.meta ? D.meta.currentDate : '',
      savedPrice: r ? r[14] : 0,
      savedForce: r ? r[5] : 0,
      wasBosman: r ? String(r[18] || '').includes('BOSMAN') : false,
      wasUnh: r ? String(r[18] || '').includes('UNH') : false,
    };
    showToast('⭐ Disimpan ke Shortlist: ' + shortlistMap[pid].name);
  }
  saveShortlist();
  if (typeof renderTab7All === 'function') renderTab7All();
  if (activeDrawer && activeDrawer.kind === 'scout' && activeDrawer.id === pid) {
    openPlayerDrawer('scout', pid);
  }
}

function clearShortlist() {
  shortlistMap = {};
  saveShortlist();
  if (typeof renderTab7All === 'function') renderTab7All();
  showToast('Shortlist dikosongkan');
}

function renderStickyCartBar() {
  const bar = document.getElementById('sticky-cart-bar');
  if (!bar || typeof getCartMetrics !== 'function') return;
  const outCnt = Object.keys(cartOut || {}).length;
  const inCnt = Object.keys(cartIn || {}).length + Object.keys(cartBIn || {}).length;
  const onCartSubtab = (activeTab === 't4' && activeSubTabs && activeSubTabs.t4 === 't4-cart');
  if ((outCnt === 0 && inCnt === 0) || onCartSubtab) {
    bar.classList.remove('open');
    document.body.classList.remove('has-cart-bar');
    return;
  }
  const cm = getCartMetrics();
  const frInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: D.meta.foreignCap, foreignLabel: 'Asing' };
  const sCls = cm.projBudget >= 0 ? 'c-green' : 'c-red';
  const fCls = frInfo.limitActive && cm.projForeign > frInfo.cap ? 'c-amber' : 'c-sky';
  const fHtml = frInfo.limitActive
    ? `<span class="mono">${esc(frInfo.foreignLabel)} <b class="${fCls}">${cm.projForeign}/${frInfo.cap}</b></span>`
    : `<span class="mono c-muted">Bebas Kuota</span>`;
  bar.classList.add('open');
  document.body.classList.add('has-cart-bar');
  bar.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px">
      <span class="badge b-good">🛒 TRANSFER CART</span>
      <span class="mono">Jual <b class="c-green">${outCnt} (+${fmtM(cm.cashIn)})</b></span>
      <span class="mono">Beli <b class="c-amber">${inCnt} (-${fmtM(cm.cashOut)})</b></span>
      <span class="mono">Sisa Kas <b class="${sCls}" style="font-size:14px">${fmtM(cm.projBudget)}</b></span>
      <span class="mono c-muted">ΔGaji <b class="${cm.salDelta <= 0 ? 'c-green' : 'c-amber'}">${cm.salDelta >= 0 ? '+' : ''}${fmtM(cm.salDelta)}</b></span>
      ${fHtml}
    </div>
    <div style="display:flex;gap:6px;align-items:center">
      <button class="btn btn-sm btn-green" onclick="goToView('t4','t4-cart')">Buka Cart →</button>
      <button class="btn btn-sm" onclick="clearCart()">Reset</button>
    </div>`;
}

// ==================== WEB APP DYNAMIC STATE RESET (v8.0 PWA) ====================
window.LFResetUIState = function () {
  simMode = 'normal';
  simCompKind = 'league';
  xiMode = 'best';
  activeMatchIdx = 0;
  if (typeof warBonusMode !== 'undefined') warBonusMode = 'auto';
  cartOut = {};
  cartIn = {};
  cartInBosman = {};
  cartBIn = {};
  if (typeof telScope !== 'undefined') telScope = 'all';
  if (typeof natWarState !== 'undefined') {
    natWarState.matchIdx = 0;
    natWarState.formation = 'AUTO';
    natWarState.style = 'AUTO';
    natWarState.focus = 'AUTO';
    natWarState.weather = 'AUTO';
    natWarState.ref = 'AUTO';
  }
  if (typeof cartBenchOppId !== 'undefined') cartBenchOppId = 'AUTO_NEXT';
  scoutPreset = 'ALL';
  scoutBlueprintTab = 'UPGRADE';
  rosterSort = { col: 'force', dir: -1 };
  if (typeof bTeamSort !== 'undefined') bTeamSort = { col: 'force', dir: -1 };
  if (typeof bTeamFilter !== 'undefined') bTeamFilter = 'ALL';
  if (typeof acadFilter !== 'undefined') acadFilter = 'ALL';
  if (typeof whatsNewDismissed !== 'undefined') whatsNewDismissed = false;
  if (typeof aqShowAll !== 'undefined') aqShowAll = false;
  if (typeof bargainOriginFilter !== 'undefined') bargainOriginFilter = 'ALL';
  if (typeof wkTrackerFilter !== 'undefined') wkTrackerFilter = 'ALL';
  if (typeof wkTrackerSelectedId !== 'undefined') wkTrackerSelectedId = null;
  if (typeof bpShowAll !== 'undefined') bpShowAll = false;
  if (typeof t3TrainScope !== 'undefined') t3TrainScope = 'ALL';
  if (typeof resetSkillPlanUiState === 'function') resetSkillPlanUiState();
  if (typeof yScoutTab !== 'undefined') yScoutTab = 'LOCAL';
  if (typeof calRangeMode !== 'undefined') calRangeMode = (typeof window !== 'undefined' && window.innerWidth <= 768) ? '4m' : '12m';
  activeDrawer = null;
  compareSlots = [];
  if (typeof closeCompareModal === 'function') closeCompareModal();
  if (typeof resetQuantUiState === 'function') resetQuantUiState();
  if (typeof resetBundleUiState === 'function') resetBundleUiState();
  if (typeof resetTab3McCache === 'function') resetTab3McCache();
  if (typeof resetWarMcCache === 'function') resetWarMcCache();
  if (D && D.stadium && D.stadium.optLigaPrices) {
    simPrices = { ...D.stadium.optLigaPrices };
  }
  if (typeof loadShortlist === 'function') {
    shortlistMap = loadShortlist();
  }
  if (typeof closePlayerDrawer === 'function') closePlayerDrawer();
  if (typeof closeSearch === 'function') closeSearch();
  if (typeof closeGlossary === 'function') closeGlossary();
};
