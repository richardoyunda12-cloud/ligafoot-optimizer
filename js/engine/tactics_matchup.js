/**
 * LigaFoot Optimizer — Matchup Recommender, Squad Impact & Transfer Policy (R3 split from tactics.js)
 * Wajib dimuat SETELAH js/engine/tactics.js.
 */
(function (root) {
  'use strict';
  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const T = LF.tactics;
  const { adaptStage, adaptedPos, adaptingPos, aiTopFieldAverage, aiTopPlayers, computeEngineSectorPower, evaluateLinePassCombos, isPlayerStar, normalizeStyleKey, optimizeCustomSlots, predictAiTacticsDetail, resolveFormationSpec, resolveMatchCondFactors, simulateMatchExpectation, solveBestXi, styleDisplayLabel } = T;
  const { normalizeSlotCode } = T._internal;

  function recommendMatchupForOpponent(
    userRoster, oppXi, isHome, isKnockout, isBig,
    foreignCap = 7, userCountry = '', activeFormation = '4-3-3',
    yellowIds = null, safeRotate = false, repLevel = 3,
    autoCond = null, activeFormationRaw = null, isNeutral = false, captainId = null
  ) {
    const oppAvg = U.safeNum(oppXi && oppXi.avgScore, 20.0);
    const oppXiPlayers = (oppXi && Array.isArray(oppXi.xi)) ? oppXi.xi.map(x => x.player || x) : [];
    const oppAiPlayers = aiTopPlayers(oppXi?.aiRoster?.length ? oppXi.aiRoster : oppXiPlayers);
    const ySet = yellowIds ? new Set(yellowIds) : new Set();
    const neutral = Boolean(isNeutral);

    let excludeForRec = null;
    if (safeRotate && ySet.size) {
      const availNonYellow = (userRoster || []).filter(p => !p.injured && !p.suspended && !ySet.has(p.id));
      if (availNonYellow.length >= 14) {
        excludeForRec = ySet;
      }
    }

    const rawActiveKey = activeFormationRaw || activeFormation || '4-3-3';
    const eligibleXi = solveBestXi(userRoster, rawActiveKey, foreignCap, userCountry, excludeForRec, safeRotate, repLevel);
    if (!eligibleXi.valid || (oppXi && oppXi.valid === false)) return null;
    const actSpec = resolveFormationSpec(rawActiveKey);
    const condF = resolveMatchCondFactors(autoCond, isHome, neutral);
    const uCondOpts = {
      altHit: condF.altHit,
      energyMul: condF.userEnergyMul,
      cardMul: condF.userCardMul,
      captainId,
    };
    const oCondOpts = {
      altHit: condF.altHit,
      energyMul: condF.oppEnergyMul,
      cardMul: condF.oppCardMul,
    };

    const healthySorted = (userRoster || [])
      .filter(p => !p.injured && !p.suspended && (!excludeForRec || !excludeForRec.has(p.id)))
      .sort((a, b) => (b.force || 0) - (a.force || 0));
    const top11Pool = healthySorted.length >= 11 ? healthySorted.slice(0, 11) : (userRoster || []).slice(0, 11);
    const userTop11Avg = top11Pool.length
      ? U.roundTo(top11Pool.reduce((s, p) => s + (p.force || 0), 0) / top11Pool.length, 1)
      : oppAvg;

    const aiOppField = aiTopFieldAverage(oppAiPlayers) ?? U.fieldForce(oppAvg);
    const aiUserField = aiTopFieldAverage(userRoster) ?? U.fieldForce(userTop11Avg);
    const oppAi = predictAiTacticsDetail(aiOppField, aiUserField, !isHome, oppAiPlayers);
    const oppStyle = oppAi.aiStyle;
    const oppFocus = oppAi.aiFocus || 'Center';
    const oppPow = computeEngineSectorPower(oppXi, (oppXi && oppXi.formation) || '4-4-2', {
      isHome: !isHome,
      neutral,
      crowdOver70: true,
      style: oppStyle,
      marking: 'Heavy',
      ...oCondOpts,
    });

    function evaluateFormationCandidate(fk) {
      const spec = resolveFormationSpec(fk);
      const res = solveBestXi(userRoster, spec.key, foreignCap, userCountry, excludeForRec, safeRotate, repLevel);
      const avgEdge = res.avgScore - oppAvg;
      let trialStyle = 'Balanced';
      if (avgEdge >= 2.0) trialStyle = 'Offensive';
      else if (avgEdge <= -1.5 || oppStyle === 'Offensive') trialStyle = 'Counter-Attack';

      let trialMark = (avgEdge >= 4.0 && !isKnockout && !isBig) ? 'Light' : 'Heavy';
      if (condF.userCardMul >= 1.15 && !(isKnockout && avgEdge <= -1.5)) trialMark = 'Light';
      else if (condF.userCardMul <= 0.88 && (isKnockout || isBig || avgEdge <= 1.0)) trialMark = 'Very Heavy';

      let uPow = computeEngineSectorPower(res, spec.key, {
        isHome,
        neutral,
        crowdOver70: true,
        style: trialStyle,
        marking: trialMark,
        ...uCondOpts,
      });

      // Evaluasi kedua opsi Attack Focus (#21822): Center (0.8*ATK + 0.2*MID) vs Wings (+2%/crosser)
      const simC = simulateMatchExpectation(uPow, oppPow, {
        isHome, neutral, focus: 'Center', oppFocus, style: trialStyle, oppStyle, missMul: condF.missMul, goalMul: condF.goalMul,
      });
      const simW = simulateMatchExpectation(uPow, oppPow, {
        isHome, neutral, focus: 'Wings', oppFocus, style: trialStyle, oppStyle, missMul: condF.missMul, goalMul: condF.goalMul,
      });
      let optFocus = simC.xPts >= simW.xPts ? 'Center' : 'Wings';
      let sim = optFocus === 'Center' ? simC : simW;

      // Uji False Nine eligible (#47459 MA/ATA/SA di lini depan, atk >= 2) saat membandingkan formasi
      const candAtk = (res.xi || []).filter(it => it && it.sectorCode === 'A' && it.player);
      const candF9Elig = candAtk.length >= 2
        ? candAtk.filter(it => ['MA', 'MO', 'ATA', 'A', 'SA'].includes(String(it.player.pos || '').toUpperCase()))
        : [];
      const baseCandXPts = sim.xPts;
      for (const itF9 of candF9Elig) {
        const pF9 = computeEngineSectorPower(res, spec.key, {
          isHome, neutral, crowdOver70: true, style: trialStyle, marking: trialMark,
          falseNineId: itF9.player.id, ...uCondOpts,
        });
        const sC = simulateMatchExpectation(pF9, oppPow, {
          isHome, neutral, focus: 'Center', oppFocus, style: trialStyle, oppStyle, missMul: condF.missMul, goalMul: condF.goalMul,
        });
        const sW = simulateMatchExpectation(pF9, oppPow, {
          isHome, neutral, focus: 'Wings', oppFocus, style: trialStyle, oppStyle, missMul: condF.missMul, goalMul: condF.goalMul,
        });
        const fFocus = sC.xPts >= sW.xPts ? 'Center' : 'Wings';
        const fSim = fFocus === 'Center' ? sC : sW;
        if (fSim.xPts >= baseCandXPts + 0.005 && fSim.xPts > sim.xPts) {
          uPow = pF9;
          optFocus = fFocus;
          sim = fSim;
        }
      }

      const effAtk = sim.effAtkUser;
      const atkVsDef = effAtk - oppPow.DEF;
      const midVsMid = uPow.MID - oppPow.MID;
      const defVsAtk = uPow.DEF - oppPow.ATK;

      // Slot loss and wrong-foot effects already enter the simulated sector powers.
      const h2hScore = sim.xPts * 40.0;

      const enginePow = {
        ...uPow,
        ATK: effAtk,
        atkMod: spec.atkMod,
        defMod: spec.defMod,
      };
      const xiSummary = res.xi.map(a => `${a.slot}:${a.player.name}`);

      return {
        formation: spec.key,
        baseFormation: spec.base,
        isCustom: spec.isCustom,
        h2hScore: U.roundTo(h2hScore, 2),
        avgScore: res.avgScore,
        totalScore: res.totalScore,
        sectors: res.sectors,
        uPow: enginePow,
        enginePow,
        atkMod: spec.atkMod,
        defMod: spec.defMod,
        atkVsDef: U.roundTo(atkVsDef, 1),
        midVsMid: U.roundTo(midVsMid, 1),
        defVsAtk: U.roundTo(defVsAtk, 1),
        dMid: U.roundTo(midVsMid, 1),
        dAtk: U.roundTo(atkVsDef, 1),
        dDef: U.roundTo(defVsAtk, 1),
        matchupScore: U.roundTo(sim.winPct - sim.lossPct, 1),
        winPct: sim.winPct,
        drawPct: sim.drawPct,
        lossPct: sim.lossPct,
        xPts: sim.xPts,
        xGF: sim.xGF,
        xGA: sim.xGA,
        possPct: sim.possPct,
        uShots: sim.uShots,
        oShots: sim.oShots,
        optFocus,
        optStyle: trialStyle,
        wrongFootCount: res.wrongFootCount,
        falseNine: res.falseNine,
        hasLeader: res.hasLeader,
        foreignCount: res.foreignCount,
        chemistry: res.chemistry,
        hasFormationBug: res.hasFormationBug,
        formationBugInfo: res.formationBugInfo,
        setPieces: res.setPieces,
        xiSummary,
        simulatedXi: res,
        xi: res.xi.map(a => ({
          slot: a.slot,
          ruleId: a.ruleId,
          sectorCode: a.sectorCode,
          wildcard: a.wildcard,
          score: U.roundTo(a.score, 1),
          wrongFoot: a.wrongFoot,
          compat: a.compat,
          id: a.player.id,
          name: a.player.name,
          pos: a.player.pos,
          foot: a.player.foot,
          ap: a.player.ap || null,
          apv: a.player.apv || 0,
          adaptedPos: a.player.adaptedPos || null,
          adaptingPos: a.player.adaptingPos || null,
          adaptStage: a.player.adaptStage || null,
          force: a.player.force,
          age: a.player.age,
          energy: a.player.energy,
          s1: a.player.s1,
          s2: a.player.s2,
          stackPct: a.player.stackPct,
          star: a.player.star,
          top: a.player.top,
          starAwarded: a.player.starAwarded,
        })),
        bench: res.bench,
      };
    }

    const candidates = [];
    for (const fk of Object.keys(C.FORMATIONS)) {
      candidates.push(evaluateFormationCandidate(fk));
    }

    // Jika formasi aktif adalah custom formation (mis. '3-5-2~4MC~7MC~10PD'), ikut dievaluasi akurat
    if (actSpec.isCustom && !candidates.some(c => c.formation === actSpec.key)) {
      candidates.push(evaluateFormationCandidate(actSpec.key));
    }

    candidates.sort((a, b) => b.h2hScore - a.h2hScore);
    const best = candidates[0];
    const activeComp = candidates.find(c => c.formation === actSpec.key)
      || candidates.find(c => c.formation === actSpec.base)
      || best;

    const finalAi = oppAi;
    const effectiveOppPow = (finalAi.aiStyle !== oppStyle)
      ? computeEngineSectorPower(oppXi, (oppXi && oppXi.formation) || '4-4-2', {
          isHome: !isHome,
          neutral,
          crowdOver70: true,
          style: finalAi.aiStyle,
          marking: 'Heavy',
          ...oCondOpts,
        })
      : oppPow;
    const recEdge = U.roundTo(best.avgScore - oppAvg, 1);
    const activeEdge = U.roundTo(activeComp.avgScore - oppAvg, 1);

    // Uji 4 Play Style resmi (#21959) pada formasi terbaik via Markov #48031 + autoCond
    const bestXiObj = solveBestXi(userRoster, best.formation, foreignCap, userCountry, excludeForRec, safeRotate, repLevel);

    let bestMark = 'Heavy (+0.04 sumM, Merah 0.50×)';
    let recMarkingWhy = '';
    if (condF.userCardMul >= 1.15 && !(isKnockout && recEdge <= -1.5)) {
      bestMark = 'Light (Merah 0.45×)';
      recMarkingWhy = condF.refStyle === 'home' && !isHome
        ? `Wasit Pro-Kandang saat TANDANG (cardMul ${condF.userCardMul}×) → pilih Light (merah 0.45×, kuning +30 denom, kuning-2 60%) untuk hindari kartu merah.`
        : `Wasit Ketat (cardMul ${condF.userCardMul}×) → pilih Light (merah 0.45×, kuning +30 denom) demi menekan risiko kartu.`;
    } else if (condF.userCardMul <= 0.88 && (isKnockout || isBig || recEdge <= 1.0)) {
      bestMark = 'Very Heavy (+0.08 sumM, Merah 1.20×)';
      recMarkingWhy = condF.refStyle === 'home' && isHome
        ? `Wasit Pro-Kandang di markas sendiri (cardMul ${condF.userCardMul}×) → bisa coba Very Heavy (+0.08 flat sumM ≈ +0.016 MID; merah 1.20×, kuning-2 100%).`
        : `Wasit Longgar (cardMul ${condF.userCardMul}×) → boleh Very Heavy (+0.08 flat sumM ≈ +0.016 MID; waspada merah 1.20× & kuning-2 100%!).`;
    } else if (safeRotate && recEdge >= 4.0) {
      bestMark = 'Light (Merah 0.45×)';
      recMarkingWhy = `Unggul jauh (+${recEdge.toFixed(1)} Force) → pakai Light agar terhindar kartu (merah 0.45×, kuning +30 denom); stamina tetap Normal.`;
    } else if ((isKnockout || isBig) && recEdge <= -1.5) {
      bestMark = 'Heavy (+0.04 sumM, Merah 0.50×)';
      recMarkingWhy = `Laga krusial melawan tim lebih kuat (${recEdge.toFixed(1)} Force) → Heavy hampir seaman Light dari merah (0.50× vs 0.45×) + FB assist+, jauh di bawah lonjakan Very Heavy (1.20×).`;
    } else if (ySet.size >= 2 && !isKnockout) {
      bestMark = 'Light (Merah 0.45×)';
      recMarkingWhy = `Ada ${ySet.size} pemain rawan akumulasi kuning → pakai Light (merah 0.45×, kuning +30 denom).`;
    } else {
      bestMark = 'Heavy (+0.04 sumM, Merah 0.50×)';
      recMarkingWhy = `Sweet-spot OTA 4.0.0 (#2095/#24101): Heavy hampir seaman Light (merah 0.50× vs 0.45×, kuning-2 60%) + FB assist+; efek MID hanya +0.04 flat pada sumM (+0.008 setelah /5).`;
    }
    const recMarking = bestMark;

    // Uji seluruh 10 Play Styles (4 legacy + 6 OTA 3.0.0) pada formasi terbaik via Markov #48031 + autoCond
    const allStyleNames = (C.PLAY_STYLES_ALL || ['balanced', 'offensive', 'counter', 'defensive', 'possession', 'vertical', 'direct', 'highPress', 'counterPress', 'lowBlock'])
      .map(k => styleDisplayLabel(k));
    const styleSims = {};
    const stylePowMeta = {};
    for (const stTry of allStyleNames) {
      const pTry = computeEngineSectorPower(bestXiObj, best.formation, {
        isHome, neutral, crowdOver70: true, style: stTry, marking: bestMark, ...uCondOpts,
      });
      styleSims[stTry] = simulateMatchExpectation(pTry, effectiveOppPow, {
        isHome, neutral, focus: best.optFocus, oppFocus, style: stTry, oppStyle: finalAi.aiStyle, missMul: condF.missMul, goalMul: condF.goalMul,
      });
      stylePowMeta[stTry] = {
        styleKey: pTry.styleKey,
        styleFit: pTry.styleFit,
        energyMul: pTry.styleEnergy,
        cardMul: pTry.styleCard,
      };
    }

    let recStyle = 'Balanced';
    let bestStylePts = styleSims.Balanced.xPts;
    for (const stOpt of allStyleNames) {
      if (stOpt === 'Balanced') continue;
      if (styleSims[stOpt].xPts >= bestStylePts + 0.012) {
        recStyle = stOpt;
        bestStylePts = styleSims[stOpt].xPts;
      }
    }

    // Evaluasi opsi False Nine (#42849 picker hanya MA/ATA/SA; #22453 f9Atk=0.6, f9MidPlaymaker=0.5, f9MidOther=0.35)
    const baseStyleSim = styleSims[recStyle];
    const F9_ELIGIBLE_POS = ['MA', 'MO', 'ATA', 'A', 'SA'];
    const atkItems = (bestXiObj.xi || []).filter(it => it.sectorCode === 'A' && it.player);
    const f9EligibleItems = atkItems.filter(it => F9_ELIGIBLE_POS.includes(String(it.player.pos || '').toUpperCase()));
    const pmAtkItems = f9EligibleItems.filter(it => {
      const p = it.player;
      return p.s1 === 'PAS' || p.s2 === 'PAS' || p.s1 === 'ARM' || p.s2 === 'ARM';
    });
    let bestF9Pick = null;
    if (atkItems.length >= 2 && f9EligibleItems.length > 0) {
      for (const it of f9EligibleItems) {
        const p = it.player;
        const isPm = (p.s1 === 'PAS' || p.s2 === 'PAS' || p.s1 === 'ARM' || p.s2 === 'ARM');
        const pF9 = computeEngineSectorPower(bestXiObj, best.formation, {
          isHome, neutral, style: recStyle, marking: bestMark, falseNineId: p.id, ...uCondOpts,
        });
        const simF9 = simulateMatchExpectation(pF9, effectiveOppPow, {
          isHome, neutral, focus: best.optFocus, oppFocus, style: recStyle, oppStyle: finalAi.aiStyle, missMul: condF.missMul, goalMul: condF.goalMul,
        });
        if (!bestF9Pick || simF9.xPts > bestF9Pick.sim.xPts) {
          bestF9Pick = { player: p, isPlaymaker: isPm, sim: simF9 };
        }
      }
    }

    const useFalseNine = Boolean(bestF9Pick && bestF9Pick.sim.xPts >= baseStyleSim.xPts + 0.005);
    const finalF9Id = (useFalseNine && bestF9Pick) ? bestF9Pick.player.id : null;

    // OTA 2.1.0 (#3988/#23507): Evaluasi 9 kombinasi Garis Pertahanan x Gaya Umpan
    const lpEval = evaluateLinePassCombos(
      bestXiObj,
      best.formation,
      effectiveOppPow,
      { isHome, neutral, focus: best.optFocus, oppFocus, style: recStyle, oppStyle: finalAi.aiStyle, missMul: condF.missMul, goalMul: condF.goalMul },
      { isHome, neutral, crowdOver70: true, style: recStyle, marking: recMarking, falseNineId: finalF9Id, ...uCondOpts }
    );
    const recLine = lpEval.defenseLine;
    const recPass = lpEval.passStyle;

    // Sinkronkan styleCompare (seluruh 10 Play Styles) dengan konfigurasi False Nine + Line/Pass aktif agar konsisten 100% dengan finalRecSim
    const compareStyleSims = {};
    for (const stName of allStyleNames) {
      if (!finalF9Id && recLine === 'normal' && recPass === 'mixed') {
        compareStyleSims[stName] = styleSims[stName];
      } else if (stName === recStyle) {
        compareStyleSims[stName] = lpEval.chosenSim;
      } else {
        const pF9St = computeEngineSectorPower(bestXiObj, best.formation, {
          isHome, neutral, crowdOver70: true, style: stName, marking: recMarking, falseNineId: finalF9Id,
          defenseLine: recLine, passStyle: recPass, ...uCondOpts,
        });
        compareStyleSims[stName] = simulateMatchExpectation(pF9St, effectiveOppPow, {
          isHome, neutral, focus: best.optFocus, oppFocus, style: stName, oppStyle: finalAi.aiStyle, missMul: condF.missMul, goalMul: condF.goalMul,
        });
      }
    }

    const recMeta = stylePowMeta[recStyle] || { styleKey: 'balanced', styleFit: 1.0, energyMul: 1.0, cardMul: 1.0 };
    const recFitPct = Math.round((recMeta.styleFit || 1.0) * 100);
    let recStyleWhy = '';
    if (recStyle === 'Counter-Attack') {
      recStyleWhy = `Uji simulasi memberi ekspektasi poin tertinggi (${compareStyleSims['Counter-Attack'].winPct}% Win) vs AI ${finalAi.aiStyle}: +6..12% bonus konversi peluang sangat efektif saat transisi cepat.`;
    } else if (recStyle === 'Offensive') {
      recStyleWhy = `Uji simulasi unggul di Offensive (${compareStyleSims.Offensive.winPct}% Win, xG ${compareStyleSims.Offensive.xGF} vs Balanced ${compareStyleSims.Balanced.xGF}): +8% ATK memaksimalkan volume gol tanpa mengorbankan dominasi MID.`;
    } else if (recStyle === 'Defensive') {
      recStyleWhy = `Uji simulasi unggul di Defensive (${compareStyleSims.Defensive.winPct}% Win · ${compareStyleSims.Defensive.drawPct}% Seri, xGA ${compareStyleSims.Defensive.xGA}): +8% DEF meredam gempuran lawan.`;
    } else if (recMeta.styleKey && C.STYLE_EFFECTS && C.STYLE_EFFECTS[recMeta.styleKey]) {
      const sWin = compareStyleSims[recStyle];
      const ePct = Math.round(((recMeta.energyMul || 1.0) - 1.0) * 100);
      const cPct = Math.round(((recMeta.cardMul || 1.0) - 1.0) * 100);
      const tags = [`Style Fit ${recFitPct}%`];
      if (ePct !== 0) tags.push(`Stamina ${ePct > 0 ? '+' : ''}${ePct}%`);
      if (cPct !== 0) tags.push(`Kartu ${cPct > 0 ? '+' : ''}${cPct}%`);
      recStyleWhy = `Gaya OTA 3.0.0 ${recStyle} unggul (${sWin.winPct}% Win · xPts ${sWin.xPts} vs Balanced ${compareStyleSims.Balanced.xPts}) — ${tags.join(' · ')}.`;
    } else if (finalAi.aiStyle === 'Offensive') {
      recStyleWhy = `Lawan diprediksi Offensive (+8% ATK, -8% DEF). Balanced menjaga DEF tetap rapat; siapkan Counter-Attack jika tertekan.`;
    } else {
      recStyleWhy = `Balanced paling stabil (${compareStyleSims.Balanced.winPct}% Win · ${compareStyleSims.Balanced.drawPct}% Seri · xPts ${compareStyleSims.Balanced.xPts}) — menjaga 3 sektor tanpa penalti maupun beban stamina ekstra.`;
    }

    const styleCompare = allStyleNames.map(stName => {
      const s = compareStyleSims[stName];
      const meta = stylePowMeta[stName] || {};
      return {
        style: stName,
        styleKey: meta.styleKey || normalizeStyleKey(stName),
        styleFit: meta.styleFit !== undefined ? meta.styleFit : 1.0,
        energyMul: meta.energyMul !== undefined ? meta.energyMul : 1.0,
        cardMul: meta.cardMul !== undefined ? meta.cardMul : 1.0,
        isNew: Boolean(C.STYLE_EFFECTS && C.STYLE_EFFECTS[meta.styleKey]),
        winPct: s.winPct,
        drawPct: s.drawPct,
        lossPct: s.lossPct,
        xPts: s.xPts,
        xGF: s.xGF,
        xGA: s.xGA,
        possPct: s.possPct,
        isRec: stName === recStyle,
      };
    }).sort((a, b) => (b.isRec - a.isRec) || (b.xPts - a.xPts) || (b.winPct - a.winPct));

    const finalRecPow = lpEval.chosenPow;
    const finalRecSim = lpEval.chosenSim;
    best.winPct = finalRecSim.winPct;
    best.drawPct = finalRecSim.drawPct;
    best.lossPct = finalRecSim.lossPct;
    best.xPts = finalRecSim.xPts;
    best.xGF = finalRecSim.xGF;
    best.xGA = finalRecSim.xGA;
    best.possPct = finalRecSim.possPct;
    best.uShots = finalRecSim.uShots;
    best.oShots = finalRecSim.oShots;
    best.optStyle = recStyle;
    best.optStyleKey = recMeta.styleKey;
    best.optStyleFit = recMeta.styleFit;
    best.optStyleEnergy = recMeta.energyMul;
    best.optStyleCard = recMeta.cardMul;
    best.matchupScore = U.roundTo(finalRecSim.winPct - finalRecSim.lossPct, 1);
    best.atkVsDef = U.roundTo(finalRecSim.effAtkUser - effectiveOppPow.DEF, 1);
    best.midVsMid = U.roundTo(finalRecPow.MID - effectiveOppPow.MID, 1);
    best.defVsAtk = U.roundTo(finalRecPow.DEF - effectiveOppPow.ATK, 1);
    best.dMid = best.midVsMid;
    best.dAtk = best.atkVsDef;
    best.dDef = best.defVsAtk;
    best.uPow = { ...finalRecPow, ATK: finalRecSim.effAtkUser, atkMod: best.atkMod, defMod: best.defMod };
    best.enginePow = best.uPow;
    if (activeComp === best || activeComp.formation === best.formation) {
      Object.assign(activeComp, {
        winPct: best.winPct,
        drawPct: best.drawPct,
        lossPct: best.lossPct,
        xPts: best.xPts,
        xGF: best.xGF,
        xGA: best.xGA,
        possPct: best.possPct,
        uShots: best.uShots,
        oShots: best.oShots,
        optStyle: best.optStyle,
        matchupScore: best.matchupScore,
        atkVsDef: best.atkVsDef,
        midVsMid: best.midVsMid,
        defVsAtk: best.defVsAtk,
        dMid: best.dMid,
        dAtk: best.dAtk,
        dDef: best.dDef,
        uPow: best.uPow,
        enginePow: best.enginePow,
      });
    }
    const falseNineTarget = useFalseNine ? {
      id: bestF9Pick.player.id,
      name: bestF9Pick.player.name,
      pos: U.posEn(bestF9Pick.player.pos),
      isPlaymaker: bestF9Pick.isPlaymaker,
      winPct: bestF9Pick.sim.winPct,
      xPts: bestF9Pick.sim.xPts,
    } : null;

    let falseNineWhy = '';
    if (useFalseNine) {
      falseNineWhy = `Aktifkan False Nine pada ${falseNineTarget.name} (${falseNineTarget.pos}${falseNineTarget.isPlaymaker ? ' · PAS/PLY' : ''}): menukar -40% bobot ATK-nya menjadi +${falseNineTarget.isPlaymaker ? '50%' : '35%'} bobot ke MID (xPts ${bestF9Pick.sim.xPts} vs OFF ${baseStyleSim.xPts}, ${bestF9Pick.sim.winPct}% Win).`;
    } else if (atkItems.length <= 1) {
      falseNineWhy = 'OFF — Formasi hanya memakai 1 penyerang, mengaktifkan False Nine akan memangkas ATK -40%.';
    } else if (!f9EligibleItems.length) {
      falseNineWhy = 'OFF — Tidak ada pemain ST/SS/CAM di lini depan (opsi False Nine di game hanya bisa dipasang pada ST/SS/CAM, bukan winger LW/RW).';
    } else if (!pmAtkItems.length) {
      falseNineWhy = `OFF — Penyerang eligible (${f9EligibleItems.map(x => x.player.name).join(', ')}) tidak punya PAS/PLY (+35% MID tidak menutupi -40% ATK; xPts ${baseStyleSim.xPts} vs F9 ${bestF9Pick ? bestF9Pick.sim.xPts : '-'}).`;
    } else {
      falseNineWhy = `OFF — Mempertahankan 100% bobot ATK lebih unggul (xPts ${baseStyleSim.xPts} vs False Nine ${bestF9Pick ? bestF9Pick.sim.xPts : '-'}).`;
    }

    // Attack Focus (#22453 effectiveSectors): Center (rasio rata-rata MID/ATK, bobot 1.5x PAS/PLY) vs Wings (+2%/crosser)
    const recFocus = best.optFocus;
    let recFocusWhy = '';
    if (recFocus === 'Center') {
      const bonus = U.roundTo(best.uPow.atkCenter - best.uPow.rawATK, 1);
      recFocusWhy = `Center (rasio kualitas rata-rata MID terhadap ATK, bobot 1.5x untuk PAS/PLY) memberi ATK efektif ${best.uPow.atkCenter} (${bonus >= 0 ? '+' : ''}${bonus} dari dasar ${best.uPow.rawATK}), lebih tinggi dari Wings (${best.uPow.atkWings}).`;
    } else {
      recFocusWhy = `Wings lebih unggul (ATK efektif ${best.uPow.atkWings} dengan ${best.uPow.wingCrossers} pengumpan silang CRS vs Center ${best.uPow.atkCenter}).`;
    }

    const customRec = optimizeCustomSlots(best.baseFormation || best.formation, userRoster, effectiveOppPow, {
      isHome,
      foreignCap,
      userCountry,
      excludeIds: excludeForRec,
      rotationMode: safeRotate,
      repLevel,
      style: recStyle,
      marking: recMarking,
      defenseLine: recLine,
      passStyle: recPass,
      oppFocus,
      oppStyle: finalAi.aiStyle,
      missMul: condF.missMul, goalMul: condF.goalMul,
      activeFormationRaw: actSpec.key,
      ...uCondOpts,
    });
    if (customRec) {
      customRec.alreadyActive = customRec.customKey === actSpec.key;
    }

    let condBaseline = null;
    if (condF.missMul !== 1.0 || condF.altHit > 0 || condF.userEnergyMul !== 1.0 || condF.oppEnergyMul !== 1.0 || condF.userCardMul !== 1.0 || condF.oppCardMul !== 1.0) {
      const uPowClean = computeEngineSectorPower(bestXiObj, best.formation, {
        isHome, crowdOver70: true, style: recStyle, marking: recMarking,
        defenseLine: recLine, passStyle: recPass,
        falseNineId: useFalseNine && bestF9Pick ? bestF9Pick.player.id : null,
      });
      const oPowClean = computeEngineSectorPower(oppXi, (oppXi && oppXi.formation) || '4-4-2', {
        isHome: !isHome, crowdOver70: true, style: finalAi.aiStyle, marking: 'Heavy',
      });
      const cleanSim = simulateMatchExpectation(uPowClean, oPowClean, {
        isHome, neutral: false, focus: recFocus, oppFocus, style: recStyle, oppStyle: finalAi.aiStyle, missMul: 1.0,
      });
      condBaseline = {
        cleanWinPct: cleanSim.winPct,
        cleanXPts: cleanSim.xPts,
        deltaWin: U.roundTo(finalRecSim.winPct - cleanSim.winPct, 1),
        deltaPts: U.roundTo(finalRecSim.xPts - cleanSim.xPts, 3),
        deltaXgf: U.roundTo(finalRecSim.xGF - cleanSim.xGF, 2),
        deltaXga: U.roundTo(finalRecSim.xGA - cleanSim.xGA, 2),
        weather: condF.weather,
        refStyle: condF.refStyle,
        alt: condF.alt,
        altHit: condF.altHit,
        missMul: condF.missMul, goalMul: condF.goalMul,
        userEnergyMul: condF.userEnergyMul,
        userCardMul: condF.userCardMul,
      };
    }

    const shoutPlan = [
      {
        phase: 'Babak 1 / Imbang (Menit 15–30)',
        shout: recEdge >= 0 ? 'Encourage' : 'Focus',
        why: recEdge >= 0
          ? 'Encourage mendorong MID di skor apa pun (lebih efektif saat imbang/kalah) dengan kelelahan sedikit ekstra.'
          : 'Focus mengetatkan pertahanan di fase imbang/awal tanpa penalti kartu.',
      },
      {
        phase: 'Babak 2 — Jika Unggul (Menit 65+)',
        shout: 'Focus / Calm + Order Lock the Door / Clear It',
        why: 'JANGAN pakai Demand More/Fire Up saat unggul (Demand More merusak shape & Fire Up tidak berefek saat menang)! Pakai Focus/Praise/Calm + Order Lock the Door (kuat saat unggul, bisa 5 sub #21779).',
      },
      {
        phase: 'Babak 2 — Jika Imbang/Tertinggal (Menit 75+)',
        shout: 'Demand More / Fire Up + Order All-Out Attack',
        why: 'Demand More & Fire Up mengangkat ATK saat tertinggal/imbang (waspada lebih lelah & kartu) + Order All-Out Attack (+ATK, -DEF) + Supersub segar.',
      },
    ];

    const keepActive = best.formation === actSpec.key || (!actSpec.isCustom && best.formation === actSpec.base);
    const scoreGain = U.roundTo(Math.max(0, best.winPct - activeComp.winPct), 1);
    const ptsGain = U.roundTo(Math.max(0, best.xPts - activeComp.xPts), 2);
    const reasons = [
      `Peluang Simulasi (#22476): ${best.winPct}% Menang · ${best.drawPct}% Seri · ${best.lossPct}% Kalah (xG ${best.xGF}–${best.xGA} · Ball ${best.possPct}%)`,
      `Duel Sektor Engine (#22453): MID ${best.midVsMid >= 0 ? '+' : ''}${best.midVsMid} (Penentu Ball/Shot!) · ATK vs DEF ${best.atkVsDef >= 0 ? '+' : ''}${best.atkVsDef} · DEF vs ATK ${best.defVsAtk >= 0 ? '+' : ''}${best.defVsAtk}`,
      best.wrongFootCount === 0
        ? `Bebas penalti salah kaki Fullback · Chemistry ${best.chemistry}/100`
        : `Terdapat ${best.wrongFootCount} slot Fullback salah kaki (nilai lapangan ×0,95 lalu dibulatkan) · Chemistry ${best.chemistry}/100`,
    ];

    const refereePlan = {
      strict: {
        marking: 'Light (Merah 0.45×)',
        badge: 'b-info',
        note: 'Wasit Ketat (#21365: +20% risiko pelanggaran/kartu, cardMul 1.20x): pakai Light (merah 0.45×, kuning +30 denom) atau Shout Calm / Order Pass and Move (-kartu).',
      },
      normal: {
        marking: recMarking,
        badge: recMarking.includes('Very') ? 'b-warn' : (recMarking.includes('Heavy') ? 'b-good' : 'b-info'),
        note: recMarkingWhy,
      },
      lenient: {
        marking: (isKnockout || isBig || recEdge <= 0) ? 'Very Heavy (+0.08 sumM, Merah 1.20×)' : 'Heavy (+0.04 sumM, Merah 0.50×)',
        badge: 'b-good',
        note: 'Wasit Longgar (#21365: -18% risiko kartu, cardMul 0.82x): Heavy (0.50× merah) hampir seaman Light; Very Heavy hanya +0.016 MID tapi merah 1.20× & kuning-2 100%.',
      },
      home: isHome
        ? {
            marking: (isKnockout || isBig || recEdge <= 0) ? 'Very Heavy (+0.08 sumM, Merah 1.20×)' : 'Heavy (+0.04 sumM, Merah 0.50×)',
            badge: 'b-good',
            note: 'Wasit Pro-Kandang (#21365): kartu kita 0.85x (-15%) & lawan 1.20x di KANDANG! Aman pilih Heavy (0.50× merah) untuk FB assist+.',
          }
        : {
            marking: 'Light (Merah 0.45×)',
            badge: 'b-warn',
            note: 'Wasit Pro-Kandang (#21365): kartu kita 1.20x (+20%) & tuan rumah 0.85x karena TANDANG! Turunkan ke Light (0.45× merah, kuning +30 denom) atau Shout Calm.',
          },
    };

    const weatherPlan = {
      clear: {
        label: '☀️ Cerah (Normal)',
        note: 'Kondisi ideal — jalankan fokus serangan & manfaatkan hingga 5 pergantian pemain (#21779) saat energi <60%.',
      },
      cloudy: {
        label: '⛅ Berawan (Normal)',
        note: 'Cuaca sejuk/berawan — penalti miss (1.00x) & kuras stamina (1.00x) sama-sama normal; jalankan taktik optimal.',
      },
      rain: {
        label: '🌧️ Hujan (+12% Miss)',
        note: 'Di #21366/#21837, hujan menaikkan missMul 1.12x (+12% tembakan meleset): prioritaskan volume peluang (MID tinggi) & bola mati.',
      },
      heat: {
        label: '🔥 Panas (+12% Kuras Stamina)',
        note: 'Di #21367/#21839, cuaca panas menaikkan energyDrainMul 1.12x (+12% kuras energi): rotasikan 5 sub lebih awal mulai menit 55!',
      },
      snow: {
        label: '❄️ Salju (+18% Miss, +5% Stamina)',
        note: 'Di #21366/#21367, salju menaikkan missMul 1.18x & energyDrainMul 1.05x: kurangi spekulasi jarak jauh dan jaga kesegaran lini tengah.',
      },
    };

    const halftimePlan = {
      win: "Unggul di HT: Calm memberi +3% DEF; Praise memberi +3% MID; Motivate memberi +1% ATK. Demand mengurangi MID 2%.",
      draw: "Seri di HT: Calm memberi +1% DEF; Praise atau Demand memberi +1% MID; Motivate memberi +2% ATK.",
      lose: "Tertinggal di HT: Demand memberi +3% MID; Motivate memberi +2% ATK; Praise mengurangi MID 2%. Calm tidak mengubah sektor.",
    };

    const top3List = candidates.slice(0, 3).map(c => ({
      formation: c.formation,
      baseFormation: c.baseFormation,
      isCustom: c.isCustom,
      h2hScore: c.h2hScore,
      matchupScore: c.matchupScore,
      winPct: c.winPct,
      drawPct: c.drawPct,
      lossPct: c.lossPct,
      xPts: c.xPts,
      xGF: c.xGF,
      xGA: c.xGA,
      possPct: c.possPct,
      optFocus: c.optFocus,
      avgScore: c.avgScore,
      uPow: c.uPow,
      atkMod: c.atkMod,
      defMod: c.defMod,
      atkVsDef: c.atkVsDef,
      midVsMid: c.midVsMid,
      defVsAtk: c.defVsAtk,
      dMid: c.dMid,
      dAtk: c.dAtk,
      dDef: c.dDef,
      wrongFootCount: c.wrongFootCount,
      hasFormationBug: c.hasFormationBug,
    }));

    return {
      recommended: best,
      activeComp,
      keepActive,
      scoreGain,
      ptsGain,
      reasons,
      top3: top3List,
      top3Formations: top3List,
      customRec,
      condFactors: condF,
      condBaseline,
      allCandidates: candidates.map(c => ({
        formation: c.formation,
        baseFormation: c.baseFormation,
        isCustom: c.isCustom,
        winPct: c.winPct,
        drawPct: c.drawPct,
        lossPct: c.lossPct,
        xPts: c.xPts,
        xGF: c.xGF,
        xGA: c.xGA,
        possPct: c.possPct,
        optFocus: c.optFocus,
        dMid: c.dMid,
        dAtk: c.dAtk,
        dDef: c.dDef,
        h2hScore: c.h2hScore,
        avgScore: c.avgScore,
        wrongFootCount: c.wrongFootCount,
        hasFormationBug: c.hasFormationBug,
      })),
      oppPow: effectiveOppPow,
      aiInfo: finalAi,
      recEdge,
      activeEdge,
      playStyle: recStyle,
      playStyleKey: recMeta.styleKey,
      playStyleFit: recMeta.styleFit,
      playStyleEnergy: recMeta.energyMul,
      playStyleCard: recMeta.cardMul,
      playReason: recStyleWhy,
      playStyleWhy: recStyleWhy,
      styleCompare,
      defenseLine: recLine,
      passStyle: recPass,
      defenseLineLabel: lpEval.defenseLineLabel,
      passStyleLabel: lpEval.passStyleLabel,
      linePassWhy: lpEval.why,
      linePassCompare: lpEval.compare,
      linePassDeltaWin: lpEval.deltaWin,
      linePassDeltaPts: lpEval.deltaPts,
      attackFocus: recFocus,
      focusReason: recFocusWhy,
      attackFocusWhy: recFocusWhy,
      falseNine: useFalseNine,
      falseNineTarget,
      falseNineWhy,
      marking: recMarking,
      markingKey: recMarking.includes('Very') ? 'Very Heavy' : (recMarking.includes('Heavy') ? 'Heavy' : 'Light'),
      markingWhy: recMarkingWhy,
      safeRotate: Boolean(safeRotate),
      refereePlan,
      weatherPlan,
      halftimePlan,
      setPieceNotes: (best.setPieces && best.setPieces.warnings) || [],
      shoutPlan,
    };
  }

  function detectSquadHoles(roster, activeFormation = '4-3-3') {
    const spec = resolveFormationSpec(activeFormation);
    const slots = spec.slots;
    const avail = (roster || []).filter(p => !p.injured);
    if (!avail.length) return { holes: [], holePositions: [] };

    const avgForce = avail.reduce((acc, p) => acc + p.force, 0) / avail.length;
    const reqCounts = {};
    for (const s of slots) reqCounts[s] = (reqCounts[s] || 0) + 1;

    const holes = [];
    const holePositions = new Set();

    for (const [posCode, minStarter] of Object.entries(reqCounts)) {
      const idealDepth = minStarter * 2;
      const naturalPlayers = (roster || [])
        .filter(p => p.pos === posCode || adaptedPos(p) === posCode)
        .sort((a, b) => b.force - a.force);

      const compatSet = new Set((C.SLOT_COMPATIBILITY && C.SLOT_COMPATIBILITY[normalizeSlotCode(posCode)]) || [posCode]);
      const compatPlayers = (roster || [])
        .filter(p => {
          const ap = adaptedPos(p);
          return compatSet.has(normalizeSlotCode(p.pos)) || (ap && compatSet.has(normalizeSlotCode(ap)));
        })
        .sort((a, b) => b.force - a.force);

      let footValid = compatPlayers;
      if (posCode === 'LD') {
        footValid = compatPlayers.filter(p => p.foot === 'D' || p.foot === 'A');
      } else if (posCode === 'LE') {
        footValid = compatPlayers.filter(p => p.foot === 'E' || p.foot === 'A');
      }

      const bestForce = naturalPlayers.length ? naturalPlayers[0].force : (compatPlayers.length ? compatPlayers[0].force : 0);

      if (compatPlayers.length < minStarter) {
        holes.push({
          pos: posCode,
          posEn: U.posEn(posCode),
          severity: 'CRITICAL',
          kind: 'NO_STARTER',
          count: compatPlayers.length,
          needed: idealDepth,
          bestForce,
          desc: `Kurang starter natural/kompatibel di ${U.posEn(posCode)} (cuma ${compatPlayers.length}/${minStarter} untuk ${spec.key})`,
        });
        holePositions.add(posCode);
      } else if (naturalPlayers.length < minStarter) {
        holes.push({
          pos: posCode,
          posEn: U.posEn(posCode),
          severity: 'MEDIUM',
          kind: 'COMPAT_COVER',
          count: naturalPlayers.length,
          needed: minStarter,
          bestForce,
          desc: `Natural ${U.posEn(posCode)} ${naturalPlayers.length}/${minStarter}, tertutup ${compatPlayers.length} pemain kompatibel (${Array.from(compatSet).map(c => U.posEn(c)).join('/')})`,
        });
        holePositions.add(posCode);
      } else if ((posCode === 'LD' || posCode === 'LE') && footValid.length < minStarter) {
        const reqFoot = posCode === 'LD' ? 'Kanan (R)' : 'Kiri (L)';
        holes.push({
          pos: posCode,
          posEn: U.posEn(posCode),
          severity: 'HIGH',
          kind: 'FOOT_HOLE',
          count: footValid.length,
          needed: minStarter,
          bestForce,
          desc: `Tidak ada ${U.posEn(posCode)} berkaki ${reqFoot} — jika dipasang di slot fullback yang sesuai, nilai salah kaki dikali 0,95 lalu dibulatkan.`,
        });
        holePositions.add(posCode);
      } else if (bestForce < avgForce - 4.0) {
        holes.push({
          pos: posCode,
          posEn: U.posEn(posCode),
          severity: 'HIGH',
          kind: 'WEAK_STARTER',
          count: naturalPlayers.length,
          needed: idealDepth,
          bestForce,
          desc: `Starter ${U.posEn(posCode)} terkuat (${bestForce}) tertinggal dari rata-rata skuad (${avgForce.toFixed(1)})`,
        });
        holePositions.add(posCode);
      } else if (naturalPlayers.length < idealDepth) {
        holes.push({
          pos: posCode,
          posEn: U.posEn(posCode),
          severity: 'MEDIUM',
          kind: 'NO_BACKUP',
          count: naturalPlayers.length,
          needed: idealDepth,
          bestForce,
          desc: ` Kedalaman tipis di ${U.posEn(posCode)} (${naturalPlayers.length}/${idealDepth} pemain)`,
        });
        holePositions.add(posCode);
      }
    }

    return {
      holes,
      holePositions: Array.from(holePositions),
    };
  }

  // =========================================================================
  // Bytecode #24059–#24064, #24136, #24715:
  // Transfer Policy, Buyer Force Ceiling, Refuses Distance, & Bosman Guard
  // =========================================================================

  // OTA 4.0.0 fac5fb1f #20038 rulesForce(legacyForce(force)): skala aturan 1..86 untuk perbandingan ceiling/refusal
  function toRulesForce(forceVal) {
    const raw = U.safeNum(forceVal, 0);
    if (C && C._activeRealScale && typeof U.legacyForce === 'function') {
      return Math.max(1, Math.round(U.legacyForce(raw, true, C._activeFieldCurve)));
    }
    return Math.max(1, Math.round(raw));
  }

  // Bytecode #24059 buyerForceCeiling: Math.max(repCap, divCap, avgTop11 + 8) + ctCeilingBonus
  function buyerForceCeiling(rep = 60, division = 1, avgTop11 = 0, ctLevel = 1) {
    const rLv = U.reputationLevel(rep);
    const repCap = (C.REP_CEILING && C.REP_CEILING[rLv] !== undefined) ? C.REP_CEILING[rLv] : 45;
    const div = U.clamp(U.safeInt(division, 1), 0, 5);
    const divCap = (C.DIV_CEILING && C.DIV_CEILING[div] !== undefined) ? C.DIV_CEILING[div] : 60;
    const squadCap = U.safeNum(avgTop11, 0) > 0 ? Math.round(U.safeNum(avgTop11, 0) + 8) : 0;
    const ctBonus = U.safeInt(ctLevel, 1) >= 10 ? 3 : 0; // #21426: CT L10 ceilingBonus = +3
    return Math.max(repCap, divCap, squadCap) + ctBonus;
  }

  // Bytecode #24950 lastInPosition: berlaku untuk SEMUA posisi (!forSale & hanya 1 pemain di sektor/posisi)
  function lastInPosition(p, sellerPlayers = [], bPlayers = []) {
    if (!p || p.forSale) return false;
    const all = [...(Array.isArray(sellerPlayers) ? sellerPlayers : []), ...(Array.isArray(bPlayers) ? bPlayers : [])];
    if (!all.length) return false;
    const pSec = (C.EXACT_CAT && (p.pos in C.EXACT_CAT)) ? C.EXACT_CAT[p.pos] : p.pos;
    const same = all.filter(x => {
      if (!x) return false;
      const xPos = x.pos || x.position;
      const xSec = (C.EXACT_CAT && (xPos in C.EXACT_CAT)) ? C.EXACT_CAT[xPos] : xPos;
      return xSec === pSec;
    });
    return same.length === 1 && same[0].id === p.id;
  }

  /**
   * Precompute metadata klub penjual 1x per klub agar sellerStance O(1) per pemain (nol sort berulang).
   */
  function precomputeSellerMeta(sPlayers = [], bPlayers = []) {
    const sp = Array.isArray(sPlayers) ? sPlayers : [];
    const bp = Array.isArray(bPlayers) ? bPlayers : [];
    const sorted = [...sp].sort((a, b) => (U.safeNum(b.force, 0) - U.safeNum(a.force, 0)) || (String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0)));
    const rankMap = new Map();
    for (let i = 0; i < sorted.length; i++) rankMap.set(sorted[i].id, i + 1);
    let topScorerId = null;
    let maxGoals = -Infinity;
    let teamGames = 0;
    let payroll = 0;
    const secPlayersMap = new Map();
    for (let i = 0; i < sp.length; i++) {
      const x = sp[i];
      if (!x) continue;
      const g = U.safeNum(x.goals, 0);
      if (topScorerId === null || g > maxGoals || (g === maxGoals && String(x.id) < String(topScorerId))) {
        topScorerId = x.id;
        maxGoals = g;
      }
      const gp = U.safeInt(x.gamesPlayed, 0);
      if (gp > teamGames) teamGames = gp;
      payroll += U.safeNum(x.salary, 0);
      const xp = x.pos || x.position;
      const xs = (C.EXACT_CAT && (xp in C.EXACT_CAT)) ? C.EXACT_CAT[xp] : xp;
      let arr = secPlayersMap.get(xs);
      if (!arr) { arr = []; secPlayersMap.set(xs, arr); }
      arr.push(x);
    }
    let allSecPlayersMap = secPlayersMap;
    if (bp.length > 0) {
      allSecPlayersMap = new Map();
      for (const [k, arr] of secPlayersMap.entries()) allSecPlayersMap.set(k, arr.slice());
      for (let i = 0; i < bp.length; i++) {
        const x = bp[i];
        if (!x) continue;
        const xp = x.pos || x.position;
        const xs = (C.EXACT_CAT && (xp in C.EXACT_CAT)) ? C.EXACT_CAT[xp] : xp;
        let arr = allSecPlayersMap.get(xs);
        if (!arr) { arr = []; allSecPlayersMap.set(xs, arr); }
        arr.push(x);
      }
    }
    return {
      rankMap,
      top1Id: sorted.length ? sorted[0].id : null,
      topScorerId,
      secPlayersMap,
      allSecPlayersMap,
      teamGames,
      payroll,
    };
  }

  // Bytecode #25402/#24951 sellerStance (OTA 2.1.0): bobot posisi/peran/keuangan/kontrak/veteran/scarce + keyPlayer buyout
  function sellerStance(p, sellerCtx = {}, buyerCtx = {}, todayDays = null) {
    const sc = (sellerCtx && typeof sellerCtx === 'object') ? sellerCtx : {};
    const bc = (buyerCtx && typeof buyerCtx === 'object') ? buyerCtx : {};
    const cfg = C.SELLER_STANCE || {};
    const sPlayers = Array.isArray(sc.players) ? sc.players : [];
    const bPlayers = Array.isArray(sc.bPlayers) ? sc.bPlayers : [];
    if (!p || !sPlayers.length || !bc) return { mult: 1.0, reasons: [] };

    const meta = sc._meta || null;
    const pSec = (C.EXACT_CAT && (p.pos in C.EXACT_CAT)) ? C.EXACT_CAT[p.pos] : p.pos;
    let rank, top1Id, topScorerId, sameSector, allSec, teamGames, payroll;
    if (meta) {
      rank = meta.rankMap.get(p.id);
      if (!rank) return { mult: 1.0, reasons: [] };
      top1Id = meta.top1Id;
      topScorerId = meta.topScorerId;
      sameSector = meta.secPlayersMap.get(pSec) || [];
      allSec = meta.allSecPlayersMap.get(pSec) || sameSector;
      teamGames = meta.teamGames;
      payroll = meta.payroll;
    } else {
      const sorted = [...sPlayers].sort((a, b) => (U.safeNum(b.force, 0) - U.safeNum(a.force, 0)) || String(a.id).localeCompare(String(b.id)));
      const rankIdx = sorted.findIndex(x => x.id === p.id);
      if (rankIdx < 0) return { mult: 1.0, reasons: [] };
      rank = rankIdx + 1;
      top1Id = sorted.length ? sorted[0].id : null;
      const topScorer = [...sPlayers].sort((a, b) => (U.safeNum(b.goals, 0) - U.safeNum(a.goals, 0)) || String(a.id).localeCompare(String(b.id)))[0];
      topScorerId = topScorer ? topScorer.id : null;
      sameSector = sPlayers.filter(x => {
        const xp = x.pos || x.position;
        const xs = (C.EXACT_CAT && (xp in C.EXACT_CAT)) ? C.EXACT_CAT[xp] : xp;
        return xs === pSec;
      });
      allSec = bPlayers.length
        ? [...sPlayers, ...bPlayers].filter(x => {
            const xp = x.pos || x.position;
            const xs = (C.EXACT_CAT && (xp in C.EXACT_CAT)) ? C.EXACT_CAT[xp] : xp;
            return xs === pSec;
          })
        : sameSector;
      teamGames = sPlayers.reduce((m, x) => Math.max(m, U.safeInt(x.gamesPlayed, 0)), 0);
      payroll = sPlayers.reduce((s, x) => s + U.safeNum(x.salary, 0), 0);
    }

    const isTopScorer = Boolean(topScorerId && topScorerId === p.id && U.safeInt(p.goals, 0) >= (cfg.scorerMinGoals || 4));
    const isCap = sc.captain ? (sc.captain === p.id) : Boolean(rank === 1 && p.id === top1Id);
    const isStarter = rank <= (cfg.starters || 11);
    const notForSale = !p.forSale;

    const isWorldTop = Boolean(p.top);
    const isCraque = Boolean(p.star || p.starAwarded);
    const reasons = [];

    if (notForSale) {
      const w = cfg.weight || {};
      if (isWorldTop) reasons.push({ key: 'worldTop', delta: w.worldTop || 0.20 });
      else if (isCraque) reasons.push({ key: 'craque', delta: w.craque || 0.14 });
      else if (rank <= (cfg.keyTop || 3)) reasons.push({ key: 'keyStarter', delta: w.keyTop || 0.12 });
      else if (isStarter) reasons.push({ key: 'starter', delta: w.starter || 0.08 });
    }
    if (isTopScorer && notForSale) reasons.push({ key: 'topScorer', delta: cfg.topScorer || 0.08 });
    if (notForSale && isCap) reasons.push({ key: 'captain', delta: cfg.captain || 0.03 });
    if (notForSale) {
      const hasCover = sameSector.some(x => x.id !== p.id && (U.safeNum(x.force, 0) + (cfg.scarceGap || 10)) >= U.safeNum(p.force, 0));
      if (!hasCover) reasons.push({ key: 'onlyOne', delta: cfg.onlyOne || 0.06 });
    }
    if (notForSale && teamGames >= (cfg.midGames || 10) && teamGames <= (cfg.endGames || 30)) {
      reasons.push({ key: 'midSeason', delta: cfg.midSeason || 0.04 });
    }

    const sLv = U.safeInt(sc.level, 7);
    const bLv = U.safeInt(bc.level, 7);
    const lvlScales = cfg.levelScale || [1, 0.5, 0.2, 0.1];
    let scale = lvlScales[Math.min(lvlScales.length - 1, Math.max(0, bLv - sLv))];
    const sDiv = U.safeInt(sc.division, 0);
    const bDiv = U.safeInt(bc.division, 0);
    const betterDiv = Boolean(sDiv > 0 && bDiv > 0 && bDiv < sDiv);
    if (betterDiv) scale = Math.min(scale, cfg.betterDivisionScale || 0.2);

    const rawPosDelta = reasons.reduce((s, r) => s + r.delta, 0);
    if (rawPosDelta > 0 && scale < 1) {
      reasons.push({ key: 'bigBuyer', delta: -rawPosDelta * (1 - scale) });
    }
    if (p.forSale) reasons.push({ key: 'forSale', delta: 0 });

    let cashCrisis = false;
    const budget = U.safeNum(sc.budget, NaN);
    if (Number.isFinite(budget)) {
      if (budget < 0) {
        reasons.push({ key: 'redCash', delta: -(cfg.redCash || 0.20) });
        cashCrisis = true;
      } else if (payroll > 0 && budget < (cfg.poorMonths || 3) * payroll) {
        reasons.push({ key: 'poorCash', delta: -(cfg.poorCash || 0.10) });
        cashCrisis = true;
      }
    }

    const cDays = U.safeInt(p.contractDays, 999);
    if (cDays > 0 && cDays <= 365) {
      reasons.push({ key: 'contractEnds', delta: -(cfg.contractEnds || 0.08) });
    }
    const age = U.safeInt(p.age, 25);
    if (age >= (cfg.veteranFrom || 32)) {
      const vetDisc = Math.min(cfg.veteranMax || 0.20, (age - (cfg.veteranFrom || 32) + 1) * (cfg.veteranPerYear || 0.05));
      reasons.push({ key: 'veteran', delta: -vetDisc });
    }

    let scarceDelta = 0;
    if (notForSale && allSec.length === 2) {
      const other = allSec.find(x => x.id !== p.id);
      const scCfg = cfg.scarce || { starter: 0.50, backup: 0.30 };
      scarceDelta = (other && U.safeNum(other.force, 0) > U.safeNum(p.force, 0)) ? (scCfg.backup || 0.30) : (scCfg.starter || 0.50);
      if (scarceDelta > 0) reasons.push({ key: 'scarce', delta: scarceDelta });
    }

    const baseSum = reasons.filter(r => r.key !== 'scarce').reduce((s, r) => s + r.delta, 0);
    const clampedBase = U.clamp(1 + baseSum, 1 - (cfg.maxDiscount || 0.30), 1 + (cfg.maxPremium || 0.50));
    const mult = clampedBase + scarceDelta;

    const paidIn = p.paidIn;
    if (paidIn && sc.id && paidIn.teamId === sc.id && todayDays !== null && todayDays <= paidIn.until && (paidIn.price || 0) > Math.round((p.marketValue || 0) * mult)) {
      reasons.unshift({ key: 'paidRecently', delta: 0 });
    }

    const out = { mult: U.roundTo(mult, 2), reasons };
    if (notForSale && !cashCrisis && rank <= (cfg.refuseTop || 3) && (isWorldTop || isTopScorer) && sLv >= bLv && !betterDiv) {
      const rc = U.releaseClauseOf(p.marketValue, sc.country || p.nationality, (paidIn && paidIn.price) || 0);
      out.refuse = 'keyPlayer';
      out.buyout = rc.amount;
      out.reasons.unshift({ key: 'keyPlayer', delta: 0 });
    }
    return out;
  }

  // Bytecode #24934 transferPolicy: matriks reputasi Eropa (cg=0) & non-Eropa
  // Mengembalikan string status ('ok'|'doubleSalary'|'refuse') atau objek compat jika dipanggil dengan signature lama
  function transferPolicy(p, sellerCountry, buyerCountry, buyerLevel, sellerLevel, sellerPlayers = null, posCount = null, playerRankInClub = 99, sellerRep = 50, buyerRep = 50, sellerDiv = 1, sellerCtxOpt = null, buyerCtxOpt = null) {
    if (!p && !sellerCountry) return { status: 'OK', mult: 1.0, reason: null, clubPolicy: 'ok' };

    const sPlayers = Array.isArray(sellerPlayers) ? sellerPlayers : [];
    const sMeta = sellerCtxOpt && sellerCtxOpt._meta;
    if (p && !p.forSale && sMeta) {
      const pSec = (C.EXACT_CAT && (p.pos in C.EXACT_CAT)) ? C.EXACT_CAT[p.pos] : p.pos;
      const same = sMeta.allSecPlayersMap.get(pSec) || [];
      if (same.length === 1 && same[0].id === p.id) {
        return { status: 'REFUSE', mult: 2.0, reason: 'lastInPosition', clubPolicy: 'refuse' };
      }
    } else if (p && sPlayers.length > 0 && lastInPosition(p, sPlayers)) {
      return { status: 'REFUSE', mult: 2.0, reason: 'lastInPosition', clubPolicy: 'refuse' };
    }
    if (p && posCount !== null && posCount !== undefined && posCount <= 1 && !p.forSale) {
      return { status: 'REFUSE', mult: 2.0, reason: 'lastInPosition', clubPolicy: 'refuse' };
    }

    // Bytecode #22244/#24934 transferPolicy(seller, buyer):
    // 1) Hanya buyer Eropa (gBuyer === 0) yang terkena pembatasan kebijakan; non-Eropa selalu 'ok'.
    // 2) Bila seller Eropa (gSeller === 0) & sRep >= 4: bRep >= 4 -> 'ok', bDiv === 1 -> 'ok', bRep >= 3 -> 'doubleSalary', else 'refuse'.
    // 3) Selain itu: sRep >= 3 && bRep >= 3 -> 'ok'; sRep === 3 && (bRep === 2 || bRep === 1) -> 'ok'; sRep <= 2 -> 'ok'; else 'refuse'.
    const gBuyer = buyerCountry ? Math.max(0, U.countryGroup(buyerCountry)) : 0;
    const gSeller = sellerCountry ? Math.max(0, U.countryGroup(sellerCountry)) : 1;
    const bRep = U.reputationLevel(buyerRep);
    const sRep = U.reputationLevel(sellerRep);
    const bDiv = U.safeInt(
      (buyerCtxOpt && buyerCtxOpt.division !== undefined) ? buyerCtxOpt.division : sellerDiv,
      1
    );
    let clubPolicy = 'ok';
    if (gBuyer === 0) {
      if (sellerCountry && gSeller === 0 && sRep >= 4) {
        if (bRep >= 4) clubPolicy = 'ok';
        else if (bDiv === 1) clubPolicy = 'ok';
        else if (bRep >= 3) clubPolicy = 'doubleSalary';
        else clubPolicy = 'refuse';
      } else if (sRep >= 3 && bRep >= 3) {
        clubPolicy = 'ok';
      } else if (sRep === 3 && (bRep === 2 || bRep === 1)) {
        clubPolicy = 'ok';
      } else if (sRep <= 2) {
        clubPolicy = 'ok';
      } else {
        clubPolicy = 'refuse';
      }
    }

    if (clubPolicy === 'refuse') {
      return { status: 'REFUSE', mult: 2.0, reason: 'transferPolicy', clubPolicy: 'refuse' };
    }

    const stance = sPlayers.length
      ? sellerStance(p, sellerCtxOpt || { level: sellerLevel, division: sellerDiv, country: sellerCountry, players: sPlayers }, buyerCtxOpt || { level: buyerLevel })
      : null;

    let mult = stance ? stance.mult : (p && p.forSale ? 1.0 : 1.0);
    if (!stance && p && !p.forSale) {
      const isTopOrStar = Boolean(p.top || p.star || p.starAwarded);
      const isTop3 = U.safeInt(playerRankInClub, 99) <= 3;
      const isStarter = U.safeInt(playerRankInClub, 99) <= 11;
      if (isTopOrStar) mult += 0.14;
      else if (isTop3) mult += 0.12;
      else if (isStarter) mult += 0.08;
      if ((posCount || 3) === 2) mult += 0.30;
    }

    const age = U.safeInt(p && p.age, 24);
    const isTopOrStar = Boolean(p && (p.top || p.star || p.starAwarded));
    const isKeyTop = Boolean(isTopOrStar || U.safeInt(playerRankInClub, 99) <= 3);
    const isYoungStar = Boolean(age <= 22 && (((p && p.potential) || 0) >= ((p && p.force) || 0) + 10 || ((p && p.hash) || 0) >= 8 || isTopOrStar));

    return {
      status: 'OK',
      mult: U.roundTo(Math.min(2.5, mult), 2),
      reason: stance && stance.refuse ? stance.refuse : null,
      buyout: stance && stance.buyout ? stance.buyout : 0,
      reasons: stance ? stance.reasons : [],
      clubPolicy,
      isKeyTop,
      isYoungStar,
      stance,
    };
  }

  // Bytecode #24936 refusesDistance (TANPA cutoff usia; slack = clamp(contSlack, 0, 5) + bonus)
  function refusesDistance(p, sellerCountry, buyerCountry, sellerLevel, buyerLevel, slackBonus = 0, buyerDiv = 1, contSlack = 0) {
    if (!sellerCountry || !buyerCountry) return false;
    const sC = String(sellerCountry).toUpperCase();
    const bC = String(buyerCountry).toUpperCase();
    const pNat = String((p && p.nationality) || '').toUpperCase();

    if (U.sameCountry(sC, bC)) return false;
    if (pNat && U.sameCountry(pNat, bC)) return false;

    const slack = U.clamp(U.safeInt(slackBonus, 0), 0, 10) + U.clamp(U.safeInt(contSlack, 0), 0, 5);
    const sLv = U.safeInt(sellerLevel, 7);
    const bLv = U.safeInt(buyerLevel, 7);
    const bDiv = U.safeInt(buyerDiv, 1);
    const aff = U.hasAffinity(sC, bC) || Boolean(pNat && U.hasAffinity(pNat, bC));
    if (aff) {
      return bLv < sLv - 3 - slack;
    }
    if (bDiv < 1 || bDiv > 2) return true;
    return bLv < sLv - slack;
  }

  // Bytecode #24939 refusesStatus (STAR_PULL: gap >= 5 + top-5/star/top -> menolak pindah)
  function refusesStatus(p, sellerLevel, buyerLevel, playerRankInClub = 99, slack = 0) {
    const sp = C.STAR_PULL || { minGap: 5, top: 5 };
    const sLv = U.safeInt(sellerLevel, 7);
    const bLv = U.safeInt(buyerLevel, 7);
    if ((sLv - bLv - slack) < (sp.minGap || 5)) return false;
    return Boolean(isPlayerStar(p) || (p && p.top) || U.safeInt(playerRankInClub, 99) <= (sp.top || 5));
  }

  // Bytecode #24938 userBuyPolicy (#24934 + #24939 refusesStatus + #24936 refusesDistance + ceil -> doubleSalary)
  function userBuyPolicy(p, sellerCountry, buyerCountry, sellerLevel, buyerLevel, buyerRep, buyerDiv, sellerPlayers = null, posCount = null, isUnattached = false, extra = null) {
    const ex = (extra && typeof extra === 'object') ? extra : {};
    const rankInClub = U.safeInt(ex.rankInClub, 99);
    const avgTop11 = U.safeNum(ex.avgTop11, 0);
    const ctLevel = U.safeInt(ex.ctLevel, 1);

    const buyerCtxArg = ex.buyerClubCtx || { level: buyerLevel, division: U.safeInt(buyerDiv, 1), country: buyerCountry };
    const pol = isUnattached
      ? { status: 'OK', mult: 1.0, reason: null, clubPolicy: 'ok', isKeyTop: Boolean(p.top || p.star), isYoungStar: false, stance: null }
      : transferPolicy(p, sellerCountry, buyerCountry, buyerLevel, sellerLevel, sellerPlayers, posCount, rankInClub, ex.sellerRep, buyerRep, ex.sellerDiv, ex.sellerClubCtx || null, buyerCtxArg);
    if (pol.status === 'REFUSE') {
      return { ...pol, code: pol.reason === 'lastInPosition' ? 'LAST_POS' : 'REFUSE_POLICY' };
    }

    const sLv = isUnattached ? U.clamp(Math.round(((p.force || 50) - 18) / 7), 1, 10) : U.safeInt(sellerLevel, 7);
    const bLv = U.safeInt(buyerLevel, 7);
    const sCountry = isUnattached ? (p.nationality || '') : sellerCountry;
    const bDiv = U.safeInt(buyerDiv, 1);

    const hasHomeTie = Boolean(
      ex.buyerId && U && typeof U.homeTieOf === 'function'
      && U.homeTieOf(p, { id: ex.buyerId, country: buyerCountry, division: bDiv })
    );
    const homeCfg = (C && C.HOME_TIE) || { levelGap: 2, forceOver: 4 };
    const homeLvSlack = hasHomeTie ? (homeCfg.levelGap || 0) : 0;
    const homeForceOver = hasHomeTie ? (homeCfg.forceOver || 0) : 0;

    if (refusesStatus(p, sLv, bLv, rankInClub, homeLvSlack)) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseLevel', code: 'REFUSE_LVL', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }
    if (isUnattached) {
      if (sCountry && buyerCountry && !U.sameCountry(sCountry, buyerCountry) && !U.hasAffinity(sCountry, buyerCountry) && (bDiv < 1 || bDiv > 2)) {
        return { status: 'REFUSE', mult: pol.mult, reason: 'refuseDistance', code: 'REFUSE_DIST', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
      }
    } else if (refusesDistance(p, sCountry, buyerCountry, sLv, bLv, homeLvSlack, bDiv, ex.contSlack || 0)) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseDistance', code: 'REFUSE_DIST', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }

    const ceil = buyerForceCeiling(buyerRep, buyerDiv, avgTop11, ctLevel);
    const pRulesF = toRulesForce(p && p.force);
    let doubleSalary = pol.clubPolicy === 'doubleSalary';
    if (pRulesF > ceil + 5 + homeForceOver) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseLevel', code: 'REFUSE_LVL', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }
    if (hasHomeTie) {
      doubleSalary = false;
    } else if (pRulesF > ceil) {
      doubleSalary = true;
    }

    return {
      status: 'OK',
      mult: pol.mult,
      reason: pol.reason || null,
      buyout: pol.buyout || 0,
      reasons: pol.reasons || [],
      code: doubleSalary ? 'CEIL_2X' : 'OK',
      doubleSalary,
      salaryMul: doubleSalary ? 2.0 : 1.0,
      ceilMult: 1.0,
      isKeyTop: pol.isKeyTop,
      isYoungStar: pol.isYoungStar,
      stance: pol.stance || null,
    };
  }

  // Bytecode #3895 buyPersuadable: BUY_PERSUADE { levelGap: 2, forceOver: 5, wageFloor: 1.8 }
  function buyPersuadable(p, sellerCountry, buyerCountry, sellerLevel, buyerLevel, pol, extra = null) {
    if (!pol || pol.status !== 'REFUSE') return false;
    if (pol.reason === 'lastInPosition' || pol.reason === 'onlyGoalkeeper' || pol.reason === 'domesticRival' || pol.reason === 'transferPolicy') return false;
    if (pol.reason !== 'refuseLevel' && pol.reason !== 'refuseDistance') return false;
    const ex = (extra && typeof extra === 'object') ? extra : {};
    const bp = C.BUY_PERSUADE || { levelGap: 2, forceOver: 5 };
    const bLv = U.safeInt(buyerLevel, 7);
    const sLv = U.safeInt(sellerLevel, 7);
    const bDiv = U.safeInt(ex.buyerDiv, 1);
    const rankInClub = U.safeInt(ex.rankInClub, 99);
    const isUnattached = Boolean(ex.isUnattached || !sellerCountry || sLv <= 0);

    const hasHomeTie = Boolean(
      ex.buyerId && U && typeof U.homeTieOf === 'function'
      && U.homeTieOf(p, { id: ex.buyerId, country: buyerCountry, division: bDiv })
    );
    const homeCfg = (C && C.HOME_TIE) || { levelGap: 2, forceOver: 4 };
    const homeLvSlack = hasHomeTie ? (homeCfg.levelGap || 0) : 0;
    const homeForceOver = hasHomeTie ? (homeCfg.forceOver || 0) : 0;
    const totalLvSlack = (bp.levelGap || 2) + homeLvSlack;

    if (isUnattached) {
      if (sellerCountry && buyerCountry && !U.sameCountry(sellerCountry, buyerCountry) && !U.hasAffinity(sellerCountry, buyerCountry) && (bDiv < 1 || bDiv > 2)) {
        return false;
      }
    } else if (refusesDistance(p, sellerCountry, buyerCountry, sLv, bLv, totalLvSlack, bDiv, ex.contSlack || 0)) {
      return false;
    }
    if (refusesStatus(p, sLv, bLv, rankInClub, totalLvSlack)) return false;

    if (ex.buyerRep !== undefined) {
      const ceil = buyerForceCeiling(ex.buyerRep, bDiv, ex.avgTop11 || 0, ex.ctLevel || 1);
      if (toRulesForce(p && p.force) > ceil + 5 + (bp.forceOver || 5) + homeForceOver) return false;
    }
    return true;
  }

  // Bytecode #24941 persuadeChance: base 0.25 + starterBonus + perWage + perPrice (maks 0.85)
  function persuadeChance(p, sellerLevel, buyerLevel, buyerRep, buyerDiv, wageMul = 2.5, priceMul = 1.5, role = 'starter', ex = null) {
    const bp = C.BUY_PERSUADE || {};
    const cfgEx = (ex && typeof ex === 'object') ? ex : {};
    const ceil = buyerForceCeiling(buyerRep, buyerDiv, cfgEx.avgTop11 || 0, cfgEx.ctLevel || 1);
    const forceGap = Math.max(0, U.safeNum(p && p.force, 0) - ceil);
    const priceGap = priceMul > 0 ? Math.max(0, (priceMul / (wageMul > 0 ? 1 : 1)) - 1) : 0;
    const bonus = (role === 'starter' ? (bp.starterBonus || 0.15) : 0);
    const prob = (bp.base || 0.25) + bonus + (forceGap / 0.1) * (bp.perWage || 0.05) * 0.01 + (priceGap / 0.1) * (bp.perPrice || 0.06);
    const gapLv = Math.max(0, U.safeInt(sellerLevel, 7) - U.safeInt(buyerLevel, 7));
    const adjusted = prob - Math.max(0, gapLv - 2) * 0.04;
    return U.roundTo(U.clamp(adjusted, bp.base || 0.25, bp.max || 0.85), 2);
  }

  /**
   * Simulasi cepat dampak perubahan skuad (Cart / What-If Transfer) terhadap Win%, xPts, xG,
   * formasi terbaik, dan kekuatan sektor terhadap lawan acuan (`oppPow`) via #21822 + #48031.
   */
  function evaluateSquadImpact(simRoster, oppPow, opts = {}) {
    const isHome = opts.isHome !== undefined ? Boolean(opts.isHome) : true;
    const neutral = Boolean(opts.neutral);
    const oppStyle = String(opts.oppStyle || 'Balanced');
    const oppFocus = String(opts.oppFocus || 'Center');
    const foreignCap = opts.foreignRule || U.safeInt(opts.foreignCap, 7);
    const userCountry = String(opts.userCountry || '');
    const repLevel = U.safeInt(opts.repLevel, 3);
    const formList = Array.isArray(opts.formations) && opts.formations.length
      ? [...opts.formations]
      : Object.keys(C.FORMATIONS).filter(fk => !(C.FORMATION_BUGS && C.FORMATION_BUGS[fk] && C.FORMATION_BUGS[fk].hasBug));
    if (opts.activeFormationRaw && String(opts.activeFormationRaw).includes('~') && !formList.includes(opts.activeFormationRaw)) {
      formList.push(opts.activeFormationRaw);
    }

    let best = null;
    for (const fk of formList) {
      const xiRes = solveBestXi(simRoster, fk, foreignCap, userCountry, null, false, repLevel);
      const uPowBase = computeEngineSectorPower(xiRes, fk, {
        isHome, crowdOver70: true, style: 'Balanced', marking: 'Heavy',
      });
      const simC = simulateMatchExpectation(uPowBase, oppPow, {
        isHome, neutral, focus: 'Center', oppFocus, style: 'Balanced', oppStyle,
      });
      const simW = simulateMatchExpectation(uPowBase, oppPow, {
        isHome, neutral, focus: 'Wings', oppFocus, style: 'Balanced', oppStyle,
      });
      const optFocus = simC.xPts >= simW.xPts ? 'Center' : 'Wings';
      const sim = optFocus === 'Center' ? simC : simW;
      const wfPen = xiRes.wrongFootCount * 0.002;
      const score = sim.xPts - wfPen;
      if (!best || score > best.score) {
        best = {
          score,
          formation: fk,
          xiRes,
          uPow: { ...uPowBase, ATK: sim.effAtkUser },
          optFocus,
          optStyle: 'Balanced',
          sim,
        };
      }
    }

    if (!best) return null;

    // Cek seluruh 10 Play Styles (4 legacy + 6 OTA 3.0.0) pada formasi terbaik
    let bestStyle = 'Balanced';
    let bestSim = best.sim;
    let bestPow = best.uPow;
    const impStyles = (C.PLAY_STYLES_ALL || ['balanced', 'offensive', 'counter', 'defensive', 'possession', 'vertical', 'direct', 'highPress', 'counterPress', 'lowBlock'])
      .map(k => styleDisplayLabel(k));
    for (const stTry of impStyles) {
      if (stTry === 'Balanced') continue;
      const pTry = computeEngineSectorPower(best.xiRes, best.formation, {
        isHome, crowdOver70: true, style: stTry, marking: 'Heavy',
      });
      const sTry = simulateMatchExpectation(pTry, oppPow, {
        isHome, neutral, focus: best.optFocus, oppFocus, style: stTry, oppStyle,
      });
      if (sTry.xPts >= bestSim.xPts + 0.012) {
        bestStyle = stTry;
        bestSim = sTry;
        bestPow = { ...pTry, ATK: sTry.effAtkUser };
      }
    }

    // Cek opsi False Nine (#42849 picker: hanya MA/ATA/SA di lini depan; #22453) pada formasi & gaya terbaik
    let falseNineTarget = null;
    const F9_POS_IMP = ['MA', 'MO', 'ATA', 'A', 'SA'];
    const atkItems = (best.xiRes.xi || []).filter(it => it.sectorCode === 'A' && it.player);
    const f9EligImp = atkItems.filter(it => F9_POS_IMP.includes(String(it.player.pos || '').toUpperCase()));
    if (atkItems.length >= 2 && f9EligImp.length > 0) {
      for (const it of f9EligImp) {
        const p = it.player;
        const pF9 = computeEngineSectorPower(best.xiRes, best.formation, {
          isHome, crowdOver70: true, style: bestStyle, marking: 'Heavy', falseNineId: p.id,
        });
        const sF9 = simulateMatchExpectation(pF9, oppPow, {
          isHome, neutral, focus: best.optFocus, oppFocus, style: bestStyle, oppStyle,
        });
        if (sF9.xPts >= bestSim.xPts + 0.005) {
          bestSim = sF9;
          bestPow = { ...pF9, ATK: sF9.effAtkUser };
          falseNineTarget = { id: p.id, name: p.name, pos: U.posEn(p.pos) };
        }
      }
    }

    return {
      formation: best.formation,
      avgScore: best.xiRes.avgScore,
      chemistry: best.xiRes.chemistry,
      wrongFootCount: best.xiRes.wrongFootCount,
      xiIds: (best.xiRes.xi || []).map(a => a.player.id),
      xiSummary: (best.xiRes.xi || []).map(a => ({
        id: a.player.id,
        name: a.player.name,
        slot: a.slot,
        pos: a.player.pos,
        force: a.player.force,
      })),
      winPct: bestSim.winPct,
      drawPct: bestSim.drawPct,
      lossPct: bestSim.lossPct,
      xPts: bestSim.xPts,
      xGF: bestSim.xGF,
      xGA: bestSim.xGA,
      possPct: bestSim.possPct,
      optFocus: best.optFocus,
      optStyle: bestStyle,
      falseNineTarget,
      uPow: bestPow,
    };
  }

  /**
   * Morale Tim & Bonus Glow (OTA 01a20f1b: buildSide #22235 & effectiveSectors #22238):
   * - Kumpulkan rating pemain XI (>=6 pemain punya rating > 0; jika < 6 maka baseMorale = 0)
   * - baseMorale = clamp(-1, +1, (avgRating - 6.3) / 1.2)
   * - glowV = (bonusGlow && bonusGlow.left > 0) ? Number(bonusGlow.v || 0) : 0
   * - totalMorale = clamp(-1, +1, baseMorale + glowV) -> rawMid *= (1 + 0.03 * totalMorale)
   */
  function computeTeamMoraleV9(xiPlayers, bonusGlow = null, fallbackRatingsMap = null) {
    const list = Array.isArray(xiPlayers) ? xiPlayers : [];
    const ratings = [];
    for (const item of list) {
      const p = (item && item.player) ? item.player : item;
      if (!p) continue;
      let r = U.safeNum(p.avgRating, 0);
      if (r <= 0 && fallbackRatingsMap) {
        const keyId = p.id ? String(p.id) : '';
        const keyNm = p.name ? String(p.name).toLowerCase() : '';
        const fb = (keyId && fallbackRatingsMap.get(keyId)) || (keyNm && fallbackRatingsMap.get(keyNm)) || 0;
        r = U.safeNum(fb, 0);
      }
      if (r > 0) ratings.push(r);
    }
    const ratedCount = ratings.length;
    const avgRating = ratedCount > 0
      ? U.roundTo(ratings.reduce((a, b) => a + b, 0) / ratedCount, 2)
      : 0;
    const baseMorale = ratedCount >= 6
      ? U.roundTo(U.clamp((avgRating - 6.3) / 1.2, -1.0, 1.0), 3)
      : 0.0;
    const glowLeft = (bonusGlow && typeof bonusGlow === 'object') ? Math.max(0, U.safeInt(bonusGlow.left, 0)) : 0;
    const glowV = glowLeft > 0 ? U.roundTo(U.safeNum(bonusGlow.v, 0), 3) : 0.0;
    const totalMorale = U.roundTo(U.clamp(baseMorale + glowV, -1.0, 1.0), 3);
    const winSimMorale = U.roundTo(U.clamp(baseMorale + 0.30, -1.0, 1.0), 3);
    const missSimMorale = U.roundTo(U.clamp(baseMorale - 0.20, -1.0, 1.0), 3);
    const headroom = U.roundTo(Math.max(0, 1.0 - baseMorale), 3);
    const winGainMorale = U.roundTo(Math.max(0, winSimMorale - baseMorale), 3);
    return {
      avgRating,
      ratedCount,
      hasEnoughRatings: ratedCount >= 6,
      baseMorale,
      glowV,
      glowLeft,
      totalMorale,
      midBoostPct: U.roundTo(totalMorale * 3.0, 2),
      baseMidBoostPct: U.roundTo(baseMorale * 3.0, 2),
      headroom,
      isCapped: baseMorale >= 0.95,
      winSimMorale,
      winSimMidBoostPct: U.roundTo(winSimMorale * 3.0, 2),
      winGainMidPct: U.roundTo(winGainMorale * 3.0, 2),
      missSimMorale,
      missSimMidBoostPct: U.roundTo(missSimMorale * 3.0, 2),
      missDropMidPct: U.roundTo((baseMorale - missSimMorale) * 3.0, 2),
    };
  }

  /**
   * Bytecode #23991 & #62454: Label Kecocokan Formasi di UI Game (Great Fit >= 98.5%, Good Fit >= 96.0%, sisanya Low Fit).
   */
  function classifyFormationFit(score, maxScore) {
    const sc = U.safeNum(score, 0);
    const mx = U.safeNum(maxScore, 0);
    if (mx <= 0 || sc <= 0) {
      return { fitRatio: 0, fitPct: 0, fitTier: 'low', fitLabel: 'Low Fit' };
    }
    const ratio = sc / mx;
    const th = C.FORMATION_FIT_THRESHOLDS || { great: 0.985, good: 0.960 };
    let fitTier = 'low';
    let fitLabel = 'Low Fit';
    if (ratio >= th.great) {
      fitTier = 'great';
      fitLabel = 'Great Fit';
    } else if (ratio >= th.good) {
      fitTier = 'good';
      fitLabel = 'Good Fit';
    }
    return {
      fitRatio: U.roundTo(ratio, 4),
      fitPct: U.roundTo(ratio * 100, 1),
      fitTier,
      fitLabel,
    };
  }

  function attachFormationFitTiers(formRows) {
    if (!Array.isArray(formRows) || !formRows.length) return formRows || [];
    let maxScore = 0;
    for (const r of formRows) {
      if (!r || r.hasFormationBug) continue;
      const sc = U.safeNum(r.totalScore !== undefined ? r.totalScore : r.tot, 0);
      if (sc > maxScore) maxScore = sc;
    }
    if (maxScore <= 0) {
      for (const r of formRows) {
        const sc = U.safeNum(r && (r.totalScore !== undefined ? r.totalScore : r.tot), 0);
        if (sc > maxScore) maxScore = sc;
      }
    }
    for (const r of formRows) {
      if (!r) continue;
      const sc = U.safeNum(r.totalScore !== undefined ? r.totalScore : r.tot, 0);
      Object.assign(r, classifyFormationFit(sc, maxScore));
    }
    return formRows;
  }


  Object.assign(T, {
    classifyFormationFit,
    attachFormationFitTiers,
    computeTeamMoraleV9,
    recommendMatchupForOpponent,
    evaluateSquadImpact,
    detectSquadHoles,
    buyerForceCeiling,
    lastInPosition,
    precomputeSellerMeta,
    sellerStance,
    transferPolicy,
    refusesDistance,
    refusesStatus,
    userBuyPolicy,
    buyPersuadable,
    persuadeChance,
  });
})(typeof window !== 'undefined' ? window : globalThis);
