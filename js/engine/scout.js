/**
 * LigaFoot Optimizer Web Engine — scout.js
 * Port eksak 1:1 dari bytecode Hermes v1.2.0 (`disasm_v9.hasm`, `economyV = 9`):
 * - Pre-Match War Room (5 laga terdekat: resolusi roundsLeft via m.ref -> 'runin',
 *   H2H 15 formasi, ticketMulBy[occasion], chooseAITactics #23795, alarm 2 kartu kuning, & 3 sub plan).
 * - Global Auto-Scout Moneyball dengan filter kelayakan transfer v9:
 *   refusesDistance (#23840), teamLevelOf (#21518), buyerForceCeiling (#23839),
 *   buyPersuadable (#23850), Bosman Pre-Contract Guard (#23919/#24474), & Youth Scout (#23984).
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const E = LF.economy;
  const T = LF.tactics;
  const R = LF.roster;

  function isTicketRunIn(roundsLeft) {
    return roundsLeft !== null && roundsLeft !== undefined && roundsLeft < 5;
  }

  // OTA 4.0.0 (#26451 isKeyPlayerOf / #53937): top-eight young players and young players
  // within eliteGap (6) of bestForce on base ruler (`#20071 rulerToBase`) are protected from pre-contract.
  function precontractKeyIds(roster, youngCfg = C.PRECONTRACT_YOUNG_KEY, fieldCurve = undefined) {
    const cfg = youngCfg || { maxAge: 23, top: 5, eliteTop: 8, eliteGap: 6 };
    const ranked = (roster || []).filter(x => x && !x.isYouth && !x.loanedFrom)
      .slice().sort((a, b) => (Number(b.force || 0) - Number(a.force || 0)) || (String(a.id) < String(b.id) ? -1 : 1));
    const ids = new Set();
    ranked.slice(0, C.SELLER_STANCE?.keyTop ?? 3).forEach(x => ids.add(String(x.id)));
    const bestBase = U.rulerToBase(Number(ranked[0]?.force) || 0, fieldCurve);
    ranked.forEach((x, i) => {
      if ((Number(x.age) || 99) <= cfg.maxAge && (i < cfg.top || i < cfg.eliteTop || U.rulerToBase(Number(x.force) || 0, fieldCurve) >= bestBase - cfg.eliteGap)) {
        ids.add(String(x.id));
      }
    });
    return ids;
  }

  const _mvScratch = {
    force: 20,
    potCap: 20,
    potential: 20,
    age: 22,
    clubLevel: 15,
    clubCountry: '',
    nationality: '',
    star: false,
    starAwarded: false,
    top: false,
    pos: 'MC',
    isYouth: false,
    highlight: false,
    status: 0,
  };

  function resolveRoundsLeftFromWorld(m, comps) {
    if (!m || typeof m !== 'object' || !comps || typeof comps !== 'object') return null;
    if (m.roundsLeft !== undefined && m.roundsLeft !== null) return U.safeInt(m.roundsLeft, null);

    const ref = (m.ref && typeof m.ref === 'object') ? m.ref : null;
    const cid = String((ref && ref.compId) || m.compId || m.competitionId || m.leagueId || '');
    const comp = comps[cid];
    if (!comp || typeof comp !== 'object' || !Array.isArray(comp.stages)) return null;

    if (ref && ref.stageIdx !== undefined && ref.roundIdx !== undefined) {
      const st = comp.stages[U.safeInt(ref.stageIdx, 0)];
      if (st && String(st.kind || comp.kind || '') === 'table' && Array.isArray(st.rounds)) {
        return Math.max(0, st.rounds.length - 1 - U.safeInt(ref.roundIdx, 0));
      }
    }

    const rStr = String(m.roundName || m.round || '');
    const numMatch = /(\d+)/.exec(rStr);
    if (numMatch) {
      const rNum = Number(numMatch[1]);
      for (const st of comp.stages) {
        if (st && String(st.kind || comp.kind || '') === 'table' && Array.isArray(st.rounds) && st.rounds.length >= rNum) {
          return Math.max(0, st.rounds.length - rNum);
        }
      }
    }
    return null;
  }

  function extractUpcomingMatches(
    save, userId, clubsMeta, compactTeams, staticPlayers,
    userXi, userSections, fanConf, userDiv, userRep, userRoster,
    activeFormation = '4-3-3', foreignCap = 7, userCountry = '',
    curTicketMul = null, ticketMulBy = null, staticDb = null,
    activeFormationRaw = null, ticketMembersAttending = 0
  ) {
    const matches = [];
    const seenKeys = new Set();
    const userRepLv = T.repToLevel(userRep);
    const world = (save.world && typeof save.world === 'object') ? save.world : {};
    const comps = (world.comps && typeof world.comps === 'object') ? world.comps : {};
    const todayNum = U.safeInt(world.today, 0);

    const compKindMap = {};
    for (const [cidK, compV] of Object.entries(comps)) {
      if (compV && typeof compV === 'object') compKindMap[cidK] = String(compV.kind || '');
    }
    let userLeagueRank = null;
    let userLeagueTeams = 0;
    const uLeagueComp = comps[save.league || (compactTeams[userId] && compactTeams[userId].league) || ''];
    if (uLeagueComp && Array.isArray(uLeagueComp.stages)) {
      for (const st of uLeagueComp.stages) {
        const tbl = (st && Array.isArray(st.table) && st.table) || (st && Array.isArray(st.standings) && st.standings);
        if (tbl && tbl.length) {
          userLeagueTeams = tbl.length;
          const sortedTbl = [...tbl].sort((a, b) => (U.safeInt(b.pts ?? b.points, 0) - U.safeInt(a.pts ?? a.points, 0)) || (U.safeInt(b.gd ?? b.goalDiff, (b.gf || 0) - (b.ga || 0)) - U.safeInt(a.gd ?? a.goalDiff, (a.gf || 0) - (a.ga || 0))));
          const idx = sortedTbl.findIndex(r => (r.teamId || r.id || r.t) === userId);
          if (idx >= 0) userLeagueRank = idx + 1;
          break;
        }
      }
    }
    if (userLeagueRank === null && Array.isArray(save.standings) && save.standings.length) {
      userLeagueTeams = save.standings.length;
      const idx = save.standings.findIndex(r => r && (r.teamId || r.id || r.t) === userId);
      if (idx >= 0) userLeagueRank = idx + 1;
    }

    function addMatchEntry(homeId, awayId, compId, compName, roundName = '', stageKind = '', day = null, roundsLeft = null, neutral = false, classic = false, compKind = '') {
      if (homeId !== userId && awayId !== userId) return;
      const oppId = homeId === userId ? awayId : homeId;
      if (!oppId) return;
      const k = `${compId}|${oppId}|${day ?? roundName}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      const classicMeta = (typeof C.getClassicInfo === 'function') ? C.getClassicInfo(homeId, awayId) : null;
      const isClassic = Boolean(classic || classicMeta);
      matches.push({
        homeId,
        awayId,
        oppId,
        isHome: homeId === userId,
        compId: String(compId || ''),
        compKind: String(compKind || compKindMap[compId] || stageKind || ''),
        compName: U.translateCompName(compName || compId || 'Liga', compId),
        roundName: U.translateRoundName(roundName),
        stageKind: String(stageKind || ''),
        day,
        roundsLeft,
        neutral: Boolean(neutral),
        classic: isClassic,
        classicLabel: classicMeta ? classicMeta.label : '',
      });
    }

    const rawList = [];
    if (save.currentMatch && typeof save.currentMatch === 'object' && !Array.isArray(save.currentMatch)) {
      rawList.push(save.currentMatch);
    }
    if (save.nextMatch && typeof save.nextMatch === 'object' && !Array.isArray(save.nextMatch)) {
      rawList.push(save.nextMatch);
    }
    if (Array.isArray(save.pendingMatches)) {
      for (const m of save.pendingMatches) {
        if (m && typeof m === 'object') rawList.push(m);
      }
    }

    for (const m of rawList) {
      let h = m.homeId || m.home || m.h || (m.homeTeam && m.homeTeam.id);
      let a = m.awayId || m.away || m.a || (m.awayTeam && m.awayTeam.id);
      if (!h && m.opponentId) {
        if (m.isHome !== false) { h = userId; a = m.opponentId; }
        else { h = m.opponentId; a = userId; }
      }
      const resolvedRl = resolveRoundsLeftFromWorld(m, comps);
      const mCid = m.compId || (m.ref && m.ref.compId) || m.competitionId || m.leagueId || '';
      const mCname = m.compName || m.competitionName || m.cupName || m.stageName || (comps[mCid] && comps[mCid].name) || m.matchType || 'Pertandingan';
      addMatchEntry(
        h, a,
        mCid,
        mCname,
        m.roundName || m.round || '',
        (m.knockout || m.isKnockout) ? 'knockout' : String(m.matchType || ''),
        m.day ?? m.date ?? null,
        resolvedRl,
        Boolean(m.neutral),
        Boolean(m.classic)
      );
    }

    const compFixtures = [];
    for (const [cid, comp] of Object.entries(comps)) {
      if (!comp || typeof comp !== 'object' || comp.finished) continue;
      const cname = comp.name || cid;
      const ckind = String(comp.kind || '');
      for (const st of (comp.stages || [])) {
        if (!st || typeof st !== 'object' || st.done) continue;
        const skind = String(st.kind || ckind);
        const rounds = st.rounds || [];
        const totalR = rounds.length;
        for (let rIdx = 0; rIdx < totalR; rIdx++) {
          const rnd = rounds[rIdx];
          if (!rnd || typeof rnd !== 'object') continue;
          const rDay = U.safeInt((rnd.day !== undefined && rnd.day !== null) ? rnd.day : rnd.d, 0);
          const rName = rnd.name || st.name || `Ronde ${rIdx + 1}`;
          for (const fx of (rnd.matches || [])) {
            if (!fx || typeof fx !== 'object') continue;
            if (fx.played || (fx.homeGoals !== undefined && fx.homeGoals !== null)) continue;
            const h = fx.home || fx.homeId || fx.h;
            const a = fx.away || fx.awayId || fx.a;
            if (h === userId || a === userId) {
              const rl = skind === 'table' ? Math.max(0, totalR - 1 - rIdx) : null;
              compFixtures.push({
                sortKey: rDay >= todayNum ? rDay : (rDay + 10000),
                h, a, cid, cname, rName, skind, ckind, rDay, rl,
                neut: Boolean(fx.neutral),
                classic: Boolean(fx.classic),
              });
            }
          }
        }
      }
    }

    compFixtures.sort((a, b) => a.sortKey - b.sortKey);
    for (const f of compFixtures) {
      if (matches.length >= 5) break;
      addMatchEntry(f.h, f.a, f.cid, f.cname, f.rName, f.skind, f.rDay, f.rl, f.neut, f.classic, f.ckind);
    }

    const enriched = [];
    const worldTeams = (world.teams && typeof world.teams === 'object') ? world.teams : {};
    const curMuls = U.normalizeTicketMul(curTicketMul);
    const tmbMap = (ticketMulBy && typeof ticketMulBy === 'object') ? ticketMulBy : {};
    const sectorKeys = ['geral', 'arquibancada', 'cadeiras', 'camarotes'];
    const secNames = { geral: 'General', arquibancada: 'Stands', cadeiras: 'Seats', camarotes: 'Boxes' };
    const KIND_LABELS = {
      league: 'Liga',
      cup: 'Piala / Copa',
      continental2: 'Kontinental 2 (AFC2 / UEL)',
      continental1: 'Kontinental 1 (AFC Elite / UCL)',
      supercup: 'Piala Super',
      state: 'Liga Regional',
      friendly: 'Uji Coba',
      other: 'Kompetisi Lain',
    };

    for (const fx of matches.slice(0, 5)) {
      const oppId = fx.oppId;
      const oppCm = compactTeams[oppId] || {};
      const oppMeta = U.getStaticClub(clubsMeta, oppId);
      const oppWt = worldTeams[oppId] || {};
      const oppName = oppMeta.name || oppCm.name || oppId;
      const oppCountry = String(oppMeta.country || oppCm.country || '').toUpperCase();
      const oppRep = U.safeNum(oppCm.reputation, U.safeNum(oppWt.rep, oppMeta.rep || 50));
      const oppRepLv = T.repToLevel(oppRep);
      const oppForm = (oppCm.formation in C.FORMATIONS) ? oppCm.formation : '4-4-2';

      const { roster: oppRoster } = R.extractTeamRoster(oppCm, staticPlayers, false, oppId, oppName, oppCountry);
      const oppXi = T.solveBestXi(oppRoster, oppForm, 99, oppCountry, null, false, oppRepLv, false);
      oppXi.aiRoster = T.aiTopPlayers(oppRoster);
      const oppXiPlayers = oppXi.xi.map(a => a.player);
      const oppInjured = oppRoster.filter(p => p.injured);
      const oppStars = oppRoster.filter(p => !p.injured).sort((a, b) => b.force - a.force).slice(0, 3);

      const aiInfo = T.predictAiTacticsDetail(T.aiTopFieldAverage(oppXi.aiRoster) ?? U.fieldForce(oppXi.avgScore), T.aiTopFieldAverage(userRoster) ?? U.fieldForce(userXi.avgScore), !fx.isHome, oppXi.aiRoster);

      const rnLow = fx.roundName.toLowerCase();
      const ticketMeta = C.matchTicketMeta(fx.compId, fx.compKind || fx.stageKind, userCountry);
      const isGroupStage = rnLow.includes('grup') || rnLow.includes('group');
      const koTokens = ['semi', 'quartas', 'quarter', 'perempat', 'oitavas', '16 besar', 'final'];
      const isKoToken = !isGroupStage && koTokens.some(k => rnLow.includes(k));
      const isKo = (fx.stageKind === 'knockout') || isKoToken;
      let occasion = 'normal';
      let koStage = null;
      if (isKo) {
        if (rnLow.includes('semi')) { occasion = 'sf'; koStage = 'sf'; }
        else if (rnLow.includes('quartas') || rnLow.includes('quarter') || rnLow.includes('perempat')) { occasion = 'qf'; koStage = 'qf'; }
        else if (rnLow.includes('oitavas') || rnLow.includes('16')) { occasion = 'r16'; koStage = 'r16'; }
        else if (rnLow.includes('final') && !rnLow.includes('3º') && !rnLow.includes('terceiro') && !rnLow.includes('juara 3')) { occasion = 'final'; koStage = 'final'; }
      } else if (isTicketRunIn(fx.roundsLeft) && ticketMeta.kind === 'league') {
        occasion = 'runin';
      }

      // Bytecode #24024 calculateMatchImportance & #24022 isBigMatch
      let imp = 1.0;
      if (ticketMeta.kind === 'league') {
        if (fx.roundsLeft !== null) {
          if (fx.roundsLeft <= 2) imp = 1.4;
          else if (fx.roundsLeft <= 5) imp = 1.2;
        }
        if (userLeagueRank !== null) {
          if (userLeagueRank <= 4) imp += 0.2;
          else if (userLeagueTeams >= 8 && userLeagueRank >= userLeagueTeams - 2) {
            imp += (fx.roundsLeft !== null && fx.roundsLeft <= 5) ? 0.5 : 0.3;
          }
        }
      } else {
        if (occasion === 'final') imp += 0.5;
        else if (occasion === 'sf') imp += 0.3;
        else if (occasion === 'qf') imp += 0.2;
        else if (occasion === 'r16') imp += 0.1;
        else if (isGroupStage) imp += 0.05;
        if (ticketMeta.kind.startsWith('continental')) imp += 0.1;
      }
      if (fx.classic) imp += 0.3;
      const lateKnockout = ticketMeta.kind !== 'league' && !isGroupStage && (isKoToken || occasion === 'r16' || occasion === 'qf' || occasion === 'sf' || occasion === 'final');

      const isBig = Boolean(
        fx.classic
        || occasion === 'final'
        || lateKnockout
        || imp >= 1.3
        || oppRep >= userRep + 10
      );
      const repLvlDiff = oppRepLv - userRepLv;

      let ticketRec = null;
      if (fx.isHome && !fx.neutral) {
        const fxBasePrices = E.getBaseTicketPrices(userDiv, ticketMeta.kind, userRepLv, userCountry, ticketMeta.region);
        const hasPhasePreset = occasion !== 'normal' && Boolean(tmbMap[occasion] && typeof tmbMap[occasion] === 'object');
        const fxMuls = hasPhasePreset ? U.normalizeTicketMul(tmbMap[occasion]) : curMuls;
        const fxCurPrices = {};
        for (const s of sectorKeys) {
          fxCurPrices[s] = Math.max(1, Math.round(fxBasePrices[s] * fxMuls[s]));
        }
        const simOpts = {
          homeRepLvl: userRepLv,
          members: ticketMembersAttending,
          country: userCountry,
          region: ticketMeta.region,
          kind: ticketMeta.kind,
          koStage,
          isClassic: fx.classic,
        };
        const opt = E.optimizeTicketPricesV9(userSections, fanConf, userDiv, isKo, isBig, repLvlDiff, 70.5, simOpts);
        const curSimFx = E.simulateStadiumByPricesV9(userSections, fxCurPrices, fanConf, userDiv, isKo, isBig, repLvlDiff, { ...simOpts, rawMuls: fxMuls });
        const diffs = [];
        for (const s of sectorKeys) {
          if (Math.abs(opt.prices[s] - fxCurPrices[s]) >= 1) {
            diffs.push(`${secNames[s]} ${fxCurPrices[s]}→${opt.prices[s]}`);
          }
        }
        ticketRec = {
          occasion,
          kind: ticketMeta.kind,
          kindLabel: KIND_LABELS[ticketMeta.kind] || ticketMeta.kind,
          region: ticketMeta.region,
          basePrices: fxBasePrices,
          isBig,
          isClassic: fx.classic,
          classicLabel: fx.classicLabel || '',
          isKnockout: isKo,
          koStage,
          usingPhasePreset: hasPhasePreset,
          prices: opt.prices,
          muls: opt.muls,
          curPrices: fxCurPrices,
          diffs,
          revGain: Math.round(opt.sim.totalRev - curSimFx.totalRev),
          fillPct: opt.sim.fillPct,
          estRev: opt.sim.totalRev,
        };
      }

      const activeEdge = U.roundTo(userXi.avgScore - oppXi.avgScore, 1);

      const yellowRisks = [];
      const yellowIds = new Set();
      const cid = fx.compId;
      for (const p of userRoster) {
        const entry = (p.cardsByComp || {})[cid];
        if (entry && typeof entry === 'object' && U.safeInt(entry.y, 0) >= 2 && U.safeInt(entry.s, 0) === 0) {
          yellowRisks.push({ name: p.name, pos: p.pos, y: U.safeInt(entry.y, 0) });
          yellowIds.add(p.id);
        }
      }

      const Cond = LF.conditions || null;
      let autoCond = null;
      let dateStr = String(save.currentDate || '2026-01-01').slice(0, 10);
      if (Cond && typeof Cond.matchConditions === 'function') {
        if (typeof fx.day === 'string' && /^\d{4}-\d{2}-\d{2}/.test(fx.day)) {
          dateStr = fx.day.slice(0, 10);
        } else if (fx.day !== null && fx.day !== undefined && Number.isFinite(Number(fx.day)) && world.year) {
          const iso = Cond.dayToIsoDate(world.year, Number(fx.day));
          if (iso) dateStr = iso;
        }
        const homeC = fx.isHome ? userCountry : oppCountry;
        const awayC = fx.isHome ? oppCountry : userCountry;
        const compObj = (fx.compId && comps[fx.compId]) ? comps[fx.compId] : {
          kind: fx.compKind || fx.stageKind || 'league',
          country: homeC,
          division: userDiv,
        };
        try {
          autoCond = Cond.matchConditions(
            fx.homeId, fx.awayId, homeC, awayC, dateStr,
            Cond.varOfComp(compObj),
            { world, allTeams: compactTeams, neutral: Boolean(fx.neutral), comp: compObj, staticDb, clubsMeta }
          );
        } catch (_) {
          autoCond = null;
        }
      }

      const safeRotatePrelim = (activeEdge >= 4.0) && !isKo && !isBig;
      const matchup = T.recommendMatchupForOpponent(
        userRoster, oppXi, fx.isHome, isKo, isBig,
        T.foreignRuleForMatch(foreignCap, fx.compKind, fx.compId, userCountry), userCountry, activeFormation,
        yellowIds, safeRotatePrelim, userRepLv,
        autoCond, activeFormationRaw, Boolean(fx.neutral), save.lastLineup?.captain || null
      );

      const recEdge = (matchup && matchup.recEdge !== undefined)
        ? matchup.recEdge
        : activeEdge;
      const safeRotate = (recEdge >= 4.0) && !isKo && !isBig;

      const recBench = (matchup && matchup.recommended && matchup.recommended.bench) || userXi.bench || [];
      const needMinSubs = recBench
        .filter(p => p.pos !== 'G' && p.moodTier === 1 && U.safeNum(p.minPct, 100) < 12.0)
        .slice(0, 2);
      const needIds = new Set(needMinSubs.map(x => x.id));
      const supersubs = recBench
        .filter(p => p.pos !== 'G' && !needIds.has(p.id))
        .sort((a, b) => {
          const sa = (a.s1 === 'VEL' || a.s2 === 'VEL' || a.s1 === 'FIN' || a.s2 === 'FIN') ? 1 : 0;
          const sb = (b.s1 === 'VEL' || b.s2 === 'VEL' || b.s1 === 'FIN' || b.s2 === 'FIN') ? 1 : 0;
          return (sb - sa) || (b.force - a.force);
        });

      const subPlan = [];
      for (const p of needMinSubs) {
        subPlan.push(`${p.name} (${U.posEn(p.pos)} ${p.force}) — kuota menit ${p.minPct || 0}%/8%`);
      }
      const needMore = Math.max(1, 5 - subPlan.length);
      for (const p of supersubs.slice(0, needMore)) {
        const isAttMid = (p.cat ?? 3) >= 3;
        const hasPaceFin = (p.s1 === 'VEL' || p.s2 === 'VEL' || p.s1 === 'FIN' || p.s2 === 'FIN');
        let tag = 'Gelandang/Penyerang Segar (<60% en)';
        if (isAttMid && hasPaceFin) tag = 'Supersub PAC/FIN';
        else if (!isAttMid) tag = (p.s1 === 'VEL' || p.s2 === 'VEL') ? 'Bek Segar (PAC)' : 'Bek Segar (<60% en)';
        subPlan.push(`${p.name} (${U.posEn(p.pos)} ${p.force}) — ${tag}`);
      }

      if (matchup) {
        if (matchup.recommended) delete matchup.recommended.bench;
        if (matchup.activeComp) delete matchup.activeComp.bench;
      }

      const finalAi = (matchup && matchup.aiInfo) || aiInfo;
      enriched.push({
        ...fx,
        dateStr,
        autoCond,
        oppName,
        oppCountry,
        oppRep: Math.round(oppRep),
        oppFormation: oppForm,
        oppAvg: oppXi.avgScore,
        oppSectors: oppXi.sectors,
        oppXi: {
          formation: oppForm,
          repLevel: oppRepLv,
          avgScore: oppXi.avgScore,
          aiRoster: oppXi.aiRoster,
          sectors: oppXi.sectors,
          xi: (oppXi.xi || []).map(a => ({
            slot: a.slot,
            ruleId: a.ruleId,
            sectorCode: a.sectorCode,
            score: a.score,
            wrongFoot: a.wrongFoot,
            player: a.player ? {
              id: a.player.id,
              name: a.player.name,
              pos: a.player.pos,
              force: a.player.force,
              age: a.player.age,
              foot: a.player.foot,
              s1: a.player.s1,
              s2: a.player.s2,
              star: a.player.star,
              top: a.player.top,
            } : null,
          })),
        },
        edge: recEdge,           // SSOT: Selaras dengan formasi rekomendasi terbaik War Room
        recEdge,
        activeEdge,              // Edge jika memakai formasi aktif save saat ini
        aiStyle: finalAi.aiStyle,
        aiFocus: finalAi.aiFocus,
        aiInfo: finalAi,
        counterTip: matchup ? matchup.playStyle : finalAi.counterTip,
        focusTip: matchup ? matchup.attackFocus : finalAi.aiFocus,
        matchup,
        occasion,
        safeRotate,
        ticketRec,
        oppStars: oppStars.map(p => ({ name: p.name, pos: p.pos, force: p.force, star: p.star })),
        oppInjured: oppInjured.slice(0, 3).map(p => ({ name: p.name, pos: p.pos, force: p.force, days: p.injuryDays })),
        yellowRisks,
        subPlan: subPlan.slice(0, 5),
      });
    }

    return enriched;
  }

  /**
   * Pemindai Global Auto-Scout Moneyball (freePlayers + 1.185+ klub AI)
   * dengan evaluasi kelayakan transfer v9 (`userBuyPolicy`, `refusesDistance`, `buyPersuadable`, `KEY_LOCK`, `YSCOUT`).
   */
  const _scoreOut = {
    flip: 0,
    estBuy: 0,
    estResale: 0,
    projGain: 0,
    salaryMul: 1.0,
    rel: 0,
  };

  function isFemaleTeam(tid, tobj) {
    if (tobj && String(tobj.g || '').toUpperCase() === 'F') return true;
    const idStr = String(tid || '');
    if (/^fc-(fm|af|cbf|sc)\d/i.test(idStr)) return true;
    const fld = String((tobj && (tobj.folder || tobj.league)) || '');
    if (fld.startsWith('f-')) return true;
    const pids = tobj && tobj.playerIds;
    if (Array.isArray(pids) && pids.some(pid => typeof pid === 'string' && pid.startsWith('fp-'))) return true;
    return false;
  }

  function isFemalePlayer(p, raw) {
    if ((p && String(p.g || '').toUpperCase() === 'F') || (raw && String(raw.g || '').toUpperCase() === 'F')) return true;
    const idStr = String((p && p.id) || (raw && raw.id) || '');
    if (idStr.startsWith('fp-')) return true;
    const ph = String((raw && raw.photo) || (p && p.photo) || '');
    if (/jogadoras|rostos-fem/i.test(ph)) return true;
    const prevId = String((raw && raw.previousTeamId) || '');
    if (/^fc-(fm|af|cbf|sc)\d/i.test(prevId)) return true;
    return false;
  }

  function buildGlobalScoutPool(save, staticPlayers, clubsMeta, userId, userCountry, holePositions, userAvgForce, userAvgRulesForce = null) {
    const compactTeams = (save.compactTeams && typeof save.compactTeams === 'object') ? save.compactTeams : {};
    const worldComps = (save.world && save.world.comps) || {};
    const uTeam = compactTeams[userId] || {};
    const uMeta = U.getStaticClub(clubsMeta, userId);
    const userRep = U.safeNum(uTeam.reputation, uMeta.rep || 50);
    const userDiv = U.estimateDivisionFromLeague(save.league || uTeam.league || '', worldComps);
    const userEffDiv = (uTeam && Number(uTeam.econDiv) >= 1) ? Math.min(5, Math.round(Number(uTeam.econDiv))) : userDiv;
    const userLevel = U.teamLevelOf(uTeam, userDiv, uMeta.level);
    const userCtLv = Math.max(1, U.safeInt(uTeam.ctLevel, 1));
    const avgTop11Rules = (userAvgRulesForce !== null && Number.isFinite(Number(userAvgRulesForce)))
      ? Number(userAvgRulesForce)
      : (C._activeRealScale ? Math.max(1, Math.round(U.legacyForce(U.safeNum(userAvgForce, 0), true, C._activeFieldCurve))) : U.safeNum(userAvgForce, 0));
    const userExtra = {
      buyerId: userId,
      buyerRep: userRep,
      buyerDiv: userEffDiv,
      avgTop11: avgTop11Rules,
      ctLevel: userCtLv,
      contSlack: U.safeInt(uTeam.contSlack, 0),
    };

    const holesSet = new Set(holePositions || []);
    const candidates = [];
    const youthScoutCandidates = [];
    const rivalYouthTargets = [];
    const loanedOutPlayers = [];
    const loanInCandidates = [];
    let aiUnhappyTotal = 0;
    let aiBosmanTotal = 0;

    // #22775 preContractEndDate + #22776 preContractInfo + #19578 rcOf + #19581 isSplitFolder:
    // Akhir musim dievaluasi PER KLUB PENJUAL: YYYY-12-31 untuk kalender tahunan, atau
    // YYYY-06-30 / (YYYY+1)-06-30 bila save.world.extra.rc aktif DAN negara klub termasuk SPLIT_CALENDAR_COUNTRIES.
    const curDateStr = String(save.currentDate || '2026-01-01').slice(0, 10);
    const curYear = parseInt(curDateStr.slice(0, 4), 10) || 2026;
    const preDaysLimit = C.PRECONTRACT_DAYS || 180;
    const worldRc = (save.world && save.world.extra && save.world.extra.rc) || null;
    const worldYear = save.world ? save.world.year : undefined;
    const SPLIT_COUNTRY_SET = new Set(Array.isArray(C.SPLIT_CALENDAR_COUNTRIES) ? C.SPLIT_CALENDAR_COUNTRIES : []);
    const preWindowCache = new Map();
    function getPreContractWindow(countryCode) {
      const cc = String(countryCode || '').trim().toUpperCase();
      const isSplit = Boolean(worldRc && SPLIT_COUNTRY_SET.has(cc));
      const key = isSplit ? 'split' : 'year';
      if (preWindowCache.has(key)) return preWindowCache.get(key);
      let endDate = `${curYear}-12-31`;
      if (isSplit) {
        const june30 = `${curYear}-06-30`;
        // #22997 preContractEndDate: bila splitMade !== world.year dan tanggal <= 30 Jun -> jeda Juni musim ini buka!
        endDate = (curDateStr <= june30 && worldRc.splitMade !== worldYear)
          ? june30
          : `${curYear + 1}-06-30`;
      }
      const daysLeft = Math.round(U.daysBetweenIso(curDateStr, endDate));
      const out = { isSplit, endDate, daysLeft, open: daysLeft <= preDaysLimit };
      preWindowCache.set(key, out);
      return out;
    }
    const userPreWin = getPreContractWindow(userCountry);
    const nonSplitPreWin = getPreContractWindow('');
    const signedPreIds = new Set(
      (Array.isArray(save.preContracts) ? save.preContracts : [])
        .map(pc => String((pc && pc.playerId) || ''))
        .filter(Boolean)
    );
    const preContractMax = (save.onlineHumans || save.onlineLeagueId) ? (C.PRECONTRACT_MAX || 3) : (C.PRECONTRACT_MAX_OFFLINE || 5);
    const preContractStatus = {
      open: userPreWin.open,
      daysLeft: userPreWin.daysLeft,
      endDate: userPreWin.endDate,
      used: signedPreIds.size,
      max: preContractMax,
      seasonMax: C.PRECONTRACT_SEASON_MAX || 6,
      splitCalendar: userPreWin.isSplit,
      openAnyNonSplit: nonSplitPreWin.open,
      nonSplitEndDate: nonSplitPreWin.endDate,
    };

    const divFloorTbl = C.RIVAL_JUNIOR_DIV_FLOOR || [50000, 300000, 200000, 120000, 80000, 50000];
    const starFloorTbl = C.RIVAL_JUNIOR_STAR_FLOOR || { 8: 600000, 9: 1500000, 10: 3000000 };

    function scoreTarget(p, isFree = false, isUnhappy = false, isScarce = false, clubCashCrisis = false, pol = null, persuadable = false, isReachableBosman = false, sellerClubCtx = null, stance = null, pRankInClub = 99) {
      const gap = Math.max(0, p.potCap - p.force);
      let flip = 0.0;
      if (p.cat === 4) flip += 18.0;
      if (p.age >= 16 && p.age <= 20) flip += 22.0;
      else if (p.age >= 21 && p.age <= 23) flip += 12.0;
      else if (p.age >= p.sellWarnAge) flip -= 18.0;

      flip += Math.min(30.0, gap * 2.4);
      flip += p.stackPct * 1.4;
      if (p.nonStack) flip -= 8.0;
      if (p.isTrap) flip -= 15.0;
      if (p.isGem) flip += 10.0;
      if (isFree) flip += 16.0;
      if (isUnhappy) flip += 14.0;
      if (p.forSale) flip += 10.0;
      if (isReachableBosman) flip += 14.0;
      if (clubCashCrisis) flip += 8.0;
      if (isScarce) flip -= 7.0;
      if (holesSet.has(p.pos)) flip += 9.0;
      if (p.injured) flip -= 6.0;

      const blocked = Boolean(!isReachableBosman && pol && pol.status === 'REFUSE' && !persuadable);
      if (blocked) flip -= 35.0;
      else if (persuadable) flip -= 6.0;

      let estBuy = isFree ? 0 : p.marketValue;
      if (!isFree) {
        let mul = (stance && stance.mult) ? stance.mult : ((pol && pol.mult) ? pol.mult : 1.0);
        // OTA 3.0.2 #22036/#22037 aiMinimumPrice: AI menaikkan minimum price x1.25 untuk bintang/top-5 saat user menawar
        const usp = C.USER_STAR_PREMIUM || { mul: 1.25, top: 5 };
        if (p.top || p.star || p.starAwarded || pRankInClub <= (usp.top || 5)) {
          mul *= (usp.mul || 1.25);
        }
        if (isUnhappy) mul *= 0.85;
        if (p.injured && p.injurySaleMul < 1.0) mul *= p.injurySaleMul;
        if (persuadable) mul = Math.max(mul, 1.50);
        estBuy = Math.round(p.marketValue * mul);
        if (stance && stance.buyout && stance.buyout > estBuy) estBuy = stance.buyout;
      }

      let projGain = 0;
      if (p.age <= 19) projGain = Math.min(gap, 7);
      else if (p.age <= 21) projGain = Math.min(gap, 5);
      else if (p.age <= 23) projGain = Math.min(gap, 3);
      else if (p.age <= 26) projGain = Math.min(gap, 1);

      const futAge = p.age + (projGain >= 4 ? 2 : 1);
      // #21911: Estimasi resale memakai formula kuadratik resmi computeMarketValue
      let baseResaleMv = p.marketValue;
      if (projGain > 0 || p.marketValue <= 0) {
        const futClubCtx = sellerClubCtx || { level: userLevel, country: userCountry, europeTop5: U.isTop5Country(userCountry) };
        _mvScratch.force = p.force + projGain;
        _mvScratch.potCap = p.potCap;
        _mvScratch.potential = p.potential;
        _mvScratch.age = futAge;
        _mvScratch.nationality = p.nationality;
        _mvScratch.star = p.star;
        _mvScratch.starAwarded = p.starAwarded;
        _mvScratch.top = p.top;
        _mvScratch.pos = p.pos;
        _mvScratch.isYouth = false;
        _mvScratch.highlight = p.highlight;
        _mvScratch.status = p.status;
        const futMvGain = U.computeMarketValue(_mvScratch, futClubCtx);
        if (p.marketValue > 0 && projGain > 0) {
          _mvScratch.force = p.force;
          _mvScratch.age = p.age;
          const futMvNow = U.computeMarketValue(_mvScratch, futClubCtx);
          const scaleAnchor = futMvNow > 0 ? (futMvGain / futMvNow) : 1.0;
          baseResaleMv = Math.round(Math.max(futMvGain, p.marketValue * scaleAnchor));
        } else {
          baseResaleMv = futMvGain;
        }
      }
      const estResale = Math.round(baseResaleMv * C.COUNTER_AVG_REALIZED);
      const rel = flip
        + (p.force - userAvgForce) * 1.3
        + (p.nationality === userCountry ? 10.0 : 0.0)
        + (blocked ? -40.0 : 0.0);

      _scoreOut.flip = Math.round(flip * 10) / 10;
      _scoreOut.estBuy = estBuy;
      _scoreOut.estResale = estResale;
      _scoreOut.projGain = projGain;
      _scoreOut.salaryMul = (pol && pol.salaryMul) || 1.0;
      _scoreOut.rel = Math.round(rel * 10) / 10;
      return _scoreOut;
    }

    const userIsWomen = isFemaleTeam(userId, uTeam);
    const isUnresolvedRawId = (p) => {
      if (!p) return true;
      const nm = String(p.name || '').trim();
      const pid = String(p.id || '').trim();
      return !nm || (nm === pid && /^(fp|pl|jr)-/i.test(pid));
    };

    // 1. Free Agents
    const freeExtra = { ...userExtra, isUnattached: true };
    for (const fp of (save.freePlayers || [])) {
      if (!fp || typeof fp !== 'object') continue;
      if (isFemalePlayer(null, fp) !== userIsWomen) continue;
      const p = R.buildPlayerRecord(fp, staticPlayers, false, 'FREE', 'Free Agent', '');
      if (isUnresolvedRawId(p)) continue;
      if (isFemalePlayer(p, fp) !== userIsWomen) continue;
      if (p.force < Math.max(20, userAvgForce - 16)) continue;

      const prevClubMeta = fp.previousTeamId ? U.getStaticClub(clubsMeta, fp.previousTeamId) : null;
      const freeCountry = p.nationality || (prevClubMeta && prevClubMeta.country) || '';
      const pol = T.userBuyPolicy(p, freeCountry, userCountry, 0, userLevel, userRep, userEffDiv, null, 3, true, freeExtra);
      const persuadable = (pol.status === 'REFUSE')
        ? T.buyPersuadable(p, freeCountry, userCountry, 0, userLevel, pol, freeExtra)
        : false;

      const sc = scoreTarget(p, true, false, false, false, pol, persuadable, false);
      const flags = ['FREE'];
      if (p.isSuperGem) flags.push('SGEM');
      else if (p.isGem) flags.push('GEM');
      if (p.isTrap) flags.push('TRAP');
      if (p.stackGrade === 'GOD') flags.push('GOD');
      if (userCountry && p.nationality === userCountry) flags.push('LOCAL');
      if (soldByUserLockUntil(p, userId, curDateStr)) flags.push('SOLD_LOCK');
      if (pol.status === 'REFUSE') {
        if (persuadable) flags.push('PERSUADE');
        else flags.push(pol.code || 'REFUSE');
      } else if (pol.code === 'CEIL_2X') {
        flags.push('CEIL_2X');
      }
      const stCode = p.top ? 2 : (p.star ? 1 : 0);
      candidates.push([
        p.name, p.pos, p.age, p.foot, p.nationality,
        p.force, p.potential, p.potCap,
        p.s1, p.s2, p.stackPct, p.nonStack ? 1 : 0,
        p.salary, p.marketValue, sc.estBuy, p.contractDays,
        p.teamName, sc.flip, flags.join(','), p.id, stCode,
        sc.estResale, sc.projGain, '', 0, sc.rel,
      ]);
    }

    const buyerClubCtx = { level: userLevel, division: userEffDiv, country: userCountry };
    const ownBId = String(uTeam.bTeamId || save.bTeamId || `userb-${userId}`);
    const flagsBuf = [];

    // 2. AI Clubs
    for (const [cid, cobj] of Object.entries(compactTeams)) {
      if (cid === userId || cid === ownBId || !cobj || typeof cobj !== 'object') continue;
      if (isFemaleTeam(cid, cobj) !== userIsWomen) continue;
      const rawCm = clubsMeta ? clubsMeta[cid] : null;
      const isArrCm = Array.isArray(rawCm);
      const cname = (isArrCm ? rawCm[0] : (rawCm && rawCm.name)) || cobj.name || cid;
      const ccountry = String((isArrCm ? rawCm[2] : (rawCm && rawCm.country)) || cobj.country || '').toUpperCase();
      const cmLevel = isArrCm ? U.safeInt(rawCm[3], 0) : (rawCm ? rawCm.level : 0);
      const cmRep = isArrCm ? U.safeInt(rawCm[4], 0) : (rawCm ? rawCm.rep : 0);
      const cDiv = U.estimateDivisionFromLeague(cobj.league || '', worldComps);
      const cEffDiv = (cobj && Number(cobj.econDiv) >= 1) ? Math.min(5, Math.round(Number(cobj.econDiv))) : cDiv;
      const sellerLevel = U.teamLevelOf(cobj, cDiv, cmLevel);
      const sellerRep = U.safeNum(cobj.reputation, cmRep || 50);
      const cashCrisis = U.safeNum(cobj.budget, 1000000) < 0;

      const { roster: cRoster, youth: cYouth } = R.extractTeamRoster(cobj, staticPlayers, false, cid, cname, ccountry);
      if (!cRoster.length && !cYouth.length) continue;

      const sellerMeta = typeof T.precomputeSellerMeta === 'function' ? T.precomputeSellerMeta(cRoster, []) : null;
      const sellerClubCtx = {
        id: cid,
        level: sellerLevel,
        division: cEffDiv,
        country: ccountry,
        budget: cobj.budget,
        captain: cobj.captain || '',
        players: cRoster,
        bPlayers: [],
        europeTop5: U.isTop5Country(ccountry),
        _meta: sellerMeta,
      };

      const posStock = {};
      for (const p of cRoster) {
        if (!p.injured) posStock[p.pos] = (posStock[p.pos] || 0) + 1;
      }
      const cRankMap = sellerMeta
        ? sellerMeta.rankMap
        : (() => {
            const m = new Map();
            [...cRoster].sort((a, b) => (b.force - a.force) || (String(a.id) < String(b.id) ? -1 : 1)).forEach((p, idx) => m.set(p.id, idx + 1));
            return m;
          })();
      const sellerPreWin = getPreContractWindow(ccountry);
      const keyTopSet = precontractKeyIds(cRoster);
      const { moods: cMoods } = T.computeSquadMoodsV9(cRoster, true);
      const rcMulClub = U.releaseClauseMul(ccountry).mult;
      const pExtra = {
        ...userExtra,
        rankInClub: 99,
        isUnhappy: false,
        sellerRep,
        sellerDiv: cEffDiv,
        sellerClubCtx,
        buyerClubCtx,
      };

      for (const p of cRoster) {
        if (isUnresolvedRawId(p)) continue;
        const isUnh = Boolean(cMoods[p.id] && cMoods[p.id].mood === 'unhappy');
        const isScarce = (posStock[p.pos] || 0) <= 2;
        const pRankInClub = cRankMap.get(p.id) || 99;
        if (isUnh) aiUnhappyTotal++;

        pExtra.rankInClub = pRankInClub;
        pExtra.isUnhappy = isUnh;
        const pol = T.userBuyPolicy(
          p, ccountry, userCountry, sellerLevel, userLevel,
          userRep, userEffDiv, cRoster, posStock[p.pos] || 1, false, pExtra
        );
        const persuadable = (pol.status === 'REFUSE')
          ? T.buyPersuadable(p, ccountry, userCountry, sellerLevel, userLevel, pol, pExtra)
          : false;
        const isReachable = (pol.status === 'OK') || persuadable;
        const stance = pol.stance || (typeof T.sellerStance === 'function' ? T.sellerStance(p, sellerClubCtx, buyerClubCtx) : null);

        // #22995/#22997/#18002/#22998/#22339 preContractInfo + isKeyPlayerOf + expiring6:
        // 1) Window Pra-Kontrak buka saat daysLeftPre <= 180 hari sebelum akhir musim (splitMade !== worldYear -> 30 Jun);
        // 2) Kontrak habis musim ini = contractDays >= 0 && (((polyHash(id) + season) % 3 === 0) || contractDays <= max(daysLeftPre, 180));
        // 3) Key Lock hanya mengunci bila !p.raiseSore (Top-3 semua usia, pemain muda elite, isWorldTop, isCraque);
        // 4) Game Search -> expiring6 (#3085277) memakai preContractInfo.open (tanpa LAST_POS maupun filter Interested),
        //    sehingga seluruh kandidat window-buka non-KeyLock bertanda BOSMAN seperti daftar Pra-Kontrak di game.
        const pidStr = String(p.id || '');
        let idHash = 7;
        for (let si = 0; si < pidStr.length; si++) {
          idHash = (Math.imul(idHash, 31) + pidStr.charCodeAt(si)) >>> 0;
        }
        const cDays = p.contractDays;
        const endsThisSeason = Boolean(
          cDays >= 0 && (
            ((idHash + U.safeInt(save.season, 1)) % 3 === 0)
            || cDays <= Math.max(sellerPreWin.daysLeft, preDaysLimit)
          )
        );
        const alreadyPreSigned = signedPreIds.has(pidStr);
        const canPreCandidate = Boolean(
          cDays >= 0
          && !p.loanedFrom
          && !p.isYouth
          && !alreadyPreSigned
          && endsThisSeason
        );
        const soldLockUntil = soldByUserLockUntil(p, userId, curDateStr);
        const isSoldLocked = Boolean(soldLockUntil);
        const isKeyPlayer = Boolean(p.top || p.star || p.starAwarded || keyTopSet.has(pidStr));
        const isKeyLocked = Boolean(canPreCandidate && !p.raiseSore && isKeyPlayer);
        const isBosman = Boolean(sellerPreWin.open && canPreCandidate && !isKeyLocked && !isSoldLocked);
        const isExp6Only = Boolean(cDays >= 0 && cDays <= preDaysLimit && !isBosman && !isKeyLocked && !isSoldLocked);
        if (isBosman) aiBosmanTotal++;

        // Youth Scout U-21 (#25091): pemain U-21 dengan margin >= 10
        if (p.youthScoutEligible && isReachable) {
          youthScoutCandidates.push({
            id: p.id,
            name: p.name,
            pos: p.pos,
            age: p.age,
            foot: p.foot,
            nationality: p.nationality,
            force: p.force,
            potential: p.potential,
            potCap: p.potCap,
            potGap: p.potGap,
            hash: p.hash,
            s1: p.s1,
            s2: p.s2,
            stackPct: p.stackPct,
            stackGrade: p.stackGrade,
            marketValue: p.marketValue,
            scoutPrice: p.youthScoutPrice,
            youthScoutGap: p.youthScoutGap,
            teamName: cname,
            teamCountry: ccountry,
            isLocal: Boolean(userCountry && p.nationality === userCountry),
          });
        }

        const localFlag = Boolean(userCountry && p.nationality === userCountry);

        const sc = scoreTarget(p, false, isUnh, isScarce, cashCrisis, pol, persuadable, isBosman, sellerClubCtx, stance, pRankInClub);
        flagsBuf.length = 0;
        if (isUnh) flagsBuf.push('UNH');
        if (isBosman) flagsBuf.push('BOSMAN');
        if (isSoldLocked) flagsBuf.push('SOLD_LOCK');
        if (isKeyLocked) flagsBuf.push('KEY_LOCK');
        else if (isExp6Only) flagsBuf.push('EXP6');
        if (p.forSale) flagsBuf.push('SALE');
        if (p.loanable) flagsBuf.push('LOAN');
        if (p.loanedFrom && String(p.loanedFrom) === String(userId)) {
          loanedOutPlayers.push({
            id: p.id, name: p.name, pos: p.pos, age: p.age, force: p.force, potCap: p.potCap,
            toTeamId: cid, toTeamName: cname, toTeamCountry: ccountry,
            loanDays: p.loanDays || 0, loanBuyFee: p.loanBuyFee || 0, loanBuyChance: p.loanBuyChance || 0,
            gamesPlayed: p.gamesPlayed || 0, seasonMinutes: p.seasonMinutes || 0, avgRating: p.avgRating || 0,
            marketValue: p.marketValue || 0,
          });
        } else if (p.loanedFrom && String(p.loanedFrom) !== String(userId)) {
          flagsBuf.push('ON_LOAN');
        } else if (p.loanable && isReachable && !p.isTrap && !p.injured) {
          const bargainPct = (p.loanBuyFee > 0 && p.marketValue > 0)
            ? Math.round((1 - (p.loanBuyFee / p.marketValue)) * 100)
            : 0;
          loanInCandidates.push({
            id: p.id, name: p.name, pos: p.pos, age: p.age, foot: p.foot, nat: p.nationality,
            force: p.force, potCap: p.potCap, s1: p.s1, s2: p.s2, stackPct: p.stackPct || 0,
            salary: p.salary || 0, marketValue: p.marketValue || 0, loanBuyFee: p.loanBuyFee || 0,
            bargainPct, clubId: cid, clubName: cname, clubCountry: ccountry,
            fillsHole: holesSet.has(p.pos), isLocal: Boolean(userCountry && p.nationality === userCountry),
          });
        }
        if (isScarce) flagsBuf.push('SCARCE');
        if (p.isSuperGem) flagsBuf.push('SGEM');
        else if (p.isGem) flagsBuf.push('GEM');
        if (p.isTrap) flagsBuf.push('TRAP');
        if (p.stackGrade === 'GOD') flagsBuf.push('GOD');
        if (p.injured) {
          flagsBuf.push('INJ');
          if (p.injurySaleMul < 1.0) flagsBuf.push('INJ_DISC');
        }
        if (localFlag) flagsBuf.push('LOCAL');
        if (p.youthScoutEligible && isReachable) flagsBuf.push('YSCOUT');

        if (pol.status === 'REFUSE') {
          if (persuadable) flagsBuf.push('PERSUADE');
          else flagsBuf.push(pol.code || 'REFUSE');
        } else if (pol.code === 'CEIL_2X') {
          flagsBuf.push('CEIL_2X');
        }

        const paidObj = p.paidIn;
        const paidFloor = (paidObj && String(paidObj.teamId || '') === String(cid) && (!paidObj.until || !curDateStr || curDateStr <= String(paidObj.until).slice(0, 10)))
          ? Math.round(U.safeNum(paidObj.price, 0))
          : 0;
        const releaseClauseAmt = Math.max(Math.round(Math.max(0, p.marketValue || 0) * rcMulClub), paidFloor);
        const stCode = p.top ? 2 : (p.star ? 1 : 0);

        candidates.push([
          p.name, p.pos, p.age, p.foot, p.nationality,
          p.force, p.potential, p.potCap,
          p.s1, p.s2, p.stackPct, p.nonStack ? 1 : 0,
          p.salary, p.marketValue, sc.estBuy, p.contractDays,
          p.teamName, sc.flip, flagsBuf.join(','), p.id, stCode,
          sc.estResale, sc.projGain, ccountry || '', releaseClauseAmt || 0, sc.rel,
        ]);
      }

      // #25334–#25338 Olheiro da Base Rival Junior: pindai youthPlayers milik klub AI non-timnas
      if (!cobj.isNational && cYouth.length) {
        const dIdx = U.clamp(U.safeInt(cDiv, 1), 0, divFloorTbl.length - 1);
        const divFloor = divFloorTbl[dIdx] || 50000;
        for (const y of cYouth) {
          if (!y || y.hash < 6) continue;
          const stFloor = starFloorTbl[y.hash] || 0;
          let baseMv = y.marketValue;
          if (baseMv <= 0) {
            _mvScratch.force = y.force;
            _mvScratch.potCap = y.potCap;
            _mvScratch.potential = y.potential;
            _mvScratch.age = y.age;
            _mvScratch.nationality = y.nationality;
            _mvScratch.star = y.star;
            _mvScratch.starAwarded = y.starAwarded;
            _mvScratch.top = y.top;
            _mvScratch.pos = y.pos;
            _mvScratch.isYouth = true;
            _mvScratch.highlight = y.highlight;
            _mvScratch.status = y.status;
            baseMv = U.computeMarketValue(_mvScratch, sellerClubCtx);
          }
          const rivalPrice = Math.round(Math.max(divFloor, stFloor, baseMv * (3 + y.hash / 2)) / 10000) * 10000;
          rivalYouthTargets.push({
            id: y.id,
            name: y.name,
            pos: y.pos,
            age: y.age,
            foot: y.foot,
            nationality: y.nationality,
            force: y.force,
            potCap: y.estPotCap || y.potCap || y.force,
            potRange: y.estPotRange || null,
            development: y.development || 50,
            hash: y.hash,
            star: Boolean(y.star),
            s1: y.s1,
            s2: y.s2,
            stackPct: y.stackPct,
            stackGrade: y.stackGrade,
            nonStack: Boolean(y.nonStack),
            marketValue: baseMv,
            price: rivalPrice,
            dp25: Math.round(rivalPrice * 0.25),
            teamId: cid,
            teamName: cname,
            teamCountry: ccountry,
            isLocal: Boolean(userCountry && y.nationality === userCountry),
          });
        }
      }
    }

    candidates.sort((a, b) => b[25] - a[25]);
    const selected = [];
    const seenIds = new Set();

    for (let ci = 0; ci < candidates.length; ci++) {
      const row = candidates[ci];
      row.length = 25;
      const rid = row[19];
      if (seenIds.has(rid)) continue;
      seenIds.add(rid);
      selected.push(row);
    }

    youthScoutCandidates.sort((a, b) => (b.potCap - a.potCap) || (b.youthScoutGap - a.youthScoutGap) || (a.scoutPrice - b.scoutPrice));
    const ysLocal = youthScoutCandidates.filter(x => x.isLocal).slice(0, 30);
    const ysForeign = youthScoutCandidates.filter(x => !x.isLocal).slice(0, 30);

    rivalYouthTargets.sort((a, b) => (b.hash - a.hash) || ((b.star ? 1 : 0) - (a.star ? 1 : 0)) || (b.potCap - a.potCap) || (a.price - b.price));
    const ryLocal = rivalYouthTargets.filter(x => x.isLocal).slice(0, 30);
    const ryForeign = rivalYouthTargets.filter(x => !x.isLocal).slice(0, 30);

    loanInCandidates.sort((a, b) => (b.bargainPct - a.bargainPct) || ((b.fillsHole ? 1 : 0) - (a.fillsHole ? 1 : 0)) || (b.force - a.force) || (b.potCap - a.potCap));

    return {
      scoutPool: selected,
      youthScoutTargets: ysLocal.concat(ysForeign),
      rivalYouthTargets: ryLocal.concat(ryForeign),
      loanMarket: {
        loanedOut: loanedOutPlayers.sort((a, b) => (b.force - a.force) || (a.loanDays - b.loanDays)),
        loanIn: loanInCandidates.slice(0, 40),
      },
      aiUnhappyTotal,
      aiBosmanTotal,
      preContractStatus,
    };
  }

  function extractSimOpponents(save, userId, clubsMeta, compactTeams, staticPlayers) {
    const world = (save.world && typeof save.world === 'object') ? save.world : {};
    const worldTeams = (world.teams && typeof world.teams === 'object') ? world.teams : {};
    const standings = Array.isArray(save.standings) ? save.standings : [];
    const candIds = [];
    const seen = new Set([userId]);

    for (const row of standings) {
      const tid = row && (row.teamId || row.id);
      if (tid && !seen.has(tid) && compactTeams[tid]) {
        seen.add(tid);
        candIds.push(tid);
      }
    }
    if (candIds.length < 12) {
      const extra = Object.entries(compactTeams)
        .filter(([cid, obj]) => !seen.has(cid) && obj && typeof obj === 'object')
        .sort((a, b) => U.safeNum(b[1].reputation, 0) - U.safeNum(a[1].reputation, 0))
        .slice(0, 12 - candIds.length);
      for (const [cid] of extra) {
        seen.add(cid);
        candIds.push(cid);
      }
    }

    const out = [];
    for (const cid of candIds.slice(0, 18)) {
      const cm = compactTeams[cid] || {};
      const meta = U.getStaticClub(clubsMeta, cid);
      const wt = worldTeams[cid] || {};
      const name = meta.name || cm.name || cid;
      const country = String(meta.country || cm.country || '').toUpperCase();
      const rep = U.safeNum(cm.reputation, U.safeNum(wt.rep, meta.rep || 50));
      const form = (cm.formation in C.FORMATIONS) ? cm.formation : '4-4-2';
      const { roster } = R.extractTeamRoster(cm, staticPlayers, false, cid, name, country);
      if (!roster.length) continue;
      const xi = T.solveBestXi(roster, form, 99, country, null, false, T.repToLevel(rep), false);
      const xiLite = (xi.xi || []).map(a => [a.player.pos, a.player.s1, a.player.s2, a.player.force]);
      const stars = roster.filter(p => !p.injured).sort((a, b) => b.force - a.force).slice(0, 3)
        .map(p => ({ name: p.name, pos: p.pos, force: p.force, s1: p.s1, s2: p.s2, star: p.star }));
      const injured = roster.filter(p => p.injured).slice(0, 3)
        .map(p => ({ name: p.name, pos: p.pos, force: p.force, days: p.injuryDays }));
      out.push({
        id: cid,
        name,
        country,
        rep: Math.round(rep),
        formation: form,
        avgScore: xi.avgScore,
        sectors: xi.sectors,
        xiLite,
        aiRoster: T.aiTopPlayers(roster),
        stars,
        injured,
      });
    }
    return out.sort((a, b) => b.avgScore - a.avgScore);
  }

  function evaluateScoutPlayStyleFit(candidate, playStyleKey, xiEntries = [], replacedPlayerId = null) {
    const cand = candidate || {};
    const pos = String(cand.pos || '').toUpperCase();
    const s1 = String(cand.s1 || cand.skill1 || '').toUpperCase();
    const s2 = String(cand.s2 || cand.skill2 || '').toUpperCase();
    const candObj = { id: cand.id || '__cand', pos, s1, s2 };
    const key = T.normalizeStyleKey(playStyleKey || 'balanced');
    const label = T.styleDisplayLabel(key);
    const entries = Array.isArray(xiEntries) ? xiEntries : [];
    const baseList = entries
      .map(it => {
        const p = (it && (it.player || it.p)) || it;
        if (!p) return null;
        return {
          id: p.id || (it && it.id) || '',
          pos: String(p.pos || (it && it.pos) || '').toUpperCase(),
          s1: p.s1 || p.skill1 || '',
          s2: p.s2 || p.skill2 || '',
          score: U.safeNum(it && (it.effForce ?? it.score ?? it.force), U.safeNum(p.effForce ?? p.force, 50)),
        };
      })
      .filter(Boolean);

    let afterList = baseList.slice();
    if (baseList.length) {
      let repIdx = replacedPlayerId ? baseList.findIndex(x => x.id === replacedPlayerId) : -1;
      if (repIdx < 0) {
        let bestScore = Infinity;
        baseList.forEach((x, idx) => {
          if (x.pos === pos && x.score < bestScore) { bestScore = x.score; repIdx = idx; }
        });
      }
      if (repIdx < 0 && pos !== 'G') {
        let bestScore = Infinity;
        baseList.forEach((x, idx) => {
          if (x.pos !== 'G' && x.score < bestScore) { bestScore = x.score; repIdx = idx; }
        });
      }
      if (repIdx >= 0) afterList[repIdx] = candObj;
    }

    const cfg = C.STYLE_EFFECTS && C.STYLE_EFFECTS[key];
    if (cfg) {
      const beforeFx = baseList.length ? T.styleFx(key, baseList) : { fit: 1.0, matchRatio: 0, label };
      const afterFx = afterList.length ? T.styleFx(key, afterList) : beforeFx;
      const candMatches = pos !== 'G' && cfg.skills.some(sk => s1 === sk || s2 === sk);
      const deltaFitPct = U.roundTo((afterFx.fit - beforeFx.fit) * 100, 1);
      const styleLbl = beforeFx.label || label;
      let badgeText = '';
      if (deltaFitPct > 0) badgeText = `${styleLbl} +${deltaFitPct}%`;
      else if (deltaFitPct < 0) badgeText = `${styleLbl} ${deltaFitPct}%`;
      else if (candMatches) badgeText = `${styleLbl} ✓`;
      return {
        styleKey: key,
        styleLabel: styleLbl,
        hasSkillReq: true,
        candidateMatches: candMatches,
        requiredSkills: cfg.skills.slice(),
        beforeFit: beforeFx.fit,
        afterFit: afterFx.fit,
        maxFit: cfg.fit[1],
        deltaFitPct,
        saturatedBefore: beforeFx.matchRatio >= cfg.fit[2],
        saturatedAfter: afterFx.matchRatio >= cfg.fit[2],
        tone: deltaFitPct > 0 ? 'good' : (deltaFitPct < 0 ? 'warn' : (candMatches ? 'info' : 'muted')),
        badgeText,
      };
    }

    if (key === 'counter') {
      const candMatches = (s1 === 'VEL' || s2 === 'VEL') && !['G', 'ZD', 'ZE', 'LD', 'LE'].includes(pos);
      return {
        styleKey: 'counter',
        styleLabel: 'Counter-Attack',
        hasSkillReq: true,
        candidateMatches: candMatches,
        requiredSkills: ['VEL'],
        beforeFit: 1.0,
        afterFit: 1.0,
        maxFit: 1.0,
        deltaFitPct: 0,
        saturatedBefore: false,
        saturatedAfter: false,
        tone: candMatches ? 'info' : 'muted',
        badgeText: candMatches ? 'Counter (VEL ✓)' : '',
      };
    }

    return {
      styleKey: key,
      styleLabel: label,
      hasSkillReq: false,
      candidateMatches: false,
      requiredSkills: [],
      beforeFit: 1.0,
      afterFit: 1.0,
      maxFit: 1.0,
      deltaFitPct: 0,
      saturatedBefore: false,
      saturatedAfter: false,
      tone: 'muted',
      badgeText: '',
    };
  }

  function compareRecruitmentPaths(candidate, ctx = {}) {
    const c = candidate || {};
    const pos = String(c.pos || '').toUpperCase();
    const cForce = U.safeInt(c.force, 0);
    const cPotCap = U.safeInt(c.potCap, cForce);
    const estBuy = U.safeNum(c.estBuy, 0);
    const netCost = U.safeNum(c.netCostIfSwap !== undefined ? c.netCostIfSwap : estBuy, estBuy);

    const buyNow = {
      label: 'Beli Sekarang',
      cost: estBuy,
      netCost,
      deltaEff: c.swap ? U.roundTo(c.swap.deltaEff, 1) : null,
      summary: c.swap
        ? `Swap ${c.swap.p.name} (ΔEff ${c.swap.deltaEff >= 0 ? '+' : ''}${c.swap.deltaEff})`
        : `Tebus langsung (F${cForce}→${cPotCap})`,
    };

    const internalCands = [];
    for (const bp of (Array.isArray(ctx.bTeamRoster) ? ctx.bTeamRoster : [])) {
      if (!bp || String(bp.pos || '').toUpperCase() !== pos || bp.injured) continue;
      const bf = U.safeInt(bp.force, 0);
      const bc = U.safeInt(bp.potCap, bf);
      internalCands.push({ name: bp.name, source: 'Tim B', force: bf, potCap: bc, score: bf * 1.15 + bc * 0.3 });
    }
    for (const y of (Array.isArray(ctx.youth) ? ctx.youth : [])) {
      if (!y || String(y.pos || '').toUpperCase() !== pos) continue;
      const yf = U.safeInt(y.promoForceMin ?? y.force, 0);
      const yc = U.safeInt(y.estPotCap ?? y.potCap, yf);
      internalCands.push({ name: y.name, source: 'Akademi', force: yf, potCap: yc, score: yf + yc * 0.35 });
    }
    internalCands.sort((a, b) => (b.score - a.score) || (b.force - a.force) || (b.potCap - a.potCap));
    const bestInt = internalCands[0] || null;
    const internalZero = bestInt
      ? {
          label: 'Tim B / Akademi (0€)',
          available: true,
          cost: 0,
          name: bestInt.name,
          source: bestInt.source,
          force: bestInt.force,
          potCap: bestInt.potCap,
          deltaVsCandidate: bestInt.force - cForce,
        }
      : {
          label: 'Tim B / Akademi (0€)',
          available: false,
          cost: 0,
          note: 'Belum ada pelapis posisi ini di Tim B / Akademi.',
        };

    const flags = String(c.flags || '');
    const contractDays = U.safeInt(c.contractDays, 365);
    const isFree = flags.includes('FREE');
    const isBosman = Boolean(c.isBosman || flags.includes('BOSMAN'));
    const isKeyLock = flags.includes('KEY_LOCK');
    const isRefuse = /REFUSE_/.test(flags);
    const daysToWindow = Math.max(0, contractDays - 180);
    const soldLockUntil = c.soldLockUntil || (ctx && ctx.userTeamId && ctx.currentDate ? soldByUserLockUntil(c, ctx.userTeamId, ctx.currentDate) : null);
    const isSoldLocked = Boolean(soldLockUntil);
    const statusText = isFree
      ? 'Tersedia Gratis (Free Agent)'
      : (isSoldLocked
        ? `Terkunci eks-pemain user s/d ${soldLockUntil} (365 hari)`
        : (isBosman
          ? 'Tersedia Pra-Kontrak 0€ sekarang'
          : (isKeyLock
            ? 'Terkunci KEY_LOCK (tidak bisa pra-kontrak normal)'
            : (isRefuse
              ? 'Penolakan klub/reputasi terdeteksi'
              : (contractDays <= 180
                ? 'Kontrak ≤180h tapi window/aturan belum terbuka (EXP6)'
                : `Masuk jendela ≤180h dalam ~${daysToWindow} hari`)))));
    const waitBosman = {
      label: 'Tunggu Bosman (0€)',
      cost: 0,
      availableNow: (isFree || isBosman) && !isSoldLocked,
      blocked: Boolean(isKeyLock || isRefuse || isSoldLocked),
      soldLockUntil,
      daysToWindow,
      statusText,
    };

    return {
      buyNow,
      internalZero,
      waitBosman,
      caveat: 'Catatan Bosman: kelayakan pra-kontrak bergantung pada window liga, reputasi klub, dan aturan kunci pemain (Top-3 / usia ≤23 / KEY_LOCK) sehingga tidak selalu tersedia 100% saat diklik di game.',
    };
  }

  // OTA 4.0.0 / e3de7030 #26671 soldByUserLockUntil: kunci pra-kontrak 365 hari bagi pemain yang pernah dijual user (non-pinjaman)
  function soldByUserLockUntil(player, userTeamId, currentDate) {
    if (!userTeamId || !player || !Array.isArray(player.clubHistory)) return null;
    const nowMs = Date.parse(String(currentDate || '').slice(0, 10) + 'T12:00:00Z');
    if (!Number.isFinite(nowMs)) return null;
    let lastSoldMs = -Infinity;
    const loanRe = /\(emp\.\)/;
    for (const entry of player.clubHistory) {
      if (!entry || entry.clubId !== userTeamId) continue;
      if (loanRe.test(String(entry.club || ''))) continue;
      const ms = Date.parse(String(entry.date || '').slice(0, 10) + 'T12:00:00Z');
      if (Number.isFinite(ms) && ms > lastSoldMs) lastSoldMs = ms;
    }
    if (lastSoldMs === -Infinity) return null;
    const lockDays = C.PRECONTRACT_SOLD_LOCK_DAYS !== undefined ? C.PRECONTRACT_SOLD_LOCK_DAYS : 365;
    const lockMs = lastSoldMs + lockDays * 86400000;
    return lockMs > nowMs ? new Date(lockMs).toISOString().slice(0, 10) : null;
  }

  // OTA 4.0.0 / e3de7030 #21963 adaptingAbroad: pemain masih dalam proses adaptasi luar negeri (ent[0] < 100)
  function isAdaptingAbroad(player, clubCountry) {
    const ent = player && Array.isArray(player.ent) && player.ent.length >= 2 ? player.ent : null;
    if (!ent) return false;
    const nat = player && player.nationality;
    if (nat && clubCountry && String(nat).toUpperCase() !== String(clubCountry).toUpperCase() && ent[2] !== 1) {
      const prog = Number(ent[0]);
      if (Number.isFinite(prog)) return Math.max(0, Math.min(100, prog)) < 100;
    }
    return false;
  }

  LF.scout = {
    isTicketRunIn,
    precontractKeyIds,
    resolveRoundsLeftFromWorld,
    extractUpcomingMatches,
    buildGlobalScoutPool,
    extractSimOpponents,
    evaluateScoutPlayStyleFit,
    compareRecruitmentPaths,
    soldByUserLockUntil,
    isAdaptingAbroad,
  };
})(typeof window !== 'undefined' ? window : globalThis);
