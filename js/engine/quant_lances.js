/**
 * LigaFoot Optimizer — Stage-2 Hybrid Lances Match Verifier (R3 split from quant.js)
 * Diekstrak dari js/engine/quant.js tanpa perubahan logika.
 * Wajib dimuat SETELAH js/engine/quant.js.
 */
(function (root) {
  'use strict';
  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const T = LF.tactics;
  const Q = LF.quant;
  const { gapDampMC, trialRng } = Q._helpers;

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


  Object.assign(Q, {
    buildLancesSideState,
    simulateLancesOnce,
    verifyTopCandidatesWithLances,
  });
})(typeof window !== 'undefined' ? window : globalThis);
