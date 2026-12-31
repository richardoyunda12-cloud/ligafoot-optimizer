/**
 * LigaFoot Optimizer Web Engine — utils.js
 * Port eksak 1:1 dari bytecode Hermes v1.2.0 (`disasm_v9.hasm`, `economyV = 9`):
 * helper matematika, konversi tanggal, PAYROLL_REF (#19856), teamLevelOf (#21518),
 * countryGroup/hasAffinity (#21513/#21517), parser tuple statement (#21866),
 * & pembacaan static_db v2 (compact array [name, short, country, level, rep]).
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;

  function safeNum(val, fallback = 0.0) {
    if (val === null || val === undefined || typeof val === 'boolean' || val === '') {
      return fallback;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function safeInt(val, fallback = 0) {
    if (val === null || val === undefined || typeof val === 'boolean' || val === '') {
      return fallback;
    }
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  function clamp(val, lo, hi) {
    return Math.max(lo, Math.min(hi, val));
  }

  function roundTo(val, digits = 2) {
    const f = Math.pow(10, digits);
    return Math.round(val * f) / f;
  }

  function fmtMoney(v) {
    const n = Number(v) || 0;
    const sg = n < 0 ? '-' : '';
    const a = Math.abs(n);
    if (a >= 1e6) return sg + (a / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return sg + Math.round(a / 1e3) + 'K';
    return sg + Math.round(a);
  }

  function posCategory(posCode) {
    return C.POS_CATEGORY[posCode] !== undefined ? C.POS_CATEGORY[posCode] : 2;
  }

  function posEn(posCode) {
    if (!posCode) return '-';
    return C.POS_PT_TO_EN[posCode] || posCode;
  }

  function skillEn(skillCode) {
    if (!skillCode) return '';
    return (C.SKILL_PT_TO_EN[skillCode] || skillCode).trim();
  }

  function getDeclineAge(posCode, realScale = false) {
    if (realScale) {
      const s100 = C.DECLINE_START_AGE_SCALE100 || { G: 35, default: 33 };
      return String(posCode || '').toUpperCase() === 'G' ? s100.G : s100.default;
    }
    const p = String(posCode || '').toUpperCase();
    if (C.DECLINE_START_AGE && C.DECLINE_START_AGE[p] !== undefined) return C.DECLINE_START_AGE[p];
    const cat = posCategory(posCode);
    return C.DECLINE_AGE_BY_CAT[cat] !== undefined ? C.DECLINE_AGE_BY_CAT[cat] : 33;
  }

  function getSellWarnAge(posCode, realScale = false) {
    if (realScale) return getDeclineAge(posCode, true) - 1;
    const cat = posCategory(posCode);
    return C.SELL_WARN_AGE_BY_CAT[cat] !== undefined ? C.SELL_WARN_AGE_BY_CAT[cat] : 31;
  }

  const _BASE_TO_EA = C.EA_RULER_BASE_TO_EA || [];
  const _EA_TO_BASE = _BASE_TO_EA.map(([b, ea]) => [ea, b]);

  function _lerpCurve(pts, x) {
    if (!pts || !pts.length) return x;
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (x <= x1) return x1 === x0 ? y1 : y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
    }
    return pts[pts.length - 1][1];
  }

  function rulerToBase(val, curveVer) {
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    if (cv !== 3) return val;
    return _lerpCurve(_EA_TO_BASE, Number(val) || 0);
  }

  function baseToEa(val, curveVer) {
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    if (cv !== 3) return val;
    return _lerpCurve(_BASE_TO_EA, Number(val) || 0);
  }

  function _scale100Curve(curveVer) {
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    return (cv === 2 ? C.SCALE100_CURVE_V2 : C.SCALE100_CURVE_V1) || [[0, 30], [100, 100]];
  }

  function toScale100(legacyVal, curveVer) {
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    if (cv === 3) {
      const v2 = toScale100(legacyVal, 2);
      return _lerpCurve(_BASE_TO_EA, v2);
    }
    const pts = _scale100Curve(cv);
    const v = clamp(safeNum(legacyVal, 0), 0, 100);
    if (v <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (v <= x1) {
        return x1 === x0 ? y1 : y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return pts[pts.length - 1][1];
  }

  function fromScale100(dispVal, curveVer) {
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    if (cv === 3) {
      const baseVal = _lerpCurve(_EA_TO_BASE, safeNum(dispVal, 0));
      return fromScale100(baseVal, 2);
    }
    const pts = _scale100Curve(cv);
    const v = clamp(safeNum(dispVal, 0), pts[0][1], 100);
    if (v <= pts[0][1]) return pts[0][0];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (v <= y1) {
        return y1 === y0 ? x1 : x0 + ((v - y0) / (y1 - y0)) * (x1 - x0);
      }
    }
    return pts[pts.length - 1][0];
  }

  // Match field curve is distinct from the inverse rating curve used by economy.
  const FIELD_CURVE_V1 = [[1,.5],[30,1.5],[40,3],[50,5],[55,8],[60,12],[65,16.5],[70,20],[75,25.5],[77.5,31],[80,36],[82.5,40],[85,44],[87.5,48.5],[90,53],[92,57.5],[94,62.5],[96,68],[98,75],[99,85],[100,100]];
  const FIELD_CURVE_V2 = [[1,0],[8,4],[15,8],[24,12],[35,17],[42,20],[52,24],[61,27],[70,29], ...FIELD_CURVE_V1.filter(p => p[0] >= 77.5)];
  function fieldForce(value, realScale, curveVer) {
    const v = safeNum(value, 0);
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    if (!rs) return v;
    const cv = curveVer !== undefined && curveVer !== null ? Number(curveVer) : Number(C._activeFieldCurve || 1);
    if (cv === 3) {
      const baseVal = _lerpCurve(_EA_TO_BASE, Math.min(100, v));
      return _lerpCurve(FIELD_CURVE_V2, Math.min(100, baseVal));
    }
    const pts = cv === 2 ? FIELD_CURVE_V2 : FIELD_CURVE_V1;
    const x = Math.min(100, v);
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        return y0 + (x - x0) * (y1 - y0) / (x1 - x0);
      }
    }
    return pts[pts.length - 1][1];
  }

  function legacyForce(val, realScale, curveVer) {
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    const v = safeNum(val, 0);
    return rs ? fromScale100(v, curveVer) : v;
  }

  function saveForce(legacyVal, realScale, curveVer) {
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    const v = safeNum(legacyVal, 0);
    return rs ? clamp(Math.round(toScale100(v, curveVer)), 1, 100) : Math.round(v);
  }

  // #21349 / #22459 weeklyEvolve over-cap room (+2 poin legacy, dibatasi maks ELITE_CAP_100=97 pada ratingScale === 100)
  function getOverCapLimit(potCap, realScale, curveVer) {
    const cap = safeInt(potCap, 0);
    if (cap <= 0) return 0;
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    if (!rs) return cap + 2;
    const eliteCap = (C && C.ELITE_CAP_100) || 97;
    const legCap = Math.round(legacyForce(cap, true, curveVer));
    return Math.min(eliteCap, Math.max(cap, saveForce(legCap + 2, true, curveVer)));
  }

  // OTA 01a273a4 (#22459 weeklyEvolve / ELITE_CAP_100): batas atas pertumbuhan pada ratingScale 100
  function getEffectiveGrowthCap(potCap, ratingScale = null) {
    const cap = safeInt(potCap, 0);
    if (cap <= 0) return 0;
    const rs = ratingScale !== null && ratingScale !== undefined
      ? (ratingScale === true || Number(ratingScale) === 100)
      : Boolean(C && C._activeRealScale);
    const eliteCap = (C && C.ELITE_CAP_100) || 97;
    return (rs && cap > eliteCap) ? eliteCap : cap;
  }

  // #19413 ageCapFraction: plafon perkembangan sementara per usia (<=17 -> 66%, 18..23 -> 72..97%, >=24 -> 100%)
  function ageCapFraction(age) {
    const a = Math.round(safeNum(age, 25));
    const cfg = (C && C.AGE_CAP_FRACTION) || { max17: 0.66, byAge: [0.72, 0.78, 0.83, 0.88, 0.93, 0.97], adult: 1.0 };
    if (a <= 17) return cfg.max17;
    if (a >= 24) return cfg.adult;
    return cfg.byAge[a - 18] ?? cfg.adult;
  }

  // #19414 ageGatedCap: round(capLeg * ageCapFraction(age))
  function ageGatedCap(capLeg, age) {
    return Math.round(safeNum(capLeg, 0) * ageCapFraction(age));
  }

  function ageCapForceOf(potCap, age, realScale, curveVer) {
    const cap = safeInt(potCap, 0);
    if (cap <= 0) return 0;
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    const capLeg = Math.round(legacyForce(cap, rs, curveVer));
    return Math.max(1, saveForce(ageGatedCap(capLeg, age), rs, curveVer));
  }

  // #21528 weeklyEvolve: jika round(legacyForce(force)) >= ageGatedCap(capLeg, age), weeklyRate dikali AHEAD_OF_AGE_RATE (0.5)
  function isAheadOfAge(force, potCap, age, realScale, curveVer) {
    const cap = safeInt(potCap, 0);
    const a = Math.round(safeNum(age, 25));
    if (cap <= 0 || a >= 24) return false;
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    const curLeg = Math.max(1, Math.round(legacyForce(safeNum(force, 0), rs, curveVer)));
    const capLeg = Math.round(legacyForce(cap, rs, curveVer));
    return curLeg >= ageGatedCap(capLeg, a);
  }

  // Jumlah growthFrac yang dibutuhkan agar Force naik +1 pada #21528 weeklyEvolve (di scale100 F>=84 butuh >1.00)
  function nextStepGrowthReq(force, realScale, curveVer) {
    const f = safeInt(force, 20);
    if (f >= 100) return 1;
    const rs = realScale !== undefined ? Boolean(realScale) : Boolean(C && C._activeRealScale);
    if (!rs) return 1;
    return roundTo(Math.max(0.01, legacyForce(f + 1, true, curveVer) - legacyForce(f, true, curveVer)), 3);
  }

  // OTA 2.1.0 (#3611 & #24952 releaseClauseOf): Brasil 1.5x, Eropa 3.0x, Lainnya 2.0x
  const EXTRA_EU_CODES = new Set(['WL', 'NIR', 'IE', 'HU', 'BG', 'SK', 'SI', 'FI', 'IS', 'CY', 'IL', 'BA', 'ME', 'MK', 'AL', 'EE', 'LV', 'LT', 'BY', 'MD', 'GE', 'AM', 'AZ', 'LU', 'MT', 'FO', 'LI', 'AD', 'SM', 'GI', 'XK']);
  const COUNTRY_GROUP_MAP = new Map();
  if (C.COUNTRY_GROUPS && typeof C.COUNTRY_GROUPS === 'object') {
    for (const [gId, list] of Object.entries(C.COUNTRY_GROUPS)) {
      const gNum = Number(gId);
      if (!Array.isArray(list)) continue;
      for (let i = 0; i < list.length; i++) COUNTRY_GROUP_MAP.set(list[i], gNum);
    }
  }
  const EU_COUNTRY_SET = new Set([
    ...((C.COUNTRY_GROUPS && Array.isArray(C.COUNTRY_GROUPS[0])) ? C.COUNTRY_GROUPS[0] : []),
    ...EXTRA_EU_CODES,
  ]);

  function releaseClauseMul(countryCode) {
    const c = String(countryCode || '').trim().toUpperCase();
    const rc = C.RELEASE_CLAUSE || { europe: 3.0, brazil: 1.5, other: 2.0 };
    if (c === 'BR' || c === 'BRA' || c === 'BRASIL') return { mult: rc.brazil, region: 'BR', label: 'Brasil 1.5x' };
    if (EU_COUNTRY_SET.has(c)) return { mult: rc.europe, region: 'EU', label: 'Eropa 3.0x' };
    return { mult: rc.other, region: 'OTHER', label: 'Standar 2.0x' };
  }

  function releaseClauseOf(marketValue, countryCode, paidInPrice = 0) {
    const mv = Math.max(0, Math.round(safeNum(marketValue, 0)));
    const info = releaseClauseMul(countryCode);
    const byMv = Math.round(mv * info.mult);
    const floorPaid = Math.max(0, Math.round(safeNum(paidInPrice, 0)));
    return {
      ...info,
      amount: Math.max(byMv, floorPaid),
      hasPaidFloor: floorPaid > byMv,
    };
  }

  // Bytecode #19854 reputationLevel: <20->0, <35->1, <50->2, <68->3, <82->4, >=82->5
  function reputationLevel(rep) {
    const r = safeNum(rep, 50);
    if (r < 20) return 0;
    if (r < 35) return 1;
    if (r < 50) return 2;
    if (r < 68) return 3;
    if (r < 82) return 4;
    return 5;
  }

  // Bytecode #19856 payrollRef (TAHUNAN / ANNUAL)
  function payrollRef(country = 'OTHER', division = 1, repLvl = 0) {
    const c = String(country || '').toUpperCase();
    const div = safeInt(division, 1);
    const rLv = safeInt(repLvl, 0);
    if (div === 1 && rLv >= 4) {
      const bigTbl = C.PAYROLL_REF_BIG[c] || C.PAYROLL_REF_BIG.OTHER;
      const bigVal = bigTbl[Math.min(5, rLv)];
      if (bigVal) return bigVal;
    }
    const tbl = C.PAYROLL_REF[c] || C.PAYROLL_REF.OTHER;
    if (div === 0) return Math.round((tbl[4] || 5900000) * 0.5);
    return tbl[div] || tbl[2] || 18700000;
  }

  // Legacy wrapper agar pemanggil lama tetap mendapatkan nilai PAYROLL_REF tahunan eksak
  function estimatePayrollRef(division = 1, _currentPayroll = 0, country = 'OTHER', repLvl = 0) {
    return payrollRef(country, division, repLvl);
  }

  // Bytecode #21513/#21904 countryGroup (6 grup resmi 0..5, default -1 jika tidak ditemukan)
  function countryGroup(code) {
    const c = String(code || '').trim().toUpperCase();
    const g = COUNTRY_GROUP_MAP.get(c);
    return g !== undefined ? g : -1;
  }

  // OTA buildValueContext uses this exact set, not all of Europe.
  function isTop5Country(code) {
    return ['ES', 'EN', 'GB', 'IT', 'DE', 'FR'].includes(String(code || '').toUpperCase());
  }

  // Bytecode #21515 sameCountry (UK_CODES diperlakukan satu negara)
  function sameCountry(a, b) {
    const ca = String(a || '').toUpperCase();
    const cb = String(b || '').toUpperCase();
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    const uk = C.UK_CODES || [];
    return uk.includes(ca) && uk.includes(cb);
  }

  // Bytecode #21517 / #24936 hasAffinity (satu negara, satu COUNTRY_GROUP >= 0, atau AFFINITY_CLUSTERS)
  function hasAffinity(a, b) {
    const ca = String(a || '').toUpperCase();
    const cb = String(b || '').toUpperCase();
    if (!ca || !cb) return false;
    if (sameCountry(ca, cb)) return true;
    const ga = countryGroup(ca);
    const gb = countryGroup(cb);
    if (ga >= 0 && ga === gb) return true;
    for (const cl of (C.AFFINITY_CLUSTERS || [])) {
      if (cl.includes(ca) && cl.includes(cb)) return true;
    }
    return false;
  }

  // Bytecode #21510 clubLevelFromReputation + #21571 baseTeamLevelOf + #21572 teamLevelOf
  function teamLevelOf(team, division = 1, staticLevel = null) {
    const rawBonus = Number(team && team.levelBonus);
    const levelBonus = Number.isFinite(rawBonus) ? Math.max(0, Math.round(rawBonus)) : 0;

    const rawTeamLv = Number(team && team.level);
    const rawStatLv = Number(staticLevel);
    let base = 0;
    if (Number.isFinite(rawTeamLv) && rawTeamLv > 0) {
      base = Math.min(25, rawTeamLv);
    } else if (Number.isFinite(rawStatLv) && rawStatLv > 0) {
      base = Math.min(25, rawStatLv);
    } else {
      const rawRep = safeNum(team && (team.reputation !== undefined ? team.reputation : team.rep), 50);
      base = Math.max(1, Math.round(clamp(rawRep, 0, 100) * 0.23));
    }
    return Math.min(25, base + levelBonus);
  }

  // Bytecode #21490 getForeignLimit
  function getForeignLimit(country) {
    const c = String(country || '').toUpperCase();
    const lims = C.FOREIGN_LIMITS || {};
    return lims[c] || lims.DEFAULT || { max: 9, field: 7 };
  }

  // Bytecode #19789 terminationFeeRate (sisa hari <= 0 -> 0; maks 30%)
  function terminationFeeRate(daysLeft) {
    const d = safeInt(daysLeft, 0);
    if (d <= 0) return 0;
    for (const t of (C.TERMINATION_FEE_TIERS || [])) {
      if (d <= t.maxDays) return t.rate;
    }
    return 0.30;
  }

  // Bytecode #23542 renewalMinimumSalary (#23545 renewContract):
  //   <=10d -> [+25%, +30%, +35%, +38%, +40%, +48%]; 11..59d -> [-1%, -3%, -5%, -2%, +3%, +10%]; >=60d -> [+10%, +12%, +15%, +18%, +20%, +28%].
  // termIdx: 0=6bln (180d), 1=1th (365d), 2=2th (730d), 3=3th (1095d), 4=4th (1460d), 5=5th (1825d).
  function renewalSalaryDelta(contractDays, termIdx = 3) {
    const d = safeInt(contractDays, 0);
    const i = Math.max(0, Math.min((C.RENEWAL_TERMS_DAYS || []).length - 1, safeInt(termIdx, 3)));
    const lastDays = C.RENEWAL_LAST_DAYS !== undefined ? C.RENEWAL_LAST_DAYS : 10;
    const discBelow = C.RENEWAL_DISCOUNT_FROM_DAYS !== undefined ? C.RENEWAL_DISCOUNT_FROM_DAYS : 60;
    if (d <= lastDays) return C.RENEWAL_RAISE_LAST[i];
    if (d < discBelow) return C.RENEWAL_DISCOUNT[i];
    return C.RENEWAL_RAISE_MID[i];
  }

  // OTA #19643: projected monthly salary used by long renewals.
  function projectedMonthlySalary(player, context = {}) {
    const p = player || {}, c = context || {};
    const force = Math.max(1, Math.round(legacyForce(safeNum(p.force, 20), c.realScale, c.fieldCurve)));
    const div = clamp(Math.round(safeNum(c.division, 0)), 0, 5);
    const base = (c.europeTop5 ? [350, 750, 550, 500, 450, 450] : [350, 600, 500, 450, 400, 400])[div];
    const pos = String(p.position || p.pos || '').toUpperCase();
    const adj = pos === 'G' ? -70 : ['LD', 'LE'].includes(pos) ? -30
      : ['ZD', 'ZE'].includes(pos) ? -40 : ['ATA', 'PD', 'PE', 'SA'].includes(pos) ? -50 : 0;
    let weekly = 2 * force * Math.round((base + (safeNum(c.level, 0) >= 21 ? 50 : 0) + adj) * 0.5);
    weekly -= Math.max(0, safeInt(p.age, 25) - 32) * 300;
    const star = Boolean(p.star || p.top || p.starAwarded);
    if (star) weekly += force * 250;
    weekly = Math.max(500, weekly);
    if (p.top) weekly = Math.round(weekly * 1.4);
    if (c.europeTop5 && safeNum(c.level, 0) >= 20 && !p.isYouth && star) weekly = Math.round(weekly * 1.05);
    return weekly * 4;
  }

  // The game projects half of the force-to-potential gap until age 24.
  // When potential is absent or equals force the game derives it from player
  // identity and age; do not substitute an estimated cap for that branch.
  function longContractBaseSalary(player, context) {
    const p = player || {};
    if (!context || typeof context !== 'object' || !Number.isFinite(Number(context.division)) ||
        !Number.isFinite(Number(context.level)) || typeof context.europeTop5 !== 'boolean') return null;
    const force = safeNum(p.force, NaN), age = safeNum(p.age, NaN), salary = safeNum(p.salary, NaN);
    if (![force, age, salary].every(Number.isFinite) || !p.pos && !p.position) return null;
    let potential = force;
    if (age <= 24) {
      potential = safeNum(p.potential, NaN);
      if (!Number.isFinite(potential) || !potential || potential === force) return null;
      potential = Math.max(force, potential);
    }
    const projectedForce = Math.round(force + (potential - force) * 0.5);
    return Math.max(salary, projectedMonthlySalary({ ...p, force: projectedForce }, context));
  }

  // OTA #22788 returns a signing bonus equal to twice the offered monthly salary.
  function preContractBonus(monthlySalary) {
    const salary = Number(monthlySalary);
    return Number.isFinite(salary) && salary >= 0 ? salary * 2 : null;
  }

  // Bytecode #22388 renewalWithBonus: hitung gaji minimum & signing bonus (luvas) upfront
  function contractLengthAllowed(age, termDays) {
    if (termDays < 1460) return true;
    const maxAge = { 1460: 32, 1825: 30 }[termDays];
    return maxAge !== undefined && (Number(age) || 25) <= maxAge;
  }

  function renewalWithBonus(salary, contractDays, termIdx = 3, bonusIdx = 0, options = {}) {
    const baseSal = Math.max(0, safeNum(salary, 0));
    const terms = C.RENEWAL_TERMS_DAYS || [180, 365, 730, 1095, 1460, 1825];
    const tIdx = Math.max(0, Math.min(terms.length - 1, safeInt(termIdx, 3)));
    const termDays = terms[tIdx] || 1095;
    const rb = C.RENEW_BONUS || { cuts: [0, 0.1, 0.2, 0.3], premium: 1.2, daysPerMonth: 30.4 };
    const cuts = Array.isArray(rb.cuts) ? rb.cuts : [0, 0.1, 0.2, 0.3];
    const bIdx = Math.max(0, Math.min(cuts.length - 1, Math.round(safeNum(bonusIdx, 0))));
    const cut = cuts[bIdx] || 0;
    // For 4/5 years the game uses longContractBase, which depends on the
    // player's potential and the buying club's salary context. Do not invent
    // that base when it has not been provided.
    const longBase = options && typeof options === 'object' ? options.longBaseSalary : undefined;
    if (termDays >= 1460 && (longBase == null || !Number.isFinite(Number(longBase)))) {
      return { baseMin: null, minimum: null, bonus: null, cut, termDays, requiresLongBase: true };
    }
    const salaryBase = termDays >= 1460 ? Math.max(baseSal, Number(longBase)) : baseSal;
    const roleMap = C.RENEWAL_ROLE || { starter: -0.06, rotation: 0, reserve: 0.04 };
    const roleKey = options && typeof options === 'object' ? options.role : undefined;
    const roleAdj = (roleKey && Object.prototype.hasOwnProperty.call(roleMap, roleKey)) ? roleMap[roleKey] : 0;
    const aiPreCover = (options && typeof options === 'object' && options.aiPreCover) ? safeNum(options.aiPreCover, 0) : 0;
    const baseMin = Math.round(salaryBase * (1 + renewalSalaryDelta(contractDays, tIdx)) * (1 + aiPreCover) * (1 + roleAdj));
    const minimum = Math.round(baseMin * (1 - cut));
    const months = termDays / (rb.daysPerMonth || 30.4);
    const bonus = Math.round((baseMin - minimum) * months * (rb.premium || 1.2));
    return { baseMin, minimum, bonus, cut, termDays, roleAdj };
  }

  // OTA 4.0.0 / e3de7030 #33997 renewalTierSalary: 5 tier tawaran gaji perpanjangan dibulatkan ke atas ke kelipatan 1/2/5×10^k
  function _roundNiceSalaryStep(val, curSalary = 0) {
    const raw = Math.max(0, safeNum(val, 0));
    if (raw <= 0) return 0;
    const ref = Math.max(raw, safeNum(curSalary, 0));
    const scaled = Math.max(1, ref * 0.01);
    const pow = Math.pow(10, Math.floor(Math.log10(scaled)));
    const norm = scaled / pow;
    const mult = norm < 1.5 ? 1 : (norm < 3.5 ? 2 : (norm < 7.5 ? 5 : 10));
    const step = Math.max(1, mult * pow);
    return Math.ceil(raw / step) * step;
  }

  // OTA 4.0.0 / fac5fb1f #26163 homeTieOf + HOME_TIE: diskon gaji "Pulang Kampung" & bonus persuasi
  function homeTieWageMul(opts = {}) {
    const cfg = C.HOME_TIE || {
      backGames: 80, backSeasons: 3, bornWage: 0.8, backWage: 0.9, veteranAge: 32, veteranWage: 0.7, persuade: 0.25,
    };
    const isBorn = Boolean(opts.formedAtClub || opts.tie === 'born');
    const games = safeInt(opts.games, 0);
    const seasons = safeInt(opts.seasons, 0);
    const isBack = Boolean(opts.tie === 'back' || games >= cfg.backGames || seasons >= cfg.backSeasons);
    const tie = isBorn ? 'born' : (isBack ? 'back' : null);
    if (!tie) return { tie: null, wageMul: 1, persuadeBonus: 0 };
    const age = safeInt(opts.age, 25);
    const wageMul = age >= cfg.veteranAge
      ? cfg.veteranWage
      : (tie === 'born' ? cfg.bornWage : cfg.backWage);
    return { tie, wageMul, persuadeBonus: cfg.persuade };
  }

  function renewalTierSalaries(minSalary, curSalary = 0) {
    const tiers = Array.isArray(C.RENEWAL_TIERS) ? C.RENEWAL_TIERS : [1, 1.05, 1.12, 1.22, 1.35];
    const minSal = Math.max(0, Math.round(safeNum(minSalary, 0)));
    const maxCap = safeNum(curSalary, 0) > 0 ? Math.round(safeNum(curSalary, 0) * 5) : Infinity;
    return tiers.map((mul, idx) => {
      if (idx === 0) return minSal;
      const stepped = _roundNiceSalaryStep(minSal * mul, curSalary);
      return Math.min(maxCap, Math.max(minSal, Math.round(stepped)));
    });
  }

  // Bytecode #22261 endingSaleFactor: potongan valuasi jual saat sisa kontrak 1..365 hari
  function endingSaleFactor(contractDays) {
    const d = safeInt(contractDays, 0);
    if (d <= 0) return 1.0;
    const tiers = Array.isArray(C.ENDING_SALE) ? C.ENDING_SALE : [
      { days: 90, mul: 0.45 },
      { days: 180, mul: 0.6 },
      { days: 365, mul: 0.8 },
    ];
    for (let i = 0; i < tiers.length; i++) {
      if (d <= tiers[i].days) return tiers[i].mul;
    }
    return 1.0;
  }

  /**
   * Step 5: Kalkulator Laba Bersih Flip & Kontrak.
   * Laba Bersih = Hasil Jual (net fee) - Harga Beli - Bonus Masuk - Biaya/Bonus Perpanjangan - Gaji Selama Ditahan.
   * Catatan bytecode 4.0.0 (#2046, #25900 arrivePreContract):
   * - Free Agent (`isFree`/`freeSigned`): terkunci 365 hari; perpanjang kontrak TIDAK membuka kunci freeNoSale.
   * - Bosman (`isBosman`): transfer 0€, dikunci jual/tukar selama PRECONTRACT_FRESH_LOCK_DAYS (180 hari / 6 bulan, tetap boleh dipinjamkan).
   */
  function calcNetFlipMetrics(opts = {}) {
    const buyPrice = Math.max(0, safeNum(opts.buyPrice, 0));
    const signingBonus = Math.max(0, safeNum(opts.signingBonus, 0));
    const monthlySalary = Math.max(0, safeNum(opts.monthlySalary, 0));
    const holdMonths = Math.max(1, Math.min(60, safeInt(opts.holdMonths, 12)));
    const contractDaysStart = Math.max(1, safeInt(opts.contractDays, 365));
    const resaleGross = Math.max(0, safeNum(opts.resaleGross, 0));
    const useCounter = Boolean(opts.useCounter);
    const isFree = Boolean(opts.isFree || opts.freeSigned);
    const isBosman = Boolean(opts.isBosman);
    const lockDays = isFree
      ? (C.FREE_LOCK_DAYS || 365)
      : (isBosman ? (C.PRECONTRACT_FRESH_LOCK_DAYS || 180) : 0);
    const holdDays = Math.round(holdMonths * 30.4);
    const freeLockRemaining = lockDays > 0 ? Math.max(0, lockDays - holdDays) : 0;
    const canSellAtExit = lockDays <= 0 || freeLockRemaining <= 0;

    let renewBonus = 0;
    let renewTermDays = contractDaysStart;
    let salaryAfterRenew = monthlySalary;
    let preRenewMonths = holdMonths;
    let postRenewMonths = 0;
    let wageDeltaDuringHold = 0;
    let explicitRenewFee = 0;

    if (opts.renewalCost !== undefined && opts.renewalCost !== null) {
      explicitRenewFee = Math.max(0, safeNum(opts.renewalCost, 0));
      if (opts.forceRenew && contractDaysStart < holdDays + 60) {
        renewTermDays = contractDaysStart + 1095;
      }
    } else {
      const renewTermIdx = opts.renewTermIdx !== undefined && opts.renewTermIdx !== null ? safeInt(opts.renewTermIdx, 3) : 3;
      const renewCutIdx = safeInt(opts.renewCutIdx, 0);
      const shouldRenew = Boolean(opts.forceRenew || (opts.autoRenewPlan !== false && contractDaysStart <= holdDays + 90));
      if (shouldRenew) {
        const daysAtRenew = clamp(safeInt(opts.daysAtRenew, contractDaysStart <= 59 ? contractDaysStart : Math.min(contractDaysStart, 30)), 1, 1825);
        const r = renewalWithBonus(monthlySalary, daysAtRenew, renewTermIdx, renewCutIdx, { longBaseSalary: opts.longBaseSalary });
        if (r && r.minimum != null) {
          renewBonus = Math.max(0, r.bonus || 0);
          salaryAfterRenew = r.minimum;
          preRenewMonths = clamp(Math.round((contractDaysStart - daysAtRenew) / 30.4), 0, holdMonths);
          postRenewMonths = Math.max(0, holdMonths - preRenewMonths);
          wageDeltaDuringHold = Math.round((salaryAfterRenew - monthlySalary) * postRenewMonths);
          renewTermDays = r.termDays || 1095;
        }
      }
    }

    const holdingWages = Math.round(monthlySalary * preRenewMonths + salaryAfterRenew * postRenewMonths);
    const effectiveRenewDaysLeft = (opts.forceRenew || postRenewMonths > 0)
      ? Math.max(0, renewTermDays - Math.round(postRenewMonths * 30.4))
      : Math.max(0, contractDaysStart - holdDays);
    const exitSaleFee = useCounter ? 0 : Math.round(resaleGross * terminationFeeRate(effectiveRenewDaysLeft));
    const resaleNet = Math.max(0, Math.round(resaleGross - exitSaleFee));
    const upfrontBonusAndRenew = Math.round(signingBonus + renewBonus + explicitRenewFee);
    const netProfit = Math.round(resaleNet - buyPrice - upfrontBonusAndRenew - holdingWages);
    const costBasis = Math.max(buyPrice + upfrontBonusAndRenew + holdingWages, 120000);
    const roiPct = Math.round((netProfit / costBasis) * 100);

    return {
      buyPrice: Math.round(buyPrice),
      signingBonus: Math.round(signingBonus),
      renewBonus: Math.round(renewBonus + explicitRenewFee),
      renewalCost: Math.round(renewBonus + explicitRenewFee + wageDeltaDuringHold),
      holdingWages,
      exitSaleFee,
      resaleGross: Math.round(resaleGross),
      resaleNet,
      totalCost: Math.round(buyPrice + upfrontBonusAndRenew + holdingWages + exitSaleFee),
      netProfit,
      roiPct,
      holdMonths,
      salaryAfterRenew: Math.round(salaryAfterRenew),
      isFree,
      isBosman,
      freeLockRemaining,
      canSellAtExit,
    };
  }

  // Bytecode #21358 bondWageMul: Idol ('i'/'idol') -> 0.85 (-15% gaji), Foe ('d'/'foe') -> 1.30 (+30% gaji)
  function bondWageMul(bondOrDyn) {
    const cb = (bondOrDyn && typeof bondOrDyn === 'object') ? (bondOrDyn.cb || bondOrDyn.coachBond || bondOrDyn.bond || '') : bondOrDyn;
    const s = String(cb || '').toLowerCase();
    const cfg = C.COACH_BOND || { idolWage: 0.85, foeWage: 1.3 };
    if (s === 'i' || s === 'idol') return cfg.idolWage || 0.85;
    if (s === 'd' || s === 'foe') return cfg.foeWage || 1.3;
    return 1.0;
  }

  // Bytecode #24160 salaryFloorFactor + #24162 salaryCutMinimum
  // Mengembalikan pengali gaji terendah yang masih bisa dipotong (1 = tidak bisa dipotong lagi).
  function salaryCutFloorMul(isReserve, age, salaryCuts, renewRefusals) {
    const S = C.SALARY_CUT;
    if (safeInt(salaryCuts, 0) >= S.maxCuts) return 1.0;
    const factor = Math.max(0.5, 1
      + (isReserve ? S.reserve : 0)
      + (safeInt(age, 25) >= S.veteranAge ? S.veteran : 0)
      + safeInt(salaryCuts, 0) * S.perCut
      + safeInt(renewRefusals, 0) * S.perRefusal);
    return Math.min(1.0, S.cutBase * factor);
  }

  // Bytecode #23498 / #20971 & #20972 injuryTier & injurySaleFactor (OTA 2.1.0)
  // <=10d: minor (0.70), <=28d: moderate (0.55), <=70d: major (0.40), >70d: severe (0.25)
  function injuryTier(days) {
    const d = safeInt(days, 0);
    if (d <= 0) return 'none';
    const cfg = C.INJURED_SALE || { minorMaxDays: 10, moderateMaxDays: 28, majorMaxDays: 70 };
    if (d <= (cfg.minorMaxDays || 10)) return 'minor';
    if (d <= (cfg.moderateMaxDays || 28)) return 'moderate';
    if (d <= (cfg.majorMaxDays || 70)) return 'major';
    return 'severe';
  }

  function injurySaleFactor(days) {
    const tier = injuryTier(days);
    const cfg = C.INJURED_SALE || { minorFactor: 0.70, moderateFactor: 0.55, majorFactor: 0.40, severeFactor: 0.25 };
    if (tier === 'none') return 1.0;
    if (tier === 'minor') return cfg.minorFactor || 0.70;
    if (tier === 'moderate') return cfg.moderateFactor || 0.55;
    if (tier === 'major') return cfg.majorFactor || 0.40;
    return cfg.severeFactor || 0.25;
  }

  // Bytecode #21374 retirementChance (diverifikasi): TIDAK memakai force.
  //   eff = age - (worldTop ? 3 : 0) - ((craque||worldTop) ? 1 : 0) - (GK ? 3 : 0)
  //   Asumsi pemetaan: p.top -> worldTop, p.star -> craque.
  function retirementChance(age, pos, force, opts = {}) {
    const top = Boolean(opts && opts.top);
    const star = Boolean(opts && opts.star);
    const eff = safeInt(age, 25) - (top ? 3 : 0) - ((star || top) ? 1 : 0) - (pos === 'G' ? 3 : 0);
    if (eff < 32) return 0;
    if (eff === 32) return 0.01;
    if (eff <= 34) return 0.10;
    if (eff === 35) return 0.45;
    if (eff === 36) return 0.70;
    if (eff <= 38) return 0.85;
    if (eff === 39) return 0.95;
    if (eff === 40) return 0.97;
    if (eff <= 42) return 0.98;
    if (eff <= 48) return 0.99;
    return 1.0;
  }

  // Bytecode #21089 loanBuyDecisionChance(buyFee, marketValue, stats, buyerBudget)
  function loanBuyDecisionChance(p, buyerBudget = null) {
    if (!p || !p.loanedFrom) return 0;
    const buyFee = safeNum(p.loanBuyPrice ?? p.loanBuyFee, 0);
    if (buyFee <= 0) return 0;
    if (buyerBudget !== null && buyerBudget !== undefined && Number.isFinite(Number(buyerBudget)) && Number(buyerBudget) < buyFee) {
      return 0;
    }
    const mv = Math.max(1, safeNum(p.marketValue, 1));
    const r = buyFee / mv;
    let chance = r <= 0.9 ? 0.75 : (r <= 1.1 ? 0.55 : (r <= 1.3 ? 0.35 : 0.20));
    const games = safeInt(p.seasonGames ?? p.gamesPlayed, 0);
    const rating = safeNum(p.avgRating ?? p.rating, 0);
    if (games < 5) chance *= 0.4;
    else if (rating >= 7) chance *= 1.3;
    else if (rating > 0 && rating < 6) chance *= 0.5;
    const forceTo = safeNum(p.forceTo ?? p.force, 0);
    const forceFrom = safeNum(p.forceFrom ?? p.loanForceFrom ?? p.force, 0);
    if (forceTo > forceFrom) chance *= 1.15;
    const maxCap = (C.LOAN_OPTION && C.LOAN_OPTION.maxChance) || 0.95;
    return clamp(roundTo(chance, 2), 0, maxCap);
  }

  // Bytecode #24721 windowsOf + #24722 windowOpenOn (realTransferWindows per negara)
  function isWindowOpenOn(country, dateStr) {
    const mmdd = String(dateStr || '').slice(5, 10);
    if (mmdd.length < 5) return true;
    const code = String(country || 'BR').toUpperCase();
    const wins = (C.TRANSFER_WINDOWS && C.TRANSFER_WINDOWS[code])
      || C.TRANSFER_WINDOW_DEFAULT
      || [['01-01', '02-02'], ['06-15', '09-01']];
    return wins.some(([start, end]) => mmdd >= start && mmdd <= end);
  }

  // Bytecode #19869 fixedSponsorParcel
  function fixedSponsorParcel(fs) {
    if (!fs || typeof fs !== 'object') return 0;
    const paid = safeInt(fs.paid, 0);
    const total = safeNum(fs.total, 0);
    if (paid >= 12 || total <= 0) return 0;
    const cumNext = Math.round((total * (paid + 1)) / 12);
    const cumPrev = Math.round((total * paid) / 12);
    return Math.max(0, cumNext - cumPrev);
  }

  // Bytecode #21866 statement row parser (mendukung tuple [date, cat, amt, ...meta] & object fallback)
  const EXPENSE_CATEGORIES = new Set([
    'salaries', 'purchases', 'stadium', 'ct', 'termination', 'loans', 'loanInterest', 'interest', 'youthCoach', 'misc',
  ]);
  const CAPEX_CATEGORIES = new Set([
    'purchases', 'termination', 'sales', 'misc',
  ]);

  const STMT_CAT_LABELS = {
    tickets: 'Tiket Kandang',
    sponsors: 'Sponsor & TV',
    prize: 'Hadiah Kompetisi',
    sales: 'Penjualan Pemain',
    shop: 'Club Shop (Jersey)',
    members: 'Iuran Member (Membership)',
    naming: 'Naming Rights Stadion',
    ads: 'Papan Iklan Stadion (Ads)',
    fines: 'Denda Pemain',
    salaries: 'Gaji Skuad',
    purchases: 'Pembelian Pemain',
    stadium: 'Stadion (Ops / Konstruksi)',
    ct: 'Training Center (CT)',
    termination: 'Pesangon / Pemutusan',
    loans: 'Cicilan Pinjaman Bank',
    loanInterest: 'Bunga Pinjaman Bank',
    interest: 'Bunga & Cicilan Bank',
    youthCoach: 'Pelatih Akademi',
    misc: 'Biaya Lain-lain (Scout / Akademi)',
  };

  function parseStatementRow(row) {
    if (!row) return null;
    if (Array.isArray(row) && row.length >= 3) {
      const date = String(row[0] || '').slice(0, 10);
      const cat = String(row[1] || 'other');
      const rawAmt = Math.abs(safeNum(row[2], 0));
      const isExpense = EXPENSE_CATEGORIES.has(cat);
      const signedAmt = isExpense ? -rawAmt : rawAmt;
      const dayStr = date.slice(8, 10);
      const isCapEx = CAPEX_CATEGORIES.has(cat)
        || ((cat === 'stadium' || cat === 'ct') && dayStr !== '02' && rawAmt > 200000);
      const baseLabel = STMT_CAT_LABELS[cat] || cat;
      const extraMeta = row[3] && typeof row[3] === 'string' ? ` (${row[3]})` : '';
      return {
        date,
        category: cat,
        label: baseLabel + extraMeta,
        rawAmount: rawAmt,
        amount: signedAmt,
        isExpense,
        isCapEx,
      };
    }
    if (typeof row === 'object') {
      const date = String(row.date || row.d || '').slice(0, 10);
      const cat = String(row.category || row.type || row.k || row.label || row.desc || '-');
      const amt = safeNum(('amount' in row) ? row.amount : row.v, 0);
      const isExpense = amt < 0 || EXPENSE_CATEGORIES.has(cat);
      const rawAmt = Math.abs(amt);
      const signedAmt = isExpense && amt > 0 ? -rawAmt : amt;
      const dayStr = date.slice(8, 10);
      const isCapEx = CAPEX_CATEGORIES.has(cat)
        || ((cat === 'stadium' || cat === 'ct') && dayStr !== '02' && rawAmt > 200000);
      return {
        date,
        category: cat,
        label: STMT_CAT_LABELS[cat] || String(row.label || row.desc || cat),
        rawAmount: rawAmt,
        amount: signedAmt,
        isExpense,
        isCapEx,
      };
    }
    return null;
  }

  function parseIsoDateUtc(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const s = dateStr.trim().slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isFinite(ms) ? ms : null;
  }

  function daysBetweenDates(d1Str, d2Str) {
    const ms1 = parseIsoDateUtc(d1Str);
    const ms2 = parseIsoDateUtc(d2Str);
    if (ms1 === null || ms2 === null) return 9999;
    return Math.abs(Math.round((ms2 - ms1) / 86400000));
  }

  function daysBetweenIso(d1Str, d2Str) {
    const ms1 = parseIsoDateUtc(d1Str);
    const ms2 = parseIsoDateUtc(d2Str);
    if (ms1 === null || ms2 === null) return 0;
    return Math.round((ms2 - ms1) / 86400000);
  }

  /**
   * Port 1:1 Hermes v1.2.0 (`#18782 weeklyGrowthRate`, `#21716 ctGrowthBonus`, `#21720 trainGrowthBonus`):
   * Menghitung estimasi laju pertumbuhan mingguan (Force/pekan).
   */
  function estimateWeeklyGrowthRate(p, opts = {}) {
    const pl = (p && typeof p === 'object') ? p : {};
    const o = (opts && typeof opts === 'object') ? opts : {};
    const age = safeInt(pl.age, 25);
    const rs = o.realScale !== undefined ? Boolean(o.realScale) : Boolean(C && C._activeRealScale);
    const f = Math.max(1, Math.round(legacyForce(pl.force !== undefined ? pl.force : 25, rs, o.fieldCurve)));
    const lv = safeInt(o.clubLevel, 15);
    const ct = clamp(safeInt(o.ctLevel, 1), 1, 10);
    const played = o.played !== undefined
      ? Boolean(o.played)
      : ((safeNum(pl.seasonMinutes, 0) > 0) || (safeInt(pl.gamesPlayed, 0) > 0));
    const inTrain = Boolean(o.inTrain);
    const unhappy = o.unhappy !== undefined
      ? Boolean(o.unhappy)
      : (pl.mood === 'unhappy' || Boolean(pl.roleSore) || Boolean(pl.raiseSore));

    let rate = 0.02;
    if (lv >= 19) rate = age < 20 ? 0.16 : (age <= 22 ? 0.12 : (age <= 28 ? 0.10 : 0.08));
    else if (lv >= 15) rate = age < 18 ? 0.12 : (age <= 20 ? 0.10 : (age <= 28 ? 0.08 : 0.06));
    else if (lv >= 11) rate = age < 18 ? 0.10 : (age <= 20 ? 0.08 : (age <= 28 ? 0.06 : 0.04));
    else rate = age < 18 ? 0.08 : (age <= 20 ? 0.06 : (age <= 28 ? 0.04 : 0.02));

    if (played) rate += 0.04;
    if (f > 70) rate -= 0.05;
    else if (f > 50) rate -= 0.04;
    else if (f > 40) rate -= 0.03;
    else if (f >= 30) rate -= 0.02;

    const dev = safeNum(pl.development, 0);
    const hashVal = safeInt(pl.hash, 0);
    if (dev > 0) {
      if (dev < 50) rate -= 0.05;
      else if (dev < 70) rate -= 0.02;
      if (hashVal >= 9) rate += 0.04;
      else if (hashVal >= 7) rate += 0.02;
    }

    if (pl.top) rate += 0.03;
    else if (pl.star) rate += 0.01;

    const c = String(o.country || '').toUpperCase();
    const cg = countryGroup(c);
    if (cg === 0) {
      if (['EN', 'GB', 'ES', 'IT', 'DE', 'FR'].includes(c)) rate += 0.01;
      else if (['PT', 'NL', 'BE'].includes(c)) {
        if (rate > 0.06) rate -= 0.01;
      } else if (rate > 0.06) rate -= 0.02;
    } else if (cg === 1 || cg === 2 || cg === 3) {
      if (rate > 0.06) rate -= 0.02;
    } else if (cg === 4) {
      if (c !== 'MX' && rate > 0.06) rate -= 0.03;
    } else if (cg === 5) {
      if (rate > 0.06) rate -= 0.04;
    } else if (c && !['MX'].includes(c)) {
      if (rate > 0.06) rate -= 0.02;
    }

    if (ct >= 4) rate += 0.01;
    if (ct >= 2 && age <= 23) rate += 0.015;
    if (inTrain) rate += 0.015 + (ct - 1) * 0.0015;
    // OTA #21827 adds the goalkeeper coach bonus before the unhappy multiplier.
    if (String(pl.position || pl.pos || '').toUpperCase() === 'G') rate += safeNum(o.gkBoost, 0);
    if (unhappy) rate *= (C.UNHAPPY_GROWTH || 0.5);

    return roundTo(Math.max(0.01, rate), 4);
  }

  function interpTable(tbl, x, fallback = 1.0) {
    if (!Array.isArray(tbl) || !tbl.length) return fallback;
    if (x <= tbl[0][0]) return tbl[0][1];
    for (let i = 1; i < tbl.length; i++) {
      const [x0, y0] = tbl[i - 1];
      const [x1, y1] = tbl[i];
      if (x <= x1) {
        const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return tbl[tbl.length - 1][1];
  }

  // Bytecode #21911 computeMarketValue (formula kuadratik 4 * force^2 * K_adj * lowLevelMul)
  function computeMarketValue(p, clubCtx = {}) {
    const pl = (p && typeof p === 'object') ? p : {};
    const ctx = (clubCtx && typeof clubCtx === 'object') ? clubCtx : {};
    // #19637 converts displayed 100-scale force back to the economy/rules
    // scale before computing the quadratic value term.
    const rawForce = safeNum(pl.force, 20);
    const f = Math.max(1, Math.round(legacyForce(rawForce, ctx.realScale, ctx.fieldCurve)));
    const rawPotential = safeNum(pl.potential !== undefined ? pl.potential : pl.potCap, rawForce);
    const pot = Math.max(f, legacyForce(rawPotential, ctx.realScale, ctx.fieldCurve));
    const age = Math.max(16, safeInt(pl.age, 22));
    const lv = clamp(safeInt(ctx.level !== undefined ? ctx.level : pl.clubLevel, 15), 1, 25);
    const cgClub = countryGroup(ctx.country || pl.clubCountry || '');
    const cgNat = countryGroup(pl.nationality || '');
    const isStar = Boolean(pl.star || pl.starAwarded);

    const kRows = C.VALUE_K_BY_LEVEL || [[21, 750], [20, 600], [18, 500], [12, 400], [0, 366]];
    const foundK = kRows.find(row => lv >= row[0]);
    let k = foundK ? foundK[1] : kRows[kRows.length - 1][1];

    const craque = C.VALUE_CRAQUE_MUL || { europeElite: 3, europeBig: 2, default: 1.7 };
    if (isStar) {
      if (cgNat === 0 && lv >= 22) k = k * (craque.europeElite || 3);
      else if (cgNat === 0 && lv >= 21) k = k * (craque.europeBig || 2);
      else k = Math.round(k * (craque.default || 1.7));
    } else if (pl.top) {
      k = Math.round(k * (C.VALUE_WORLDTOP_MUL || 1.6));
    }

    const pos = String(pl.pos || pl.position || '').toUpperCase();
    if (['ATA', 'PD', 'PE', 'SA', 'ST', 'SS', 'RW', 'LW'].includes(pos)) {
      k = Math.round(k * (C.VALUE_ATTACKER_MUL || 1.3));
    }
    if (!pl.isYouth && (pl.highlight === true || pl.status === 1)) {
      k = Math.round(k * (C.VALUE_HIGHLIGHT_MUL || 1.2));
    }

    const ageTerms = C.VALUE_AGE_TERMS || [[19, 32, 27], [25, 32, 22], [31, 32, 15], [33, 34, 10]];
    const foundAge = ageTerms.find(r => age <= r[0]);
    const ageAdj = foundAge ? (foundAge[1] - age) * foundAge[2] : -(age - 34) * (C.VALUE_AGE_OLD_CUT || 50);
    k = Math.max(C.VALUE_K_MIN || 60, k + ageAdj);

    const lowMul = interpTable(C.VALUE_LOW_LEVEL_MUL || [[0, 0.08], [12, 1]], lv, 1.0);
    const base = 4 * f * f * k * lowMul;

    const oldRows = C.VALUE_OLD_MUL || [];
    const foundOld = oldRows.find(r => age >= r[0]);
    let ageMul = 1.0;
    if (foundOld) {
      ageMul = foundOld[1];
    } else {
      const yb = C.VALUE_YOUNG_BONUS || { perPoint: 0.018, max: 0.4, weights: [[19, 1], [21, 0.8], [23, 0.55], [25, 0.3]] };
      const wRow = (yb.weights || []).find(r => age <= r[0]);
      if (wRow) {
        const bonus = Math.min(yb.max || 0.4, Math.max(0, pot - f) * (yb.perPoint || 0.018) * wRow[1]);
        ageMul = 1 + bonus;
      }
    }
    const euroBonus = ((ctx.europeTop5 !== undefined ? ctx.europeTop5 : isTop5Country(ctx.country || pl.clubCountry)) && lv >= (C.EURO_TOP_MIN_LEVEL || 20) && !pl.isYouth && (isStar || pl.top))
      ? (C.EURO_TOP_BONUS || 1.4)
      : 1.0;
    const clubCountryFactor = (cgClub >= 0 && cgClub !== 0 && lv >= 12) ? 1.0 : 1.0;
    return Math.max(50000, Math.round(base * ageMul * euroBonus * clubCountryFactor));
  }

  function calcGrowthProjection(p, opts = {}) {
    const pl = (p && typeof p === 'object') ? p : {};
    const curForce = safeInt(pl.force, 20);
    const curGf = safeNum(pl.growthFrac, 0);
    const curEff = roundTo(
      pl.effForce !== undefined && pl.effForce !== null
        ? safeNum(pl.effForce, curForce + curGf)
        : (curForce + curGf),
      2
    );
    const rawCap = pl.potCap !== undefined && pl.potCap !== null
      ? pl.potCap
      : (pl.estPotCap !== undefined && pl.estPotCap !== null ? pl.estPotCap : curForce);
    const cap = Math.max(curForce, safeInt(rawCap, curForce));
    const o = (opts && typeof opts === 'object') ? opts : {};
    const rs = o.realScale !== undefined ? Boolean(o.realScale) : Boolean(C && C._activeRealScale);
    const cv = o.fieldCurve;
    const rawWeeklyRate = estimateWeeklyGrowthRate(pl, o);
    const rawRateIfTrained = estimateWeeklyGrowthRate(pl, { ...o, inTrain: true });
    const startAge = safeInt(pl.age, 20);
    const aheadMul = (C && C.AHEAD_OF_AGE_RATE) || 0.5;
    const aheadNow = isAheadOfAge(curForce, cap, startAge, rs, cv);
    const weeklyRate = roundTo(rawWeeklyRate * (aheadNow ? aheadMul : 1), 4);
    const rateIfTrained = roundTo(rawRateIfTrained * (aheadNow ? aheadMul : 1), 4);
    const nextStepGf = nextStepGrowthReq(curForce, rs, cv);

    if (rs) {
      const curExactLeg = legacyForce(curForce, true, cv);
      const nextForceLeg = curForce < cap ? legacyForce(Math.min(cap, curForce + 1), true, cv) : curExactLeg;
      const capLeg = Math.max(Math.round(curExactLeg), Math.round(legacyForce(cap, true, cv)));
      const gapToNext = curForce >= cap ? 0 : Math.max(0.01, nextForceLeg - (curExactLeg + curGf));
      const weeksToNext = (curForce >= cap || weeklyRate <= 0) ? 0 : Math.max(1, Math.ceil(gapToNext / weeklyRate));

      const simEvolve = (monthsList) => {
        let f = curForce;
        let gf = curGf;
        let leg = curExactLeg;
        let ageW = startAge;
        let weeksToCap = 0;
        const pts = [];
        const targets = new Map(monthsList.map((m, i) => [Math.round(m * 4.33), i]));
        pts[0] = curEff;
        const maxW = 520;
        for (let w = 1; w <= maxW; w++) {
          if (f < cap) {
            const baseR = estimateWeeklyGrowthRate({ ...pl, force: f, age: ageW }, o);
            const isAh = isAheadOfAge(f, cap, ageW, true, cv);
            gf += baseR * (isAh ? aheadMul : 1);
            if (gf >= 1 && Math.round(leg) < capLeg) {
              while (gf >= 1 && Math.round(leg) < capLeg) {
                const step = Math.min(gf, capLeg - leg);
                let cand = Math.min(100, Math.floor(toScale100(leg + step, cv) + 1e-9));
                while (cand > f && Math.round(legacyForce(cand, true, cv)) > capLeg) cand--;
                if (cand <= f) break;
                const dLeg = legacyForce(cand, true, cv) - leg;
                gf = Math.max(0, gf - dLeg);
                f = cand;
                leg = legacyForce(f, true, cv);
              }
            }
            if (f >= cap && weeksToCap === 0) weeksToCap = w;
          }
          if (targets.has(w)) {
            const idx = targets.get(w);
            pts[idx] = f >= cap ? cap : roundTo(Math.min(cap, Math.max(curEff, toScale100(Math.min(capLeg, leg + gf), cv))), 2);
          }
          if (w % 52 === 0) ageW++;
          if (f >= cap && weeksToCap > 0 && w >= Math.round(monthsList[monthsList.length - 1] * 4.33)) break;
        }
        return { weeksToCap: f >= cap ? weeksToCap : maxW, pts };
      };

      const sim = simEvolve([0, 3, 6, 12]);
      const weeksToCap = curForce >= cap ? 0 : sim.weeksToCap;
      const etaMonthsToCap = weeksToCap <= 0 ? 0 : roundTo(weeksToCap / 4.33, 1);

      const projectedCurve = [0, 3, 6, 12].map((m, idx) => ({
        label: idx === 0 ? 'Kini' : `+${m} Bln`,
        months: m,
        eff: sim.pts[idx] ?? curEff,
      }));

      return {
        weeklyRate,
        rateIfTrained,
        aheadOfAge: aheadNow,
        nextStepGf,
        weeksToNext,
        weeksToCap,
        etaMonthsToCap,
        projectedCurve,
      };
    }

    const gapToNext = Math.max(0.01, (curForce + 1) - curEff);
    const weeksToNext = (curForce >= cap || weeklyRate <= 0) ? 0 : Math.max(1, Math.ceil(gapToNext / weeklyRate));
    const remToCap = Math.max(0, cap - curEff);
    const weeksToCap = (remToCap <= 0 || weeklyRate <= 0) ? 0 : Math.max(1, Math.ceil(remToCap / weeklyRate));
    const etaMonthsToCap = remToCap <= 0 ? 0 : roundTo(weeksToCap / 4.33, 1);

    const projectedCurve = [0, 3, 6, 12].map((m, idx) => ({
      label: idx === 0 ? 'Kini' : `+${m} Bln`,
      months: m,
      eff: roundTo(Math.min(cap, curEff + weeklyRate * (m * 4.33)), 2),
    }));

    return {
      weeklyRate,
      rateIfTrained,
      aheadOfAge: aheadNow,
      nextStepGf,
      weeksToNext,
      weeksToCap,
      etaMonthsToCap,
      projectedCurve,
    };
  }

  function estimateDivisionFromLeague(leagueId, worldComps = null) {
    if (!leagueId) return 1;
    const lid = String(leagueId);
    if (worldComps && typeof worldComps === 'object' && worldComps[lid]) {
      const comp = worldComps[lid];
      if (comp && typeof comp === 'object') {
        const div = safeInt(comp.division !== undefined ? comp.division : comp.tier, 0);
        if (div >= 1 && div <= 4) return div;
      }
    }
    const low = lid.toLowerCase();
    for (const d of [1, 2, 3, 4]) {
      if (
        low.endsWith(`:${d}`) ||
        low.endsWith(`_${d}`) ||
        low.endsWith(`-${d}`) ||
        low.includes(`div${d}`) ||
        low.includes(`serie_${['a', 'b', 'c', 'd'][d - 1]}`)
      ) {
        return d;
      }
    }
    return 1;
  }

  function normalizeTicketMul(rawMul) {
    const def = { geral: 1.0, arquibancada: 1.0, cadeiras: 1.0, camarotes: 1.0 };
    if (typeof rawMul === 'number') {
      const v = clamp(safeNum(rawMul, 1.0), 0.5, 2.0);
      return { geral: v, arquibancada: v, cadeiras: v, camarotes: v };
    }
    if (rawMul && typeof rawMul === 'object' && !Array.isArray(rawMul)) {
      return {
        geral: clamp(safeNum(rawMul.geral, 1.0), 0.5, 2.0),
        arquibancada: clamp(safeNum(rawMul.arquibancada, 1.0), 0.5, 2.0),
        cadeiras: clamp(safeNum(rawMul.cadeiras, 1.0), 0.5, 2.0),
        camarotes: clamp(safeNum(rawMul.camarotes, 1.0), 0.5, 2.0),
      };
    }
    return def;
  }

  function formatMatchDay(rawVal, seasonStartDate = null, currentDate = null, matchYear = null) {
    if (rawVal === null || rawVal === undefined || rawVal === '') return '-';
    if (typeof rawVal === 'string') {
      const s = rawVal.trim();
      if (s.length >= 10 && s[4] === '-' && s[7] === '-') return s.slice(0, 10);
      if (/^\d+$/.test(s)) rawVal = Number(s);
      else return s;
    }
    if (typeof rawVal === 'number') {
      const dayInt = Math.trunc(rawVal);
      if (matchYear !== null && matchYear !== undefined && matchYear !== '') {
        const yr = Number(matchYear);
        if (Number.isFinite(yr) && yr >= 1990 && yr <= 2200) {
          const ms = Date.UTC(Math.trunc(yr), 0, 1);
          const dt = new Date(ms + dayInt * 86400000);
          return dt.toISOString().slice(0, 10);
        }
      }
      if (seasonStartDate) {
        const ms = parseIsoDateUtc(seasonStartDate);
        if (ms !== null) {
          const dt = new Date(ms + dayInt * 86400000);
          return dt.toISOString().slice(0, 10);
        }
      }
      if (currentDate && String(currentDate).length >= 4) {
        const yr = Number(String(currentDate).slice(0, 4));
        if (Number.isFinite(yr)) {
          const ms = Date.UTC(yr, 0, 1);
          const dt = new Date(ms + dayInt * 86400000);
          return dt.toISOString().slice(0, 10);
        }
      }
      return `Hari ke-${dayInt}`;
    }
    return String(rawVal);
  }

  function translatePhaseName(phaseStr) {
    if (!phaseStr) return '-';
    const p = String(phaseStr).trim().toLowerCase();
    const mapping = {
      regular: 'Musim Reguler',
      preseason: 'Pra-Musim',
      pre_season: 'Pra-Musim',
      offseason: 'Akhir Musim',
      off_season: 'Akhir Musim',
      knockout: 'Fase Gugur',
      playoffs: 'Play-off',
      finals: 'Final',
      group: 'Fase Grup',
      groups: 'Fase Grup',
    };
    return mapping[p] || String(phaseStr);
  }

  function translateCompName(compStr, compId = '') {
    const raw = String(compStr || compId || '').trim();
    if (!raw) return 'Kompetisi';
    const low = raw.toLowerCase();

    if (low.startsWith('league:')) {
      const parts = raw.split(':');
      const iso = parts[1] ? parts[1].toUpperCase() : '';
      const div = parts[2] || '1';
      return `Liga ${iso} Divisi ${div}`;
    }
    if (low.startsWith('cup:')) {
      const parts = raw.split(':');
      const iso = parts[1] ? parts[1].toUpperCase() : '';
      return `Piala Domestik ${iso}`;
    }
    if (low.startsWith('supercup:')) {
      const parts = raw.split(':');
      const iso = parts[1] ? parts[1].toUpperCase() : '';
      return `Piala Super ${iso}`;
    }
    if (low.startsWith('cont:')) {
      return raw.split(':').slice(1).join(' ').toUpperCase() || 'Piala Kontinental';
    }

    let out = raw;
    const ptIdMap = [
      ['Super League da Indonésia', 'Super League Indonesia'],
      ['Liga dos Campeões da AFC Elite', 'AFC Champions League Elite'],
      ['Liga dos Campeões da AFC 2', 'AFC Champions League Two'],
      ['Liga dos Campeões da UEFA', 'UEFA Champions League'],
      ['Liga Europa da UEFA', 'UEFA Europa League'],
      ['Liga Conferência', 'UEFA Conference League'],
      ['Liga das Nações', 'UEFA Nations League'],
      ['Eliminatórias da Eurocopa', 'Kualifikasi Euro'],
      ['Eliminatórias da Copa', 'Kualifikasi Piala Dunia'],
      ['Copa do Mundo', 'Piala Dunia'],
      ['Eurocopa', 'Piala Eropa (Euro)'],
      ['Campeonato', 'Liga'],
      ['Copa Nacional', 'Piala Nasional'],
      ['Copa (', 'Piala ('],
      ['Copa ', 'Piala '],
      ['Supercopa', 'Piala Super'],
      ['Taça', 'Piala'],
      ['Divisão', 'Divisi'],
      ['Série A', 'Serie A'],
      ['Série B', 'Serie B'],
      ['Série C', 'Serie C'],
      ['Série D', 'Serie D'],
      ['Amistoso', 'Laga Persahabatan'],
      [' da Indonésia', ' Indonesia'],
      ['Indonésia', 'Indonesia'],
    ];
    for (const [pt, idn] of ptIdMap) {
      if (out.includes(pt)) out = out.split(pt).join(idn);
    }
    return out;
  }

  function translateRoundName(rStr) {
    if (!rStr) return '';
    let s = String(rStr).trim();
    s = s.replace(/\(ida\)/gi, '(Leg 1)').replace(/\(volta\)/gi, '(Leg 2)');
    const low = s.toLowerCase();
    const exactMap = {
      'oitavas': '16 Besar (R16)',
      'oitavas de final': '16 Besar (R16)',
      'oitavas de final (leg 1)': '16 Besar (Leg 1)',
      'oitavas de final (leg 2)': '16 Besar (Leg 2)',
      'round of 16': '16 Besar (R16)',
      'r16': '16 Besar (R16)',
      'quartas': 'Perempat Final (QF)',
      'quartas de final': 'Perempat Final (QF)',
      'quartas de final (leg 1)': 'Perempat Final (Leg 1)',
      'quartas de final (leg 2)': 'Perempat Final (Leg 2)',
      'quarter-finals': 'Perempat Final (QF)',
      'quarterfinals': 'Perempat Final (QF)',
      'qf': 'Perempat Final (QF)',
      'semi': 'Semifinal (SF)',
      'semifinal': 'Semifinal (SF)',
      'semifinal (leg 1)': 'Semifinal (Leg 1)',
      'semifinal (leg 2)': 'Semifinal (Leg 2)',
      'semi-final': 'Semifinal (SF)',
      'semifinais': 'Semifinal (SF)',
      'sf': 'Semifinal (SF)',
      'final': 'Final',
      'finais': 'Final',
      'fase de grupos': 'Fase Grup',
      'group stage': 'Fase Grup',
      '3º lugar': 'Perebutan Juara 3',
      'terceiro lugar': 'Perebutan Juara 3',
    };
    if (exactMap[low]) return exactMap[low];
    const ordMatch = /^(\d+)[ªº]?\s*(?:rodada|round|jornada|ronde)(.*)$/i.exec(s);
    if (ordMatch) return `Pekan ${ordMatch[1]}${ordMatch[2] || ''}`.trim();
    if (low.startsWith('rodada ')) return 'Pekan ' + s.slice(7);
    if (low.startsWith('round ')) return 'Pekan ' + s.slice(6);
    if (low.startsWith('jornada ')) return 'Pekan ' + s.slice(8);
    if (low.startsWith('ronde ')) return 'Pekan ' + s.slice(6);
    return s;
  }

  /**
   * Parser referensi teruji untuk playerDynamic (user = object, AI = array[6..7]).
   */
  function parseDynamicRow(row) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      return [row.id || row.playerId || null, { ...row }];
    }
    if (Array.isArray(row) && row.length >= 6) {
      const extra = (row.length > 6 && row[6] && typeof row[6] === 'object' && !Array.isArray(row[6]))
        ? row[6]
        : {};
      const d = {
        ...extra,
        id: row[0],
        age: row[1],
        force: row[2],
        contractYears: row[3],
        salary: row[4],
        marketValue: row[5],
      };
      return [row[0], d];
    }
    return [null, null];
  }

  /**
   * Parser referensi teruji untuk extraRows (regen/transfer: object atau array[14..16]).
   */
  function parseExtraRow(row) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      const d = { ...row, _source: 'regen' };
      return [d.id || d.playerId || null, d];
    }
    if (Array.isArray(row) && row.length >= 14) {
      const extra = (row.length > 15 && row[15] && typeof row[15] === 'object' && !Array.isArray(row[15]))
        ? row[15]
        : {};
      const d = {
        id: row[0],
        name: row[1],
        position: row[2],
        age: row[3],
        nationality: row[4],
        foot: row[5],
        force: row[6],
        potential: row[7],
        skill1: row[8],
        skill2: row[9],
        star: row[10],
        salary: row[11],
        marketValue: row[12],
        contractYears: row[13],
        photo: row.length > 14 ? row[14] : '',
        _source: 'regen',
        ...extra,
      };
      return [d.id || null, d];
    }
    return [null, null];
  }

  /**
   * Adapter universal Static DB: mendukung baik objek JSON asli ligafoot_static_db.json
   * MAUPUN format array kompak static_db.min.json.gz:
   *   Player: ["Name", "Pos", "S1", "S2", "Nat", "Foot", age, force, starInt, hashInt]
   */
  function getStaticPlayer(staticPlayers, pid) {
    if (!staticPlayers || !pid) return {};
    const entry = staticPlayers[pid];
    if (!entry) return {};
    if (Array.isArray(entry)) {
      return {
        id: pid,
        name: entry[0] || pid,
        pos: entry[1] || '',
        s1: entry[2] || '',
        s2: entry[3] || '',
        nationality: entry[4] || '',
        foot: entry[5] || 'D',
        age: entry[6],
        force: entry[7],
        star: Boolean(entry[8]),
        hash: entry[9] || 0,
      };
    }
    return entry;
  }

  /**
   * Normalisasi record klub dari static_db (v1 & v2):
   * Mendukung format compact array `[name, shortName, country, level, rep]` maupun object penuh.
   */
  function getStaticClub(clubsMeta, cid) {
    if (!clubsMeta || !cid) return {};
    const rec = clubsMeta[cid];
    if (!rec) return {};
    if (Array.isArray(rec)) {
      return {
        id: cid,
        name: rec[0] || cid,
        short: rec[1] || '',
        shortName: rec[1] || '',
        country: rec[2] || '',
        level: safeInt(rec[3], 0),
        rep: safeInt(rec[4], 0),
      };
    }
    return rec;
  }

  LF.utils = {
    safeNum,
    safeInt,
    clamp,
    roundTo,
    fmtMoney,
    posCategory,
    posEn,
    skillEn,
    getDeclineAge,
    getSellWarnAge,
    rulerToBase,
    baseToEa,
    toScale100,
    fromScale100,
    fieldForce,
    legacyForce,
    saveForce,
    getOverCapLimit,
    getEffectiveGrowthCap,
    ageCapFraction,
    ageGatedCap,
    ageCapForceOf,
    isAheadOfAge,
    nextStepGrowthReq,
    releaseClauseMul,
    releaseClauseOf,
    reputationLevel,
    payrollRef,
    estimatePayrollRef,
    countryGroup,
    isTop5Country,
    sameCountry,
    hasAffinity,
    teamLevelOf,
    getForeignLimit,
    terminationFeeRate,
  renewalSalaryDelta,
  projectedMonthlySalary,
  longContractBaseSalary,
  preContractBonus,
  contractLengthAllowed,
  renewalWithBonus,
  renewalTierSalaries,
  homeTieWageMul,
  endingSaleFactor,
  calcNetFlipMetrics,
  bondWageMul,
  salaryCutFloorMul,
    injuryTier,
    injurySaleFactor,
    retirementChance,
    loanBuyDecisionChance,
    isWindowOpenOn,
    fixedSponsorParcel,
    parseStatementRow,
    daysBetweenDates,
    daysBetweenIso,
    estimateWeeklyGrowthRate,
    calcGrowthProjection,
    computeMarketValue,
    estimateDivisionFromLeague,
    normalizeTicketMul,
    formatMatchDay,
    translatePhaseName,
    translateCompName,
    translateRoundName,
    parseDynamicRow,
    parseExtraRow,
    getStaticPlayer,
    getStaticClub,
  };
})(typeof window !== 'undefined' ? window : globalThis);
