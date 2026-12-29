/**
 * LigaFoot Optimizer — Skill Context & Training Recommendation SSOT (R3 split from tactics.js)
 * Wajib dimuat SETELAH js/engine/tactics.js.
 */
(function (root) {
  'use strict';
  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const T = LF.tactics;
  const { adaptedPos, checkSkillPlanStatus, estimateNewSkillWeeks, evalSkillStackingForSector, foreignRuleForMatch, getSkillPoolForPosition, normalizeStyleKey, repToLevel, resolveFormationSpec, skillSlots, skillWeeklyGain, solveBestXi, styleDisplayLabel, styleFx } = T;

  // ==================== SSOT KONTEKS & REKOMENDASI LATIHAN SKILL ====================
  function buildSkillContextSignature(data) {
    if (!data || typeof data !== 'object') return '';
    const m = data.meta || {};
    const roster = Array.isArray(data.roster) ? data.roster : [];
    const rosterSig = roster
      .map(p => [
        p.id || '',
        p.pos || '',
        p.ap || '',
        Math.round(U.safeNum(p.apv, 0)),
        p.apm ? 1 : 0,
        p.force || 0,
        p.s1 || '',
        p.s2 || '',
        p.sk || '',
        Math.round(U.safeNum(p.skv, 0)),
        p.sks || 0,
        p.skn ?? '',
        p.injured ? 1 : 0,
        p.suspended ? 1 : 0,
      ].join(':'))
      .sort()
      .join(';');
    const rule = m.xiForeignRule ? JSON.stringify(m.xiForeignRule) : String(m.xiForeignCap ?? m.foreignCap ?? '');
    return [
      m.userId || '',
      m.currentDate || '',
      m.season || 1,
      m.week || 1,
      m.ctLevel || 1,
      m.activeFormationRaw || m.activeFormation || '4-3-3',
      rule,
      rosterSig,
    ].join('|');
  }

  function _cloneSkillPlayer(p, slotNum, targetSkill) {
    const s1 = String(p.s1 || p.skill1 || '').trim().toUpperCase();
    const s2 = String(p.s2 || p.skill2 || '').trim().toUpperCase();
    const nxt = String(targetSkill || '').trim().toUpperCase();
    const outS1 = slotNum === 1 ? nxt : s1;
    const outS2 = slotNum === 2 ? nxt : s2;
    return {
      ...p,
      s1: outS1,
      s2: outS2,
      skill1: outS1,
      skill2: outS2,
    };
  }

  function _evalSectorWithNonStack(sectorCode, s1Raw, s2Raw) {
    const sec = String(sectorCode || 'M').toUpperCase();
    const s1 = String(s1Raw || '').trim().toUpperCase();
    const s2 = String(s2Raw || '').trim().toUpperCase();
    const base = evalSkillStackingForSector(sec, s1, s2);
    const sameDup = Boolean(s1 && s2 && s1 === s2);
    let nonStackPair = null;
    let nonStackNote = '';
    if (sameDup) {
      nonStackPair = `${U.skillEn(s1)}+${U.skillEn(s2)}`;
      nonStackNote = `Skill kembar ${U.skillEn(s1)} tidak menumpuk`;
    } else if (sec === 'D' && ((s1 === 'DES' && s2 === 'MAR') || (s1 === 'MAR' && s2 === 'DES'))) {
      nonStackPair = 'TCK+MRK';
      nonStackNote = 'TCK+MRK tidak menambah bonus sektor D kedua (tetap +5% sekali)';
    } else if (sec === 'M' && ((s1 === 'PAS' && s2 === 'ARM') || (s1 === 'ARM' && s2 === 'PAS'))) {
      nonStackPair = 'PAS+PLY';
      nonStackNote = 'PAS+PLY tidak menambah bonus sektor M kedua (tetap +3% sekali)';
    }
    return {
      stackPct: base.stackPct,
      mul: base.mul,
      nonStack: Boolean(nonStackPair),
      nonStackPair,
      nonStackNote,
    };
  }

  function _measurePlayerRoleEffects(p, slotCode, sectorCode, styleKey) {
    const pos = String((p && (p.adaptedPos || p.pos)) || slotCode || 'MC').toUpperCase();
    const natPos = String((p && p.pos) || pos).toUpperCase();
    const sec = String(sectorCode || (natPos === 'G' ? 'G' : (C.EXACT_CAT && C.EXACT_CAT[pos] <= 2 ? 'D' : (C.EXACT_CAT && C.EXACT_CAT[pos] === 3 ? 'M' : 'A')))).toUpperCase();
    const s1 = String((p && (p.s1 || p.skill1)) || '').trim().toUpperCase();
    const s2 = String((p && (p.s2 || p.skill2)) || '').trim().toUpperCase();
    const has = (sk) => s1 === sk || s2 === sk;

    let gkSavePct = 0;
    if (sec === 'G' || natPos === 'G') {
      if (s1 === 'REF' || s1 === 'COL') gkSavePct += 4;
      else if (s1 === 'SAI') gkSavePct += 2;
      if (s2 === 'REF' || s2 === 'COL') gkSavePct += 2;
      else if (s2 === 'SAI') gkSavePct += 1;
    }

    const wingEligiblePos = ['LD', 'LE', 'LAT', 'PD', 'PE'].includes(natPos) || ['LD', 'LE', 'LAT', 'PD', 'PE'].includes(pos);
    return {
      gkSavePct,
      gkPenPct: (sec === 'G' || natPos === 'G') && (has('DPE') || has('PEN')) ? 8 : 0,
      finAttack: sec === 'A' && has('FIN'),
      finFk: sec !== 'G' && has('FIN'),
      wingCrosser: sec !== 'G' && wingEligiblePos && has('CRU'),
      cornerSlot: s1 === 'CRU' ? 1 : (s2 === 'CRU' ? 2 : 0),
      midPlaymaker: sec === 'M' && (has('PAS') || has('ARM')),
      f9Eligible: ['MA', 'MO', 'ATA', 'A', 'SA'].includes(natPos) && (has('PAS') || has('ARM')),
      resStamina: sec !== 'G' && has('RES'),
      counterVel: (sec === 'A' || sec === 'M' || sec === 'X') && has('VEL') && styleKey === 'counter',
    };
  }

  function _computePlayStyleSnapshot(styleKey, xiEntries = [], spec = null) {
    const key = normalizeStyleKey(styleKey || 'balanced');
    const label = styleDisplayLabel(key);
    const list = Array.isArray(xiEntries) ? xiEntries : [];
    const players = list.map(it => (it && (it.player || it.p)) || it).filter(Boolean);
    const out = players.filter(p => String(p.pos || '').toUpperCase() !== 'G');
    const outCount = out.length;
    const cfg = C.STYLE_EFFECTS && C.STYLE_EFFECTS[key];
    if (cfg) {
      const fx = styleFx(key, players);
      const matchCount = out.filter(p => cfg.skills.some(sk => (p.s1 || p.skill1) === sk || (p.s2 || p.skill2) === sk)).length;
      const reqCount = outCount > 0 ? Math.ceil(outCount * cfg.fit[2]) : 0;
      return {
        key,
        label: fx.label || label,
        isNew: true,
        skills: cfg.skills.slice(),
        matchCount,
        outCount,
        reqCount,
        reqRatio: cfg.fit[2],
        fit: fx.fit,
        maxFit: cfg.fit[1],
        energyMul: fx.energy,
        resRatio: fx.resRatio,
        saturated: outCount > 0 && fx.matchRatio >= cfg.fit[2],
      };
    }
    let velCount = 0;
    let amxCount = 0;
    const rs = (spec && spec.ruleSlots) || [];
    list.forEach((it, idx) => {
      const p = it && (it.player || it.p || it);
      const rId = it && it.ruleId !== undefined ? it.ruleId : rs[idx];
      const sec = (it && it.sectorCode) || (C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[rId] && C.RULE_SLOT_INFO[rId].sec) || (idx === 0 ? 'G' : 'M');
      if (sec === 'A' || sec === 'M' || sec === 'X') {
        amxCount++;
        if (p && ((p.s1 || p.skill1) === 'VEL' || (p.s2 || p.skill2) === 'VEL')) velCount++;
      }
    });
    const speedRatio = amxCount > 0 ? (velCount / amxCount) : 0;
    const counterConvPct = key === 'counter' ? U.roundTo((0.06 + 0.06 * speedRatio) * 100, 1) : 0;
    return {
      key,
      label,
      isNew: false,
      skills: key === 'counter' ? ['VEL'] : [],
      matchCount: key === 'counter' ? velCount : 0,
      outCount: key === 'counter' ? amxCount : outCount,
      reqCount: key === 'counter' ? amxCount : 0,
      reqRatio: key === 'counter' ? 1.0 : 0,
      fit: 1.0,
      maxFit: 1.0,
      energyMul: 1.0,
      resRatio: 0,
      saturated: false,
      counterConvPct,
    };
  }

  function resolveSkillPlanContext(data, prefs = {}) {
    const D = data || {};
    const m = D.meta || {};
    const roster = Array.isArray(D.roster) ? D.roster : [];
    const upcoming = Array.isArray(D.upcoming) ? D.upcoming : [];
    const formCompare = Array.isArray(D.formCompare) ? D.formCompare : [];
    const curSignature = buildSkillContextSignature(D);

    const rawGoal = String(prefs.goal || 'season_xi');
    const goal = ['season_xi', 'match_strategy', 'youth_invest'].includes(rawGoal) ? rawGoal : 'season_xi';
    const matchIdx = Math.max(0, Math.min(Math.max(0, upcoming.length - 1), U.safeInt(prefs.matchIdx, 0)));
    const fx = upcoming[matchIdx] || null;
    const fxMatchup = fx && fx.matchup ? fx.matchup : null;

    const mcSnap = prefs.mcSnapshot || null;
    const hasMcSnap = Boolean(mcSnap && mcSnap.best && mcSnap.best.formation);
    const mcValid = Boolean(hasMcSnap && (!mcSnap.signature || mcSnap.signature === curSignature));
    const mcStale = Boolean(hasMcSnap && !mcValid);

    const formPref = prefs.formation && prefs.formation !== 'auto' ? String(prefs.formation) : null;
    const stylePref = prefs.playStyle && prefs.playStyle !== 'auto' ? String(prefs.playStyle) : null;

    let sourceType = 'active';
    let sourceLabel = 'Formasi aktif save';
    let isStrengthRankOnly = false;
    let formation = m.activeFormationRaw || m.activeFormation || '4-3-3';
    let autoStyle = 'Balanced';
    let attackFocus = 'Mixed';

    if (goal === 'match_strategy' && fxMatchup && fxMatchup.recommended) {
      sourceType = 'warroom';
      sourceLabel = `War Room · vs ${fx.oppName || 'Lawan'}`;
      formation = fxMatchup.recommended.formation || formation;
      autoStyle = fxMatchup.playStyle || autoStyle;
      attackFocus = fxMatchup.attackFocus || attackFocus;
    } else if (mcValid) {
      sourceType = 'mc';
      sourceLabel = 'Universal Monte Carlo';
      formation = mcSnap.best.formation || formation;
      autoStyle = mcSnap.best.bestStyle || autoStyle;
      attackFocus = mcSnap.best.bestFocus || attackFocus;
    } else if (fxMatchup && fxMatchup.recommended) {
      sourceType = 'warroom';
      sourceLabel = `War Room · vs ${fx.oppName || 'Lawan'}`;
      formation = fxMatchup.recommended.formation || formation;
      autoStyle = fxMatchup.playStyle || autoStyle;
      attackFocus = fxMatchup.attackFocus || attackFocus;
    } else if (formCompare.length) {
      const topRank = formCompare.find(r => !r.hasFormationBug) || formCompare[0];
      sourceType = 'formcompare';
      sourceLabel = 'Peringkat kekuatan skuad (bukan hasil MC / Win%)';
      isStrengthRankOnly = true;
      formation = topRank.formation || formation;
    }

    const formationManual = Boolean(formPref);
    if (formationManual) {
      formation = formPref;
    }
    const playStyleManual = Boolean(stylePref);
    const playStyleKey = normalizeStyleKey(playStyleManual ? stylePref : autoStyle);
    const playStyleLabel = styleDisplayLabel(playStyleKey);

    const baseRule = m.xiForeignRule || m.xiForeignCap || m.foreignCap || 7;
    const foreignCap = (goal === 'match_strategy' && fx)
      ? foreignRuleForMatch(baseRule, fx.compKind, fx.compId, m.country || '')
      : baseRule;
    const repLevel = m.repLevel !== undefined ? m.repLevel : repToLevel(m.reputation || 50);
    const spec = resolveFormationSpec(formation);
    const xiRes = solveBestXi(roster, formation, foreignCap, m.country || '', null, false, repLevel);
    const xiValid = Boolean(xiRes && xiRes.valid !== false && Array.isArray(xiRes.xi) && xiRes.xi.length === 11);

    const altCandidates = [];
    const seenAlt = new Set([formation]);
    const pushAlt = (fk, tag) => {
      if (!fk || seenAlt.has(fk)) return;
      const sp = resolveFormationSpec(fk);
      if (sp.hasBug) return;
      seenAlt.add(fk);
      altCandidates.push({ formation: fk, sourceTag: tag, spec: sp });
    };
    if (mcValid && Array.isArray(mcSnap.rows)) {
      for (const r of mcSnap.rows) {
        pushAlt(r.formation, 'MC');
        if (altCandidates.length >= 3) break;
      }
    }
    if (altCandidates.length < 3 && fxMatchup && Array.isArray(fxMatchup.top3)) {
      for (const tf of fxMatchup.top3) {
        pushAlt(tf.formation, 'War Room');
        if (altCandidates.length >= 3) break;
      }
    }
    if (altCandidates.length < 3) {
      for (const fc of formCompare) {
        if (!fc.hasFormationBug) pushAlt(fc.formation, 'Kekuatan Skuad');
        if (altCandidates.length >= 3) break;
      }
    }

    let matchMeta = null;
    if (fx) {
      const curD = m.currentDate ? String(m.currentDate).slice(0, 10) : '';
      const mD = fx.dateStr ? String(fx.dateStr).slice(0, 10) : '';
      const hasDates = /^\d{4}-\d{2}-\d{2}$/.test(curD) && /^\d{4}-\d{2}-\d{2}$/.test(mD);
      const daysUntil = hasDates ? U.daysBetweenIso(curD, mD) : null;
      matchMeta = {
        index: matchIdx,
        oppName: fx.oppName || 'Lawan',
        compName: fx.compName || '',
        roundName: fx.roundName || '',
        dateStr: mD || null,
        currentDate: curD || null,
        isHome: Boolean(fx.isHome),
        neutral: Boolean(fx.neutral),
        daysUntil,
      };
    }

    const styleStatusBefore = _computePlayStyleSnapshot(playStyleKey, xiRes.xi || [], spec);
    return {
      goal,
      sourceType,
      sourceLabel,
      formationManual,
      playStyleManual,
      isStrengthRankOnly,
      mcStale,
      mcValid,
      contextSignature: curSignature,
      currentDate: m.currentDate || null,
      season: U.safeInt(m.season, 1),
      ctLevel: Math.max(1, U.safeInt(m.ctLevel, 1)),
      country: m.country || '',
      repLevel,
      foreignCap,
      formation,
      baseFormation: spec.baseFormation || formation.split('~')[0],
      isCustom: Boolean(spec.isCustom || String(formation).includes('~')),
      spec,
      playStyleKey,
      playStyleLabel,
      attackFocus,
      xiRes,
      xiValid,
      missingSlots: (xiRes && xiRes.missingSlots) || [],
      altFormations: altCandidates,
      matchMeta,
      styleStatusBefore,
    };
  }

  function evaluateSkillChange(roster, player, targetSlotNum, targetSkill, ctx, opts = {}) {
    const busyCount = U.safeInt(opts.busyCount, 0);
    const ctLevel = Math.max(1, U.safeInt(opts.ctLevel !== undefined ? opts.ctLevel : ctx.ctLevel, 1));
    const currentSeason = opts.currentSeason !== undefined ? opts.currentSeason : ctx.season;
    const tgt = String(targetSkill || '').trim().toUpperCase();
    const s1Before = String(player.s1 || player.skill1 || '').trim().toUpperCase();
    const s2Before = String(player.s2 || player.skill2 || '').trim().toUpperCase();
    const oldSkill = targetSlotNum === 1 ? s1Before : s2Before;

    const status = checkSkillPlanStatus(player, ctLevel, busyCount, currentSeason, tgt, targetSlotNum);
    const pool = getSkillPoolForPosition(player.pos);
    const clonedP = _cloneSkillPlayer(player, targetSlotNum, tgt);
    const s1After = clonedP.s1;
    const s2After = clonedP.s2;

    const xiList = (ctx.xiRes && Array.isArray(ctx.xiRes.xi)) ? ctx.xiRes.xi : [];
    const starterEntry = xiList.find(a => a && a.player && a.player.id === player.id) || null;
    const isStarter = Boolean(starterEntry);
    const slotPos = starterEntry ? starterEntry.slot : (player.adaptedPos || player.pos || 'MC');
    const ruleId = starterEntry ? starterEntry.ruleId : null;
    const natCat = (C.EXACT_CAT && (player.pos in C.EXACT_CAT)) ? C.EXACT_CAT[player.pos] : U.posCategory(player.pos);
    const fallbackSec = natCat === 0 ? 'G' : (natCat <= 2 ? 'D' : (natCat === 3 ? 'M' : 'A'));
    const sectorCode = starterEntry ? (starterEntry.sectorCode || fallbackSec) : fallbackSec;
    const isWildcard = Boolean(starterEntry && starterEntry.wildcard);
    const droppedByBug = Boolean(starterEntry && starterEntry.droppedByBug);

    const secBefore = _evalSectorWithNonStack(sectorCode, s1Before, s2Before);
    const secAfter = _evalSectorWithNonStack(sectorCode, s1After, s2After);
    const secDelta = U.roundTo(secAfter.stackPct - secBefore.stackPct, 2);

    const afterXiEntries = isStarter
      ? xiList.map(a => (a && a.player && a.player.id === player.id) ? { ...a, player: clonedP } : a)
      : xiList;
    const styleBefore = ctx.styleStatusBefore || _computePlayStyleSnapshot(ctx.playStyleKey, xiList, ctx.spec);
    const styleAfter = isStarter
      ? _computePlayStyleSnapshot(ctx.playStyleKey, afterXiEntries, ctx.spec)
      : styleBefore;
    const styleDeltaFit = U.roundTo(styleAfter.fit - styleBefore.fit, 3);
    const lostStyleMatch = Boolean(isStarter && styleBefore.skills.includes(oldSkill) && !styleBefore.skills.includes(tgt) && (styleAfter.matchCount < styleBefore.matchCount));

    const effBefore = _measurePlayerRoleEffects(player, slotPos, sectorCode, ctx.playStyleKey);
    const effAfter = _measurePlayerRoleEffects(clonedP, slotPos, sectorCode, ctx.playStyleKey);
    const gained = [];
    const lost = [];
    const gkSaveDeltaPct = effAfter.gkSavePct - effBefore.gkSavePct;
    if (gkSaveDeltaPct > 0) gained.push(`Save GK +${gkSaveDeltaPct}% (#22455)`);
    else if (gkSaveDeltaPct < 0) lost.push(`Save GK ${gkSaveDeltaPct}%`);
    if (effAfter.gkPenPct > effBefore.gkPenPct) gained.push('Penalti GK +8%');
    else if (effAfter.gkPenPct < effBefore.gkPenPct) lost.push('Penalti GK +8%');
    if (effAfter.finAttack && !effBefore.finAttack) gained.push('FIN penyerang (+5% konversi & +4 bobot tembak)');
    else if (!effAfter.finAttack && effBefore.finAttack) lost.push('FIN penyerang (+5% konversi & +4 bobot tembak)');
    if (effAfter.finFk && !effBefore.finFk) gained.push('Free kick +2% (#20988)');
    else if (!effAfter.finFk && effBefore.finFk) lost.push('Free kick FIN (+2%)');
    if (effAfter.wingCrosser && !effBefore.wingCrosser) gained.push('Wing crosser #36800 (+2% sayap)');
    else if (!effAfter.wingCrosser && effBefore.wingCrosser) lost.push('Wing crosser #36800');
    if (effAfter.cornerSlot > 0 && effBefore.cornerSlot === 0) gained.push(`Corner taker ${effAfter.cornerSlot === 1 ? 's1 +3%' : 's2 +1.5%'}`);
    else if (effAfter.cornerSlot === 0 && effBefore.cornerSlot > 0) lost.push(`Corner taker ${effBefore.cornerSlot === 1 ? 's1 +3%' : 's2 +1.5%'}`);
    else if (effAfter.cornerSlot === 1 && effBefore.cornerSlot === 2) gained.push('Corner taker naik s2 +1.5% → s1 +3%');
    else if (effAfter.cornerSlot === 2 && effBefore.cornerSlot === 1) lost.push('Corner taker turun s1 +3% → s2 +1.5%');
    if (effAfter.midPlaymaker && !effBefore.midPlaymaker) gained.push('Playmaker tengah 1.5x (#36802)');
    else if (!effAfter.midPlaymaker && effBefore.midPlaymaker) lost.push('Playmaker tengah 1.5x');
    if (effAfter.resStamina && !effBefore.resStamina) gained.push('Hemat energi #21313');
    else if (!effAfter.resStamina && effBefore.resStamina) lost.push('Hemat energi RES');
    if (effAfter.counterVel && !effBefore.counterVel) gained.push('Konversi Counter-Attack (VEL)');
    else if (!effAfter.counterVel && effBefore.counterVel) lost.push('Konversi Counter-Attack (VEL)');

    const weeklyGain = skillWeeklyGain(player, ctLevel);
    const etaWeeks = estimateNewSkillWeeks(player, ctLevel);
    const etaDays = etaWeeks * 7;
    const pausedByInjury = Boolean(player.injured);
    const injuryDays = player.injuryDays || 0;

    let readyBeforeMatch = true;
    let afterMatchDeadline = false;
    let matchDeadlineUnknown = false;
    let deadlineNote = '';
    if (ctx.goal === 'match_strategy') {
      const mm = ctx.matchMeta;
      if (!mm || mm.daysUntil === null || mm.daysUntil === undefined) {
        readyBeforeMatch = false;
        matchDeadlineUnknown = true;
        deadlineNote = 'Tanggal laga atau tanggal save belum tersedia — kesiapan sebelum laga tidak dapat dipastikan.';
      } else {
        const minDaysNeeded = etaDays + (pausedByInjury ? Math.max(0, injuryDays) : 0);
        if (pausedByInjury && injuryDays <= 0) {
          readyBeforeMatch = false;
          matchDeadlineUnknown = true;
          deadlineNote = `Sedang cedera tanpa durasi jelas (laga ${mm.daysUntil}h lagi) — belum tentu selesai sebelum laga.`;
        } else if (minDaysNeeded > mm.daysUntil) {
          readyBeforeMatch = false;
          afterMatchDeadline = true;
          deadlineNote = `Selesai setelah laga (~${etaWeeks} mgg / ${minDaysNeeded}h vs laga ${mm.daysUntil}h lagi) — skill baru TIDAK tersedia untuk laga ini.`;
        } else {
          readyBeforeMatch = true;
          deadlineNote = `Diperkirakan selesai sebelum laga (~${etaWeeks} mgg / ${minDaysNeeded}h <= ${mm.daysUntil}h lagi).`;
        }
      }
    }

    const altDetails = (ctx.altFormations || []).map(alt => {
      const slots = (alt.spec && alt.spec.slots) || [];
      const rSlots = (alt.spec && alt.spec.ruleSlots) || [];
      let altSec = fallbackSec;
      const idxExact = slots.findIndex(s => s === player.pos || (player.adaptedPos && s === player.adaptedPos));
      if (idxExact >= 0 && C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[rSlots[idxExact]]) {
        altSec = C.RULE_SLOT_INFO[rSlots[idxExact]].sec || fallbackSec;
      }
      const b = _evalSectorWithNonStack(altSec, s1Before, s2Before);
      const a = _evalSectorWithNonStack(altSec, s1After, s2After);
      return {
        formation: alt.formation,
        sectorCode: altSec,
        deltaPct: U.roundTo(a.stackPct - b.stackPct, 2),
        beneficial: a.stackPct > b.stackPct,
      };
    });
    const altKeptCount = altDetails.filter(d => d.deltaPct >= 0).length;
    const altGainCount = altDetails.filter(d => d.deltaPct > 0).length;

    const potGap = Math.max(0, U.safeNum(player.potCap, player.force) - U.safeNum(player.force, 0));
    const isProspect = !isStarter || ((player.age || 25) <= 23 && potGap >= 4);

    // Skor prioritas optimizer (bukan angka asli game; hanya untuk pengurutan rekomendasi)
    let opt = 0;
    if (droppedByBug) {
      opt -= 20;
    } else {
      opt += secDelta * 12;
    }
    if (secAfter.nonStack && !secBefore.nonStack) opt -= 4;
    else if (!secAfter.nonStack && secBefore.nonStack) opt += 6;

    if (isStarter) {
      if (!styleBefore.saturated && styleDeltaFit > 0) opt += styleDeltaFit * 85;
      else if (styleDeltaFit < 0 || lostStyleMatch) opt += styleDeltaFit * 95 - 8;
      if (styleAfter.energyMul < styleBefore.energyMul) opt += (styleBefore.energyMul - styleAfter.energyMul) * 60;
      else if (styleAfter.energyMul > styleBefore.energyMul) opt -= (styleAfter.energyMul - styleBefore.energyMul) * 60;
      if (ctx.playStyleKey === 'counter') {
        opt += ((styleAfter.counterConvPct || 0) - (styleBefore.counterConvPct || 0)) * 3.5;
      }
    } else if (styleAfter.skills.includes(tgt) && !styleAfter.saturated) {
      // Cadangan/prospek hanya mendapat bobot proyeksi kecil untuk style yang belum jenuh
      opt += 1.5;
    }

    opt += gkSaveDeltaPct * 12;
    if (effAfter.gkPenPct > effBefore.gkPenPct) opt += 5;
    else if (effAfter.gkPenPct < effBefore.gkPenPct) opt -= 5;
    if (effAfter.finAttack && !effBefore.finAttack) opt += 18;
    else if (!effAfter.finAttack && effBefore.finAttack) opt -= 18;
    if (effAfter.finFk && !effBefore.finFk) opt += 4;
    else if (!effAfter.finFk && effBefore.finFk) opt -= 4;
    if (effAfter.wingCrosser && !effBefore.wingCrosser) opt += 12;
    else if (!effAfter.wingCrosser && effBefore.wingCrosser) opt -= 12;
    if (effAfter.cornerSlot > 0 && effBefore.cornerSlot === 0) opt += 5;
    else if (effAfter.cornerSlot === 0 && effBefore.cornerSlot > 0) opt -= 5;
    if (effAfter.midPlaymaker && !effBefore.midPlaymaker) opt += 7;
    else if (!effAfter.midPlaymaker && effBefore.midPlaymaker) opt -= 7;
    if (effAfter.resStamina && !effBefore.resStamina) opt += ((player.age || 25) >= 28 ? 8 : 5);
    else if (!effAfter.resStamina && effBefore.resStamina) opt -= 6;
    if (effAfter.counterVel && !effBefore.counterVel) opt += 8;
    else if (!effAfter.counterVel && effBefore.counterVel) opt -= 8;

    opt += altGainCount * 3 - (altDetails.length - altKeptCount) * 4;
    opt -= etaWeeks * 0.45;
    if (pausedByInjury) opt -= 6;

    if (ctx.goal === 'season_xi') {
      opt += isStarter ? (18 + U.safeNum(player.force, 0) * 0.15) : (potGap * 0.8 - 6);
    } else if (ctx.goal === 'match_strategy') {
      if (afterMatchDeadline || matchDeadlineUnknown) {
        // Jangan memberi dorongan kesiapan laga jika latihan tidak selesai sebelum pertandingan
        opt = Math.min(opt, 5) - 40;
      } else {
        opt += isStarter ? 24 : -8;
      }
    } else if (ctx.goal === 'youth_invest') {
      const age = U.safeNum(player.age, 25);
      const ageBonus = age <= 20 ? 18 : (age <= 23 ? 12 : (age <= 26 ? 3 : -14));
      opt += ageBonus + Math.min(25, potGap) * 1.15 + (isProspect ? 8 : 0);
    }

    return {
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      adaptedPos: player.adaptedPos || null,
      age: player.age,
      force: player.force,
      potCap: player.potCap,
      potGap,
      slotNum: targetSlotNum,
      oldSkill,
      newSkill: tgt,
      s1Before,
      s2Before,
      s1After,
      s2After,
      pool,
      status,
      planGroup: status.planGroup,
      role: {
        isStarter,
        isProspect,
        slotPos,
        ruleId,
        sectorCode,
        isWildcard,
        droppedByBug,
      },
      sector: {
        sectorCode,
        beforePct: secBefore.stackPct,
        afterPct: secAfter.stackPct,
        deltaPct: secDelta,
        beforeNonStack: secBefore.nonStack,
        afterNonStack: secAfter.nonStack,
        nonStackPair: secAfter.nonStackPair || secBefore.nonStackPair,
        nonStackNote: secAfter.nonStackNote,
      },
      playStyle: {
        styleKey: ctx.playStyleKey,
        styleLabel: styleAfter.label,
        isDirectXiEffect: isStarter,
        skills: styleAfter.skills,
        outCount: styleAfter.outCount,
        reqCount: styleAfter.reqCount,
        beforeMatch: styleBefore.matchCount,
        afterMatch: styleAfter.matchCount,
        beforeFit: styleBefore.fit,
        afterFit: styleAfter.fit,
        deltaFit: styleDeltaFit,
        beforeEnergy: styleBefore.energyMul,
        afterEnergy: styleAfter.energyMul,
        saturatedBefore: styleBefore.saturated,
        saturatedAfter: styleAfter.saturated,
        lostStyleMatch,
        counterBeforePct: styleBefore.counterConvPct || 0,
        counterAfterPct: styleAfter.counterConvPct || 0,
      },
      special: {
        gained,
        lost,
        gkSaveDeltaPct,
      },
      timing: {
        weeklyGain,
        etaWeeks,
        etaDays,
        pausedByInjury,
        injuryDays,
        readyBeforeMatch,
        afterMatchDeadline,
        matchDeadlineUnknown,
        deadlineNote,
      },
      altResilience: {
        keptCount: altKeptCount,
        gainCount: altGainCount,
        totalAlts: altDetails.length,
        details: altDetails,
      },
      optimizerScore: U.roundTo(opt, 2),
    };
  }

  function _hasPositiveSkillUtility(ev) {
    if (!ev) return false;
    if (ev.sector.deltaPct > 0) return true;
    if (ev.sector.beforeNonStack && !ev.sector.afterNonStack && ev.sector.deltaPct >= 0) return true;
    if (ev.playStyle.isDirectXiEffect && ev.playStyle.deltaFit > 0) return true;
    if (ev.special.gained.length > 0 && ev.sector.deltaPct >= 0 && ev.special.lost.length === 0) return true;
    if (ev.special.gkSaveDeltaPct > 0) return true;
    return false;
  }

  function recommendSkillTraining(data, prefs = {}) {
    const D = data || {};
    const ctx = resolveSkillPlanContext(D, prefs);
    const roster = Array.isArray(D.roster) ? D.roster : [];
    const skAudit = D.skillAudit || {};
    const ctLevel = Math.max(1, U.safeInt(skAudit.ctLevel !== undefined ? skAudit.ctLevel : ctx.ctLevel, 1));
    const currentSeason = U.safeInt(skAudit.season !== undefined ? skAudit.season : ctx.season, 1);
    const slotsTotal = skillSlots(ctLevel);
    const busyCount = U.safeInt(skAudit.usedSlots !== undefined ? skAudit.usedSlots : roster.filter(p => Boolean(p && p.sk)).length, 0);

    const startableStarters = [];
    const startableProspects = [];
    const plannedStarters = [];
    const plannedProspects = [];
    const byPlayerId = {};

    for (const p of roster) {
      if (!p || !p.id) continue;
      const pool = getSkillPoolForPosition(p.pos);
      const startOpts = [];
      const planOpts = [];
      const unavailOpts = [];

      for (const sk of pool) {
        for (const slotNum of [1, 2]) {
          const ev = evaluateSkillChange(roster, p, slotNum, sk, ctx, { busyCount, ctLevel, currentSeason });
          if (ev.planGroup === 'startable') startOpts.push(ev);
          else if (ev.planGroup === 'planned') planOpts.push(ev);
          else unavailOpts.push(ev);
        }
      }

      const rankFn = (a, b) => (b.optimizerScore - a.optimizerScore) || (a.slotNum - b.slotNum) || String(a.newSkill).localeCompare(String(b.newSkill));
      startOpts.sort(rankFn);
      planOpts.sort(rankFn);

      const bestStart = startOpts[0] || null;
      const bestPlan = planOpts[0] || null;
      const sampleStatus = checkSkillPlanStatus(p, ctLevel, busyCount, currentSeason, null, 1);

      byPlayerId[p.id] = {
        playerId: p.id,
        pool,
        baseStatus: sampleStatus,
        best: bestStart || bestPlan || null,
        startable: startOpts.slice(0, 4),
        planned: planOpts.slice(0, 4),
        unavailableSample: unavailOpts.slice(0, 4),
      };

      const pushEntry = (best, alts, stArr, prArr) => {
        if (!best || !_hasPositiveSkillUtility(best)) return;
        const card = {
          ...best,
          alternatives: alts.filter(x => _hasPositiveSkillUtility(x) && (x.newSkill !== best.newSkill || x.slotNum !== best.slotNum)).slice(0, 2),
        };
        if (best.role.isStarter) stArr.push(card);
        else prArr.push(card);
      };

      if (bestStart) pushEntry(bestStart, startOpts.slice(1), startableStarters, startableProspects);
      else if (bestPlan) pushEntry(bestPlan, planOpts.slice(1), plannedStarters, plannedProspects);
    }

    const sortList = (arr) => arr.sort((a, b) => (b.optimizerScore - a.optimizerScore) || (b.force - a.force) || String(a.playerName).localeCompare(String(b.playerName)));
    sortList(startableStarters);
    sortList(startableProspects);
    sortList(plannedStarters);
    sortList(plannedProspects);

    const isYouthGoal = ctx.goal === 'youth_invest';
    const splitView = (st, pr) => isYouthGoal
      ? { primaryTitle: 'Prospek & Pemain Muda (Daftar Utama)', primary: pr, secondaryTitle: 'Starter XI (Sekunder)', secondary: st }
      : { primaryTitle: 'Starter XI (Daftar Utama)', primary: st, secondaryTitle: 'Cadangan & Prospek', secondary: pr };

    return {
      context: ctx,
      slots: {
        total: slotsTotal,
        used: busyCount,
        available: Math.max(0, slotsTotal - busyCount),
        ctLevel,
        season: currentSeason,
      },
      active: Array.isArray(skAudit.active) ? skAudit.active : [],
      ineligible: Array.isArray(skAudit.ineligible) ? skAudit.ineligible : [],
      startable: {
        starters: startableStarters,
        prospects: startableProspects,
        ...splitView(startableStarters, startableProspects),
      },
      planned: {
        starters: plannedStarters,
        prospects: plannedProspects,
        ...splitView(plannedStarters, plannedProspects),
      },
      byPlayerId,
    };
  }


  Object.assign(T, {
    buildSkillContextSignature,
    resolveSkillPlanContext,
    evaluateSkillChange,
    recommendSkillTraining,
  });
})(typeof window !== 'undefined' ? window : globalThis);
