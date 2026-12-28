/**
 * LigaFoot Optimizer Web Engine — quant.js (v8.12.0 Wave 2)
 * Pure-JS Quantitative Solver & Monte Carlo Engine (100% offline, jalan di Web Worker & Node.js):
 *  - runLeagueMonteCarlo: simulasi sisa musim (N=3.000–10.000) -> xPts, P10/Median/P90, Juara%, Top4%, Degr%
 *  - runGroupTournamentMonteCarlo: simulasi turnamen grup (FIFA CWC / AFC Elite / Piala) + What-If +5%
 *  - runWonderkidFarmSim: simulasi ROI Smart Wonderkid Farming (% trofi vs kenaikan Market Value)
 *  - runTransferPortfolioOpt: Stage-1 filter + Stage-2 bundle search kombinasi Jual + Beli optimal
 *  - root.LFQuantRunner: client bridge Web Worker tanpa simulasi berat di thread UI
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const T = LF.tactics;

  function makeRng(seed) {
    let s = (seed >>> 0) || 20330629;
    return function () {
      s |= 0;
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // OTA 3.1.0 AI-fast path (#20221, #22423, #22417). This path is
  // separate from the event-based match model used for the user's match.
  function fastGoalMultiplier(cond) {
    const weather = cond && cond.weather;
    const weatherMul = weather === 'rain' ? 0.97 : (weather === 'snow' ? 0.955 : 1);
    return weatherMul * ((cond && cond.goalMul) || 1);
  }

  function fastMatchXg(homeStrength, awayStrength, homeEdge = 0, awayEdge = 0, cond = null) {
    const gap = U.clamp(gapDampMC((homeStrength - awayStrength) / 10) * 10 + homeEdge - awayEdge, -35, 35);
    const goalMul = fastGoalMultiplier(cond);
    return { homeXg: Math.exp(0.4583 + 0.0219 * gap) * goalMul,
      awayXg: Math.exp(0.2028 - 0.0286 * gap) * goalMul };
  }

  function sampleFastPoisson(lambda, cap, rnd) {
    const threshold = Math.exp(-lambda);
    let product = 1, count = 0, next;
    do {
      next = count + 1;
      const draw = product * rnd();
      if (draw <= threshold) break;
      product = draw;
      count = next;
    } while (count < cap);
    return next - 1;
  }

  // Wilson interval describes Monte Carlo sampling only, not model error or
  // simultaneous uncertainty after searching many candidates.
  function winInterval(wins, total) {
    if (!(total > 0)) return null;
    const z = 1.959963984540054, z2 = z * z, p = wins / total;
    const den = 1 + z2 / total;
    const center = (p + z2 / (2 * total)) / den;
    const radius = z * Math.sqrt((p * (1 - p) / total) + z2 / (4 * total * total)) / den;
    return { low: U.roundTo(Math.max(0, center - radius) * 100, 1),
      high: U.roundTo(Math.min(1, center + radius) * 100, 1), n: total };
  }

  // A fresh RNG stream per trial keeps candidates paired even when one
  // simulation consumes extra random draws after a card or goal.
  function trialRng(seed, index) {
    return makeRng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  }

  function pairedWinDifference(a, b) {
    if (!a || !b || a.length !== b.length || !a.length) return null;
    const n = a.length;
    let sum = 0, sumSquares = 0, discordant = 0;
    for (let i = 0; i < n; i++) {
      const d = a[i] - b[i];
      sum += d; sumSquares += d * d;
      if (d !== 0) discordant++;
    }
    const delta = sum / n;
    // Normal approximation is unstable when very few paired outcomes differ.
    const se = n > 1 ? Math.sqrt(Math.max(0, (sumSquares - n * delta * delta) / (n - 1)) / n) : 0;
    return { delta: U.roundTo(delta * 100, 1), n, discordant,
      low: discordant >= 30 && se > 0 ? U.roundTo(Math.max(-100, (delta - 1.959963984540054 * se) * 100), 1) : null,
      high: discordant >= 30 && se > 0 ? U.roundTo(Math.min(100, (delta + 1.959963984540054 * se) * 100), 1) : null };
  }

  const PRACTICAL_WIN_DELTA_PTS = 2.5;

  function classifyComparisonVerdict(comparison, practicalDeltaPts = PRACTICAL_WIN_DELTA_PTS) {
    if (!comparison || comparison.low == null || comparison.high == null) {
      return {
        code: 'unclear',
        label: 'Belum ada perbedaan yang jelas',
        reason: 'Sampel hasil berpasangan yang berbeda belum cukup untuk memisahkan kedua kandidat secara stabil.',
        practicalThresholdPts: practicalDeltaPts,
        delta: comparison ? comparison.delta : null,
        low: null,
        high: null,
      };
    }
    if (comparison.low <= 0 && comparison.high >= 0) {
      return {
        code: 'unclear',
        label: 'Belum ada perbedaan yang jelas',
        reason: `Rentang perkiraan 95% (${comparison.low} s.d. ${comparison.high} poin) masih melintasi 0; sampel simulasi belum memastikan keunggulan kandidat #1.`,
        practicalThresholdPts: practicalDeltaPts,
        delta: comparison.delta,
        low: comparison.low,
        high: comparison.high,
      };
    }
    if (Math.abs(comparison.delta) < practicalDeltaPts) {
      return {
        code: 'small',
        label: 'Perbedaannya kecil',
        reason: `Selisih positif (${comparison.delta} poin %) berada di bawah ambang praktis ${practicalDeltaPts} poin % dan tetap tunduk pada keterbatasan model.`,
        practicalThresholdPts: practicalDeltaPts,
        delta: comparison.delta,
        low: comparison.low,
        high: comparison.high,
      };
    }
    return {
      code: 'clear',
      label: 'Unggul terukur di simulasi',
      reason: `Selisih ${comparison.delta} poin % melampaui ambang praktis ${practicalDeltaPts} poin % pada sampel validasi (tetap perkiraan model, bukan jaminan menang).`,
      practicalThresholdPts: practicalDeltaPts,
      delta: comparison.delta,
      low: comparison.low,
      high: comparison.high,
    };
  }

  function pickFormationFinalists(screening, perFormation = 2) {
    const chosen = [], counts = new Map();
    for (const entry of screening) {
      const key = entry.cb.fk;
      const count = counts.get(key) || 0;
      if (count < perFormation) { chosen.push(entry); counts.set(key, count + 1); }
    }
    const saved = screening.find(x => x.cb.isWarRec);
    if (saved && !chosen.includes(saved)) chosen.push(saved);
    return chosen;
  }

  function scaleSectorPow(pow, factor) {
    if (!pow || factor === 1) return pow;
    const out = {
      ...pow,
      ATK: pow.ATK * factor,
      MID: pow.MID * factor,
      DEF: pow.DEF * factor,
      atkCenter: (pow.atkCenter !== undefined ? pow.atkCenter : pow.ATK) * factor,
      atkWings: (pow.atkWings !== undefined ? pow.atkWings : pow.ATK) * factor,
    };
    if (pow.engineSec) {
      out.engineSec = {
        ...pow.engineSec,
        ATK: pow.engineSec.ATK * factor,
        MID: pow.engineSec.MID * factor,
        DEF: pow.engineSec.DEF * factor,
        atkCenter: (pow.engineSec.atkCenter !== undefined ? pow.engineSec.atkCenter : pow.engineSec.ATK) * factor,
        atkWings: (pow.engineSec.atkWings !== undefined ? pow.engineSec.atkWings : pow.engineSec.ATK) * factor,
      };
    }
    return out;
  }

  // First comparator fields of OTA #40307. Exact ties can still require
  // competition-specific head-to-head or fair-play data.
  function compareLeagueRows(a, b, mode = 'standard') {
    if (['pt','it','tr'].includes(mode)) return b.points - a.points;
    if (mode === 'lc') return (b.points - a.points) || (b.gd - a.gd) || (b.won - a.won) || (b.gf - a.gf);
    if (['pl', 'efl', 'nl', 'fr', 'sc'].includes(mode)) return (b.points - a.points) || (b.gd - a.gd)
      || (mode === 'fr' ? 0 : b.gf - a.gf) || (mode === 'nl' ? b.won - a.won : 0);
    return (b.points - a.points) || (mode === 'uefa'
      ? ((b.gd - a.gd) || (b.gf - a.gf) || (b.won - a.won))
      : ((b.won - a.won) || (b.gd - a.gd) || (b.gf - a.gf)));
  }

  function sampleGoalDistribution(dist, rnd) {
    let x = rnd();
    for (let i = 0; i < dist.length; i++) {
      x -= dist[i];
      if (x <= 0) return i;
    }
    return Math.max(0, dist.length - 1);
  }

  function comparePlHead(a, b) { return (b.pts - a.pts) || (b.away - a.away); }

  // First criteria of OTA #59200; final equality falls back to input order.
  function compareLeagueHead(a, b, mode, groupSize = 2) {
    if (mode === 'pl') return comparePlHead(a, b);
    if (mode === 'lc') return (a.yc + 3*a.rc) - (b.yc + 3*b.rc);
    if (mode === 'br') return (groupSize === 2 ? ((b.pts - a.pts) || (b.gd - a.gd)) : 0)
      || (a.rc - b.rc) || (a.yc - b.yc);
    let d = (b.pts - a.pts) || (b.gd - a.gd);
    if (['pt','it','tr'].includes(mode)) return d || (mode === 'tr' ? b.gf - a.gf : 0)
      || (b.totalGD - a.totalGD) || (mode === 'pt' ? b.won - a.won : 0) || (b.totalGF - a.totalGF);
    if (mode === 'fr') return d || (b.totalGF - a.totalGF) || (b.won - a.won)
      || (b.totalAway - a.totalAway) || ((a.yc + 3*a.rc) - (b.yc + 3*b.rc));
    d = d || (b.gf - a.gf);
    if (mode === 'efl') return d || (b.won - a.won) || (b.totalAway - a.totalAway) || (a.rc - b.rc);
    return d;
  }

  function runLeagueMonteCarlo(leagueInput, opts = {}) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const inp = (leagueInput && typeof leagueInput === 'object') ? leagueInput : {};
    const teams = Array.isArray(inp.teams) ? inp.teams : [];
    const unplayedRaw = Array.isArray(inp.unplayed) ? inp.unplayed : [];
    const M = teams.length;
    if (M < 2) {
      return { compId: inp.compId || '', compName: inp.compName || '', iterations: 0, unplayedCount: 0, farmMatchesCount: 0, elapsedMs: 0, table: [], userSummary: null };
    }

    const iterations = U.clamp(U.safeInt(opts.iterations, 5000), 100, 25000);
    const userPowerShift = U.safeNum(opts.userPowerShift, 0);
    const farmRule = String(opts.farmRule || 'NONE').toUpperCase();
    const weakXiCutoff = U.safeNum(opts.weakXiCutoff, 45);
    const userFarmPowH = opts.userFarmPowH || null;
    const userFarmPowA = opts.userFarmPowA || null;
    const advanceTop = U.clamp(U.safeInt(opts.advanceTop, 4), 1, M);
    const relegCount = U.clamp(U.safeInt(opts.relegCount, M >= 10 ? 3 : 0), 0, Math.max(0, M - 1));
    const userIdx = teams.findIndex(t => Boolean(t && t.isUser));

    let farmMatchesCount = 0;
    let fastMatchesCount = 0;
    const matchProbs = [];
    for (let k = 0; k < unplayedRaw.length; k++) {
      const m = unplayedRaw[k];
      if (!m) continue;
      const hi = m.h;
      const ai = m.a;
      if (hi < 0 || hi >= M || ai < 0 || ai >= M) continue;
      const neutral = Boolean(m.neutral);
      const isUserH = hi === userIdx;
      const isUserA = ai === userIdx;
      let hPow = neutral && teams[hi].powA ? teams[hi].powA : teams[hi].powH;
      let aPow = teams[ai].powA || teams[ai].powH;

      if ((isUserH || isUserA) && farmRule !== 'NONE' && userFarmPowH && userFarmPowA) {
        const oppXi = isUserH ? U.safeNum(teams[ai].xi, 45) : U.safeNum(teams[hi].xi, 45);
        const useFarm = (farmRule === 'ALL')
          || (farmRule === 'HOME' && isUserH && !neutral)
          || (farmRule === 'HOME_OR_WEAK' && ((isUserH && !neutral) || oppXi < weakXiCutoff));
        if (useFarm) {
          farmMatchesCount++;
          if (isUserH) hPow = userFarmPowH;
          else aPow = userFarmPowA;
        }
      } else if (userPowerShift !== 0) {
        if (isUserH) hPow = scaleSectorPow(hPow, 1 + userPowerShift);
        if (isUserA) aPow = scaleSectorPow(aPow, 1 + userPowerShift);
      }

      const hs = teams[hi].fastStrength, as = teams[ai].fastStrength;
      if (!isUserH && !isUserA && hs != null && as != null && Number.isFinite(Number(hs)) && Number.isFinite(Number(as))) {
        const altHit = neutral ? 0 : U.safeNum(m.cond && m.cond.altHit, 0);
        const awayStrength = Number(as) * (1 - 0.12 * altHit);
        const xg = fastMatchXg(Number(hs), awayStrength, U.safeNum(teams[hi].fastEdge, 0),
          U.safeNum(teams[ai].fastEdge, 0), m.cond || null);
        matchProbs.push({ hi, ai, fast: true, xGF: xg.homeXg, xGA: xg.awayXg });
        fastMatchesCount++;
        continue;
      }
      const sim = T.simulateMatchExpectation(hPow, aPow, { isHome: !neutral, neutral, includeGoalDistribution: true });
      const pW = U.clamp(U.safeNum(sim.winPct, 33.3) / 100, 0, 1);
      const pD = U.clamp(U.safeNum(sim.drawPct, 33.3) / 100, 0, Math.max(0, 1 - pW));
      matchProbs.push({ hi, ai, pW, pD, goalDistGF: sim.goalDistGF, goalDistGA: sim.goalDistGA, xGF: U.safeNum(sim.xGF, 1.2), xGA: U.safeNum(sim.xGA, 1.0) });
    }

    const ptsSum = new Float64Array(M);
    const gdSum = new Float64Array(M);
    const posSum = new Float64Array(M);
    const titleCnt = new Int32Array(M);
    const top2Cnt = new Int32Array(M);
    const advCnt = new Int32Array(M);
    const relegCnt = new Int32Array(M);
    const posHist = new Int32Array(M);
    const userPtsArr = userIdx >= 0 ? new Int16Array(iterations) : null;

    const pts = new Int16Array(M);
    const gd = new Int32Array(M);
    const goalsFor = new Int32Array(M);
    const wins = new Int16Array(M);
    const basePts = teams.map(t => U.safeInt(t.pts, 0));
    const baseGd = teams.map(t => U.safeInt(t.gf, 0) - U.safeInt(t.ga, 0));
    const baseW = teams.map(t => U.safeInt(t.w, 0));
    const baseGF = teams.map(t => U.safeInt(t.gf, 0));
    const tieBreakMode = ['uefa', 'lc', 'pl', 'efl', 'nl', 'fr', 'sc', 'pt', 'it', 'tr', 'br'].includes(inp.tieBreakMode) ? inp.tieBreakMode : 'standard';
    const order = Array.from({ length: M }, (_, i) => i);
    const rnd = makeRng(opts.seed || 20330629);
    const relegCut = M - relegCount;

    for (let it = 0; it < iterations; it++) {
      const matchResults = ['pl','efl','nl','fr','sc','pt','it','tr','lc','br'].includes(tieBreakMode) ? (Array.isArray(inp.playedResults) ? inp.playedResults.slice() : []) : null;
      for (let i = 0; i < M; i++) {
        // Stable sorting must start from the original table order on every
        // simulation, not inherit the ranking from the previous season draw.
        order[i] = i;
        pts[i] = basePts[i];
        gd[i] = baseGd[i];
        goalsFor[i] = baseGF[i];
        wins[i] = baseW[i];
      }
      for (let k = 0; k < matchProbs.length; k++) {
        const mp = matchProbs[k];
        if (mp.fast) {
          const homeGoals = sampleFastPoisson(mp.xGF, 16, rnd);
          const awayGoals = sampleFastPoisson(mp.xGA, 16, rnd);
          if (matchResults) matchResults.push({ h: mp.hi, a: mp.ai, hg: homeGoals, ag: awayGoals });
          gd[mp.hi] += homeGoals - awayGoals;
          gd[mp.ai] += awayGoals - homeGoals;
          goalsFor[mp.hi] += homeGoals;
          goalsFor[mp.ai] += awayGoals;
          if (homeGoals > awayGoals) { pts[mp.hi] += 3; wins[mp.hi]++; }
          else if (homeGoals < awayGoals) { pts[mp.ai] += 3; wins[mp.ai]++; }
          else { pts[mp.hi]++; pts[mp.ai]++; }
          continue;
        }
        if (Array.isArray(mp.goalDistGF) && Array.isArray(mp.goalDistGA)) {
          const homeGoals = sampleGoalDistribution(mp.goalDistGF, rnd);
          const awayGoals = sampleGoalDistribution(mp.goalDistGA, rnd);
          if (matchResults) matchResults.push({ h: mp.hi, a: mp.ai, hg: homeGoals, ag: awayGoals });
          goalsFor[mp.hi] += homeGoals; goalsFor[mp.ai] += awayGoals;
          gd[mp.hi] += homeGoals - awayGoals; gd[mp.ai] += awayGoals - homeGoals;
          if (homeGoals > awayGoals) { pts[mp.hi] += 3; wins[mp.hi]++; }
          else if (homeGoals < awayGoals) { pts[mp.ai] += 3; wins[mp.ai]++; }
          else { pts[mp.hi]++; pts[mp.ai]++; }
        }
      }
      order.sort((a, b) => compareLeagueRows(
        { points: pts[a], won: wins[a], gd: gd[a], gf: goalsFor[a] },
        { points: pts[b], won: wins[b], gd: gd[b], gf: goalsFor[b] }, tieBreakMode));
      // OTA engSort makes a mini-table for each group tied on its primary criteria.
      if (matchResults) for (let start = 0; start < M;) {
        let end = start + 1;
        const row = i => ({ points: pts[i], won: wins[i], gd: gd[i], gf: goalsFor[i] });
        while (end < M && compareLeagueRows(row(order[start]),row(order[end]),tieBreakMode) === 0) end++;
        if (end - start > 1) {
          const group = order.slice(start, end), members = new Set(group), head = new Map(group.map(i => [i, {
            pts: 0, gd: 0, gf: 0, away: 0, totalAway: 0, totalGF: goalsFor[i], totalGD: gd[i], won: wins[i], yc: 0, rc: 0,
          }]));
          for (const m of matchResults) {
            const h = head.get(m.h), a = head.get(m.a);
            if (h) { h.yc += U.safeInt(m.ycH,0); h.rc += U.safeInt(m.rcH,0); }
            if (a) { a.totalAway += m.ag; a.yc += U.safeInt(m.ycA,0); a.rc += U.safeInt(m.rcA,0); }
            if (!members.has(m.h) || !members.has(m.a)) continue;
            if (m.hg > m.ag) h.pts += 3; else if (m.hg < m.ag) a.pts += 3; else { h.pts++; a.pts++; }
            h.gd += m.hg - m.ag; a.gd += m.ag - m.hg;
            h.gf += m.hg; a.gf += m.ag; a.away += m.ag;
          }
          group.sort((a,b) => compareLeagueHead(head.get(a),head.get(b),tieBreakMode,group.length) || (a-b));
          for (let j = 0; j < group.length; j++) order[start+j] = group[j];
        }
        start = end;
      }
      for (let pos = 0; pos < M; pos++) {
        const ti = order[pos];
        ptsSum[ti] += pts[ti];
        gdSum[ti] += gd[ti];
        posSum[ti] += (pos + 1);
        if (pos === 0) titleCnt[ti]++;
        if (pos < 2) top2Cnt[ti]++;
        if (pos < advanceTop) advCnt[ti]++;
        if (relegCount > 0 && pos >= relegCut) relegCnt[ti]++;
        if (ti === userIdx) {
          posHist[pos]++;
          userPtsArr[it] = pts[ti];
        }
      }
    }

    const table = teams.map((t, i) => ({
      id: t.id,
      name: t.name,
      isUser: Boolean(t.isUser),
      xi: U.roundTo(U.safeNum(t.xi, 0), 2),
      played: U.safeInt(t.played, 0),
      curPts: basePts[i],
      expPts: U.roundTo(ptsSum[i] / iterations, 1),
      expGD: U.roundTo(gdSum[i] / iterations, 1),
      expPos: U.roundTo(posSum[i] / iterations, 2),
      titlePct: U.roundTo((titleCnt[i] * 100) / iterations, 1),
      top2Pct: U.roundTo((top2Cnt[i] * 100) / iterations, 1),
      advancePct: U.roundTo((advCnt[i] * 100) / iterations, 1),
      top4Pct: U.roundTo((advCnt[i] * 100) / iterations, 1),
      relegPct: U.roundTo((relegCnt[i] * 100) / iterations, 1),
    })).sort((a, b) => (a.expPos - b.expPos) || (b.expPts - a.expPts) || (b.expGD - a.expGD));

    let userSummary = null;
    if (userIdx >= 0 && userPtsArr) {
      userPtsArr.sort();
      const rowU = table.find(r => r.isUser);
      userSummary = {
        ...rowU,
        p10: userPtsArr[Math.floor(iterations * 0.10)],
        p50: userPtsArr[Math.floor(iterations * 0.50)],
        p90: userPtsArr[Math.floor(iterations * 0.90)],
        posHist: Array.from(posHist).slice(0, Math.min(8, M)).map(c => U.roundTo((c * 100) / iterations, 1)),
      };
    }

    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      compId: inp.compId || '',
      compName: inp.compName || '',
      iterations,
      unplayedCount: matchProbs.length,
      missingResultsCount: Math.max(0, U.safeInt(inp.missingResultsCount, 0)),
      missingCardsCount: Math.max(0, U.safeInt(inp.missingCardsCount, 0)),
      farmMatchesCount,
      fastMatchesCount,
      tieBreakMode,
      tieBreakPartial: true,
      elapsedMs: Math.round(t1 - t0),
      table,
      userSummary,
    };
  }

  function runGroupTournamentMonteCarlo(tourneyInput, opts = {}) {
    const ti = (tourneyInput && typeof tourneyInput === 'object') ? tourneyInput : {};
    const iters = U.clamp(U.safeInt(opts.iterations, 5000), 200, 15000);
    const adv = U.safeInt(ti.advance, 2);
    const baseline = runLeagueMonteCarlo(ti, {
      iterations: iters,
      advanceTop: adv,
      relegCount: 0,
      userPowerShift: 0,
    });
    const boost5 = runLeagueMonteCarlo(ti, {
      iterations: Math.min(3000, iters),
      advanceTop: adv,
      relegCount: 0,
      userPowerShift: 0.05,
    });
    return {
      id: ti.id || '',
      name: ti.name || '',
      kind: ti.kind || '',
      groupLabel: ti.groupLabel || '',
      advance: adv,
      baseline,
      boost5,
    };
  }

  function runWonderkidFarmSim(leagueInput, userRoster = [], bTeamRoster = [], meta = {}, opts = {}) {
    const prevRs = C._activeRealScale, prevFc = C._activeFieldCurve;
    try {
    if (meta.realScale !== undefined) C._activeRealScale = Boolean(meta.realScale);
    if (meta.fieldCurve !== undefined) C._activeFieldCurve = U.safeInt(meta.fieldCurve, 1);
    const numGems = U.clamp(U.safeInt(opts.numGems, 4), 1, 5);
    const weakXiCutoff = U.safeNum(opts.weakXiCutoff, 45);
    const iterations = U.clamp(U.safeInt(opts.iterations, 3000), 200, 10000);
    const fk = (meta && (meta.activeFormationRaw || meta.activeFormation)) || '4-3-3';
    const fCap = U.safeInt(meta && meta.foreignCap, 7);
    const country = (meta && meta.country) || '';
    const fullXi = T.solveBestXi(userRoster, fk, meta.xiForeignRule || fCap, country, null, false, U.safeInt(meta.repLevel, 3));

    const eligibleFilter = p => p && !p.isTrap && !p.injured && !p.suspended && !p.natDuty && U.safeInt(p.age, 25) <= 22 && (U.safeInt(p.potCap, 0) - U.safeInt(p.force, 0)) >= 10;
    const scoreGem = (a, b) => ((b.isSuperGem ? 1 : 0) - (a.isSuperGem ? 1 : 0))
      || (U.safeInt(b.potCap, 0) - U.safeInt(a.potCap, 0))
      || (U.safeInt(b.force, 0) - U.safeInt(a.force, 0));

    const bGems = (Array.isArray(bTeamRoster) ? bTeamRoster : []).filter(eligibleFilter).sort(scoreGem);
    const starterIds = new Set((fullXi.xi || []).map(s => s.player && s.player.id).filter(Boolean));
    const seniorBenchGems = (Array.isArray(userRoster) ? userRoster : [])
      .filter(p => !starterIds.has(p.id) && eligibleFilter(p))
      .sort(scoreGem);

    const pickedPool = [...bGems, ...seniorBenchGems];
    const seenGemIds = new Set();
    const selectedGems = [];
    const farmSlots = (fullXi.xi || []).map(s => ({ ...s }));
    const replacedSlotIdx = new Set();
    const foreign = p => meta.xiForeignRule ? T.isForeignForRule(p, meta.xiForeignRule)
      : Boolean(country && p?.nationality && p.nationality !== country);
    const foreignLimit = U.safeInt(fullXi.starterForeignCap, fCap);

    for (let i = 0; i < pickedPool.length && selectedGems.length < numGems; i++) {
      const gem = pickedPool[i];
      if (!gem || seenGemIds.has(gem.id) || starterIds.has(gem.id)) continue;
      let bestIdx = -1;
      let bestScore = Infinity;
      for (let si = 0; si < farmSlots.length; si++) {
        if (replacedSlotIdx.has(si)) continue;
        const slot = farmSlots[si];
        const foreignAfter = farmSlots.reduce((count, item) => count + (foreign(item.player) ? 1 : 0), 0)
          - (foreign(slot.player) ? 1 : 0) + (foreign(gem) ? 1 : 0);
        if (foreignAfter > foreignLimit) continue;
        const compat = T.slotCompatFactor(gem.pos, slot.slot);
        if (compat >= 0.85 && slot.player && slot.player.force < bestScore) {
          bestScore = slot.player.force;
          bestIdx = si;
        }
      }
      if (bestIdx >= 0) {
        seenGemIds.add(gem.id);
        replacedSlotIdx.add(bestIdx);
        const slot = farmSlots[bestIdx];
        const ev = T.evalPlayerForSlot(gem, slot.slot, true, U.safeInt(meta.repLevel, 3), slot.ruleId, true);
        farmSlots[bestIdx] = { ...slot, player: gem, score: ev.score, engineScore: ev.engineScore,
          pickScore: ev.pickScore, compat: ev.compat, wrongFoot: ev.wrongFoot, fitStatus: ev.fitStatus };
        selectedGems.push(gem);
      }
    }

    const farmXiObj = {
      ...fullXi,
      xi: farmSlots,
      avgScore: farmSlots.length ? U.roundTo(farmSlots.reduce((s, x) => s + U.safeNum(x.score, 0), 0) / farmSlots.length, 2) : fullXi.avgScore,
    };
    const farmPowH = T.computeEngineSectorPower(farmXiObj, farmXiObj.formation, { isHome: true, crowdOver70: true, captainId: opts.captainId });
    const farmPowA = T.computeEngineSectorPower(farmXiObj, farmXiObj.formation, { isHome: false, crowdOver70: true, captainId: opts.captainId });

    const clubCtx = {
      level: U.safeInt(meta && meta.userTeamLevel, 8),
      country,
      europeTop5: U.isTop5Country(country),
    };
    let totalMvNow = 0;
    let totalMvNext = 0;
    const trained = new Set(Array.isArray(opts.trainingIds) ? opts.trainingIds : []);
    const gemsSummary = selectedGems.map(g => {
      const mvNow = g.marketValue > 0 ? g.marketValue : U.computeMarketValue({ ...g, isYouth: false }, clubCtx);
      // One-year scenario: a player is assumed to play each week. This is a
      // growth model, not a simulation of each rotation policy's minutes.
      const projection = U.calcGrowthProjection(g, { clubLevel: clubCtx.level, country, ctLevel: U.safeInt(meta.ctLevel, 1),
        played: true, inTrain: trained.has(g.id), gkBoost: U.safeNum(opts.gkBoost, 0),
        realScale: meta.realScale, fieldCurve: meta.fieldCurve });
      const projectedForce = Math.max(g.force, Math.min(U.safeInt(g.potCap, g.force), Math.floor(U.safeNum(projection.projectedCurve?.[3]?.eff, g.force))));
      const gainF = projectedForce - g.force;
      const mvNext = U.computeMarketValue({ ...g, force: g.force + gainF, age: g.age + 1, isYouth: false }, clubCtx);
      const modelNow = U.computeMarketValue({ ...g, isYouth: false }, clubCtx);
      const finalNext = (g.marketValue > 0 && modelNow > 0)
        ? Math.round(mvNow * (mvNext / modelNow))
        : mvNext;
      totalMvNow += mvNow;
      totalMvNext += finalNext;
      return {
        id: g.id,
        name: g.name,
        pos: g.pos,
        age: g.age,
        force: g.force,
        potCap: g.potCap,
        gainF,
        isSuperGem: Boolean(g.isSuperGem),
        stackGrade: g.stackGrade || 'STD',
        source: bGems.some(b => b.id === g.id) ? 'bteam' : 'roster',
        mvNow,
        mvNext: finalNext,
        mvGain: finalNext - mvNow,
      };
    });

    const defs = [
      { key: 'NONE', label: 'A. Best XI Penuh (0 Rotasi)' },
      { key: 'HOME', label: 'B. Farm Kandang Saja (Sweet-Spot)' },
      { key: 'HOME_OR_WEAK', label: `C. Smart Farm (Kandang / Rival XI <${weakXiCutoff})` },
      { key: 'ALL', label: 'D. Farm Semua Laga Liga' },
    ];
    const policies = defs.map(d => {
      const sim = runLeagueMonteCarlo(leagueInput, {
        iterations,
        farmRule: d.key,
        weakXiCutoff,
        userFarmPowH: farmPowH,
        userFarmPowA: farmPowA,
      });
      const u = sim.userSummary || {};
      return {
        key: d.key,
        label: d.label,
        farmMatches: sim.farmMatchesCount,
        unplayed: sim.unplayedCount,
        expPts: u.expPts || 0,
        titlePct: u.titlePct || 0,
        top4Pct: u.top4Pct || 0,
        relegPct: u.relegPct || 0,
      };
    });

    return {
      fullXiAvg: fullXi.avgScore,
      farmXiAvg: farmXiObj.avgScore,
      gems: gemsSummary,
      totalMvNow,
      totalMvNext,
      totalMvGain: totalMvNext - totalMvNow,
      policies,
    };
    } finally {
      C._activeRealScale = prevRs; C._activeFieldCurve = prevFc;
    }
  }

  function runTransferPortfolioOpt(input, opts = {}) {
    const prevRs = C._activeRealScale, prevFc = C._activeFieldCurve;
    try {
    const inp = (input && typeof input === 'object') ? input : {};
    if (inp.meta && inp.meta.realScale !== undefined) C._activeRealScale = Boolean(inp.meta.realScale);
    if (inp.meta && inp.meta.fieldCurve !== undefined) C._activeFieldCurve = U.safeInt(inp.meta.fieldCurve, 1);
    const roster = Array.isArray(inp.roster) ? inp.roster : [];
    const scoutPool = Array.isArray(inp.scoutPool) ? inp.scoutPool : [];
    const meta = (inp.meta && typeof inp.meta === 'object') ? inp.meta : {};
    const holeSet = new Set(Array.isArray(inp.holePositions) ? inp.holePositions : []);
    const mode = String(opts.mode || 'WIN').toUpperCase() === 'FLIP' ? 'FLIP' : 'WIN';
    const maxSells = U.clamp(U.safeInt(opts.maxSells, 2), 0, 2);
    const includeInstallments = Boolean(opts.includeInstallments);

    const fk = meta.activeFormationRaw || meta.activeFormation || '4-3-3';
    const fCap = U.safeInt(meta.foreignCap, 7);
    const fMax = U.safeInt(meta.foreignMax, 9);
    const hc = String(meta.country || '').toUpperCase();
    const budget = U.safeNum(meta.budget, 0);
    const debtRoom = U.safeNum(meta.transferDebtRoom, 0);
    const banned = Boolean(meta.transferBanned);

    if (!roster.length || !scoutPool.length) return [];

    const baseXi = T.solveBestXi(roster, fk, meta.xiForeignRule || fCap, hc, null, false, U.safeInt(meta.repLevel, 3));
    if (!baseXi.valid) return [];
    const starterIds = new Set((baseXi.xi || []).map(s => s.player && s.player.id).filter(Boolean));
    const curForeign = roster.filter(p => Boolean(hc && p.nationality && !U.sameCountry(p.nationality, hc))).length;
    const gkCount = roster.filter(p => p.pos === 'G').length;

    // Stage 1: Kandidat Jual (tidak terkunci & tidak cedera — selalu sertakan kandidat asing jika kuota penuh)
    const rawSells = roster
      .filter(p => p && !p.freeSigned && !p.loanedFrom && !p.lastInPositionLock && !p.injured && !(p.pos === 'G' && gkCount <= 1))
      .map(p => {
        const inXi = starterIds.has(p.id);
        const gap = Math.max(0, U.safeInt(p.potCap, p.force) - U.safeInt(p.force, 0));
        const isF = Boolean(hc && p.nationality && !U.sameCountry(p.nationality, hc));
        const saleVal = Math.max(0, U.safeNum(p.estRealSale, U.safeNum(p.marketValue, 0)));
        let sellScore = (inXi ? -15 : 25) + (p.isDeclining ? 20 : 0) + (p.isTrap ? 18 : 0) + (isF && curForeign >= fCap ? 22 : 0) + (gap <= 2 ? 8 : 0) + (saleVal / 5e6);
        return { p, saleVal, isF, isForeign: isF, sellScore };
      })
      .sort((a, b) => b.sellScore - a.sellScore);
    const sellPool = [];
    const seenSellIds = new Set();
    for (const s of rawSells.slice(0, 7).concat(rawSells.filter(x => x.isF).slice(0, 4))) {
      if (!seenSellIds.has(s.p.id)) { seenSellIds.add(s.p.id); sellPool.push(s); }
    }

    // Stage 1: Kandidat Beli dari 32k scoutPool -> top 24 terbaik sesuai mode
    const rawBuys = [];
    for (let i = 0; i < scoutPool.length; i++) {
      const r = scoutPool[i];
      if (!r || !r[19]) continue;
      const fl = String(r[18] || '');
      if (fl.includes('REFUSE') || fl.includes('LAST_POS') || fl.includes('KEY_LOCK') || fl.includes('TRAP') || fl.includes('INJ')) continue;
      const isBosman = fl.split(',').includes('BOSMAN');
      const isFree = fl.split(',').includes('FREE');
      // A pre-contract arrives later and its signing terms are not present in
      // this compact scout row. Exclude it from immediate-XI bundles.
      if (isBosman && !isFree) continue;
      const effBuy = isFree ? 0 : Math.max(0, U.safeNum(r[14], 0));
      const canInst = includeInstallments && !banned && !isBosman && !isFree && effBuy > 0 && U.safeInt(r[15], 999) > 180;
      const plan = canInst && LF.economy && typeof LF.economy.computeInstallmentPlan === 'function'
        ? LF.economy.computeInstallmentPlan(effBuy, 24) : null;
      const dpCost = plan ? plan.dp : effBuy;
      const debtAdd = plan ? plan.totalFinanced : 0;
      if (debtAdd > debtRoom) continue;

      const age = U.safeInt(r[2], 24);
      const force = U.safeInt(r[5], 20);
      const potCap = U.safeInt(r[7], force);
      const estResale = Math.max(0, U.safeNum(r[21], 0));
      const acquisitionCost = plan ? plan.totalPay : effBuy;
      const estProfit = estResale - acquisitionCost;
      const isF = Boolean(hc && r[4] && !U.sameCountry(r[4], hc));
      const sal3y = Math.round(U.safeNum(r[12], 0) * 0.95);

      if (mode === 'WIN') {
        if (force < Math.max(30, baseXi.avgScore - 6) && !holeSet.has(r[1])) continue;
      } else {
        if (age > 22 || r[11] === 1 || estProfit < 1500000) continue;
      }

      const roiPct = acquisitionCost > 0 ? Math.round((estProfit * 100) / acquisitionCost) : (estProfit > 0 ? 999 : 0);
      const preScore = mode === 'WIN'
        ? (force * 2.2 + (potCap - force) * 0.35 + (holeSet.has(r[1]) ? 12 : 0) + (isF ? -5 : 4) - (dpCost / 8e6))
        : ((estProfit / 1e6) * 2.4 + Math.min(300, roiPct) * 0.05 + (fl.includes('SGEM') ? 8 : 0) + (potCap - force) * 0.5 - (dpCost / 1e7));

      rawBuys.push({
        id: r[19], name: r[0], pos: r[1], age, foot: r[3], nat: r[4], force, potCap,
        s1: r[8], s2: r[9], stackPct: r[10] || 0, nonStack: Boolean(r[11]),
        salary: sal3y, marketValue: r[13] || 0, estBuy: r[14] || 0, isBosman: false, isFree,
        effBuy, acquisitionCost, dpCost, debtAdd, estResale, estProfit, roiPct, isForeign: isF, club: r[16] || '', flags: fl, preScore,
        simPlayer: {
          id: r[19], name: r[0], pos: r[1], age, foot: r[3], nationality: r[4], force,
          s1: r[8], s2: r[9], stackPct: r[10] || 0, nonStack: Boolean(r[11]),
          energy: 100, integration: isF ? 60 : 80, rhythm: 1.0, star: r[20] === 1, top: r[20] === 2, injured: false, suspended: false,
        },
      });
    }
    rawBuys.sort((a, b) => b.preScore - a.preScore);
    const buyPool = [];
    const seenBuyCand = new Set();
    for (const b of rawBuys.slice(0, 14).concat(rawBuys.filter(x => !x.isForeign).slice(0, 10))) {
      if (!seenBuyCand.has(b.id)) { seenBuyCand.add(b.id); buyPool.push(b); }
    }
    if (!buyPool.length) return [];

    // Sell combinations (0, 1, or up to 2 sells capped to 25 combinations)
    const sellCombos = [[]];
    if (maxSells >= 1) {
      for (let i = 0; i < Math.min(8, sellPool.length); i++) sellCombos.push([sellPool[i]]);
    }
    if (maxSells >= 2) {
      let addedPairs = 0;
      for (let i = 0; i < Math.min(6, sellPool.length) && addedPairs < 16; i++) {
        for (let j = i + 1; j < Math.min(6, sellPool.length) && addedPairs < 16; j++) {
          if (sellPool[i].p.pos === 'G' && sellPool[j].p.pos === 'G' && gkCount <= 2) continue;
          sellCombos.push([sellPool[i], sellPool[j]]);
          addedPairs++;
        }
      }
    }

    // Buy combinations (singles from buyPool + pairs from top 10)
    const buyCombos = [];
    for (let i = 0; i < Math.min(24, buyPool.length); i++) buyCombos.push([buyPool[i]]);
    for (let i = 0; i < Math.min(10, buyPool.length); i++) {
      for (let j = i + 1; j < Math.min(10, buyPool.length); j++) {
        if (buyPool[i].pos === buyPool[j].pos && buyCombos.length > 55) continue;
        buyCombos.push([buyPool[i], buyPool[j]]);
      }
    }

    const rosterClean = roster.filter(Boolean);
    const foreignLimit = curForeign > fCap ? Math.min(curForeign, fMax) : fCap;
    const rankedBundles = [];

    for (let bi = 0; bi < buyCombos.length; bi++) {
      const buys = buyCombos[bi];
      const cashOut = buys.reduce((s, b) => s + b.dpCost, 0);
      const totalDebtAdd = buys.reduce((s, b) => s + b.debtAdd, 0);
      const buyF = buys.reduce((s, b) => s + (b.isForeign ? 1 : 0), 0);
      const buySal = buys.reduce((s, b) => s + b.salary, 0);
      const estFlipProfit = buys.reduce((s, b) => s + b.estProfit, 0);
      const totalEffBuy = buys.reduce((s, b) => s + b.acquisitionCost, 0);
      if (totalDebtAdd > debtRoom) continue;

      for (let si = 0; si < sellCombos.length; si++) {
        const sells = sellCombos[si];
        const cashIn = sells.reduce((s, x) => s + x.saleVal, 0);
        const projBudget = budget + cashIn - cashOut;
        if (projBudget < 0) continue;

        const sellF = sells.reduce((s, x) => s + (x.isForeign ? 1 : 0), 0);
        const projForeign = curForeign - sellF + buyF;
        if (projForeign > foreignLimit) continue;

        const projSquad = rosterClean.length - sells.length + buys.length;
        if (projSquad < 16) continue;

        const sellIds = new Set(sells.map(x => x.p.id));
        const trialRoster = rosterClean.filter(p => !sellIds.has(p.id)).concat(buys.map(b => b.simPlayer));
        const newXi = T.solveBestXi(trialRoster, fk, meta.xiForeignRule || fCap, hc, null, false, U.safeInt(meta.repLevel, 3));
        if (!newXi.valid) continue;
        const deltaXi = U.roundTo(newXi.avgScore - baseXi.avgScore, 2);

        if (mode === 'WIN' && deltaXi <= 0.05 && !buys.some(b => holeSet.has(b.pos))) continue;
        if (mode === 'FLIP' && estFlipProfit <= 0) continue;

        const netCash = cashOut - cashIn;
        const sellSal = sells.reduce((s, x) => s + U.safeNum(x.p.salary, 0), 0);
        const salDelta = buySal - sellSal;
        const score = mode === 'WIN'
          ? (deltaXi * 100 + Math.min(25, estFlipProfit / 1e6) - Math.max(0, netCash) / 2e7 - sells.length * 1.5)
          : ((estFlipProfit / 1e6) + (deltaXi >= -0.35 ? 3 : -12) - Math.max(0, netCash) / 1.5e7 - sells.length * 0.5);

        rankedBundles.push({
          score,
          mode,
          sellPlayers: sells.map(s => ({
            id: s.p.id, name: s.p.name, pos: s.p.pos, age: s.p.age, force: s.p.force, estRealSale: s.saleVal, salary: s.p.salary,
          })),
          buyPlayers: buys.map(b => ({
            id: b.id, name: b.name, pos: b.pos, age: b.age, nat: b.nat, force: b.force, potCap: b.potCap,
            estBuy: b.estBuy, isBosman: b.isBosman, effBuy: b.effBuy, dpCost: b.dpCost, debtAdd: b.debtAdd,
            estResale: b.estResale, estProfit: b.estProfit, roiPct: b.roiPct, salary: b.salary, club: b.club, flags: b.flags,
          })),
          cashIn,
          cashOut,
          netCash,
          totalDebtAdd,
          salDelta,
          projBudget,
          projForeign,
          foreignCap: fCap,
          baseXiAvg: baseXi.avgScore,
          newXiAvg: newXi.avgScore,
          deltaXi,
          estFlipProfit,
          roiPct: totalEffBuy > 0 ? Math.round((estFlipProfit * 100) / totalEffBuy) : (estFlipProfit > 0 ? 999 : 0),
        });
      }
    }

    rankedBundles.sort((a, b) => b.score - a.score);
    const out = [];
    const seenBuyKeys = new Set();
    for (let i = 0; i < rankedBundles.length && out.length < 3; i++) {
      const b = rankedBundles[i];
      const bKey = b.buyPlayers.map(x => x.id).sort().join('|');
      if (seenBuyKeys.has(bKey)) continue;
      seenBuyKeys.add(bKey);
      out.push(b);
    }
    return out;
    } finally {
      C._activeRealScale = prevRs; C._activeFieldCurve = prevFc;
    }
  }

  function gapDampMC(diffEngine) {
    const abs = Math.abs(diffEngine);
    if (abs <= 1.6) return diffEngine;
    return (diffEngine < 0 ? -1 : 1) * (1.6 + (abs - 1.6) * 0.8);
  }

  function computeSideLanceRatesMC(attPow, defPow, attIsHome, neutral, attFocus, attStyle, missMul = 1.0, goalMul = 1.0) {
    const foc = String(attFocus || 'Center').toLowerCase();
    const st = String(attStyle || 'Balanced').toLowerCase();
    const toRawScale = (v) => {
      const n = U.safeNum(v, 30);
      if (!C._activeRealScale) return n;
      return Math.max(1, U.fieldForce(n, true, C._activeFieldCurve || 2));
    };
    const pickSec = (pow, fStr) => {
      const src = (pow && pow.engineSec) ? pow.engineSec : null;
      if (src) {
        const aVal = fStr.includes('wing')
          ? U.safeNum(src.atkWings, src.ATK)
          : U.safeNum(src.atkCenter, (src.ATK * 0.8 + src.MID * 0.2));
        return {
          GK: U.safeNum(src.GK, 20) / 10,
          DEF: U.safeNum(src.DEF, 20) / 10,
          MID: U.safeNum(src.MID, 20) / 10,
          ATK: aVal / 10,
          shooter: U.safeNum(src.shooterVal, 22) / 10,
        };
      }
      const aDisp = fStr.includes('wing')
        ? U.safeNum(pow && pow.atkWings, pow && pow.ATK)
        : U.safeNum(pow && pow.atkCenter, (((pow && pow.ATK) || 30) * 0.8 + ((pow && pow.MID) || 30) * 0.2));
      return {
        GK: toRawScale(U.safeNum(pow && pow.GK, 35)) / 10,
        DEF: toRawScale(U.safeNum(pow && pow.DEF, 30)) / 10,
        MID: toRawScale(U.safeNum(pow && pow.MID, 30)) / 10,
        ATK: toRawScale(aDisp) / 10,
        shooter: toRawScale(U.safeNum(pow && pow.shooterVal, 40)) / 10,
      };
    };
    const attS = pickSec(attPow, foc);
    const defS = pickSec(defPow, 'center');
    const aGK = attS.GK;
    const aMID = attS.MID;
    const aATK = attS.ATK;
    const aShoot = attS.shooter;
    const dGK = defS.GK;
    const dDEF = defS.DEF;
    const dMID = defS.MID;

    const homeMid = C.MATCH_HOME_MID !== undefined ? C.MATCH_HOME_MID : 0.3;
    const homeShot = C.MATCH_HOME_SHOT !== undefined ? C.MATCH_HOME_SHOT : 0.0;
    const attHomeBonus = (!neutral && attIsHome) ? homeMid : 0.0;

    const midD = gapDampMC(aMID - dMID);
    const pAtt = Math.max(0.2, 1 + midD / 8 + attHomeBonus);
    const pDef = Math.max(0.2, 1 - midD / 8);
    const duelProb = (55 * pAtt) / (55 * pAtt + 45 * pDef);

    const atkD = gapDampMC(aATK - dDEF);
    const sAtt = Math.max(0.2, 1 + atkD / 8 + attHomeBonus);
    const sDef = Math.max(0.2, 1 - atkD / 8);
    const shotGivenDuel = sAtt / (sAtt + sDef);

    const diffGk = dGK - aShoot;
    const dampGk = diffGk < 0 ? gapDampMC(diffGk) : diffGk;
    const sideHomeAdj = neutral ? 0.0 : (attIsHome ? homeShot : -homeShot);
    const defGkSaveMul = U.safeNum(defPow.gkSaveMul, 1.0);
    const gkF = Math.max(0.2, 1 + dampGk / 8 + sideHomeAdj) * defGkSaveMul;
    const missF = Math.max(0.2, 1 - dampGk / 8 + sideHomeAdj);

    const finMul = U.safeNum(attPow.finBonusMul, 1.025);
    const convMul = U.safeNum(attPow.conversionMul, 0.965 * U.clamp((st.includes('counter') ? 1.09 : 1.0) * finMul, 0.88, 1.12));
    const mm = Math.max(0.8, U.safeNum(missMul, 1.0));
    const earlyComp = (C && C.EARLY_GOAL_COMP) || 1.08;
    const mkConv = (numC, gkDen) => {
      const other = gkDen * gkF + 15 * missF * mm;
      return [0.125, 0.25, 0.45, earlyComp].map(early =>
        T.goalConversionProbability(numC, other, convMul, early, goalMul));
    };

    return {
      shotProb: duelProb * shotGivenDuel,
      convLt3: mkConv(5.5, 35.55),
      conv34: mkConv(4.9, 40.55),
      conv5: mkConv(4.5, 40.55),
      conv69: mkConv(4.0, 40.55),
      conv69Lead8: mkConv(3.2, 40.55),
      convUnderdog: mkConv(3.0, 40.55),
      convUnderdogLead8: mkConv(2.4, 40.55),
      aGK,
    };
  }

  function redProbForMC(pow, cardMul = 1.0) {
    const rmm = U.safeNum(pow && pow.redMarkMul, 0.50);
    const yma = U.safeNum(pow && pow.yellowMarkAdd, 10);
    const sy = U.safeNum(pow && pow.secondYellowProb, 0.60);
    const capCut = U.safeNum(pow && pow.captainCardCutPct, 5) / 100.0;
    const stCard = U.safeNum(pow && pow.styleCard, 1.0);
    const cardBase = (C && C.CARD_BASE !== undefined) ? C.CARD_BASE : (10 / 9);
    const effCard = cardBase * (1.0 - capCut) * stCard * Math.max(0.5, U.safeNum(cardMul, 1.0));
    const directRed = 0.0623 * effCard * rmm;
    const expY = effCard * ((24 / (52 + yma)) + (24 / (39 + yma)));
    const secYRed = Math.min(0.20, 0.048 * expY * expY * sy);
    return Math.min(0.35, directRed + secYRed);
  }

  function simulateMatchOnceMC(uRates, oRates, uRedProb, oRedProb, rnd, userRep = null, oppRep = null, secondHalfRates = null) {
    let gf = 0;
    let ga = 0;
    const uRedLance = (uRedProb > 0 && rnd() < uRedProb) ? Math.floor(rnd() * 48) : 99;
    const oRedLance = (oRedProb > 0 && rnd() < oRedProb) ? Math.floor(rnd() * 48) : 99;

    const earlyComp = (C && C.EARLY_GOAL_COMP) || 1.08;
    for (let i = 0; i < 48; i++) {
      const early = i === 0 ? 0.125 : (i === 1 ? 0.25 : (i === 2 ? 0.45 : earlyComp));
      const earlyIndex = Math.min(i, 3);

      const phaseRates = i >= 24 && secondHalfRates
        ? (gf < ga ? secondHalfRates.userBehind : (ga < gf ? secondHalfRates.oppBehind : null))
        : null;
      const ur = phaseRates ? phaseRates.u : uRates;
      const or = phaseRates ? phaseRates.o : oRates;
      let uSh = ur.shotProb;
      if (i >= uRedLance) uSh *= 0.87;
      if (i >= oRedLance) uSh *= 1.12;
      const uUnder = userRep != null && oppRep != null && gf >= 2 && oppRep - userRep >= 2;
      const uBaseC = gf >= 15 ? 0 : uUnder ? (gf - ga >= 8 ? ur.convUnderdogLead8 : ur.convUnderdog) : (gf - ga >= 8 ? ur.conv69Lead8 : (gf >= 6 ? ur.conv69 : (gf === 5 ? ur.conv5 : (gf >= 3 ? ur.conv34 : ur.convLt3))));
      const pGoalU = uSh * (Array.isArray(uBaseC) ? uBaseC[earlyIndex] : Math.min(0.8, uBaseC * early));
      if (rnd() < pGoalU && gf < 15) gf++;

      let oSh = or.shotProb;
      if (i >= oRedLance) oSh *= 0.87;
      if (i >= uRedLance) oSh *= 1.12;
      const oUnder = userRep != null && oppRep != null && ga >= 2 && userRep - oppRep >= 2;
      const oBaseC = ga >= 15 ? 0 : oUnder ? (ga - gf >= 8 ? or.convUnderdogLead8 : or.convUnderdog) : (ga - gf >= 8 ? or.conv69Lead8 : (ga >= 6 ? or.conv69 : (ga === 5 ? or.conv5 : (ga >= 3 ? or.conv34 : or.convLt3))));
      const pGoalO = oSh * (Array.isArray(oBaseC) ? oBaseC[earlyIndex] : Math.min(0.8, oBaseC * early));
      if (rnd() < pGoalO && ga < 15) ga++;
    }
    return { gf, ga, uRed: uRedLance < 48, oRed: oRedLance < 48 };
  }

  // =========================================================================
  // OTA 4.0.0 / fac5fb1f — Stage-2 Hybrid Verifier (simulateLancesCore-grade)
  // Eliminasi kosmetik: longShot, keeperDist, VAR log, ownGoal, goalsBy decay,
  // fightCards, keeperUp, dan skill3 ditunda sampai muncul di save nyata.
  // =========================================================================
  const ORDER_COST_MAP = {
    lockDoor: [-0.05, 0.05],
    timeWaste: [-0.10, 0.30],
    longBall: [-0.06, 0],
    crosses: [0, 0],
    passing: [-0.08, -0.05],
    allOut: [0.12, 0.10],
    clearIt: [-0.03, 0],
  };

  function yellowDenomLances(half, min) {
    if (min >= 30) return 30;
    if (min >= 15) return 40;
    return half === 0 ? 70 : 45;
  }

  function redDenomLances(half, min) {
    const idx = min >= 30 ? 2 : (min >= 15 ? 1 : 0);
    return half === 0 ? [1200, 900, 800][idx] : [800, 700, 550][idx];
  }

  function markKeyFromStr(val) {
    const k = String(val || '').toLowerCase();
    if (k.includes('very')) return 'veryHeavy';
    if (k.includes('light') || k.includes('ringan')) return 'light';
    return 'heavy';
  }

  function buildLancesSideState(xiObj, fk, tacCfg, opts = {}) {
    const xiItems = (xiObj && Array.isArray(xiObj.xi)) ? xiObj.xi : [];
    const energyStart = [];
    const drainArr = [];
    const isGkArr = [];
    if (xiItems.length) {
      for (let i = 0; i < xiItems.length; i++) {
        const p = xiItems[i].player || xiItems[i];
        energyStart.push(U.clamp(U.safeNum(p && p.energy, 100), 20, 100));
        isGkArr.push(xiItems[i].sectorCode === 'G' || String((p && p.pos) || '').toUpperCase() === 'G');
        // ~10.5 effective energyPerDraw ticks over 96 lances (normal 90' drain ~25-30 pts)
        drainArr.push((T && typeof T.energyPerDraw === 'function')
          ? T.energyPerDraw(U.safeNum(p && p.age, 25), p) * (10.5 / 96)
          : 0.26);
      }
    } else {
      for (let i = 0; i < 11; i++) {
        energyStart.push(100);
        isGkArr.push(i === 0);
        drainArr.push(i === 0 ? 0.09 : 0.26);
      }
    }
    const basePow = opts.precomputedPow || T.computeEngineSectorPower(xiObj, fk, {
      isHome: Boolean(opts.isHome),
      neutral: Boolean(opts.neutral),
      crowdOver70: true,
      style: tacCfg.st || 'Balanced',
      marking: tacCfg.marking || 'Heavy',
      defenseLine: tacCfg.line || 'normal',
      passStyle: tacCfg.pass || 'mixed',
      falseNineId: tacCfg.falseNine ? tacCfg.falseNine.id : null,
      skipRedMul: true,
      cardMul: opts.cardMul !== undefined ? opts.cardMul : 1.0,
      energyMul: opts.energyMul !== undefined ? opts.energyMul : 1.0,
      altHit: opts.altHit || 0,
      captainId: opts.captainId,
      morale: opts.morale,
    });
    const rmmTable = (C && C.RED_MARK_MUL) || { light: 0.45, heavy: 0.50, veryHeavy: 1.20 };
    const ymaTable = (C && C.YELLOW_MARK_ADD) || { light: 30, heavy: 10, veryHeavy: 0 };
    const syTable = (C && C.SECOND_YELLOW_PROB) || { light: 0.60, heavy: 0.60, veryHeavy: 1.00 };
    const mk = markKeyFromStr(tacCfg.marking || basePow.markKey || 'heavy');
    const stKey = (typeof T.normalizeStyleKey === 'function') ? T.normalizeStyleKey(tacCfg.st || basePow.styleKey || 'balanced') : 'balanced';
    const stCfg = C && C.STYLE_EFFECTS && C.STYLE_EFFECTS[stKey];
    const styleEnergy = basePow.styleEnergy !== undefined ? basePow.styleEnergy : (stCfg ? 1 + (stCfg.energy || 0) : 1.0);
    const styleCard = basePow.styleCard !== undefined ? basePow.styleCard : (stCfg ? 1 + (stCfg.card || 0) : 1.0);
    const capCutPct = U.safeNum(basePow.captainCardCutPct, 5);
    const capComebackPct = U.safeNum(basePow.captainComebackPct, 3);
    const engSec = basePow.engineSec || {
      GK: basePow.GK || 20, DEF: basePow.DEF || 20, MID: basePow.MID || 20,
      ATK: basePow.ATK || 20, atkCenter: basePow.atkCenter || basePow.ATK || 20,
      atkWings: basePow.atkWings || basePow.ATK || 20, shooterVal: basePow.shooterVal || 22,
    };
    return {
      xiObj,
      fk,
      isHome: Boolean(opts.isHome),
      neutral: Boolean(opts.neutral),
      focus: String(tacCfg.focus || 'Center').toLowerCase(),
      style: stKey,
      markKey: mk,
      redMarkMul: rmmTable[mk] !== undefined ? rmmTable[mk] : 0.50,
      yellowMarkAdd: ymaTable[mk] !== undefined ? ymaTable[mk] : 10,
      secondYellowProb: syTable[mk] !== undefined ? syTable[mk] : 0.60,
      styleEnergy,
      styleCard,
      condEnergyMul: U.safeNum(opts.energyMul, 1.0),
      condCardMul: U.safeNum(opts.cardMul, 1.0),
      captainCardCut: capCutPct / 100,
      captainComebackMul: 1 + capComebackPct / 100,
      gkSaveMul: U.safeNum(basePow.gkSaveMul, 1.0),
      conversionMul: U.safeNum(basePow.conversionMul, 0.965),
      repLevel: opts.repLevel != null ? U.safeInt(opts.repLevel, 3) : null,
      baseSec: {
        GK: U.safeNum(engSec.GK, 20) / 10,
        DEF: U.safeNum(engSec.DEF, 20) / 10,
        MID: U.safeNum(engSec.MID, 20) / 10,
        ATK: (String(tacCfg.focus || 'Center').toLowerCase().includes('wing')
          ? U.safeNum(engSec.atkWings, engSec.ATK)
          : U.safeNum(engSec.atkCenter, engSec.ATK)) / 10,
        shooter: U.safeNum(engSec.shooterVal, 22) / 10,
      },
      energyStart,
      drainArr,
      isGkArr,
      order: null,
      orders: Array.isArray(opts.matchOrders) ? opts.matchOrders.filter(o => o && o.on !== false) : [],
      _tacPowCache: null,
    };
  }

  function avgEnergyFactor(energies, isGkArr, slope, floor) {
    let sum = 0, cnt = 0;
    for (let i = 0; i < energies.length; i++) {
      if (isGkArr && isGkArr[i]) continue;
      sum += Math.max(floor, 1 - slope * (100 - energies[i]));
      cnt++;
    }
    return cnt > 0 ? (sum / cnt) : 1.0;
  }

  function simulateLancesOnce(homeSide, awaySide, rnd, opts = {}) {
    const manUpBonus = (C && C.MAN_UP_BONUS !== undefined) ? C.MAN_UP_BONUS : 0.35;
    const cardBase = (C && C.CARD_BASE !== undefined) ? C.CARD_BASE : (10 / 9);
    const redCaution = (C && C.RED_CAUTION !== undefined) ? C.RED_CAUTION : 0.6;
    const earlyTable = (C && Array.isArray(C.EARLY_GOAL_TABLE)) ? C.EARLY_GOAL_TABLE : [0.1, 0.15, 0.2, 0.3, 0.4, 0.5];
    const earlyComp = (C && C.EARLY_GOAL_COMP !== undefined) ? C.EARLY_GOAL_COMP : 1.08;
    const restartMul = (C && C.RESTART_GOAL_MUL !== undefined) ? C.RESTART_GOAL_MUL : 0.3;
    const homeMid = (C && C.MATCH_HOME_MID !== undefined) ? C.MATCH_HOME_MID : 0.3;
    const eSlope = (C && C.ENERGY_SLOPE !== undefined) ? C.ENERGY_SLOPE : 0.001;
    const eFloor = (C && C.ENERGY_FLOOR !== undefined) ? C.ENERGY_FLOOR : 0.92;
    const missMul = Math.max(0.8, U.safeNum(opts.missMul, 1.0));
    const goalMul = U.safeNum(opts.goalMul, 1.0);
    const neutral = Boolean(homeSide.neutral || awaySide.neutral);

    const makeState = (s) => ({
      side: s,
      goals: 0,
      yellows: 0,
      reds: 0,
      playersOnPitch: 11,
      subsLeft: 5,
      energies: s.energyStart.slice(),
      yellowBy: new Uint8Array(11),
      out: new Uint8Array(11),
      firedOrders: s.orders.length ? new Uint8Array(s.orders.length) : null,
      orderEnergy: 1.0,
      orderCard: 1.0,
      orderD: 1.0, orderM: 1.0, orderA: 1.0,
      styleOverride: null,
      markKey: s.markKey,
      redMarkMul: s.redMarkMul,
      yellowMarkAdd: s.yellowMarkAdd,
      secondYellowProb: s.secondYellowProb,
      secD: s.baseSec.DEF, secM: s.baseSec.MID, secA: s.baseSec.ATK,
      secGK: s.baseSec.GK, shooter: s.baseSec.shooter,
      convMul: s.conversionMul,
      styleEnergy: s.styleEnergy,
      styleCard: s.styleCard,
    });

    const hs = makeState(homeSide);
    const as = makeState(awaySide);
    let lastGoalSide = null;
    let lastGoalAbsMin = -99;

    const rmmTable = (C && C.RED_MARK_MUL) || { light: 0.45, heavy: 0.50, veryHeavy: 1.20 };
    const ymaTable = (C && C.YELLOW_MARK_ADD) || { light: 30, heavy: 10, veryHeavy: 0 };
    const syTable = (C && C.SECOND_YELLOW_PROB) || { light: 0.60, heavy: 0.60, veryHeavy: 1.00 };

    const applyMatchOrder = (st, opp, half, min) => {
      if (!st.firedOrders || !st.side.orders.length) return;
      const absMin = half === 0 ? min : 45 + min;
      for (let oi = 0; oi < st.side.orders.length; oi++) {
        if (st.firedOrders[oi]) continue;
        const ord = st.side.orders[oi];
        const w = ord.when || {};
        if (w.half === 'first' && half !== 0) continue;
        if (w.half === 'second' && half !== 1) continue;
        const reqMin = U.safeInt(w.fromMinute, 1);
        if (absMin < reqMin && min < reqMin) continue;
        const gDiff = st.goals - opp.goals;
        const minDiff = Math.max(1, U.safeInt(w.diff, 1));
        if (w.score === 'winning' && gDiff < minDiff) continue;
        if (w.score === 'losing' && gDiff > -minDiff) continue;
        if (w.score === 'drawing' && gDiff !== 0) continue;
        if (w.venue === 'home' && !st.side.isHome) continue;
        if (w.venue === 'away' && st.side.isHome) continue;
        if (w.redUs && st.reds <= 0) continue;
        if (w.redThem && opp.reds <= 0) continue;

        st.firedOrders[oi] = 1;
        const does = Array.isArray(ord.does) ? ord.does : [];
        for (let di = 0; di < does.length; di++) {
          const act = does[di];
          if (!act) continue;
          if (act.kind === 'sub' && st.subsLeft > 0) {
            let tiredIdx = -1, minE = 999;
            for (let pi = 0; pi < 11; pi++) {
              if (st.out[pi] || st.side.isGkArr[pi]) continue;
              if (st.energies[pi] < minE) { minE = st.energies[pi]; tiredIdx = pi; }
            }
            if (tiredIdx >= 0) { st.energies[tiredIdx] = 98; st.subsLeft--; }
          } else if (act.kind === 'marking' && act.value) {
            const mk = markKeyFromStr(act.value);
            st.markKey = mk;
            st.redMarkMul = rmmTable[mk] ?? 0.50;
            st.yellowMarkAdd = ymaTable[mk] ?? 10;
            st.secondYellowProb = syTable[mk] ?? 0.60;
          } else if (act.kind === 'order' && act.value && ORDER_COST_MAP[act.value]) {
            const [eC, cC] = ORDER_COST_MAP[act.value];
            st.orderEnergy = Math.max(0.7, 1 + eC);
            st.orderCard = Math.max(0.5, 1 + cC);
            const fx = (T && typeof T.coachOrderEffects === 'function')
              ? T.coachOrderEffects(act.value, (st.side.xiObj && st.side.xiObj.xi) || [], gDiff > 0)
              : null;
            if (fx) { st.orderD = 1 + fx.DEF; st.orderM = 1 + fx.MID; st.orderA = 1 + fx.ATK; }
          } else if (act.kind === 'style' && act.value && st.side.xiObj) {
            const nxtKey = (typeof T.normalizeStyleKey === 'function') ? T.normalizeStyleKey(act.value) : act.value;
            if (nxtKey !== st.styleOverride) {
              st.styleOverride = nxtKey;
              const pNew = T.computeEngineSectorPower(st.side.xiObj, st.side.fk, {
                isHome: st.side.isHome, neutral: st.side.neutral, crowdOver70: true,
                style: nxtKey, marking: st.markKey, skipRedMul: true,
                energyMul: st.side.condEnergyMul, cardMul: st.side.condCardMul,
              });
              const es = pNew.engineSec || pNew;
              st.secD = U.safeNum(es.DEF, st.secD * 10) / 10;
              st.secM = U.safeNum(es.MID, st.secM * 10) / 10;
              st.secA = (st.side.focus.includes('wing') ? U.safeNum(es.atkWings, es.ATK) : U.safeNum(es.atkCenter, es.ATK)) / 10;
              st.convMul = U.safeNum(pNew.conversionMul, st.convMul);
              st.styleEnergy = U.safeNum(pNew.styleEnergy, 1.0);
              st.styleCard = U.safeNum(pNew.styleCard, 1.0);
            }
          }
        }
      }
    };

    const pickOutfield = (st) => {
      for (let tries = 0; tries < 6; tries++) {
        const idx = 1 + Math.floor(rnd() * 10);
        if (!st.out[idx]) return idx;
      }
      for (let i = 1; i < 11; i++) if (!st.out[i]) return i;
      return -1;
    };

    // 2 halves × 48 lances = 96 total lances (matches simulateLancesCore #24128)
    for (let half = 0; half < 2; half++) {
      for (let i = 0; i < 48; i++) {
        const min = Math.floor((i * 45) / 48) + 1;
        const absMin = half === 0 ? min : 45 + min;

        // 1. Evaluate matchOrders & automatic tiredSub if user has no explicit sub order
        if (hs.side.orders.length) applyMatchOrder(hs, as, half, min);
        else if (half === 1 && min >= 62 && hs.subsLeft > 0 && (i % 12 === 0)) {
          let ti = -1, minE = 78;
          for (let pi = 1; pi < 11; pi++) {
            if (!hs.out[pi] && hs.energies[pi] < minE) { minE = hs.energies[pi]; ti = pi; }
          }
          if (ti >= 0) { hs.energies[ti] = 98; hs.subsLeft--; }
        }
        if (as.side.orders.length) applyMatchOrder(as, hs, half, min);
        else if (half === 1 && min >= 64 && as.subsLeft > 0 && (i % 12 === 0)) {
          let ti = -1, minE = 78;
          for (let pi = 1; pi < 11; pi++) {
            if (!as.out[pi] && as.energies[pi] < minE) { minE = as.energies[pi]; ti = pi; }
          }
          if (ti >= 0) { as.energies[ti] = 98; as.subsLeft--; }
        }

        // 2. Energy drain (both sides)
        const hDrainMul = hs.side.condEnergyMul * hs.orderEnergy * hs.styleEnergy;
        const aDrainMul = as.side.condEnergyMul * as.orderEnergy * as.styleEnergy;
        for (let pi = 0; pi < 11; pi++) {
          if (!hs.out[pi]) hs.energies[pi] = Math.max(0, hs.energies[pi] - hs.side.drainArr[pi] * hDrainMul);
          if (!as.out[pi]) as.energies[pi] = Math.max(0, as.energies[pi] - as.side.drainArr[pi] * aDrainMul);
        }

        // 3. Pick active side for this lance & roll cards (#24124/#24125)
        const isHomeTurn = (rnd() < 0.5);
        const att = isHomeTurn ? hs : as;
        const def = isHomeTurn ? as : hs;

        let cardMul = cardBase * (1 - att.side.captainCardCut) * att.side.condCardMul * att.orderCard * att.styleCard;
        if (att.reds > 0) cardMul *= redCaution;
        let yDen = yellowDenomLances(half, min) + att.yellowMarkAdd;
        let rDen = redDenomLances(half, min);
        if (att.yellows > 5) yDen *= 2;
        if (att.reds >= 2) rDen *= 2;

        if (att.playersOnPitch > 7) {
          if (rnd() < cardMul / yDen) {
            att.yellows++;
            const pIdx = pickOutfield(att);
            if (pIdx >= 0) {
              if (att.yellowBy[pIdx] >= 1) {
                if (rnd() < att.secondYellowProb) {
                  att.yellowBy[pIdx] = 2;
                  att.out[pIdx] = 1;
                  att.reds++;
                  att.playersOnPitch--;
                }
              } else {
                att.yellowBy[pIdx] = 1;
              }
            }
          } else if (rnd() < (cardMul * att.redMarkMul) / rDen) {
            const pIdx = pickOutfield(att);
            if (pIdx >= 0) {
              att.out[pIdx] = 1;
              att.reds++;
              att.playersOnPitch--;
            }
          }
        }

        // 4. Effective energy factor + captain comeback (only 2nd half when losing)
        const eAtt = avgEnergyFactor(att.energies, att.side.isGkArr, eSlope, eFloor);
        const eDef = avgEnergyFactor(def.energies, def.side.isGkArr, eSlope, eFloor);
        const attCapMid = (half === 1 && att.goals < def.goals) ? att.side.captainComebackMul : 1.0;
        const defCapMid = (half === 1 && def.goals < att.goals) ? def.side.captainComebackMul : 1.0;

        const aMid = att.secM * att.orderM * eAtt * attCapMid;
        const dMid = def.secM * def.orderM * eDef * defCapMid;
        const aAtk = att.secA * att.orderA * eAtt;
        const dDef = def.secD * def.orderD * eDef;

        const manDiff = att.playersOnPitch - def.playersOnPitch;
        const mUpAtt = 1 + manUpBonus * Math.max(0, manDiff);
        const mUpDef = 1 + manUpBonus * Math.max(0, -manDiff);
        const hBonus = (!neutral && att.side.isHome) ? homeMid : 0.0;

        // 5. Duel MID (55/45)
        const midD = gapDampMC(aMid - dMid);
        const pAtt = Math.max(0.2, 1 + midD / 8 + hBonus) * mUpAtt;
        const pDef = Math.max(0.2, 1 - midD / 8) * mUpDef;
        if (rnd() >= (55 * pAtt) / (55 * pAtt + 45 * pDef)) continue;

        // 6. Shot attempt (cosmetic longShot intentionally omitted)
        const atkD = gapDampMC(aAtk - dDef);
        const sAtt = Math.max(0.2, 1 + atkD / 8 + hBonus) * mUpAtt;
        const sDef = Math.max(0.2, 1 - atkD / 8) * mUpDef;
        if (rnd() >= sAtt / (sAtt + sDef)) continue;

        // 7. Conversion: GK vs shooter + brakes + earlyGoal + restartGoal
        const diffGk = def.secGK - att.shooter * eAtt;
        const dampGk = diffGk < 0 ? gapDampMC(diffGk) : diffGk;
        const gkF = Math.max(0.2, 1 + dampGk / 8) * def.side.gkSaveMul;
        const missF = Math.max(0.2, 1 - dampGk / 8) * missMul;

        let numC = att.goals >= 6 ? 4.0 : (att.goals === 5 ? 4.5 : (att.goals >= 3 ? 4.9 : 5.5));
        let gkDen = att.goals >= 3 ? 40.55 : 35.55;
        if (att.side.repLevel != null && def.side.repLevel != null && att.goals >= 2 && (def.side.repLevel - att.side.repLevel) >= 2) {
          numC = 3.0; gkDen = 40.55;
        }
        if (att.goals - def.goals >= 8) numC *= 0.8;
        if (att.goals >= 15) numC = 0;

        const early = (half === 0 && min <= earlyTable.length) ? earlyTable[min - 1] : earlyComp;
        numC *= early;
        if (lastGoalSide && lastGoalSide !== (isHomeTurn ? 'h' : 'a') && (absMin - lastGoalAbsMin) <= 1) {
          numC *= restartMul;
        }

        const other = gkDen * gkF + 15 * missF;
        const pGoal = T.goalConversionProbability(numC, other, att.convMul, 1.0, goalMul);
        if (rnd() < pGoal && att.goals < 15) {
          att.goals++;
          lastGoalSide = isHomeTurn ? 'h' : 'a';
          lastGoalAbsMin = absMin;
        }
      }
    }

    let hEndE = 0, hCnt = 0, aEndE = 0, aCnt = 0;
    for (let i = 1; i < 11; i++) {
      if (!hs.out[i]) { hEndE += hs.energies[i]; hCnt++; }
      if (!as.out[i]) { aEndE += as.energies[i]; aCnt++; }
    }
    return {
      gf: hs.goals,
      ga: as.goals,
      uRed: hs.reds > 0,
      oRed: as.reds > 0,
      uYellows: hs.yellows,
      oYellows: as.yellows,
      homeEndEnergy: hCnt > 0 ? hEndE / hCnt : 0,
      awayEndEnergy: aCnt > 0 ? aEndE / aCnt : 0,
    };
  }

  function verifyTopCandidatesWithLances(topCandidates, scenarioBuilder, opts = {}) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const list = Array.isArray(topCandidates) ? topCandidates.slice(0, 5) : [];
    if (!list.length) return null;
    const runsPerCand = U.clamp(U.safeInt(opts.runsPerCandidate, 300), 60, 1000);
    const seed = U.safeInt(opts.seed, 20340101);
    const matchOrders = Array.isArray(opts.matchOrders) ? opts.matchOrders : [];
    const results = [];

    for (let ci = 0; ci < list.length; ci++) {
      const cand = list[ci];
      let w = 0, d = 0, l = 0, gf = 0, ga = 0, reds = 0, ySum = 0, eSum = 0, eCnt = 0;
      for (let it = 0; it < runsPerCand; it++) {
        const sc = scenarioBuilder(cand, it);
        const rnd = trialRng(seed ^ 0x71c93a, it);
        const uIsHome = Boolean(sc.isHome);
        const res = uIsHome
          ? simulateLancesOnce(sc.userSide, sc.oppSide, rnd, { missMul: sc.missMul, goalMul: sc.goalMul })
          : simulateLancesOnce(sc.oppSide, sc.userSide, rnd, { missMul: sc.missMul, goalMul: sc.goalMul });
        const ug = uIsHome ? res.gf : res.ga;
        const og = uIsHome ? res.ga : res.gf;
        const uRed = uIsHome ? res.uRed : res.oRed;
        gf += ug; ga += og;
        if (uRed) reds++;
        ySum += uIsHome ? res.uYellows : res.oYellows;
        eSum += uIsHome ? res.homeEndEnergy : res.awayEndEnergy;
        eCnt++;
        if (ug > og) w++;
        else if (ug === og) d++;
        else l++;
      }
      results.push({
        formation: cand.formation,
        style: cand.style || cand.bestStyle || 'Balanced',
        marking: cand.marking || cand.bestMarking || 'Heavy',
        lineLabel: cand.lineLabel || cand.bestLineLabel || 'Normal',
        passLabel: cand.passLabel || cand.bestPassLabel || 'Campur',
        focus: cand.focus || cand.bestFocus || 'Center',
        dpRank: ci + 1,
        dpWinPct: cand.winPct,
        winPct: U.roundTo((w * 100) / runsPerCand, 1),
        drawPct: U.roundTo((d * 100) / runsPerCand, 1),
        lossPct: U.roundTo((l * 100) / runsPerCand, 1),
        xPts: U.roundTo((w * 3 + d) / runsPerCand, 3),
        xGF: U.roundTo(gf / runsPerCand, 2),
        xGA: U.roundTo(ga / runsPerCand, 2),
        redPct: U.roundTo((reds * 100) / runsPerCand, 1),
        avgEndEnergy: eCnt > 0 ? U.roundTo(eSum / eCnt, 1) : null,
      });
    }
    results.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      runsPerCandidate: runsPerCand,
      ordersApplied: matchOrders.filter(o => o && o.on !== false).length,
      rankChanged: results.length > 0 && results[0].dpRank !== 1,
      best: results[0] || null,
      top5: results,
      elapsedMs: Math.round(t1 - t0),
    };
  }

  const LP_ALL_GRID = [
    ['high', 'short'], ['high', 'mixed'], ['high', 'long'],
    ['normal', 'short'], ['normal', 'mixed'], ['normal', 'long'],
    ['low', 'short'], ['low', 'mixed'], ['low', 'long'],
  ];
  const MARKINGS_ALL = ['Light', 'Heavy', 'Very Heavy'];

  function normalizeMarkKeyMC(val) {
    const k = String(val || '').toLowerCase();
    if (k.includes('very')) return 'Very Heavy';
    if (k.includes('light') || k.includes('ringan')) return 'Light';
    return 'Heavy';
  }

  const F9_ELIGIBLE_POS_MC = new Set(['MA', 'MO', 'ATA', 'A', 'SA']);

  function getEligibleFalseNineListMC(xi) {
    const items = (xi && Array.isArray(xi.xi)) ? xi.xi : [];
    const atkItems = items.filter(it => it && it.player && !it.droppedByBug && it.sectorCode === 'A');
    if (atkItems.length <= 1) return [null];
    const elig = atkItems
      .filter(it => F9_ELIGIBLE_POS_MC.has(String(it.player.pos || '').toUpperCase()))
      .map(it => ({ id: it.player.id, name: it.player.name, pos: it.player.pos }));
    const seen = new Set();
    const out = [null];
    for (const e of elig) {
      if (!seen.has(e.id)) { seen.add(e.id); out.push(e); }
    }
    return out;
  }

  // Generate diverse legal lineups, then compare them against the same opponent
  // using the match model. This is a bounded search, not a global certificate.
  const XI_SECTOR_PROFILES = [
    { D:1, M:1, A:1 }, { D:1.6, M:1, A:1 }, { D:1, M:1.6, A:1 },
    { D:1, M:1, A:1.6 }, { D:0.65, M:1, A:1.35 }, { D:1.35, M:1, A:0.65 },
  ];
  function searchLineupCandidates(roster, fk, foreignRule, country, excludeIds, rotation, repLevel, oppPow, opts) {
    const seen = new Set(), candidates = [];
    function addCandidate(xi, profile) {
      if (!xi.valid) return;
      const key = xi.xi.map(x => String(x.player.id)).join('|');
      if (seen.has(key)) return;
      seen.add(key);
      let score = -Infinity;
      for (const st of ['Balanced', 'Offensive', 'Defensive']) {
        const pow = T.computeEngineSectorPower(xi, fk, { isHome:opts.isHome, neutral:opts.neutral, crowdOver70:true, style:st, marking:'Heavy', ...opts.uCondOpts });
        for (const focus of ['Center','Wings']) {
          const sim = T.simulateMatchExpectation(pow, oppPow, { isHome:opts.isHome, neutral:opts.neutral, focus, oppFocus:opts.oppFocus, style:st, oppStyle:opts.oppStyle, missMul:opts.missMul, goalMul:opts.goalMul });
          score = Math.max(score, sim.winPct);
        }
      }
      candidates.push({ xi, profile, score });
    }
    let baseline = null;
    for (const profile of XI_SECTOR_PROFILES) {
      const xi = T.solveBestXi(roster, fk, foreignRule, country, excludeIds, rotation, repLevel, true, profile);
      if (!baseline && xi.valid) baseline = xi;
      addCandidate(xi, profile);
    }
    // Also replace each baseline starter once, with the assignment solver free
    // to rearrange the rest. Existing exclusions remain in force.
    if (baseline) for (const starter of baseline.xi) {
      const omitted = new Set(excludeIds || []);
      omitted.add(starter.player.id);
      const alternate = T.solveBestXi(roster, fk, foreignRule, country, omitted, rotation, repLevel, true);
      addCandidate(alternate, null);
    }
    candidates.sort((a,b) => b.score-a.score);
    return candidates;
  }

  function shortlistLineups(candidates) {
    const chosen = candidates.slice(0, 2);
    const baseline = candidates.find(c => c.profile && c.profile.D === 1 && c.profile.M === 1 && c.profile.A === 1);
    if (baseline && !chosen.includes(baseline)) chosen.push(baseline);
    return chosen.map(c => c.xi);
  }

  function screenTacticalCombosMC(xi, fk, oppPow, opts) {
    const { allStyles, isHome, neutral, oppFocus, oppStyle, missMul, goalMul, uCondOpts } = opts;
    const f9Opts = getEligibleFalseNineListMC(xi);
    const bestByStyle = [];
    let screenedCount = 0;
    for (const st of allStyles) {
      const best = [];
      for (const [line, pass] of LP_ALL_GRID) for (const marking of MARKINGS_ALL) for (const f9 of f9Opts) {
        const uPow = T.computeEngineSectorPower(xi, fk, {
          isHome, neutral, crowdOver70: true, style: st, marking,
          defenseLine: line, passStyle: pass, falseNineId: f9 ? f9.id : null, ...uCondOpts,
        });
        for (const focus of ['Center', 'Wings']) {
          const sim = T.simulateMatchExpectation(uPow, oppPow, {
            isHome, neutral, focus, oppFocus, style: st, oppStyle, missMul, goalMul,
          });
          screenedCount++;
          best.push({ fk, xi, st, line, pass, focus, marking, falseNine: f9, uPow, xPts: sim.xPts, winPct: sim.winPct });
          best.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
          if (best.length > 2) best.pop();
        }
      }
      bestByStyle.push(...best);
    }
    bestByStyle.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
    bestByStyle.screenedCount = screenedCount;
    return bestByStyle;
  }

  function sampleWeightedStyleMC(aiProbs, rnd) {
    if (!Array.isArray(aiProbs) || !aiProbs.length) return 'Balanced';
    let tot = 0;
    for (let i = 0; i < aiProbs.length; i++) tot += Math.max(0, U.safeNum(aiProbs[i].probPct, 0));
    if (tot <= 0) return aiProbs[0].style || 'Balanced';
    let r = rnd() * tot;
    for (let i = 0; i < aiProbs.length; i++) {
      r -= Math.max(0, U.safeNum(aiProbs[i].probPct, 0));
      if (r <= 0) return aiProbs[i].style || 'Balanced';
    }
    return aiProbs[aiProbs.length - 1].style || 'Balanced';
  }

  function buildSyntheticOpponentPow(oppForm, avgForce, userTop11Avg, isOppHome, rnd, userTop11Field) {
    const shape = (C.FORMATION_SHAPE && C.FORMATION_SHAPE[oppForm]) || { D: 4, M: 3, A: 3 };
    const mods = (C.FORMATION_MODS && C.FORMATION_MODS[oppForm]) || { atkMod: 0, defMod: 0 };
    const jitter = () => 0.96 + rnd() * 0.08;
    const baseGk = avgForce * 1.03 * jitter();
    const dCnt = Math.min(5, shape.D || 4);
    const mCnt = Math.min(5, shape.M || 3);
    const aCnt = Math.min(3, shape.A || 3);
    const baseDef = (avgForce * 1.02 * dCnt * jitter()) / 5.0;
    const baseMid = (avgForce * 1.02 * mCnt * jitter() * 1.04) / 5.0;
    const baseAtk = (avgForce * 1.02 * aCnt * jitter()) / 3.0;

    let rawDef = baseDef;
    let rawMid = baseMid * (isOppHome ? 1.02 : 1.0);
    let rawAtk = baseAtk;

    const aiDet = T.predictAiTacticsDetail(U.fieldForce(avgForce), userTop11Field ?? U.fieldForce(userTop11Avg), isOppHome, []);
    const oppStyle = sampleWeightedStyleMC(aiDet.aiStyleProbs, rnd);
    const stKey = (typeof T.normalizeStyleKey === 'function') ? T.normalizeStyleKey(oppStyle) : 'balanced';
    const stCfg = C.STYLE_EFFECTS && C.STYLE_EFFECTS[stKey];
    let stCard = 1.0;
    let convBonus = 0.0;
    if (stCfg) {
      const fit = 0.72 + rnd() * 0.36;
      const [dM, mM, aM] = stCfg.sec;
      rawDef *= 1.0 + (dM > 0 ? dM * fit : dM);
      rawMid *= 1.0 + (mM > 0 ? mM * fit : mM);
      rawAtk *= 1.0 + (aM > 0 ? aM * fit : aM);
      stCard = 1.0 + stCfg.card;
    } else if (stKey === 'offensive') {
      rawAtk *= 1.08; rawDef *= 0.92;
    } else if (stKey === 'defensive') {
      rawAtk *= 0.92; rawDef *= 1.08;
    } else if (stKey === 'counter') {
      rawMid *= 0.94;
      convBonus = 0.08;
    }

    const clampCap = (val, b) => (b > 0 ? U.clamp(val, b * 0.92, b * 1.08) : val);
    rawDef = clampCap(rawDef, baseDef);
    rawMid = clampCap(rawMid, baseMid);
    rawAtk = clampCap(rawAtk, baseAtk);
    const oppFocus = rnd() < 0.42 ? 'Wings' : 'Center';
    const atkCenter = clampCap(rawAtk * (0.8 + 0.2 * (mCnt > 0 ? (baseMid * 5 / mCnt) / Math.max(1, baseAtk * 3 / aCnt) : 1.0)), baseAtk);
    const atkWings = clampCap(rawAtk * 1.02, baseAtk);
    const shooterV = avgForce * 1.06;
    const oppAtkFinal = oppFocus === 'Wings' ? atkWings : atkCenter;
    const engScaleRatio = (C._activeRealScale && avgForce > 0)
      ? Math.max(1, Math.round(avgForce > 99 ? (85 + (avgForce - 99) * 15) : U.fromScale100(avgForce, C._activeFieldCurve || 2))) / avgForce
      : 1.0;

    return {
      oppStyle,
      oppFocus,
      pow: {
        GK: baseGk,
        DEF: rawDef,
        MID: rawMid,
        ATK: oppAtkFinal,
        atkCenter,
        atkWings,
        shooterVal: shooterV,
        engineSec: {
          GK: baseGk * engScaleRatio,
          DEF: rawDef * engScaleRatio,
          MID: rawMid * engScaleRatio,
          ATK: oppAtkFinal * engScaleRatio,
          atkCenter: atkCenter * engScaleRatio,
          atkWings: atkWings * engScaleRatio,
          shooterVal: shooterV * engScaleRatio,
        },
        gkSaveMul: 1.03,
        finBonusMul: 1.025,
        conversionMul: 0.965 * U.clamp((1.0 + convBonus) * 1.025, 0.88, 1.12),
        redMarkMul: 0.50,
        yellowMarkAdd: 10,
        secondYellowProb: 0.60,
        captainCardCutPct: 5,
        styleCard: stCard,
        atkMod: mods.atkMod,
        defMod: mods.defMod,
      },
    };
  }

  /**
   * Monte Carlo Universal Skuad (v8.15.0):
   * Menguji seluruh formasi terhadap skuad spesifik user (Force, Posisi, Adaptasi ap/apv, Skill, Kaki, Energy, Mood, Chemistry)
   * melawan ratusan lawan acak (11 formasi populer × 3 level Force Lemah/Sepadan/Kuat × Home/Away).
   */
  function runUniversalFormationMonteCarlo(roster, opts = {}) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const list = Array.isArray(roster) ? roster : [];
    if (!list.length) {
      return { iterationsPerForm: 0, totalMatches: 0, elapsedMs: 0, comparisonVerdict: classifyComparisonVerdict(null), scenarioBest: null, bestOverall: null, bestGreatFit: null, markingCompare: [], styleRankTop: [], rows: [] };
    }
    const prevRs = C._activeRealScale;
    const prevFc = C._activeFieldCurve;
    if (opts.realScale !== undefined) C._activeRealScale = Boolean(opts.realScale);
    if (opts.fieldCurve !== undefined) C._activeFieldCurve = U.safeInt(opts.fieldCurve, C._activeFieldCurve || 2);
    try {

    const iterationsPerForm = U.clamp(U.safeInt(opts.iterationsPerForm, 400), 50, 3000);
    const foreignCap = opts.foreignRule || U.safeInt(opts.foreignCap, 7);
    const userCountry = String(opts.userCountry || '');
    const repLevel = U.safeInt(opts.repLevel, 3);
    const rotationMode = Boolean(opts.rotationMode);
    const baseMarking = normalizeMarkKeyMC(opts.marking || 'Heavy');

    const healthy = list.filter(p => !p.injured && !p.suspended && !p.natDuty).sort((a, b) => (b.force || 0) - (a.force || 0));
    const topPool = healthy.length >= 11 ? healthy.slice(0, 11) : list.slice(0, 11);
    const userTop11Avg = topPool.length ? topPool.reduce((s, p) => s + U.safeNum(p.force, 20), 0) / topPool.length : 40;
    const userTop11Field = T.aiTopFieldAverage(list);

    const formKeys = [...Object.keys(C.FORMATIONS || {})];
    const actRaw = String(opts.activeFormationRaw || '').trim();
    if (actRaw && actRaw.includes('~') && !formKeys.includes(actRaw)) formKeys.push(actRaw);

    const xiMap = {};
    let maxScore = 0;
    for (const fk of formKeys) {
      const xi = T.solveBestXi(list, fk, foreignCap, userCountry, null, rotationMode, repLevel, true);
      if (!xi.valid) throw new Error('Tidak dapat membentuk XI lengkap sesuai batas yang tersedia. Periksa pemain, kiper dan kuota asing.');
      xiMap[fk] = xi;
      if (!xi.hasFormationBug && xi.totalScore > maxScore) maxScore = xi.totalScore;
    }

    const refOppXi = T.solveBestXi(list, '4-3-3', foreignCap, userCountry, null, false, repLevel, false);
    const refOppPow = T.computeEngineSectorPower(refOppXi, '4-3-3', { isHome: false, style: 'Balanced', marking: 'Heavy', cardMul: 1.0 });

    const universalLineups = {};
    for (const fk of formKeys) {
      const variants = searchLineupCandidates(list, fk, foreignCap, userCountry, null, rotationMode, repLevel, refOppPow,
        { isHome:true, neutral:false, oppFocus:'Center', oppStyle:'Balanced', missMul:1, uCondOpts:{cardMul:1, captainId:opts.captainId} });
      universalLineups[fk] = variants.length ? shortlistLineups(variants) : [xiMap[fk]];
    }

    const allStyles = (C.PLAY_STYLES_ALL || ['balanced', 'offensive', 'counter', 'defensive', 'possession', 'vertical', 'direct', 'highPress', 'counterPress', 'lowBlock'])
      .map(k => (typeof T.styleDisplayLabel === 'function' ? T.styleDisplayLabel(k) : k));
    const oppFormPool = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '5-3-2', '4-5-1', '3-2-2-3 WM', '3-4-1-2', '4-3-3 Tiki', '4-2-1-3 Gegen', '5-3-2 Catenaccio'];

    // Pre-generate jadwal lawan universal agar semua formasi diuji pada lawan yang sama (apple-to-apple!)
    function makeScenarios(seedOffset) {
    const rnd = makeRng((opts.seed || 20331130) ^ seedOffset);
    const scenarios = [];
    for (let it = 0; it < iterationsPerForm; it++) {
      const isHome = (it % 2 === 0);
      const tier = it % 3; // 0=weak, 1=equal, 2=strong
      const fDelta = tier === 0 ? (-8 + rnd() * 5) : (tier === 1 ? (-2 + rnd() * 4) : (3 + rnd() * 5));
      const oppForce = Math.max(10, userTop11Avg + fDelta);
      const oppForm = oppFormPool[Math.floor(rnd() * oppFormPool.length)];
      const oppBuilt = buildSyntheticOpponentPow(oppForm, oppForce, userTop11Avg, !isHome, rnd, userTop11Field);
      const oppRed = redProbForMC(oppBuilt.pow, 1.0);
      scenarios.push({ isHome, tier, oppStyle: oppBuilt.oppStyle, oppFocus: oppBuilt.oppFocus, oppPow: oppBuilt.pow, oppRed });
    }
    return scenarios;
    }
    const scenarios = makeScenarios(0);
    const validationScenarios = makeScenarios(0x3a8c7d21);

    function simOnScenarios(xi, fk, cfg, validate = false) {
      const samples = validate ? validationScenarios : scenarios;
      const f9Id = cfg.falseNine ? cfg.falseNine.id : null;
      const uPowH = T.computeEngineSectorPower(xi, fk, {
        isHome: true, crowdOver70: true, style: cfg.st, marking: cfg.marking,
        defenseLine: cfg.line, passStyle: cfg.pass, falseNineId: f9Id,
        skipRedMul: true, includeStyleFatigue: true, cardMul: 1.0, captainId: opts.captainId,
      });
      const uPowA = T.computeEngineSectorPower(xi, fk, {
        isHome: false, crowdOver70: true, style: cfg.st, marking: cfg.marking,
        defenseLine: cfg.line, passStyle: cfg.pass, falseNineId: f9Id,
        skipRedMul: true, includeStyleFatigue: true, cardMul: 1.0, captainId: opts.captainId,
      });
      const uRed = uPowH.redProb !== undefined ? uPowH.redProb : redProbForMC(uPowH, 1.0);
      // Reuse the same seed for every candidate to reduce ranking noise.
      const matchSeed = (opts.seed || 20331130) ^ 0x51f15e ^ (validate ? 0x2d4b6a71 : 0);
      const winOutcomes = validate ? [] : null;
      let wins = 0, draws = 0, losses = 0, totGf = 0, totGa = 0, cs = 0, uReds = 0;
      const tierStats = [{ w: 0, d: 0, n: 0 }, { w: 0, d: 0, n: 0 }, { w: 0, d: 0, n: 0 }];
      const venueStats = { home: { w: 0, d: 0, n: 0 }, away: { w: 0, d: 0, n: 0 } };
      for (let it = 0; it < samples.length; it++) {
        const sc = samples[it];
        const uPow = sc.isHome ? uPowH : uPowA;
        const uRates = computeSideLanceRatesMC(uPow, sc.oppPow, sc.isHome, false, cfg.focus, cfg.st, 1.0);
        const oRates = computeSideLanceRatesMC(sc.oppPow, uPow, !sc.isHome, false, sc.oppFocus, sc.oppStyle, 1.0);
        const res = simulateMatchOnceMC(uRates, oRates, uRed, sc.oppRed, trialRng(matchSeed, it));
        if (winOutcomes) winOutcomes.push(res.gf > res.ga ? 1 : 0);
        totGf += res.gf;
        totGa += res.ga;
        if (res.ga === 0) cs++;
        if (res.uRed) uReds++;
        tierStats[sc.tier].n++;
        const vSt = sc.isHome ? venueStats.home : venueStats.away;
        vSt.n++;
        if (res.gf > res.ga) { wins++; tierStats[sc.tier].w++; vSt.w++; }
        else if (res.gf === res.ga) { draws++; tierStats[sc.tier].d++; vSt.d++; }
        else losses++;
      }
      const N = samples.length;
      const calcWin = st => (st.n ? U.roundTo((st.w * 100) / st.n, 1) : 0);
      const calcXPts = st => (st.n ? U.roundTo((st.w * 3 + st.d) / st.n, 3) : 0);
      return {
        winPct: U.roundTo((wins * 100) / N, 1),
        winInterval95: winInterval(wins, N),
        _winOutcomes: winOutcomes,
        drawPct: U.roundTo((draws * 100) / N, 1),
        lossPct: U.roundTo((losses * 100) / N, 1),
        xPts: U.roundTo((wins * 3 + draws) / N, 3),
        xGF: U.roundTo(totGf / N, 2),
        xGA: U.roundTo(totGa / N, 2),
        csPct: U.roundTo((cs * 100) / N, 1),
        redPct: U.roundTo((uReds * 100) / N, 1),
        vsWeakWin: calcWin(tierStats[0]),
        vsEqualWin: calcWin(tierStats[1]),
        vsStrongWin: calcWin(tierStats[2]),
        vsWeakXPts: calcXPts(tierStats[0]),
        vsEqualXPts: calcXPts(tierStats[1]),
        vsStrongXPts: calcXPts(tierStats[2]),
        homeWinPct: calcWin(venueStats.home),
        awayWinPct: calcWin(venueStats.away),
        homeXPts: calcXPts(venueStats.home),
        awayXPts: calcXPts(venueStats.away),
        styleFit: uPowH.styleFit !== undefined ? uPowH.styleFit : 1.0,
      };
    }

    const screenedByForm = {};
    const rows = [];
    let universalCandidatesTested = 0;
    let tacticalConfigsScreened = 0, validationCandidates = 0;
    for (const fk of formKeys) {
      const shortlisted = universalLineups[fk];
      const tested = [];
      for (const candidateXi of shortlisted) {
        const configs = screenTacticalCombosMC(candidateXi, fk, refOppPow, {
          allStyles, isHome: true, neutral: false, baseMarking,
          oppFocus: 'Center', oppStyle: 'Balanced', missMul: 1.0, uCondOpts: { cardMul: 1.0, captainId: opts.captainId },
        });
        tacticalConfigsScreened += configs.screenedCount || 0;
        for (const cfg of configs) tested.push({ cfg, stats: simOnScenarios(candidateXi, fk, cfg) });
      }
      universalCandidatesTested += tested.length;
      tested.sort((a, b) => (b.stats.winPct - a.stats.winPct) || (b.stats.xPts - a.stats.xPts));
      const validated = tested.slice(0, 2).map(t => ({ cfg: t.cfg, stats: simOnScenarios(t.cfg.xi, fk, t.cfg, true) }));
      validationCandidates += validated.length;
      validated.sort((a, b) => (b.stats.winPct - a.stats.winPct) || (b.stats.xPts - a.stats.xPts));
      const bestCfg = validated[0]?.cfg || {
        fk, xi: xiMap[fk], st: 'Balanced', line: 'normal', pass: 'mixed', focus: 'Center', marking: baseMarking, falseNine: null,
      };
      const xi = bestCfg.xi;
      xiMap[fk] = xi;
      screenedByForm[fk] = tested.filter(t => t.cfg.xi === xi).map(t => t.cfg);
      const fitInfo = (typeof T.classifyFormationFit === 'function')
        ? T.classifyFormationFit(xi.totalScore, maxScore)
        : { fitPct: 100, fitTier: 'great', fitLabel: 'Great Fit' };
      const stats = validated[0]?.stats || simOnScenarios(xi, fk, bestCfg, true);
      const lineLbl = bestCfg.line === 'high' ? 'Tinggi' : (bestCfg.line === 'low' ? 'Rendah' : 'Normal');
      const passLbl = bestCfg.pass === 'short' ? 'Pendek' : (bestCfg.pass === 'long' ? 'Panjang' : 'Campur');
      rows.push({
        formation: fk,
        simulatedXi: xi,
        baseFormation: xi.baseFormation || fk.split('~')[0],
        isCustom: Boolean(xi.isCustom),
        avgScore: xi.avgScore,
        totalScore: xi.totalScore,
        sectors: xi.sectors || { GK: 0, DEF: 0, MID: 0, ATK: 0 },
        engineSectors: xi.engineSectors || xi.sectors || { GK: 0, DEF: 0, MID: 0, ATK: 0 },
        chemistry: xi.chemistry,
        wrongFootCount: xi.wrongFootCount,
        hasFormationBug: Boolean(xi.hasFormationBug),
        ...fitInfo,
        bestStyle: bestCfg.st,
        bestStyleFit: stats.styleFit,
        bestLine: bestCfg.line,
        bestPass: bestCfg.pass,
        bestLineLabel: lineLbl,
        bestPassLabel: passLbl,
        bestFocus: bestCfg.focus,
        bestMarking: bestCfg.marking,
        bestFalseNine: bestCfg.falseNine,
        winPct: stats.winPct,
        winInterval95: stats.winInterval95,
        _winOutcomes: stats._winOutcomes,
        drawPct: stats.drawPct,
        lossPct: stats.lossPct,
        xPts: stats.xPts,
        xGF: stats.xGF,
        xGA: stats.xGA,
        csPct: stats.csPct,
        redPct: stats.redPct,
        vsWeakWin: stats.vsWeakWin,
        vsEqualWin: stats.vsEqualWin,
        vsStrongWin: stats.vsStrongWin,
        vsWeakXPts: stats.vsWeakXPts,
        vsEqualXPts: stats.vsEqualXPts,
        vsStrongXPts: stats.vsStrongXPts,
        homeWinPct: stats.homeWinPct,
        awayWinPct: stats.awayWinPct,
        homeXPts: stats.homeXPts,
        awayXPts: stats.awayXPts,
      });
    }

    rows.sort((a, b) => {
      return (b.winPct - a.winPct) || (b.xPts - a.xPts);
    });

    const comparison = rows.length > 1 ? {
      first: rows[0].formation, second: rows[1].formation,
      ...pairedWinDifference(rows[0]._winOutcomes, rows[1]._winOutcomes),
    } : null;
    for (const row of rows) delete row._winOutcomes;
    const comparisonVerdict = classifyComparisonVerdict(comparison, PRACTICAL_WIN_DELTA_PTS);
    const topRow = rows[0] || null;
    const pickScenarioBest = (winKey, xPtsKey) => {
      if (!rows.length) return null;
      const r = rows.slice().sort((a, b) => (b[winKey] - a[winKey]) || (b[xPtsKey] - a[xPtsKey]) || (b.xPts - a.xPts))[0];
      return {
        formation: r.formation,
        bestStyle: r.bestStyle,
        winPct: r[winKey],
        xPts: r[xPtsKey],
        overallWinPct: r.winPct,
        deltaVsOverallBest: topRow ? U.roundTo(r[winKey] - topRow[winKey], 1) : 0,
      };
    };
    const scenarioBest = topRow ? {
      strong: pickScenarioBest('vsStrongWin', 'vsStrongXPts'),
      equal: pickScenarioBest('vsEqualWin', 'vsEqualXPts'),
      weak: pickScenarioBest('vsWeakWin', 'vsWeakXPts'),
      home: pickScenarioBest('homeWinPct', 'homeXPts'),
      away: pickScenarioBest('awayWinPct', 'awayXPts'),
    } : null;
    const markingCompare = [];
    const styleRankTop = [];
    if (topRow) {
      const topXi = xiMap[topRow.formation];
      for (const mk of MARKINGS_ALL) {
        const ms = simOnScenarios(topXi, topRow.formation, {
          st: topRow.bestStyle, line: topRow.bestLine, pass: topRow.bestPass,
          focus: topRow.bestFocus, marking: mk, falseNine: topRow.bestFalseNine,
        }, true);
        markingCompare.push({
          marking: mk, winPct: ms.winPct, drawPct: ms.drawPct, lossPct: ms.lossPct,
          xPts: ms.xPts, redPct: ms.redPct, xGF: ms.xGF, xGA: ms.xGA,
        });
      }
      const seenStyles = new Set();
      const topStyles = (screenedByForm[topRow.formation] || []).filter(x => {
        if (seenStyles.has(x.st)) return false;
        seenStyles.add(x.st); return true;
      }).slice(0, 5);
      for (const scfg of topStyles) {
        const ss = simOnScenarios(topXi, topRow.formation, scfg, true);
        styleRankTop.push({
          style: scfg.st, styleFit: ss.styleFit,
          line: scfg.line, pass: scfg.pass,
          lineLabel: scfg.line === 'high' ? 'Tinggi' : (scfg.line === 'low' ? 'Rendah' : 'Normal'),
          passLabel: scfg.pass === 'short' ? 'Pendek' : (scfg.pass === 'long' ? 'Panjang' : 'Campur'),
          focus: scfg.focus, marking: scfg.marking,
          winPct: ss.winPct, drawPct: ss.drawPct, lossPct: ss.lossPct,
          xPts: ss.xPts, redPct: ss.redPct,
        });
      }
      styleRankTop.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
    }

    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    // Stage-2 Hybrid Verification (simulateLancesCore-grade) untuk Top-5 kandidat
    let lancesVerification = null;
    if (opts.verifyLances !== false && rows.length > 0) {
      const top5Rows = rows.slice(0, 5);
      const userOrders = Array.isArray(opts.matchOrders) ? opts.matchOrders : [];
      lancesVerification = verifyTopCandidatesWithLances(top5Rows, (cand, it) => {
        const sc = validationScenarios[it % validationScenarios.length];
        const tacCfg = {
          st: cand.bestStyle, line: cand.bestLine, pass: cand.bestPass,
          focus: cand.bestFocus, marking: cand.bestMarking, falseNine: cand.bestFalseNine,
        };
        const uSide = buildLancesSideState(cand.simulatedXi, cand.formation, tacCfg, {
          isHome: sc.isHome, neutral: false, cardMul: 1.0, energyMul: 1.0,
          captainId: opts.captainId, repLevel, matchOrders: userOrders,
        });
        const oSide = buildLancesSideState(null, '4-3-3', {
          st: sc.oppStyle, focus: sc.oppFocus, marking: 'Heavy',
        }, {
          isHome: !sc.isHome, neutral: false, precomputedPow: sc.oppPow, cardMul: 1.0, energyMul: 1.0,
        });
        return { isHome: sc.isHome, userSide: uSide, oppSide: oSide, missMul: 1.0, goalMul: 1.0 };
      }, { runsPerCandidate: Math.min(240, iterationsPerForm), seed: (opts.seed || 20331130) ^ 0x19a4f, matchOrders: userOrders });
    }
    return {
      iterationsPerForm,
      totalMatches: (universalCandidatesTested + validationCandidates + markingCompare.length + styleRankTop.length) * iterationsPerForm,
      formationsScreened: formKeys.length,
      formationsValidated: rows.length,
      comparison,
      comparisonVerdict,
      scenarioBest,
      tacticalConfigsScreened,
      monteCarloCandidates: universalCandidatesTested,
      validationCandidates,
      lineupCandidatesTested: Object.values(universalLineups).reduce((n, x) => n + x.length, 0),
      elapsedMs: Math.round((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0),
      bestOverall: rows[0] || null,
      bestGreatFit: rows.find(r => r.fitTier === 'great' && !r.hasFormationBug) || rows[0] || null,
      markingCompare,
      styleRankTop,
      lancesVerification,
      rows,
    };
    } finally {
      C._activeRealScale = prevRs;
      C._activeFieldCurve = prevFc;
    }
  }

  /**
   * Monte Carlo Khusus Lawan War Room (v8.15.0):
   * Menguji kandidat formasi & gaya main paling efektif melawan XI & probabilitas gaya AI lawan tertentu.
   */
  function runMatchupMonteCarlo(userRoster, oppXi, opts = {}) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const list = Array.isArray(userRoster) ? userRoster : [];
    if (!list.length || !oppXi) {
      return { iterations: 0, elapsedMs: 0, best: null, warRecMc: null, candidates: [], markingCompare: [], styleCompareMc: [], aiStyleProbs: [] };
    }
    const prevRs = C._activeRealScale;
    const prevFc = C._activeFieldCurve;
    if (opts.realScale !== undefined) C._activeRealScale = Boolean(opts.realScale);
    if (opts.fieldCurve !== undefined) C._activeFieldCurve = U.safeInt(opts.fieldCurve, C._activeFieldCurve || 2);
    try {

    const iterations = U.clamp(U.safeInt(opts.iterations, 1000), 200, 5000);
    const isHome = opts.isHome !== undefined ? Boolean(opts.isHome) : true;
    const neutral = Boolean(opts.neutral);
    const foreignCap = opts.foreignRule || U.safeInt(opts.foreignCap, 7);
    const userCountry = String(opts.userCountry || '');
    const repLevel = U.safeInt(opts.repLevel, 3);
    const safeRotate = Boolean(opts.safeRotate);
    const baseMarking = normalizeMarkKeyMC(opts.recMarking || opts.marking || 'Heavy');
    const condF = (opts.condFactors && typeof opts.condFactors === 'object') ? opts.condFactors : {};
    const missMul = U.safeNum(condF.missMul, 1.0);
    const goalMul = U.safeNum(condF.goalMul, 1.0);
    const uCondOpts = {
      altHit: U.safeNum(condF.altHit, 0),
      energyMul: U.safeNum(condF.userEnergyMul, 1.0),
      cardMul: condF.userCardMul !== undefined ? condF.userCardMul : 1.0,
      captainId: opts.captainId,
      ...(opts.morale !== undefined && opts.morale !== null ? { morale: U.safeNum(opts.morale, 0) } : {}),
    };
    const oCondOpts = {
      altHit: U.safeNum(condF.altHit, 0),
      energyMul: U.safeNum(condF.oppEnergyMul, 1.0),
      cardMul: condF.oppCardMul !== undefined ? condF.oppCardMul : 1.0,
    };

    let excludeIds = null;
    if (opts.excludeIds instanceof Set && opts.excludeIds.size) {
      if (list.filter(p => !p.injured && !p.suspended && !p.natDuty && !opts.excludeIds.has(p.id)).length >= 14) {
        excludeIds = opts.excludeIds;
      }
    } else if (Array.isArray(opts.excludeIds) && opts.excludeIds.length) {
      const candSet = new Set(opts.excludeIds);
      if (list.filter(p => !p.injured && !p.suspended && !p.natDuty && !candSet.has(p.id)).length >= 14) {
        excludeIds = candSet;
      }
    } else if (safeRotate) {
      const availNonYellow = list.filter(p => !p.injured && !p.suspended && !p.natDuty && !p.yellowRisk);
      if (availNonYellow.length >= 14) {
        excludeIds = new Set(list.filter(p => p.yellowRisk).map(p => p.id));
      }
    }

    const allFormKeys = [...Object.keys(C.FORMATIONS || {})];
    const actRaw = String(opts.activeFormationRaw || '').trim();
    if (actRaw && actRaw.includes('~') && !allFormKeys.includes(actRaw)) allFormKeys.push(actRaw);

    let maxFormScore = 0;
    const xiAll = {};
    for (const fk of allFormKeys) {
      const xi = T.solveBestXi(list, fk, foreignCap, userCountry, excludeIds, safeRotate, repLevel, true);
      if (!xi.valid) throw new Error('Tidak dapat membentuk XI lengkap sesuai batas yang tersedia. Periksa pemain, kiper dan kuota asing.');
      xiAll[fk] = xi;
      if (!xi.hasFormationBug && xi.totalScore > maxFormScore) maxFormScore = xi.totalScore;
    }

    // Screen every official formation plus the active custom formation.
    const candForms = allFormKeys.filter(f => xiAll[f] && xiAll[f].valid);

    const healthy = list.filter(p => !p.injured && !p.suspended && !p.natDuty).sort((a, b) => (b.force || 0) - (a.force || 0));
    const top11 = healthy.length >= 11 ? healthy.slice(0, 11) : list.slice(0, 11);
    const userTop11 = top11.length ? top11.reduce((s, p) => s + U.safeNum(p.force, 20), 0) / top11.length : 40;
    const oppAvg = U.safeNum(oppXi.avgScore, 20);
    const oppPlayers = Array.isArray(oppXi.xi) ? oppXi.xi.map(x => x.player || x) : [];
    const oppAiPlayers = T.aiTopPlayers(oppXi.aiRoster?.length ? oppXi.aiRoster : oppPlayers);
    const aiInfo = T.predictAiTacticsDetail(T.aiTopFieldAverage(oppAiPlayers) ?? U.fieldForce(oppAvg), T.aiTopFieldAverage(list) ?? U.fieldForce(userTop11), !isHome, oppAiPlayers);
    const aiProbs = Array.isArray(aiInfo.aiStyleProbs) && aiInfo.aiStyleProbs.length
      ? aiInfo.aiStyleProbs
      : [{ style: aiInfo.aiStyle || 'Balanced', probPct: 100 }];
    const oppFocus = aiInfo.aiFocus || 'Center';
    const oppForm = oppXi.formation || '4-4-2';

    const oppPowScreen = {};
    const oppPowMc = {};
    const oppPowLosing = {};
    for (const ap of aiProbs) {
      oppPowScreen[ap.style] = T.computeEngineSectorPower(oppXi, oppForm, {
        isHome: !isHome, neutral, crowdOver70: true, style: ap.style, marking: 'Heavy', ...oCondOpts,
      });
      oppPowMc[ap.style] = T.computeEngineSectorPower(oppXi, oppForm, {
        isHome: !isHome, neutral, crowdOver70: true, style: ap.style, marking: 'Heavy', skipRedMul: true, ...oCondOpts,
      });
      oppPowLosing[ap.style] = T.computeEngineSectorPower(oppXi, oppForm, {
        isHome: !isHome, neutral, crowdOver70: true, style: ap.style, marking: 'Heavy', skipRedMul: true,
        secondHalf: true, losing: true, ...oCondOpts,
      });
    }

    const allStyles = (C.PLAY_STYLES_ALL || ['balanced', 'offensive', 'counter', 'defensive', 'possession', 'vertical', 'direct', 'highPress', 'counterPress', 'lowBlock'])
      .map(k => (typeof T.styleDisplayLabel === 'function' ? T.styleDisplayLabel(k) : k));
    const mainOppPow = oppPowScreen[aiInfo.aiStyle] || Object.values(oppPowScreen)[0];

    const matchupLineups = {};
    for (const fk of candForms) {
      const variants = searchLineupCandidates(list, fk, foreignCap, userCountry, excludeIds, safeRotate, repLevel, mainOppPow,
        { isHome, neutral, oppFocus, oppStyle:aiInfo.aiStyle, missMul, goalMul, uCondOpts });
      matchupLineups[fk] = variants.length ? shortlistLineups(variants) : [xiAll[fk]];
    }

    const comboDefs = [];
    let tacticalConfigsScreened = 0;
    const screenedByForm = {};
    for (const fk of candForms) {
      screenedByForm[fk] = [];
      for (const xi of matchupLineups[fk]) {
        const refined = screenTacticalCombosMC(xi, fk, mainOppPow, {
          allStyles, isHome, neutral, baseMarking,
          oppFocus, oppStyle: aiInfo.aiStyle, missMul, goalMul, uCondOpts,
        });
        tacticalConfigsScreened += refined.screenedCount || 0;
        screenedByForm[fk].push(...refined);
        comboDefs.push(...refined);
      }
    }

    // Sertakan kandidat analitik War Room dalam perbandingan Monte Carlo.
    const recForm = opts.recFormation && xiAll[opts.recFormation] ? opts.recFormation : null;
    if (recForm) {
      // Reuse the actual analytic XI; recomputing it can change exclusions or quota.
      const recXi = opts.recXi;
      const byId = new Map(list.map(p => [String(p.id), p]));
      const recItems = Array.isArray(recXi?.xi) ? recXi.xi : [];
      const ids = recItems.map(item => String(item?.player?.id));
      const recPlayers = ids.map(id => byId.get(id));
      const recForeign = recPlayers.filter(p => p && (foreignCap && typeof foreignCap === 'object'
        ? T.isForeignForRule(p, foreignCap)
        : Boolean(userCountry && p.nationality && p.nationality !== userCountry))).length;
      const recCap = U.safeInt(xiAll[recForm].starterForeignCap, U.safeInt(opts.foreignCap, 7));
      const reusable = recXi?.formation === recForm && recItems.length === 11 && new Set(ids).size === 11
        && recPlayers.every(p => p && !p.injured && !p.suspended && !p.natDuty && (!excludeIds || !excludeIds.has(p.id)))
        && recForeign <= recCap
        && recPlayers.filter(p => String(p.pos || '').toUpperCase() === 'G').length === 1
        && recItems.some((item, i) => item.sectorCode === 'G' && String(recPlayers[i].pos || '').toUpperCase() === 'G');
      const rXi = reusable ? { ...recXi, xi: recItems.map(item => ({ ...item, player: byId.get(String(item.player.id)) })) }
        : T.solveBestXi(list, recForm, foreignCap, userCountry, excludeIds, safeRotate, repLevel, true);
      const rSt = opts.recStyle || 'Balanced';
      const rLine = (typeof T.normalizeDefenseLine === 'function') ? T.normalizeDefenseLine(opts.recLine) : (opts.recLine || 'normal');
      const rPass = (typeof T.normalizePassStyle === 'function') ? T.normalizePassStyle(opts.recPass) : (opts.recPass || 'mixed');
      const rFocus = opts.recFocus || 'Center';
      const rMark = normalizeMarkKeyMC(opts.recMarking || 'Heavy');
      const rF9Id = opts.recFalseNineId || null;
      let rF9Obj = null;
      if (rF9Id && Array.isArray(rXi.xi)) {
        const hit = rXi.xi.find(x => x && x.player && x.player.id === rF9Id);
        if (hit) rF9Obj = { id: hit.player.id, name: hit.player.name, pos: hit.player.pos };
      }
      const matchIdx = comboDefs.findIndex(c => (
        c.fk === recForm && c.xi.xi.every((item, i) => item.player.id === rXi.xi[i]?.player.id)
        && c.st === rSt && c.line === rLine && c.pass === rPass
        && c.focus === rFocus && c.marking === rMark
        && ((c.falseNine ? c.falseNine.id : null) === (rF9Obj ? rF9Obj.id : null))
      ));
      if (matchIdx >= 0) {
        comboDefs[matchIdx].isWarRec = true;
      } else {
        comboDefs.push({
          fk: recForm, xi: rXi, st: rSt, line: rLine, pass: rPass, focus: rFocus,
          marking: rMark, falseNine: rF9Obj, isWarRec: true,
        });
      }
    }

    const rnd = makeRng(opts.seed || 20331201);
    const rolledOppStyles = new Array(iterations);
    for (let it = 0; it < iterations; it++) {
      rolledOppStyles[it] = sampleWeightedStyleMC(aiProbs, rnd);
    }

    const validationStyleRng = makeRng((opts.seed || 20331201) ^ 0x3a8c7d21);
    const validationOppStyles = Array.from({length: iterations}, () => sampleWeightedStyleMC(aiProbs, validationStyleRng));

    function simComboMc(cb, validate = false) {
      const f9Id = cb.falseNine ? cb.falseNine.id : null;
      const uPowMC = T.computeEngineSectorPower(cb.xi, cb.fk, {
        isHome, neutral, crowdOver70: true, style: cb.st, marking: cb.marking,
        defenseLine: cb.line, passStyle: cb.pass, falseNineId: f9Id,
        skipRedMul: true, includeStyleFatigue: true, ...uCondOpts,
      });
      const uPowLosing = T.computeEngineSectorPower(cb.xi, cb.fk, {
        isHome, neutral, crowdOver70: true, style: cb.st, marking: cb.marking,
        defenseLine: cb.line, passStyle: cb.pass, falseNineId: f9Id,
        skipRedMul: true, includeStyleFatigue: true, secondHalf: true, losing: true, ...uCondOpts,
      });
      const uRed = uPowMC.redProb !== undefined ? uPowMC.redProb : redProbForMC(uPowMC, U.safeNum(condF.userCardMul, 1.0));
      const fitInfo = (typeof T.classifyFormationFit === 'function')
        ? T.classifyFormationFit(cb.xi.totalScore, maxFormScore)
        : { fitPct: 100, fitTier: 'great', fitLabel: 'Great Fit' };

      const pairRates = {};
      for (const ap of aiProbs) {
        const oP = oppPowMc[ap.style];
        pairRates[ap.style] = {
          u: computeSideLanceRatesMC(uPowMC, oP, isHome, neutral, cb.focus, cb.st, missMul, goalMul),
          o: computeSideLanceRatesMC(oP, uPowMC, !isHome, neutral, oppFocus, ap.style, missMul, goalMul),
          oRed: oP.redProb !== undefined ? oP.redProb : redProbForMC(oP, U.safeNum(condF.oppCardMul, 1.0)),
          secondHalfRates: {
            userBehind: {
              u: computeSideLanceRatesMC(uPowLosing, oP, isHome, neutral, cb.focus, cb.st, missMul, goalMul),
              o: computeSideLanceRatesMC(oP, uPowLosing, !isHome, neutral, oppFocus, ap.style, missMul, goalMul),
            },
            oppBehind: {
              u: computeSideLanceRatesMC(uPowMC, oppPowLosing[ap.style], isHome, neutral, cb.focus, cb.st, missMul, goalMul),
              o: computeSideLanceRatesMC(oppPowLosing[ap.style], uPowMC, !isHome, neutral, oppFocus, ap.style, missMul, goalMul),
            },
          },
        };
      }

      const matchSeed = (opts.seed || 20331201) ^ 0x51f15e ^ (validate ? 0x2d4b6a71 : 0);
      const winOutcomes = validate ? [] : null;
      let wins = 0, draws = 0, losses = 0, totGf = 0, totGa = 0, cs = 0, btts = 0, uReds = 0, oReds = 0;
      const scoreCounts = Object.create(null);

      for (let it = 0; it < iterations; it++) {
        const ost = validate ? validationOppStyles[it] : rolledOppStyles[it];
        const pr = pairRates[ost];
        const mRes = simulateMatchOnceMC(pr.u, pr.o, uRed, pr.oRed, trialRng(matchSeed, it), opts.repLevel, oppXi.repLevel, pr.secondHalfRates);
        if (winOutcomes) winOutcomes.push(mRes.gf > mRes.ga ? 1 : 0);
        totGf += mRes.gf;
        totGa += mRes.ga;
        if (mRes.ga === 0) cs++;
        if (mRes.gf > 0 && mRes.ga > 0) btts++;
        if (mRes.uRed) uReds++;
        if (mRes.oRed) oReds++;
        const skey = mRes.gf + '-' + mRes.ga;
        scoreCounts[skey] = (scoreCounts[skey] || 0) + 1;
        if (mRes.gf > mRes.ga) wins++;
        else if (mRes.gf === mRes.ga) draws++;
        else losses++;
      }

      const topScores = Object.entries(scoreCounts)
        .map(([score, cnt]) => ({ score, pct: U.roundTo((cnt * 100) / iterations, 1) }))
        .sort((a, b) => b.pct - a.pct)
        .slice(0, 3);

      const lineLbl = cb.line === 'high' ? 'Tinggi' : (cb.line === 'low' ? 'Rendah' : 'Normal');
      const passLbl = cb.pass === 'short' ? 'Pendek' : (cb.pass === 'long' ? 'Panjang' : 'Campur');
      return {
        formation: cb.fk,
        simulatedXi: cb.xi,
        baseFormation: cb.xi.baseFormation || cb.fk.split('~')[0],
        style: cb.st,
        styleFit: uPowMC.styleFit !== undefined ? uPowMC.styleFit : 1.0,
        line: cb.line,
        pass: cb.pass,
        lineLabel: lineLbl,
        passLabel: passLbl,
        focus: cb.focus,
        marking: cb.marking,
        falseNine: cb.falseNine || null,
        isWarRec: Boolean(cb.isWarRec),
        ...fitInfo,
        avgScore: cb.xi.avgScore,
        wrongFootCount: cb.xi.wrongFootCount,
        winPct: U.roundTo((wins * 100) / iterations, 1),
        winInterval95: winInterval(wins, iterations),
        _winOutcomes: winOutcomes,
        drawPct: U.roundTo((draws * 100) / iterations, 1),
        lossPct: U.roundTo((losses * 100) / iterations, 1),
        xPts: U.roundTo((wins * 3 + draws) / iterations, 3),
        xGF: U.roundTo(totGf / iterations, 2),
        xGA: U.roundTo(totGa / iterations, 2),
        csPct: U.roundTo((cs * 100) / iterations, 1),
        bttsPct: U.roundTo((btts * 100) / iterations, 1),
        redPct: U.roundTo((uReds * 100) / iterations, 1),
        oppRedPct: U.roundTo((oReds * 100) / iterations, 1),
        topScores,
      };
    }

    const screening = comboDefs.map(cb => ({ cb, result: simComboMc(cb) }));
    screening.sort((a, b) => (b.result.winPct - a.result.winPct) || (b.result.xPts - a.result.xPts));
    const finalists = pickFormationFinalists(screening);
    const results = finalists.map(x => simComboMc(x.cb, true));
    results.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
    const warRecMc = results.find(r => r.isWarRec) || null;
    const best = results[0] || null;
    // Show the strongest validated candidate from every formation.
    const seenForms = new Set();
    const formationResults = results.filter(r => {
      if (seenForms.has(r.formation)) return false;
      seenForms.add(r.formation); return true;
    });
    const comparison = formationResults.length > 1 ? {
      first: formationResults[0].formation, second: formationResults[1].formation,
      ...pairedWinDifference(formationResults[0]._winOutcomes, formationResults[1]._winOutcomes),
    } : null;
    for (const result of results) delete result._winOutcomes;

    const markingCompare = [];
    const styleCompareMc = [];
    if (best) {
      const bestXi = best.simulatedXi;
      for (const mk of MARKINGS_ALL) {
        const ms = simComboMc({
          fk: best.formation, xi: bestXi, st: best.style, line: best.line, pass: best.pass,
          focus: best.focus, marking: mk, falseNine: best.falseNine, isWarRec: false,
        }, true);
        markingCompare.push({
          marking: mk, winPct: ms.winPct, drawPct: ms.drawPct, lossPct: ms.lossPct,
          xPts: ms.xPts, redPct: ms.redPct, xGF: ms.xGF, xGA: ms.xGA,
        });
      }
      const selectedIds = bestXi.xi.map(x => x.player.id).join('|');
      const styleSeen = new Set();
      const topStCands = (screenedByForm[best.formation] || []).filter(x => {
        if (x.xi.xi.map(y => y.player.id).join('|') !== selectedIds || styleSeen.has(x.st)) return false;
        styleSeen.add(x.st); return true;
      }).slice(0, 5);
      for (const scb of topStCands) {
        const ss = simComboMc(scb, true);
        styleCompareMc.push({
          style: ss.style, styleFit: ss.styleFit, lineLabel: ss.lineLabel, passLabel: ss.passLabel,
          focus: ss.focus, marking: ss.marking,
          winPct: ss.winPct, drawPct: ss.drawPct, lossPct: ss.lossPct, xPts: ss.xPts, redPct: ss.redPct,
        });
      }
      styleCompareMc.sort((a, b) => (b.winPct - a.winPct) || (b.xPts - a.xPts));
    }

    // Stage-2 Hybrid Verification (simulateLancesCore-grade) untuk Top-5 kandidat matchup
    let lancesVerification = null;
    if (opts.verifyLances !== false && formationResults.length > 0) {
      const top5F = formationResults.slice(0, 5);
      const userOrders = Array.isArray(opts.matchOrders) ? opts.matchOrders : [];
      const uSideCache = new Map();
      const oSideCache = new Map();
      lancesVerification = verifyTopCandidatesWithLances(top5F, (cand, it) => {
        const ost = validationOppStyles[it % validationOppStyles.length];
        const uKey = `${cand.formation}|${cand.style}|${cand.line}|${cand.pass}|${cand.focus}|${cand.marking}|${cand.falseNine ? cand.falseNine.id : ''}`;
        let uSide = uSideCache.get(uKey);
        if (!uSide) {
          uSide = buildLancesSideState(cand.simulatedXi, cand.formation, {
            st: cand.style, line: cand.line, pass: cand.pass, focus: cand.focus,
            marking: cand.marking, falseNine: cand.falseNine,
          }, {
            isHome, neutral, cardMul: U.safeNum(condF.userCardMul, 1.0),
            energyMul: U.safeNum(condF.userEnergyMul, 1.0),
            altHit: U.safeNum(condF.altHit, 0),
            captainId: opts.captainId, morale: opts.morale,
            repLevel: opts.repLevel, matchOrders: userOrders,
          });
          uSideCache.set(uKey, uSide);
        }
        let oSide = oSideCache.get(ost);
        if (!oSide) {
          oSide = buildLancesSideState(oppXi, oppForm, {
            st: ost, focus: oppFocus, marking: 'Heavy',
          }, {
            isHome: !isHome, neutral, precomputedPow: oppPowMc[ost],
            cardMul: U.safeNum(condF.oppCardMul, 1.0),
            energyMul: U.safeNum(condF.oppEnergyMul, 1.0),
            repLevel: oppXi.repLevel,
          });
          oSideCache.set(ost, oSide);
        }
        return { isHome, userSide: uSide, oppSide: oSide, missMul, goalMul };
      }, { runsPerCandidate: Math.min(360, iterations), seed: (opts.seed || 20331201) ^ 0x19a4f, matchOrders: userOrders });
    }
    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      iterations,
      combosTested: comboDefs.length,
      tacticalConfigsScreened,
      lineupCandidatesTested: Object.values(matchupLineups).reduce((n, x) => n + x.length, 0),
      finalistCount: finalists.length,
      formationsScreened: candForms.length,
      formationsValidated: formationResults.length,
      comparison,
      searchScope: 'all-formations-multiple-lineups-two-candidates-per-style-independent-validation-lances-top5',
      elapsedMs: Math.round(t1 - t0),
      aiStyleProbs: aiProbs,
      best,
      warRecMc,
      candidates: formationResults,
      markingCompare,
      styleCompareMc,
      lancesVerification,
    };
    } finally {
      C._activeRealScale = prevRs;
      C._activeFieldCurve = prevFc;
    }
  }

  LF.quant = {
    PRACTICAL_WIN_DELTA_PTS,
    makeRng,
    winInterval,
    pairedWinDifference,
    classifyComparisonVerdict,
    pickFormationFinalists,
    fastGoalMultiplier,
    fastMatchXg,
    sampleFastPoisson,
    compareLeagueRows,
    comparePlHead,
    compareLeagueHead,
    simulateMatchOnceMC,
    buildLancesSideState,
    simulateLancesOnce,
    verifyTopCandidatesWithLances,
    scaleSectorPow,
    runLeagueMonteCarlo,
    runGroupTournamentMonteCarlo,
    runWonderkidFarmSim,
    runTransferPortfolioOpt,
    runUniversalFormationMonteCarlo,
    screenTacticalCombosMC,
    searchLineupCandidates,
    shortlistLineups,
    runMatchupMonteCarlo,
  };

  if (typeof window !== 'undefined') {
    let _worker = null;
    let _workerFailed = false;
    let _nextReq = 1;
    const _pending = new Map();

    function stopWorker(message, permanent = false) {
      const worker = _worker;
      _worker = null;
      if (permanent) _workerFailed = true;
      if (worker) { try { worker.terminate(); } catch (_) {} }
      const waiting = Array.from(_pending.values());
      _pending.clear();
      for (const entry of waiting) entry.reject(new Error(message));
    }

    function getWorker() {
      if (_workerFailed || typeof Worker === 'undefined' || (typeof location !== 'undefined' && location.protocol === 'file:')) return null;
      if (!_worker) {
        try {
          const worker = new Worker('./js/worker/quant_worker.js');
          _worker = worker;
          worker.onmessage = (ev) => {
            if (_worker !== worker) return;
            const msg = ev && ev.data;
            if (!msg || !msg.reqId) return;
            const entry = _pending.get(msg.reqId);
            if (!entry) return;
            _pending.delete(msg.reqId);
            if (msg.ok) entry.resolve(msg.result);
            else entry.reject(new Error(msg.error || 'Worker quant error'));
          };
          worker.onerror = () => {
            if (_worker !== worker) return;
            stopWorker('Worker simulasi gagal. Muat ulang halaman lalu coba lagi.', true);
          };
          worker.onmessageerror = () => {
            if (_worker === worker) stopWorker('Hasil simulasi tidak dapat dibaca. Muat ulang halaman lalu coba lagi.', true);
          };
        } catch (_) {
          _workerFailed = true;
          return null;
        }
      }
      return _worker;
    }

    root.LFQuantRunner = {
      isWorkerSupported() {
        return typeof Worker !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:';
      },
      run(cmd, ...args) {
        const w = getWorker();
        if (!w) {
          return Promise.reject(new Error('Worker simulasi tidak tersedia. Buka situs melalui Chrome atau muat ulang halaman.'));
        }
        return new Promise((resolve, reject) => {
          const reqId = _nextReq++;
          const timer = setTimeout(() => {
            if (_pending.has(reqId)) {
              stopWorker('Simulasi terlalu lama. Coba ulangi dengan jumlah simulasi lebih kecil.');
            }
          }, 180000);
          _pending.set(reqId, {
            resolve: (res) => { clearTimeout(timer); resolve(res); },
            reject: (err) => { clearTimeout(timer); reject(err); },
          });
          try {
            w.postMessage({ reqId, cmd, args });
          } catch (err) {
            clearTimeout(timer);
            _pending.delete(reqId);
            reject(new Error('Data simulasi tidak dapat dikirim ke worker. Muat ulang halaman lalu coba lagi.'));
          }
        });
      },
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
