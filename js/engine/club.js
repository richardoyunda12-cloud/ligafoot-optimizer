/**
 * LigaFoot Optimizer Web Engine — club.js
 * Port eksak 1:1 dari bytecode Hermes v1.2.0 (`disasm_v9.hasm`, `economyV = 9`):
 * - Auto-Settings Guard (fineAuto, trainMode, autoBy, autoRenew, ctMaint, xiHold).
 * - Priority Alerts (termasuk Pareto VIP v9, Loophole 0% !noAutoRenew, Sponsor paymentsLeft, & Bug 3-4-3).
 * - Parser `uTeam.statement` tuple `[date, cat, amt]` & `uTeam.cashHistory` `{d, v}`.
 * - Orkestrator `analyzeSave(save, staticDb, historyStore, onProgress)` -> `{ data, updatedHistory }`.
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const E = LF.economy;
  const T = LF.tactics;
  const R = LF.roster;
  const S = LF.scout;

  const { auditAutoSettings, computeDeltasAndHistory, buildProgressionPayload, cleanPresGoals, auditMatchOrdersList, buildMatchTelemetry, buildRaiseAsksAudit, buildSafDealAudit, buildPriorityAlerts, buildQuantInputs } = LF.clubAudits;

  /**
   * Orkestrator utama (Pure JS, jalan 100% di browser HP / Node.js).
   * Mengembalikan `{ data, updatedHistory }` dengan seluruh data v8.3 Bytecode v9 Verified.
   */
  function analyzeSave(save, staticDb = null, historyStore = null, onProgress = null) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const prog = (pct, msg) => {
      if (typeof onProgress === 'function') {
        try { onProgress(pct, msg); } catch (_) {}
      }
    };

    if (!save || typeof save !== 'object') {
      throw new Error('File save tidak valid (bukan objek JSON LigaFoot).');
    }

    prog(10, 'Memvalidasi struktur save & database statis...');
    const sdb = (staticDb && typeof staticDb === 'object') ? staticDb : {};
    const staticPlayers = sdb.players || {};
    const clubsMeta = sdb.clubs || {};

    const userId = save.userTeamId || '';
    const compactTeams = (save.compactTeams && typeof save.compactTeams === 'object') ? save.compactTeams : {};
    if (!userId || !(userId in compactTeams)) {
      throw new Error(`userTeamId '${userId}' tidak ditemukan di compactTeams! Pastikan ini file save .ligafoot yang valid.`);
    }

    const uTeam = compactTeams[userId];
    const uMeta = U.getStaticClub(clubsMeta, userId);
    const isRealScale = Boolean(
      save.realScale
      || save.forceScale === 100
      || save.forceScale === '100'
      || (save.gameOptions && Number(save.gameOptions.ratingScale) === 100)
      || (save.options && save.options.realScale)
      || (save.config && save.config.realScale)
    );
    C._activeRealScale = isRealScale;
    C._activeFieldCurve = isRealScale
      ? U.safeInt(save.gameOptions && save.gameOptions.fieldCurve, 1)
      : 0;
    const userName = save.userTeamName || uMeta.name || uTeam.name || userId;
    const userCountry = String(uMeta.country || uTeam.country || '').toUpperCase();
    const currentDate = String(save.currentDate || '2026-01-01').slice(0, 10);
    const leagueId = String(save.league || uTeam.league || '');
    const worldComps = (save.world && save.world.comps) || {};
    const userDiv = U.estimateDivisionFromLeague(leagueId, worldComps);

    const budget = U.safeNum(uTeam.budget, 0);
    const reputation = U.safeNum(uTeam.reputation, uMeta.rep || 50);
    const repLevel = T.repToLevel(reputation);
    const userTeamLevel = U.teamLevelOf(uTeam, userDiv, uMeta.level);

    const boardConf = U.safeNum(uTeam.boardConfidence, 70);
    const fanConf = U.safeNum(uTeam.fanConfidence, 70);
    const ctLevel = Math.max(1, U.safeInt(uTeam.ctLevel, 1));
    const ctCond = U.safeInt(uTeam.ctCond, 100);
    const ctMaintOff = Boolean(uTeam.ctMaintOff);
    const youthCoach = U.clamp(U.safeInt(uTeam.youthCoach, 0), 0, 3);
    const bankLoan = Array.isArray(uTeam.loans) && uTeam.loans.length
      ? uTeam.loans.reduce((s, ln) => s + U.safeNum(ln && ln.balance, 0), 0)
      : U.safeNum(uTeam.bankLoan, 0);
    const rawActiveFormation = String(uTeam.formation || (save.lastLineup && save.lastLineup.formation) || '4-3-3').trim();
    const baseActiveFormation = rawActiveFormation.split('~')[0].trim();
    let activeFormation = (baseActiveFormation in C.FORMATIONS)
      ? baseActiveFormation
      : ((rawActiveFormation in C.FORMATIONS) ? rawActiveFormation : '4-3-3');

    const foreignLims = U.getForeignLimit(userCountry);
    const foreignLimitsOff = Boolean((save.gameOptions && save.gameOptions.foreignLimitsOff) || uTeam.foreignLimitsOff);
    let foreignCap = foreignLimitsOff ? 11 : (C.FOREIGN_FIELD_LIMITS[userCountry] ?? foreignLims.field ?? 7);
    let foreignMax = foreignLims.max || 9;
    let foreignSquadMax = foreignLims.squadMax || null;
    const compTier = Number(worldComps[leagueId]?.tier ?? worldComps[leagueId]?.division);
    // Custom editions need their own resolved activeRules.
    // Keep the explicit approximation for those rather than pretending parity.
    const nativeXiRuleKnown = !save.mod && Number.isInteger(compTier) && compTier > 0;
    const xiForeignRule = nativeXiRuleKnown
      ? (T.resolveForeignRule({ country: userCountry, tier: compTier, year: save.world?.year,
          euRules: save.gameOptions?.foreignEuRules === true && !save.onlineHumans && !save.onlineLeagueId,
          foreignLimitsOff }) || { country: userCountry })
      : null;
    const hasNativeForeignLimit = Boolean(
      !foreignLimitsOff && xiForeignRule && (xiForeignRule.max != null || xiForeignRule.field != null || xiForeignRule.squadMax != null)
    );
    const foreignLimitActive = Boolean(
      !foreignLimitsOff && (nativeXiRuleKnown ? hasNativeForeignLimit : (foreignCap < 11))
    );
    if (foreignLimitsOff) {
      foreignCap = 11;
      foreignMax = 11;
      foreignSquadMax = null;
    } else if (nativeXiRuleKnown) {
      foreignCap = hasNativeForeignLimit ? (xiForeignRule.field ?? xiForeignRule.max ?? xiForeignRule.squadMax) : 11;
      foreignMax = hasNativeForeignLimit ? (xiForeignRule.max ?? xiForeignRule.field ?? xiForeignRule.squadMax) : 11;
      foreignSquadMax = xiForeignRule.squadMax ?? null;
    }
    const isForeignByRule = (p) => {
      if (!p || !p.nationality) return false;
      if (hasNativeForeignLimit && typeof T.isForeignForRule === 'function') {
        return T.isForeignForRule(p, xiForeignRule);
      }
      return Boolean(userCountry && !U.sameCountry(p.nationality, userCountry));
    };


    prog(25, `Membedah skuad ${userName} & menghitung Best XI (31 formasi)...`);
    const { roster: userRoster, youth: userYouth } = R.extractTeamRoster(
      uTeam, staticPlayers, true, userId, userName, userCountry, userDiv
    );

    const seniorPayroll = userRoster.reduce((s, p) => s + p.salary, 0);
    const seniorRawPayroll = userRoster.reduce((s, p) => s + (p.rawSalary !== undefined ? p.rawSalary : p.salary), 0);
    const loanOutPay = U.safeNum(uTeam.loanOutPay, 0);
    const youthPayroll = userYouth.reduce((s, y) => s + y.salary, 0);
    const totalPayroll = seniorPayroll + youthPayroll + loanOutPay;
    const totalSquadVal = userRoster.reduce((s, p) => s + p.marketValue, 0);
    // #21951/#21952 shop & #22076 ctUpgradeCost memakai PAYROLL_REF dasar (repLvl = 0), bukan PAYROLL_REF_BIG
    const shopBasePayrollRef = U.payrollRef(userCountry, userDiv, 0);
    const payrollRef = U.payrollRef(userCountry, userDiv, repLevel);
    const foreignCountSquad = userRoster.filter(p => isForeignByRule(p)).length;

    const { moods: moodsMap, unhappyCount: unhappyCnt, lockerHit, teamGames } = T.computeSquadMoodsV9(userRoster, false);
    for (const p of userRoster) {
      const mi = moodsMap[p.id] || {};
      p.mood = mi.mood || 'ok';
      p.moodTier = mi.tier || 0;
      p.minPct = mi.minPct || 0.0;
      p.reqPct = mi.reqPct || 0.0;
      p.moodImmune = Boolean(mi.immune);
      p.roleSore = Boolean(mi.roleSore);
      p.raiseSore = Boolean(mi.raiseSore ?? p.raiseSore);
      p.effGames = mi.effGames !== undefined ? mi.effGames : teamGames;
      p.minsNow = mi.minsNow !== undefined ? mi.minsNow : p.seasonMinutes;
      p.minsReq = mi.minsReq !== undefined ? mi.minsReq : 0;
      p.minsDeficit = mi.minsDeficit !== undefined ? mi.minsDeficit : 0;
      p.gamesDeficit = mi.gamesDeficit !== undefined ? mi.gamesDeficit : 0;
      p.moodReason = mi.reason || '';
    }

    const sortedByForce = [...userRoster].sort((a, b) => (b.force - a.force) || (b.effForce - a.effForce));
    const top11Slice = sortedByForce.slice(0, 11);
    const avgTop11Force = top11Slice.length
      ? top11Slice.reduce((s, p) => s + p.force, 0) / top11Slice.length
      : 0;
    const avgTop11Rules = top11Slice.length
      ? Math.round(top11Slice.reduce((s, p) => s + (C._activeRealScale ? Math.max(1, Math.round(U.legacyForce(p.force, true, C._activeFieldCurve))) : p.force), 0) / top11Slice.length)
      : 0;
    const userEffDiv = (uTeam && Number(uTeam.econDiv) >= 1) ? Math.min(5, Math.round(Number(uTeam.econDiv))) : userDiv;
    const buyerCeiling = T.buyerForceCeiling(reputation, userEffDiv, avgTop11Rules, ctLevel);
    const rankOf = {};
    sortedByForce.forEach((p, idx) => { rankOf[p.id] = idx; });
    const top5Ids = new Set(sortedByForce.slice(0, 5).map(p => p.id));

    const rawOrderMap = new Map();
    if (Array.isArray(uTeam.playerIds)) {
      uTeam.playerIds.forEach((rawPid, idx) => {
        const pid = String(rawPid || '').trim();
        if (pid && !rawOrderMap.has(pid)) rawOrderMap.set(pid, idx);
      });
    }

    for (const p of userRoster) {
      const rIdx = rankOf[p.id];
      const rawIdx = rawOrderMap.has(p.id) ? rawOrderMap.get(p.id) : rIdx;
      p.squadRank = rIdx + 1;
      p.rawIdx = rawIdx;
      p.isRawReserve = rawIdx >= 11;
      p.isForeign = isForeignByRule(p);
      p.isTop5Arab = top5Ids.has(p.id) && p.age >= 26;
      const starterFloor = U.salaryCutFloorMul(false, p.age, p.salaryCuts, p.renewRefusals);
      const reserveFloor = U.salaryCutFloorMul(true, p.age, p.salaryCuts, p.renewRefusals);
      p.salaryFloorFactor = rawIdx < 11 ? starterFloor : reserveFloor;
      p.benchCutSave = (!p.salaryCutLocked && rawIdx < 11) ? Math.round(p.salary * (starterFloor - reserveFloor)) : 0;
      p.autoRenewLoophole = Boolean(
        p.contractDays <= 10 && !p.noAutoRenew && (p.force >= 40 || p.isGem || rIdx < 14) && !p.loanedFrom
      );
      const actObj = R.classifyUserAction(p, rIdx, p.isTop5Arab, moodsMap);
      p.action = actObj.action;
      p.actionCls = actObj.cls;
    }

    const bestXi = T.solveBestXi(userRoster, rawActiveFormation, xiForeignRule || foreignCap, userCountry, null, false, repLevel);
    const rotXi = T.solveBestXi(userRoster, rawActiveFormation, xiForeignRule || foreignCap, userCountry, null, true, repLevel);
    const formCompare = [];
    const formCompareKeys = [...Object.keys(C.FORMATIONS)];
    if (rawActiveFormation.includes('~') && !formCompareKeys.includes(rawActiveFormation)) {
      formCompareKeys.push(rawActiveFormation);
    }
    for (const fk of formCompareKeys) {
      const res = T.solveBestXi(userRoster, fk, xiForeignRule || foreignCap, userCountry, null, false, repLevel);
      const baseM = C.FORMATION_MODS[res.baseFormation || fk] || { atkMod: 0, defMod: 0 };
      formCompare.push({
        formation: fk,
        baseFormation: res.baseFormation || fk,
        isCustom: Boolean(res.isCustom),
        avgScore: res.avgScore,
        totalScore: res.totalScore,
        sectors: res.sectors,
        engineSectors: res.engineSectors,
        chemistry: res.chemistry,
        foreignCount: res.foreignCount,
        starterForeignCap: res.starterForeignCap,
        wrongFootCount: res.wrongFootCount,
        atkMod: res.atkMod !== undefined ? res.atkMod : baseM.atkMod,
        defMod: res.defMod !== undefined ? res.defMod : baseM.defMod,
        falseNine: res.falseNine,
        hasFormationBug: res.hasFormationBug,
        formationBugInfo: res.formationBugInfo,
      });
    }
    formCompare.sort((a, b) => {
      if (a.hasFormationBug !== b.hasFormationBug) return a.hasFormationBug ? 1 : -1;
      return b.totalScore - a.totalScore;
    });
    if (typeof T.attachFormationFitTiers === 'function') {
      T.attachFormationFitTiers(formCompare);
    }

    const { holes, holePositions } = T.detectSquadHoles(userRoster, rawActiveFormation);
    const holePosSet = new Set(holePositions);

    // Special Training Audit (#21430 trainSlots = 3 + floor((ctLevel - 1) / 2), #22099 Pass 1 + Pass 2 over-cap, #22459 ELITE_CAP_100 = 97)
    const rawTrainIds = Array.isArray(uTeam.trainIds) ? uTeam.trainIds : [];
    const trainMode = String(uTeam.trainMode || 'auto');
    const trainAudit = buildTrainAudit(userRoster, rawTrainIds, ctLevel, trainMode, isRealScale);

    const autoGuard = auditAutoSettings(save, uTeam, userRoster, trainAudit);

    // Akademi Ranking (#21283 youthPeakEstimate & #21286 promotionForce)
    const avg11Senior = top11Slice.length >= 11 ? avgTop11Force : 0;
    const avg11Legacy = top11Slice.length >= 11
      ? (top11Slice.reduce((s, p) => s + U.legacyForce(p.force), 0) / top11Slice.length)
      : 0;
    const promoClubCtx = { division: userDiv, reputation, country: userCountry, avg11Legacy };

    const youthRanked = userYouth.map(y => {
      const fillsHole = holePosSet.has(y.pos);
      const yScore = U.roundTo(
        y.hash * 10.0 + y.development * 0.45 + y.stackPct * 1.5
        + (y.star ? 25.0 : 0.0)
        + (fillsHole ? 15.0 : 0.0) + (y.age >= 19 ? 10.0 : 0.0)
        - (y.nonStack ? 8.0 : 0.0),
        1
      );
      let yAct = 'LEPAS / CADANGAN';
      if ((y.age > 20 || y.development >= 90 || (y.age === 20 && y.development >= 75)) && y.hash >= 5) yAct = 'PROMOSIKAN SEKARANG';
      else if (y.hash >= 6 || (fillsHole && y.hash >= 5)) yAct = 'TAHAN & LATIH';
      const pNow = R.estimatePromotionForce(y, promoClubCtx, avg11Senior);
      const p100 = R.estimatePromotionForce(y, promoClubCtx, avg11Senior, 100);
      return {
        ...y,
        fillsHole,
        pipeScore: yScore,
        action: yAct,
        promoForceMin: pNow.lo,
        promoForceMax: pNow.hi,
        promoForceTarget: pNow.targetForce,
        promoForceExact: pNow.exact,
        promo100Min: p100.lo,
        promo100Max: p100.hi,
        promo100Target: p100.targetForce,
      };
    }).sort((a, b) => b.pipeScore - a.pipeScore);

    prog(42, 'Menganalisis stadion, tiket 6 fase, Club Shop & Member Plans...');
    const rawSec = uTeam.stadiumSections || { geral: 6000, arquibancada: 13000, cadeiras: 900, camarotes: 100 };
    const sections = {
      geral: U.safeInt(rawSec.geral, 0),
      arquibancada: U.safeInt(rawSec.arquibancada, 0),
      cadeiras: U.safeInt(rawSec.cadeiras, 0),
      camarotes: U.safeInt(rawSec.camarotes, 0),
    };
    const totalSeats = sections.geral + sections.arquibancada + sections.cadeiras + sections.camarotes;
    const ticketSections = E.ticketSectionsDuringWork(uTeam, sections);
    const stadiumOps = Math.max(0, totalSeats - C.STADIUM_FREE_SEATS) * C.STADIUM_OPS_PER_SEAT;
    const ticketMul = U.normalizeTicketMul(uTeam.ticketMul);
    const rawTmb = (uTeam.ticketMulBy && typeof uTeam.ticketMulBy === 'object') ? uTeam.ticketMulBy : {};
    const ticketMulBy = {};
    for (const occ of C.TICKET_OCCASIONS) {
      if (occ in rawTmb) ticketMulBy[occ] = U.normalizeTicketMul(rawTmb[occ]);
    }

    const memberAudit = E.evalMemberPlan(uTeam.memberPlan, uTeam.members, fanConf, userCountry, userDiv, repLevel);
    const ticketMembers = E.ticketMembersAttending(memberAudit.cur_paying);
    const stadOpts = { homeRepLvl: repLevel, country: userCountry, kind: 'league', members: ticketMembers };
    const curSim = E.simulateStadiumV9(ticketSections, ticketMul, fanConf, userDiv, false, false, 0, stadOpts);
    const optLiga = E.optimizeTicketPricesV9(ticketSections, fanConf, userDiv, false, false, 0, 70.5, stadOpts);
    const optBig = E.optimizeTicketPricesV9(ticketSections, fanConf, userDiv, true, true, 1, 70.5, { ...stadOpts, koStage: 'final', isClassic: true });
    const ticketPhases = E.computeAllTicketPhases(ticketSections, fanConf, userDiv, rawTmb, ticketMul, stadOpts);
    const ticketPhasesByKind = {
      league: ticketPhases,
      cup: E.computeAllTicketPhases(ticketSections, fanConf, userDiv, rawTmb, ticketMul, { ...stadOpts, kind: 'cup' }),
      continental2: E.computeAllTicketPhases(ticketSections, fanConf, userDiv, rawTmb, ticketMul, { ...stadOpts, region: (C.COUNTRY_GROUPS[0].includes(userCountry) ? 0 : 1), kind: 'continental2' }),
      continental1: E.computeAllTicketPhases(ticketSections, fanConf, userDiv, rawTmb, ticketMul, { ...stadOpts, region: (C.COUNTRY_GROUPS[0].includes(userCountry) ? 0 : 1), kind: 'continental1' }),
    };

    const shopAudit = E.evalClubShop(uTeam.shopPrice, uTeam.shopLog, userRoster, currentDate, fanConf, shopBasePayrollRef);
    const cashflowMeta = E.computeCashflow3m(uTeam, uTeam.ledger, uTeam.lastLedger, totalPayroll, stadiumOps);

    // Multi-format lookup laga selesai di world.comps (resolusi nama lawan matchLog & GD klasemen)
    const playedByCompDay = new Map();
    const playedUserList = [];
    const leagueGdCalc = {};

    function extractScores(fxObj) {
      const pairs = [['homeGoals', 'awayGoals'], ['hg', 'ag'], ['hs', 'as'], ['gh', 'ga']];
      for (const [kf, ka] of pairs) {
        if (fxObj[kf] !== undefined && fxObj[kf] !== null && fxObj[ka] !== undefined && fxObj[ka] !== null) {
          return [U.safeInt(fxObj[kf], 0), U.safeInt(fxObj[ka], 0)];
        }
      }
      for (const ks of ['score', 'res', 'g', 's', 'placar']) {
        const sv = fxObj[ks];
        if (Array.isArray(sv) && sv.length >= 2 && sv[0] !== null && sv[1] !== null) {
          return [U.safeInt(sv[0], 0), U.safeInt(sv[1], 0)];
        }
        if (typeof sv === 'string' && sv.includes('-')) {
          const ps = sv.split('-', 2);
          return [U.safeInt(ps[0], 0), U.safeInt(ps[1], 0)];
        }
      }
      return [null, null];
    }

    for (const [cidK, compV] of Object.entries(worldComps)) {
      if (!compV || typeof compV !== 'object') continue;
      const cidS = String(cidK);
      const cidTail = cidS.split(':').pop();
      for (const stV of (compV.stages || [])) {
        if (!stV || typeof stV !== 'object') continue;
        for (const rndV of (stV.rounds || [])) {
          if (!rndV || typeof rndV !== 'object') continue;
          const rDayBase = (rndV.day !== undefined && rndV.day !== null) ? rndV.day : rndV.d;
          for (const fxV of (rndV.matches || [])) {
            if (!fxV || typeof fxV !== 'object') continue;
            const [hgI, agI] = extractScores(fxV);
            if (hgI === null || agI === null) continue;
            const hId = fxV.home || fxV.homeId || fxV.h;
            const aId = fxV.away || fxV.awayId || fxV.a;
            const fxDay = (fxV.day !== undefined && fxV.day !== null)
              ? fxV.day
              : ((fxV.d !== undefined && fxV.d !== null) ? fxV.d : rDayBase);
            const dayV = (fxDay !== undefined && fxDay !== null) ? U.safeInt(fxDay, -999) : -999;

            if (cidS === leagueId && hId && aId) {
              leagueGdCalc[hId] = (leagueGdCalc[hId] || 0) + (hgI - agI);
              leagueGdCalc[aId] = (leagueGdCalc[aId] || 0) + (agI - hgI);
            }
            if (hId === userId || aId === userId) {
              const oppK = hId === userId ? aId : hId;
              const oppClub = U.getStaticClub(clubsMeta, oppK);
              const oppNm = oppClub.name || (compactTeams[oppK] && compactTeams[oppK].name) || String(oppK || '');
              const uHm = hId === userId;
              const uGf = uHm ? hgI : agI;
              const uGa = uHm ? agI : hgI;
              const recTup = [oppNm, uHm, uGf, uGa];
              if (dayV !== -999) {
                playedByCompDay.set(`${cidS}|${dayV}`, recTup);
                playedByCompDay.set(`${cidTail}|${dayV}`, recTup);
                playedByCompDay.set(`*|${dayV}`, recTup);
              }
              playedUserList.push([cidS, cidTail, dayV, oppNm, uHm, uGf, uGa]);
            }
          }
        }
      }
    }

    // MatchLog & Home Crowd Log (filter hanya laga klub user, kecualikan nat:*)
    const rawMlog = Array.isArray(save.matchLog) ? save.matchLog : [];
    const clubMlog = rawMlog.filter((e) => {
      if (!e || typeof e !== 'object') return false;
      const cRaw = String(e.comp || e.c || '').toLowerCase();
      if (cRaw.startsWith('nat:')) return false;
      if (typeof e.h === 'string' && typeof e.a === 'string') {
        return e.h === userId || e.a === userId;
      }
      if (typeof e.home === 'string' && typeof e.away === 'string') {
        return e.home === userId || e.away === userId;
      }
      return true;
    });
    const seasonStart = save.seasonStartDate || null;
    const recentMatches = [];
    const homeCrowdLog = [];

    for (const entry of clubMlog.slice(-40)) {
      if (!entry || typeof entry !== 'object') continue;
      const attV = U.safeInt(('at' in entry) ? entry.at : entry.attendance, 0);
      const revV = U.safeNum(('rv' in entry) ? entry.rv : entry.revenue, 0);

      let isHm;
      if ('userHome' in entry) isHm = Boolean(entry.userHome);
      else if ('isHome' in entry) isHm = Boolean(entry.isHome);
      else if (typeof entry.home === 'boolean') isHm = entry.home;
      else if (typeof entry.h === 'boolean') isHm = entry.h;
      else if (typeof entry.h === 'string' && typeof entry.a === 'string') isHm = (entry.h === userId);
      else if ('hm' in entry) isHm = Boolean(entry.hm);
      else if ('casa' in entry) isHm = Boolean(entry.casa);
      else isHm = revV > 0;

      let rawOpp = entry.opp || entry.opponent || entry.oppName || entry.o || entry.oppId || entry.oid || entry.adv || entry.vs || entry.t || '';
      if (!rawOpp && typeof entry.h === 'string' && typeof entry.a === 'string') {
        rawOpp = isHm ? (entry.an || entry.a) : (entry.hn || entry.h);
      }
      if (!rawOpp && typeof entry.home === 'string' && typeof entry.away === 'string') {
        rawOpp = entry.home === userId ? entry.away : entry.home;
      }
      let oppStr = String(rawOpp || '').trim();
      if (oppStr) {
        const cm = U.getStaticClub(clubsMeta, oppStr);
        if (cm.name) oppStr = cm.name;
        else if (compactTeams[oppStr] && compactTeams[oppStr].name) oppStr = compactTeams[oppStr].name;
      }

      let gfV = null, gaV = null;
      for (const [kf, ka] of [['gf', 'ga'], ['us', 'them'], ['gp', 'gc'], ['s1', 's2']]) {
        if (kf in entry && ka in entry) {
          gfV = U.safeInt(entry[kf], 0);
          gaV = U.safeInt(entry[ka], 0);
          break;
        }
      }
      if (gfV === null && 'hg' in entry && 'ag' in entry) {
        const hg = U.safeInt(entry.hg, 0), ag = U.safeInt(entry.ag, 0);
        gfV = isHm ? hg : ag;
        gaV = isHm ? ag : hg;
      }
      if (gfV === null) {
        const scRaw = entry.score || entry.res || entry.placar;
        if (typeof scRaw === 'string' && scRaw.includes('-')) {
          const ps = scRaw.split('-', 2);
          gfV = U.safeInt(ps[0], 0);
          gaV = U.safeInt(ps[1], 0);
        } else if (Array.isArray(scRaw) && scRaw.length >= 2) {
          gfV = U.safeInt(scRaw[0], 0);
          gaV = U.safeInt(scRaw[1], 0);
        }
      }

      const compRaw = String(entry.comp || entry.c || '');
      const compTail = compRaw.split(':').pop();
      const rawDKey = ('date' in entry) ? entry.date : entry.d;
      const dayI = (rawDKey !== undefined && rawDKey !== null && /^\d+(\.\d+)?$/.test(String(rawDKey).trim()))
        ? U.safeInt(rawDKey, -999)
        : -999;

      if (!oppStr && dayI !== -999) {
        let hit = null;
        for (const dd of [0, -1, 1, -2, 2]) {
          for (const ck of [compRaw, compTail, '*']) {
            const cand = playedByCompDay.get(`${ck}|${dayI + dd}`);
            if (cand && (gfV === null || (cand[2] === gfV && cand[3] === gaV))) {
              hit = cand;
              break;
            }
          }
          if (hit) break;
        }
        if (!hit && gfV !== null) {
          for (const [c1, c2, dv, onm, uhm, ugf, uga] of playedUserList) {
            if ((compRaw === c1 || compRaw === c2 || compTail === c1 || compTail === c2) && uhm === isHm && ugf === gfV && uga === gaV) {
              if (dv === -999 || Math.abs(dv - dayI) <= 7) {
                hit = [onm, uhm, ugf, uga];
                break;
              }
            }
          }
        }
        if (hit) {
          oppStr = hit[0];
          if (gfV === null) { gfV = hit[2]; gaV = hit[3]; }
        }
      }

      const recM = {
        date: U.formatMatchDay(rawDKey, seasonStart, currentDate, entry.y ?? null),
        comp: U.translateCompName(entry.cn || compRaw, compRaw),
        opp: oppStr || (isHm ? 'Laga Kandang' : 'Laga Tandang'),
        home: isHm,
        gf: gfV,
        ga: gaV,
        att: attV,
        rev: revV,
      };
      recentMatches.push(recM);
      if (attV > 0 && revV > 0) homeCrowdLog.push(recM);
    }

    const preContracts = [];
    for (const pc of (save.preContracts || [])) {
      if (pc && typeof pc === 'object') {
        preContracts.push({
          playerName: pc.playerName || pc.name || pc.playerId || '-',
          fromTeam: pc.fromTeamName || (pc.fromTeamId ? (U.getStaticClub(clubsMeta, pc.fromTeamId).name || (compactTeams[pc.fromTeamId] && compactTeams[pc.fromTeamId].name) || pc.fromTeamId) : '-'),
          arriveDate: String(pc.arriveDate || pc.endDate || '').slice(0, 10),
          salary: U.safeNum(pc.salary, 0),
        });
      }
    }

    prog(58, 'Membedah jadwal 5 lawan terdekat (War Room H2H)...');
    const simOpponents = (typeof S.extractSimOpponents === 'function')
      ? S.extractSimOpponents(save, userId, clubsMeta, compactTeams, staticPlayers)
      : [];
    const upcomingMatches = S.extractUpcomingMatches(
      save, userId, clubsMeta, compactTeams, staticPlayers,
      bestXi, ticketSections, fanConf, userDiv, reputation, userRoster,
      activeFormation, xiForeignRule || foreignCap, userCountry, ticketMul, rawTmb, sdb,
      rawActiveFormation, ticketMembers
    );

    prog(75, 'Memindai Global Auto-Scout Moneyball (1.185+ klub AI)...');
    const { scoutPool, youthScoutTargets, rivalYouthTargets, loanMarket, aiUnhappyTotal, aiBosmanTotal, preContractStatus } = S.buildGlobalScoutPool(
      save, staticPlayers, clubsMeta, userId, userCountry, holePositions, avgTop11Force, avgTop11Rules
    );
    const quantInputs = buildQuantInputs(save, userId, leagueId, compactTeams, staticPlayers, clubsMeta, userCountry, xiForeignRule || foreignCap);

    prog(88, 'Menyusun mutasi keuangan, kontrak pinjaman & status timnas...');

    const fineSlumpPlayers = userRoster
      .filter(p => (p.fineSlump || 0) > 0)
      .map(p => ({ id: p.id, name: p.name, pos: p.pos, slumpPct: p.fineSlumpPct, days: p.fineSlumpDays }));

    // #21866: cashHistory memakai format { d: "YYYY-MM-DD", v: number }
    const cashHist = [];
    if (Array.isArray(uTeam.cashHistory)) {
      uTeam.cashHistory.slice(-24).forEach((pt, idx) => {
        if (pt && typeof pt === 'object') {
          cashHist.push({
            label: String(pt.date || pt.d || pt.m || `M${idx + 1}`).slice(0, 10),
            val: U.safeNum(('budget' in pt) ? pt.budget : pt.v, 0),
          });
        } else if (typeof pt === 'number') {
          cashHist.push({ label: `T${idx + 1}`, val: pt });
        }
      });
    }

    // #21866: statement memakai format tuple [isoDate, category, positiveAmount, ...meta]
    const stmt35 = [];
    if (Array.isArray(uTeam.statement)) {
      for (const row of uTeam.statement.slice(-35).reverse()) {
        const parsed = U.parseStatementRow(row);
        if (parsed) {
          stmt35.push({
            date: parsed.date,
            category: parsed.category,
            label: parsed.label,
            amount: parsed.amount,
            isExpense: parsed.isExpense,
          });
        }
      }
    }

    let spContracts = [];
    if (uTeam.sponsors && typeof uTeam.sponsors === 'object') {
      const rc = uTeam.sponsors.contracts;
      if (Array.isArray(rc)) spContracts = rc.filter(c => c && typeof c === 'object');
      else if (rc && typeof rc === 'object') spContracts = Object.values(rc).filter(c => c && typeof c === 'object');
    }

    const fixedSponsor = (uTeam.fixedSponsor && typeof uTeam.fixedSponsor === 'object')
      ? {
          ...uTeam.fixedSponsor,
          monthlyParcel: U.fixedSponsorParcel(uTeam.fixedSponsor),
        }
      : null;

    const idolsList = Array.isArray(uTeam.idols) ? uTeam.idols : [];
    const loanBuyWatch = userRoster
      .filter(p => p.loanedFrom || p.loanBuyFee > 0)
      .map(p => ({
        id: p.id,
        name: p.name,
        pos: p.pos,
        age: p.age,
        force: p.force,
        potCap: p.potCap,
        marketValue: p.marketValue,
        loanedFrom: p.loanedFrom,
        loanDays: p.loanDays,
        loanDaysLeft: p.loanDays,
        loanBuyFee: p.loanBuyFee,
        loanBuyPrice: p.loanBuyFee,
        loanBuyChance: p.loanBuyChance,
      }));

    const natId = save.userNationId || save.nationalTeamId || save.nationId || '';
    const natIso = natId ? String(natId).toUpperCase() : '';
    let nationInfo = null;
    if (natIso) {
      const rawLineup = Array.isArray(save.nationalTeamLineup) ? save.nationalTeamLineup : [];
      const clubNameById = {};
      const dynById = {};
      rawLineup.forEach(rp => {
        if (rp && rp.id) {
          dynById[rp.id] = rp;
          clubNameById[rp.id] = rp.clubName || '';
        }
      });
      const parsedLineup = rawLineup.length
        ? R.extractTeamRoster({ playerDynamic: dynById }, staticPlayers, false, natIso, natIso, natIso).roster
            .map(p => ({ ...p, clubName: clubNameById[p.id] || p.teamName || '-' }))
        : [];
      const natMatches = [];
      const wComps = (save.world && save.world.comps && typeof save.world.comps === 'object') ? save.world.comps : {};
      for (const [cid, comp] of Object.entries(wComps)) {
        if (!comp || typeof comp !== 'object' || comp.finished) continue;
        if (!String(cid).startsWith('nat:') && comp.kind !== 'nations') continue;
        const cname = U.translateCompName(comp.name || cid, cid);
        for (const st of (comp.stages || [])) {
          if (!st || st.done) continue;
          for (const rnd of (st.rounds || [])) {
            if (!rnd || typeof rnd !== 'object') continue;
            const day = U.safeInt((rnd.day !== undefined && rnd.day !== null) ? rnd.day : rnd.d, 0);
            const rName = U.translateRoundName(rnd.name || st.name || '');
            for (const fx of (rnd.matches || [])) {
              if (!fx || fx.played || (fx.homeGoals !== undefined && fx.homeGoals !== null)) continue;
              const h = String(fx.home || fx.homeId || fx.h || '').toUpperCase();
              const a = String(fx.away || fx.awayId || fx.a || '').toUpperCase();
              if (h === natIso || a === natIso) {
                natMatches.push({
                  compId: cid,
                  compName: cname,
                  roundName: rName,
                  day,
                  home: h,
                  away: a,
                  isHome: h === natIso,
                  oppIso: h === natIso ? a : h,
                  neutral: Boolean(fx.neutral),
                });
              }
            }
          }
        }
      }
      natMatches.sort((a, b) => a.day - b.day);

      // Mini War Room Timnas: 1-pass pool index dari userRoster + scoutPool (terisolasi penuh dari War Room Klub)
      const natMap = new Map();
      for (const p of parsedLineup) {
        if (p && p.id) natMap.set(p.id, p);
      }
      const needIsos = new Set([natIso, ...natMatches.slice(0, 3).map(m => m.oppIso)]);
      const byIsoMap = new Map();
      const pushIsoPlayer = (isoKey, pObj) => {
        if (!isoKey || !needIsos.has(isoKey)) return;
        let mIso = byIsoMap.get(isoKey);
        if (!mIso) { mIso = new Map(); byIsoMap.set(isoKey, mIso); }
        if (!mIso.has(pObj.id)) mIso.set(pObj.id, pObj);
      };
      for (const p of parsedLineup) pushIsoPlayer(natIso, p);
      for (const p of userRoster) {
        const pi = String(p.nationality || '').toUpperCase();
        if (needIsos.has(pi)) pushIsoPlayer(pi, p);
      }
      for (const r of scoutPool) {
        const pi = String(r[4] || '').toUpperCase();
        if (!needIsos.has(pi)) continue;
        const pos = r[1] || 'MC';
        pushIsoPlayer(pi, {
          id: r[19],
          name: r[0],
          pos,
          age: r[2] || 22,
          foot: r[3] || 'D',
          nationality: pi,
          force: r[5] || 20,
          effForce: r[5] || 20,
          s1: r[8] || '',
          s2: r[9] || '',
          stackPct: r[10] || 0,
          nonStack: Boolean(r[11]),
          energy: 100,
          injured: false,
        });
      }
      const natBestPool = Array.from((byIsoMap.get(natIso) || new Map()).values());
      const natForms = ['4-3-3', '4-2-3-1', '3-5-2', '4-4-2', '4-1-2-1-2']
        .filter(f => (f in C.FORMATIONS) && !(C.FORMATION_BUGS && (f in C.FORMATION_BUGS)));
      let uNatBestXi = null;
      if (natBestPool.length >= 11) {
        for (const fk of natForms) {
          const rXi = T.solveBestXi(natBestPool, fk, 99, '');
          if (!uNatBestXi || rXi.avgScore > uNatBestXi.avgScore) uNatBestXi = { ...rXi, formation: fk };
        }
      }
      const oppForms = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2'].filter(f => f in C.FORMATIONS);
      const matchPreviews = [];
      for (const m of natMatches.slice(0, 3)) {
        const oppPool = Array.from((byIsoMap.get(m.oppIso) || new Map()).values());
        if (!uNatBestXi || oppPool.length < 11) {
          matchPreviews.push(null);
          continue;
        }
        let oppXi = null;
        for (const fk of oppForms) {
          const rXi = T.solveBestXi(oppPool, fk, 99, '', null, false, 3, false);
          if (!oppXi || rXi.avgScore > oppXi.avgScore) oppXi = { ...rXi, formation: fk };
        }
        const Cond = LF.conditions || null;
        let natAutoCond = null;
        if (Cond && typeof Cond.matchConditions === 'function') {
          const wYear = save.world && save.world.year ? save.world.year : Number(currentDate.slice(0, 4));
          const mDate = Number.isFinite(Number(m.day)) ? (Cond.dayToIsoDate(wYear, Number(m.day)) || currentDate) : currentDate;
          const mComp = wComps[m.compId] || { kind: 'nations' };
          try {
            natAutoCond = Cond.matchConditions(
              m.home, m.away, m.home, m.away, mDate, Cond.varOfComp(mComp),
              { world: save.world, allTeams: compactTeams, neutral: Boolean(m.neutral), comp: mComp, staticDb: sdb, clubsMeta }
            );
          } catch (_) {
            natAutoCond = null;
          }
        }
        const natCondF = (typeof T.resolveMatchCondFactors === 'function')
          ? T.resolveMatchCondFactors(natAutoCond, m.isHome, Boolean(m.neutral))
          : { altHit: 0, missMul: 1.0, userEnergyMul: 1.0, oppEnergyMul: 1.0, userCardMul: 1.0, oppCardMul: 1.0 };
        const oPow = T.computeEngineSectorPower(oppXi, oppXi.formation, {
          isHome: !m.isHome, neutral: Boolean(m.neutral), style: 'Balanced',
          altHit: natCondF.altHit, energyMul: natCondF.oppEnergyMul, cardMul: natCondF.oppCardMul,
        });
        let bestCombo = null;
        for (const stTry of ['Balanced', 'Offensive', 'Counter', 'Defensive']) {
          const uPow = T.computeEngineSectorPower(uNatBestXi, uNatBestXi.formation, {
            isHome: m.isHome, neutral: Boolean(m.neutral), style: stTry,
            altHit: natCondF.altHit, energyMul: natCondF.userEnergyMul, cardMul: natCondF.userCardMul,
          });
          for (const fcTry of ['Center', 'Wings']) {
            const sim = T.simulateMatchExpectation(uPow, oPow, {
              isHome: m.isHome, neutral: Boolean(m.neutral), style: stTry, focus: fcTry,
              oppStyle: 'Balanced', oppFocus: 'Center', missMul: natCondF.missMul, goalMul: natCondF.goalMul,
            });
            if (!bestCombo || sim.xPts > bestCombo.sim.xPts) {
              bestCombo = { stTry, fcTry, uPow, sim };
            }
          }
        }
        const oppStars = oppPool.slice().sort((a, b) => (b.force || 0) - (a.force || 0)).slice(0, 3)
          .map(p => ({ name: p.name, pos: p.pos, force: p.force }));
        const oppPoolSlim = oppPool
          .slice()
          .sort((a, b) => (b.force || 0) - (a.force || 0))
          .slice(0, 18)
          .map(p => ({
            id: p.id, name: p.name, pos: p.pos, force: p.force || 20, effForce: p.effForce || p.force || 20,
            age: p.age || 24, foot: p.foot || 'D', s1: p.s1 || '', s2: p.s2 || '',
            stackPct: p.stackPct || 0, nonStack: Boolean(p.nonStack), energy: p.energy ?? 100,
          }));
        matchPreviews.push({
          ...m,
          autoCond: natAutoCond,
          uAvg: uNatBestXi.avgScore,
          oAvg: oppXi.avgScore,
          uForm: uNatBestXi.formation,
          oForm: oppXi.formation,
          uPow: bestCombo.uPow,
          oPow,
          winPct: bestCombo.sim.winPct,
          drawPct: bestCombo.sim.drawPct,
          lossPct: bestCombo.sim.lossPct,
          recStyle: bestCombo.stTry,
          recFocus: bestCombo.fcTry,
          oppStars,
          oppPoolSlim,
        });
      }

      const natOrdersRaw = (save.matchOrders && !Array.isArray(save.matchOrders) && Array.isArray(save.matchOrders[natIso]))
        ? save.matchOrders[natIso]
        : [];
      const natXiIds = new Set(uNatBestXi && Array.isArray(uNatBestXi.xi) ? uNatBestXi.xi.map(a => a.player.id) : []);
      const natOrdersAudit = auditMatchOrdersList(natOrdersRaw, natMap, natXiIds);

      // Call-Up Optimizer (#25 dipanggil vs seluruh pool paspor di userRoster + scoutPool)
      const calledIdsSet = new Set(parsedLineup.map(p => p.id));
      const rosterIdsSet = new Set(userRoster.map(p => p.id));
      const scoutById = new Map(scoutPool.map(r => [r[19], r]));
      const rosterMapById = new Map(userRoster.map(p => [p.id, p]));
      const natPoolFullMap = new Map();
      const clubMetaByNat = p => p.clubName || '-';

      for (const p of parsedLineup) {
        const rp = rosterMapById.get(p.id);
        const sr = scoutById.get(p.id);
        const src = rp ? 'roster' : (sr ? 'scout' : '');
        const resolved = rp || p;
        natPoolFullMap.set(p.id, {
          id: resolved.id,
          name: resolved.name,
          pos: resolved.pos,
          age: resolved.age,
          foot: resolved.foot,
          nationality: natIso,
          force: resolved.force,
          effForce: resolved.effForce || resolved.force,
          potCap: resolved.potCap || resolved.force,
          s1: resolved.s1 || '',
          s2: resolved.s2 || '',
          stackPct: resolved.stackPct || 0,
          nonStack: Boolean(resolved.nonStack),
          energy: resolved.energy ?? 100,
          injured: Boolean(resolved.injured),
          injuryDays: resolved.injuryDays || 0,
          suspended: Boolean(resolved.suspended),
          clubName: rp ? userName : clubMetaByNat(p),
          called: true,
          src,
        });
      }
      for (const p of userRoster) {
        if (String(p.nationality || '').toUpperCase() !== natIso || natPoolFullMap.has(p.id)) continue;
        natPoolFullMap.set(p.id, {
          id: p.id, name: p.name, pos: p.pos, age: p.age, foot: p.foot, nationality: natIso,
          force: p.force, effForce: p.effForce, potCap: p.potCap,
          s1: p.s1 || '', s2: p.s2 || '', stackPct: p.stackPct || 0, nonStack: Boolean(p.nonStack),
          energy: p.energy ?? 100, injured: Boolean(p.injured), injuryDays: p.injuryDays || 0,
          suspended: Boolean(p.suspended), clubName: userName, called: false, src: 'roster',
        });
      }
      for (const r of scoutPool) {
        if (String(r[4] || '').toUpperCase() !== natIso || natPoolFullMap.has(r[19])) continue;
        natPoolFullMap.set(r[19], {
          id: r[19], name: r[0], pos: r[1] || 'MC', age: r[2] || 22, foot: r[3] || 'D', nationality: natIso,
          force: r[5] || 20, effForce: r[5] || 20, potCap: r[7] || r[5] || 20,
          s1: r[8] || '', s2: r[9] || '', stackPct: r[10] || 0, nonStack: Boolean(r[11]),
          energy: 100, injured: false, injuryDays: 0, suspended: false,
          clubName: r[16] || '-', called: false, src: 'scout',
        });
      }
      const allNatVals = Array.from(natPoolFullMap.values());
      const calledNatVals = allNatVals.filter(p => p.called);
      const uncalledNatVals = allNatVals.filter(p => !p.called)
        .sort((a, b) => (b.force - a.force) || (b.effForce - a.effForce))
        .slice(0, 25);
      const natPoolSorted = calledNatVals.concat(uncalledNatVals)
        .sort((a, b) => (b.force - a.force) || (b.effForce - a.effForce));

      const roleFamilyOfNat = pos => {
        if (pos === 'G') return 'GK';
        if (['ZD', 'ZE', 'Z', 'ZAG'].includes(pos)) return 'CB';
        if (['LD', 'LE', 'LAT'].includes(pos)) return 'FB';
        if (['VOL', 'V'].includes(pos)) return 'DM';
        if (['PD', 'PE'].includes(pos)) return 'WING';
        if (['SA', 'ATA', 'A'].includes(pos)) return 'ST';
        return 'MID';
      };
      const validNatForms = ['4-3-3', '4-2-3-1', '3-5-2', '4-4-2', '4-1-2-1-2', '3-4-2-1']
        .filter(f => (f in C.FORMATIONS) && !(C.FORMATION_BUGS && (f in C.FORMATION_BUGS)));
      const solveNatBest = pool => {
        let bestN = null;
        if (pool.length < 11) return null;
        for (const fk of validNatForms) {
          const rXi = T.solveBestXi(pool, fk, 99, '');
          if (!bestN || rXi.avgScore > bestN.avgScore) bestN = { ...rXi, formation: fk };
        }
        return bestN;
      };

      const calledList = Array.from(natPoolFullMap.values()).filter(p => p.called);
      const healthyCalled = calledList.filter(p => !p.injured && !p.suspended);
      const curBestNat = solveNatBest(healthyCalled.length >= 11 ? healthyCalled : calledList);
      const curBestIds = new Set(curBestNat && Array.isArray(curBestNat.xi) ? curBestNat.xi.map(a => a.player.id) : []);
      const uncalledAvail = Array.from(natPoolFullMap.values())
        .filter(p => !p.called && !p.injured && !p.suspended)
        .sort((a, b) => (b.force - a.force) || (b.effForce - a.effForce));

      const usedInIds = new Set();
      const usedOutIds = new Set();
      const swaps = [];

      // 1) Prioritaskan mengganti pemain dipanggil yang cedera atau skorsing
      for (const cp of calledList.filter(x => x.injured || x.suspended)) {
        const fam = roleFamilyOfNat(cp.pos);
        const rep = uncalledAvail.find(u => !usedInIds.has(u.id) && roleFamilyOfNat(u.pos) === fam)
          || uncalledAvail.find(u => !usedInIds.has(u.id) && u.pos !== 'G');
        if (rep) {
          usedInIds.add(rep.id);
          usedOutIds.add(cp.id);
          swaps.push({
            out: cp,
            in: rep,
            sector: fam,
            forceGain: rep.force - cp.force,
            reason: cp.injured ? `Cedera ${cp.injuryDays}d` : 'Skorsing',
          });
        }
      }

      // 2) Kumpulkan pasangan upgrade per famili posisi (hindari menggusur starter Best XI dengan posisi berbeda!)
      const swapCandidates = [];
      for (const up of uncalledAvail) {
        if (usedInIds.has(up.id)) continue;
        const uFam = roleFamilyOfNat(up.pos);
        const outPool = calledList.filter(cp =>
          !usedOutIds.has(cp.id)
          && roleFamilyOfNat(cp.pos) === uFam
          && up.force >= cp.force + 2
        ).sort((a, b) => ((curBestIds.has(a.id) ? 1 : 0) - (curBestIds.has(b.id) ? 1 : 0)) || (a.force - b.force));
        for (const cp of outPool.slice(0, 2)) {
          swapCandidates.push({
            out: cp,
            in: up,
            sector: uFam,
            forceGain: up.force - cp.force,
            reason: `+${up.force - cp.force} Force (${uFam})`,
            priorityScore: (up.force - cp.force) + (cp.pos === up.pos ? 1.5 : 0) + (curBestIds.has(cp.id) ? -1.5 : 3.0),
          });
        }
      }
      swapCandidates.sort((a, b) => b.priorityScore - a.priorityScore || b.forceGain - a.forceGain);

      let workingPool = [...(healthyCalled.length >= 11 ? healthyCalled : calledList)];
      let workingAvg = curBestNat ? curBestNat.avgScore : 0;
      for (const cand of swapCandidates) {
        if (swaps.length >= 8) break;
        if (usedInIds.has(cand.in.id) || usedOutIds.has(cand.out.id)) continue;
        // Uji agar swap tidak menurunkan kekuatan Best XI Timnas
        const trialPool = workingPool.filter(p => p.id !== cand.out.id).concat([cand.in]);
        const trialBest = solveNatBest(trialPool);
        const trialAvg = trialBest ? trialBest.avgScore : workingAvg;
        if (trialAvg + 0.01 < workingAvg) continue;
        usedInIds.add(cand.in.id);
        usedOutIds.add(cand.out.id);
        workingPool = trialPool;
        workingAvg = trialAvg;
        swaps.push({
          out: cand.out,
          in: cand.in,
          sector: cand.sector,
          forceGain: cand.forceGain,
          reason: cand.reason,
        });
      }

      const optBestNat = solveNatBest(workingPool);
      const curFormRaw = String((save.nationalTeamTactics && save.nationalTeamTactics.formation) || '');
      const hasBug343 = curFormRaw.split('~')[0].trim() === '3-4-3';

      const callupAudit = {
        currentXiAvg: curBestNat ? curBestNat.avgScore : 0,
        optimalXiAvg: optBestNat ? optBestNat.avgScore : (curBestNat ? curBestNat.avgScore : 0),
        xiAvgGain: (curBestNat && optBestNat) ? U.roundTo(Math.max(0, optBestNat.avgScore - curBestNat.avgScore), 2) : 0,
        curForm: curBestNat ? curBestNat.formation : '-',
        optForm: optBestNat ? optBestNat.formation : (curBestNat ? curBestNat.formation : '-'),
        swaps,
        injuredCalled: calledList.filter(p => p.injured || p.suspended).length,
        hasBug343,
        curFormRaw,
        poolCount: natPoolFullMap.size,
      };

      nationInfo = {
        iso: natIso,
        squadCount: rawLineup.length,
        tactics: save.nationalTeamTactics || {},
        lineup: parsedLineup,
        natPool: natPoolSorted,
        callupAudit,
        upcomingMatches: natMatches.slice(0, 6),
        matchPreviews: matchPreviews.filter(Boolean),
        matchOrdersAudit: natOrdersAudit,
      };
    }

    // Audit Match Orders (OTA 01a20a9f)
    const rawOrders = Array.isArray(save.matchOrders)
      ? save.matchOrders
      : (save.matchOrders && Array.isArray(save.matchOrders[userId])
          ? save.matchOrders[userId]
          : (Array.isArray(uTeam.matchOrders) ? uTeam.matchOrders : []));
    const rosterById = new Map(userRoster.map(p => [p.id, p]));
    const bestXiIds = new Set((bestXi.xi || []).map(a => a.player.id));
    const matchOrdersAudit = auditMatchOrdersList(rawOrders, rosterById, bestXiIds);

    // Info & Routing Tim B (eqb / checkCreateB #24615 + save.userBTeams)
    const userBList = Array.isArray(save.userBTeams) ? save.userBTeams : [];
    const bTeamEntry = userBList.find(b => b && typeof b === 'object' && (b.main === userId || b.id === `userb-${userId}`)) || null;
    const bTeamId = (bTeamEntry && bTeamEntry.id)
      || uTeam.bTeamId
      || save.bTeamId
      || (compactTeams && compactTeams[`userb-${userId}`] ? `userb-${userId}` : null)
      || (compactTeams && compactTeams[`${userId}_b`] ? `${userId}_b` : null);
    const bTeamObj = (bTeamId && compactTeams && compactTeams[bTeamId]) ? compactTeams[bTeamId] : null;
    const hasBTeam = Boolean(bTeamEntry || bTeamObj || bTeamId);
    const bTeamName = (bTeamEntry && bTeamEntry.name) || (bTeamObj && bTeamObj.name) || (hasBTeam ? `${userName} B` : null);
    const bTeamLeague = (bTeamEntry && bTeamEntry.leagueId) || (bTeamObj && bTeamObj.league) || null;
    const bTeamSquadCount = bTeamObj
      ? (Array.isArray(bTeamObj.playerIds) && bTeamObj.playerIds.length
        ? bTeamObj.playerIds.length
        : (Array.isArray(bTeamObj.extraRows) ? bTeamObj.extraRows.length : 0))
      : 0;
    // Bytecode #22346 bCreationCost: round((2_000_000 + 600_000 * max(1, teamLevel)) / 100_000) * 100_000
    const bTeamCost = Math.round((2000000 + 600000 * Math.max(1, U.safeNum(userTeamLevel, 3))) / 100000) * 100000;
    const excessForeign = Math.max(0, foreignCountSquad - foreignCap);
    const bTeamCandidates = userRoster
      .filter(p => !p.loanedFrom && !p.injured && p.age <= 22 && (p.potCap - p.force) >= 10 && (!bestXiIds.has(p.id) || p.force <= (bestXi.avgScore - 8)))
      .map(p => {
        const isF = Boolean(userCountry && p.nationality && p.nationality !== userCountry);
        return {
          id: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          nationality: p.nationality,
          isForeign: isF,
          force: p.force,
          potCap: p.potCap,
          gap: p.potCap - p.force,
          star: Boolean(p.star),
        };
      })
      .sort((a, b) => (excessForeign > 0 ? ((b.isForeign ? 1 : 0) - (a.isForeign ? 1 : 0)) : 0) || (b.gap - a.gap) || (a.force - b.force))
      .slice(0, 6);
    let bRosterExport = [];
    let bTeamBudget = 0;
    let bTeamRep = 0;
    let bTeamPayroll = 0;
    let bTeamAvgForce = 0;
    let bTeamAvgAge = 0;
    let bTeamForeignCount = 0;
    let bTeamReadyPromote = 0;
    let bTeamZeroMinLeak = 0;
    let bTeamZeroMinPayrollLeak = 0;
    let bTeamContractAlerts = 0;
    let bTeamSeasonStarted = false;
    const bTeamSuperGems = [];
    const rawBSetup = (save.bSetup && typeof save.bSetup === 'object') ? save.bSetup : null;
    const bSetupXiSet = new Set(rawBSetup && Array.isArray(rawBSetup.xi) ? rawBSetup.xi.map(String) : []);
    const bSetupBenchSet = new Set(rawBSetup && Array.isArray(rawBSetup.bench) ? rawBSetup.bench.map(String) : []);
    if (hasBTeam && bTeamObj) {
      const bDiv = U.estimateDivisionFromLeague(bTeamLeague || '', worldComps);
      const bCountry = String((bTeamObj && bTeamObj.country) || userCountry || '').toUpperCase();
      const bExt = R.extractTeamRoster(bTeamObj, staticPlayers, true, bTeamId, bTeamName || `${userName} B`, bCountry, bDiv);
      const rawBRoster = (bExt && Array.isArray(bExt.roster)) ? bExt.roster : [];
      bTeamSeasonStarted = rawBRoster.some(p => (p.gamesPlayed || 0) > 0 || (p.seasonMinutes || 0) > 0) || teamGames >= 5;
      const minForcePromotion = Math.max(25, Math.round(avgTop11Force - 6));
      bTeamBudget = Math.round(U.safeNum(bTeamObj.budget, 0));
      bTeamRep = Math.round(U.safeNum(bTeamObj.reputation, 0));
      bTeamPayroll = Math.round(rawBRoster.reduce((s, p) => s + (p.salary || 0), 0));
      bTeamAvgForce = rawBRoster.length
        ? U.roundTo(rawBRoster.reduce((s, p) => s + (p.force || 0), 0) / rawBRoster.length, 1)
        : 0;
      bTeamAvgAge = rawBRoster.length
        ? U.roundTo(rawBRoster.reduce((s, p) => s + (p.age || 0), 0) / rawBRoster.length, 1)
        : 0;
      bRosterExport = rawBRoster.map(p => {
        const isF = isForeignByRule(p);
        if (isF) bTeamForeignCount++;
        const gap = Math.max(0, (p.potCap || p.force) - (p.force || 0));
        const fillsHole = holePosSet.has(p.pos);
        const zeroMin = bTeamSeasonStarted && (p.gamesPlayed || 0) === 0 && !p.injured;
        const bLineupRole = bSetupXiSet.has(String(p.id)) ? 'XI' : (bSetupBenchSet.has(String(p.id)) ? 'BENCH' : '');
        const inGolden = p.contractDays >= C.RENEW_GOLDEN_MIN && p.contractDays <= C.RENEW_GOLDEN_MAX && !p.loanedFrom;
        const critContract = p.contractDays <= 30 && !p.loanedFrom;
        if (critContract || inGolden) bTeamContractAlerts++;
        if (p.isSuperGem && !p.isTrap) {
          bTeamSuperGems.push({ id: p.id, name: p.name, pos: p.pos, age: p.age, force: p.force, potCap: p.potCap, stackGrade: p.stackGrade });
        }
        if (zeroMin) {
          bTeamZeroMinLeak++;
          bTeamZeroMinPayrollLeak += (p.salary || 0);
        }
        let bAction = 'TAHAN & LATIH';
        let bCls = 'b-info';
        if (p.force >= minForcePromotion || (fillsHole && p.force >= minForcePromotion - 2 && (!isF || excessForeign <= 0))) {
          bAction = 'SIAP PROMOSI';
          bCls = 'b-good';
          bTeamReadyPromote++;
        } else if (zeroMin && (p.age >= 21 || gap <= 5 || p.salary >= 40000)) {
          bAction = '0 MENIT · GAJI BOCOR';
          bCls = 'b-crit';
        } else if (critContract) {
          bAction = 'KONTRAK KRITIS';
          bCls = 'b-warn';
        } else if (inGolden) {
          bAction = 'GOLDEN WINDOW';
          bCls = 'b-good';
        } else if (gap <= 1 && p.age >= 21) {
          const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? p.seasonPotCap.projected : null;
          bAction = (spProj !== null && spProj > p.potCap) ? `MENTOK KINI (PROYEKSI → ${spProj})` : 'MENTOK POTCAP';
          bCls = (spProj !== null && spProj > p.potCap) ? 'b-info' : 'b-amber';
        }
        return {
          ...p,
          isForeign: isF,
          gap,
          fillsHole,
          zeroMin,
          bLineupRole,
          bAction,
          bCls,
        };
      }).sort((a, b) => (b.force - a.force) || (b.gap - a.gap));
      bTeamZeroMinPayrollLeak = Math.round(bTeamZeroMinPayrollLeak);
    }

    const bTeamInfo = {
      hasBTeam,
      bTeamId: bTeamId || null,
      bTeamName,
      bTeamLeague,
      bTeamSquadCount,
      creationCost: bTeamCost,
      curForeign: foreignCountSquad,
      foreignCap,
      excessForeign,
      candidates: bTeamCandidates,
      budget: bTeamBudget,
      reputation: bTeamRep,
      totalPayroll: bTeamPayroll,
      avgForce: bTeamAvgForce,
      avgAge: bTeamAvgAge,
      foreignCount: bTeamForeignCount,
      readyPromoteCount: bTeamReadyPromote,
      seasonStarted: bTeamSeasonStarted,
      bSetup: rawBSetup ? {
        formation: String(rawBSetup.formation || ''),
        playStyle: String(rawBSetup.playStyle || ''),
        marking: String(rawBSetup.marking || ''),
        attackFocus: String(rawBSetup.attackFocus || ''),
        xiCount: bSetupXiSet.size,
        benchCount: bSetupBenchSet.size,
      } : null,
      zeroMinLeakCount: bTeamZeroMinLeak,
      zeroMinPayrollLeak: bTeamZeroMinPayrollLeak,
      contractAlertCount: bTeamContractAlerts,
      superGemCount: bTeamSuperGems.length,
      superGems: bTeamSuperGems.sort((a, b) => (b.potCap - a.potCap) || (b.force - a.force)).slice(0, 6),
      roster: bRosterExport,
    };

    const rawVarSponsorMonthly = (spContracts || []).reduce((s, c) => (
      (c && typeof c === 'object' && !c.upfront)
        ? s + U.safeNum(c.monthly ?? c.value ?? c.amount, 0) + U.safeNum(c.bonus, 0) * 0.5
        : s
    ), 0);
    const curYear = parseInt(String(currentDate || '').slice(0, 4), 10) || U.safeInt(save.world && save.world.year, 2026);
    const staffAudit = (typeof E.computeStaffAudit === 'function')
      ? E.computeStaffAudit(save, uTeam, payrollRef, rawVarSponsorMonthly, userRoster, curYear)
      : { hasSaveStaff: false, totalMonthly: 0, totalFireCost: 0, vacantRoles: [], retiringRoles: [], effects: { injuryMul: 1, energyMul: 1, gkGrowth: 0, scoutSampleMul: 1, sponsorMul: 1 }, marketingRoi: { varSponsorBase: 0, curBonus: 0, bonus5Star: 0, salary5Star: 0, net5Star: 0 }, youngGkCount: 0, roles: [] };
    trainAudit.gkStaffBoost = staffAudit.hasSaveStaff ? (staffAudit.effects ? staffAudit.effects.gkGrowth : 0) : 0;

    const cashflowPayload = E.buildCashflowPayload(
      cashflowMeta, uTeam, curSim, spContracts, shopAudit, memberAudit,
      seniorPayroll, stadiumOps, userDiv,
      { country: userCountry, repLvl: repLevel, youthPayroll, seniorPayroll, seniorRawSalaries: seniorRawPayroll, loanOutPay, staffAudit }
    );
    const rawPresets = Array.isArray(save.ticketPresets) ? save.ticketPresets : [];
    const activePresetId = uTeam.ticketPresetId || save.ticketPresetId || null;
    const firstHomeFx = upcomingMatches.find(u => u.isHome) || null;
    const presetAudit = (typeof E.auditTicketPresets === 'function')
      ? E.auditTicketPresets(
          rawPresets, activePresetId, ticketSections, fanConf, userDiv, repLevel, userCountry,
          optLiga, optBig, ticketMul, rawTmb, firstHomeFx, ticketMembers
        )
      : null;
    const cashflowCalendar = (typeof E.buildCashflowCalendar12m === 'function')
      ? E.buildCashflowCalendar12m(
          currentDate, budget, cashflowPayload, spContracts, uTeam.naming, uTeam,
          userRoster, bRosterExport
        )
      : null;
    const matchTelemetry = buildMatchTelemetry(save, userId, userRoster, U.safeInt(save.season, 1));
    const ratingFbMap = new Map();
    const curTel = matchTelemetry && (matchTelemetry.season && matchTelemetry.season.games > 0 ? matchTelemetry.season : matchTelemetry.all);
    const telPlayers = curTel && curTel.playerTelemetry && Array.isArray(curTel.playerTelemetry.allPlayers)
      ? curTel.playerTelemetry.allPlayers
      : [];
    for (const tp of telPlayers) {
      if (!tp || !tp.avgRating) continue;
      if (tp.id) ratingFbMap.set(String(tp.id), tp.avgRating);
      if (tp.name) ratingFbMap.set(String(tp.name).toLowerCase(), tp.avgRating);
    }
    const moraleInfo = {
      ...T.computeTeamMoraleV9(bestXi.xi, uTeam.bonusGlow || null, ratingFbMap),
      ...E.computeMatchBonusOptions(totalPayroll),
      promisedCount: (save.matchBonus && typeof save.matchBonus === 'object') ? Object.keys(save.matchBonus).length : 0,
      promisedMap: (save.matchBonus && typeof save.matchBonus === 'object') ? save.matchBonus : {},
    };

    const raiseAsksAudit = buildRaiseAsksAudit(save, userRoster);
    const safAudit = buildSafDealAudit(save, userId, userCountry, userDiv);
    if (typeof R.attachSquadDecisions === 'function') {
      R.attachSquadDecisions(userRoster, {
        bestXi,
        bTeamRoster: bRosterExport,
        youth: youthRanked,
        budget,
        monthlyNet: cashflowPayload.estCurrentNet ?? cashflowPayload.monthlyNet ?? 0,
        moodsMap,
      });
    }

    const alerts = buildPriorityAlerts(
      userRoster, youthRanked, moodsMap, unhappyCnt, lockerHit,
      uTeam.naming, uTeam.sponsors, ticketMul, shopAudit, memberAudit,
      holes, upcomingMatches, trainAudit, preContracts, userDiv,
      autoGuard, bestXi, optLiga.prices, activeFormation, bTeamInfo, presetAudit, raiseAsksAudit, staffAudit, safAudit
    );

    const rawLastLineup = (save.lastLineup && typeof save.lastLineup === 'object') ? save.lastLineup : null;
    const lastStarterIds = (rawLastLineup && Array.isArray(rawLastLineup.playerIds))
      ? rawLastLineup.playerIds.slice(0, 11).filter(Boolean)
      : [];
    const resolvePlayerName = (pid) => {
      if (!pid) return null;
      const rp = rosterById.get(pid);
      return rp ? rp.name : String(pid);
    };
    const lastLineup = rawLastLineup ? {
      formationRaw: String(rawLastLineup.formation || rawActiveFormation || activeFormation),
      playStyle: String(rawLastLineup.playStyle || ''),
      marking: String(rawLastLineup.marking || ''),
      attackFocus: String(rawLastLineup.attackFocus || ''),
      defenseLine: String(rawLastLineup.defenseLine || ''),
      passStyle: String(rawLastLineup.passStyle || ''),
      falseNine: Boolean(rawLastLineup.falseNine || rawLastLineup.falseNineId),
      falseNineId: rawLastLineup.falseNineId || null,
      captainId: rawLastLineup.captain || null,
      captainName: resolvePlayerName(rawLastLineup.captain),
      penaltyId: rawLastLineup.penaltyTaker || null,
      penaltyName: resolvePlayerName(rawLastLineup.penaltyTaker),
      cornerId: rawLastLineup.cornerTaker || null,
      cornerName: resolvePlayerName(rawLastLineup.cornerTaker),
      freeKickId: rawLastLineup.freeKickTaker || null,
      freeKickName: resolvePlayerName(rawLastLineup.freeKickTaker),
      starterIds: lastStarterIds,
      starters: lastStarterIds.map(pid => {
        const rp = rosterById.get(pid);
        return rp ? {
          id: rp.id, name: rp.name, pos: rp.pos, force: rp.force,
          injured: Boolean(rp.injured), suspended: Boolean(rp.suspended), energy: rp.energy,
        } : { id: pid, name: pid, pos: '?', force: 0, injured: false, suspended: false, energy: 100 };
      }),
    } : null;

    const standingsRows = [];
    const rawStandings = Array.isArray(save.standings) ? save.standings.slice(0, 24) : [];
    rawStandings.forEach((row, idx) => {
      if (!row || typeof row !== 'object') return;
      const tid = row.teamId || row.id || '';
      const cm = U.getStaticClub(clubsMeta, tid);
      const tname = cm.name || row.name || tid;
      let gdVal = leagueGdCalc[tid] || 0;
      if ('gd' in row) gdVal = U.safeInt(row.gd, 0);
      else if ('goalDiff' in row) gdVal = U.safeInt(row.goalDiff, 0);
      else if ('goalDifference' in row) gdVal = U.safeInt(row.goalDifference, 0);
      else if ('sg' in row) gdVal = U.safeInt(row.sg, 0);
      else if ('saldo' in row) gdVal = U.safeInt(row.saldo, 0);
      else if ('goalsFor' in row && 'goalsAgainst' in row) gdVal = U.safeInt(row.goalsFor, 0) - U.safeInt(row.goalsAgainst, 0);
      else if ('golsPro' in row && 'golsContra' in row) gdVal = U.safeInt(row.golsPro, 0) - U.safeInt(row.golsContra, 0);
      else if ('gf' in row && 'ga' in row) gdVal = U.safeInt(row.gf, 0) - U.safeInt(row.ga, 0);
      else if ('gp' in row && 'gc' in row) gdVal = U.safeInt(row.gp, 0) - U.safeInt(row.gc, 0);
      else if ('for' in row && 'against' in row) gdVal = U.safeInt(row.for, 0) - U.safeInt(row.against, 0);

      standingsRows.push({
        pos: idx + 1,
        teamId: tid,
        name: tname,
        p: U.safeInt(row.played ?? row.games ?? row.j, 0),
        w: U.safeInt(row.wins ?? row.v, 0),
        d: U.safeInt(row.draws ?? row.e, 0),
        l: U.safeInt(row.losses ?? row.d, 0),
        gd: gdVal,
        pts: U.safeInt(row.points ?? row.pts, 0),
        isUser: tid === userId,
      });
    });

    prog(94, 'Menyusun Delta Tracker, Progresi Wonderkid & Snapshot...');
    const userStandRow = standingsRows.find(r => r.isUser) || null;
    const trainCurIdSet = new Set(trainAudit.currentIds || []);
    const snapPlayers = {};
    for (const p of userRoster) {
      snapPlayers[p.id] = {
        name: p.name,
        pos: p.pos,
        age: p.age,
        force: p.force,
        potCap: p.potCap,
        mv: p.marketValue,
        gf: p.growthFrac,
        inTrain: trainCurIdSet.has(p.id),
        mins: p.seasonMinutes || 0,
        mood: p.mood || 'ok',
      };
    }
    const snapBTeam = {};
    for (const bp of bRosterExport) {
      snapBTeam[bp.id] = {
        name: bp.name,
        pos: bp.pos,
        age: bp.age,
        force: bp.force,
        potCap: bp.potCap || bp.force,
        mv: bp.marketValue,
        gf: bp.growthFrac,
      };
    }
    const snapYouth = {};
    for (const yp of youthRanked) {
      snapYouth[yp.id] = {
        name: yp.name,
        pos: yp.pos,
        age: yp.age,
        force: yp.force,
        dev: yp.development,
        hash: yp.hash,
        estPotCap: yp.estPotCap || yp.potCap || yp.force,
      };
    }
    const snapNow = {
      budget: Math.round(budget),
      payroll: Math.round(totalPayroll),
      members: memberAudit.n,
      shopLastRev: Math.round(shopAudit.last_rev),
      seats: totalSeats,
      season: U.safeInt(save.season, 1),
      week: U.safeInt(save.week, 1),
      bestXiAvg: bestXi.avgScore,
      squadAvg: U.roundTo(avgTop11Force, 2),
      leaguePos: userStandRow ? userStandRow.pos : null,
      leaguePts: userStandRow ? userStandRow.pts : null,
      reputation: Math.round(reputation),
      ctLevel,
      unhappyCount: unhappyCnt,
      squadCount: userRoster.length,
      players: snapPlayers,
      bTeam: snapBTeam,
      youth: snapYouth,
    };
    const { deltas, updatedHistory, clubHistory } = computeDeltasAndHistory(historyStore, currentDate, userId, snapNow);
    const progression = buildProgressionPayload(clubHistory, currentDate, {
      userRoster,
      bRosterExport,
      youthRanked,
      trainAudit,
      clubLevel: userTeamLevel,
      userCountry,
      ctLevel,
    });

    const currentSeasonNum = U.safeInt(save.season, 1);
    const combinedSeniorB = [
      ...userRoster.map(p => ({ p, teamTag: 'Senior' })),
      ...bRosterExport.map(p => ({ p, teamTag: 'Tim B' })),
    ];
    const combinedById = {};
    for (const item of combinedSeniorB) {
      if (item.p && item.p.id) combinedById[String(item.p.id)] = item;
    }

    const adaptSlotsTotal = (typeof T.adaptSlots === 'function') ? T.adaptSlots(ctLevel) : (ctLevel >= 5 ? 2 : 1);
    const adaptQueueMax = C.ADAPT_QUEUE_MAX || 10;
    const adaptActive = combinedSeniorB
      .filter(({ p }) => p.ap && p.apv < (C.ADAPT_DONE || 100))
      .map(({ p, teamTag }) => {
        const wg = (typeof T.adaptWeeklyGain === 'function') ? T.adaptWeeklyGain(p, p.ap, ctLevel) : 0;
        const wl = (typeof T.adaptWeeksLeft === 'function') ? T.adaptWeeksLeft(p, p.ap, ctLevel) : 0;
        return {
          id: p.id,
          name: p.name,
          pos: p.pos,
          targetPos: p.ap,
          teamTag,
          pct: U.roundTo(p.apv, 1),
          stage: p.adaptStage,
          partialReady: p.adaptStage === 'mid',
          pausedByInjury: Boolean(p.injured),
          injuryDays: p.injuryDays || 0,
          swapMain: Boolean(p.apm),
          ap0: p.ap0 || null,
          weeklyGain: wg,
          weeksLeft: wl,
        };
      });
    const adaptCompleted = combinedSeniorB
      .filter(({ p }) => p.ap && p.apv >= (C.ADAPT_DONE || 100))
      .map(({ p, teamTag }) => ({
        id: p.id,
        name: p.name,
        pos: p.pos,
        adaptedPos: p.ap,
        teamTag,
        force: p.force,
        age: p.age,
        foot: p.foot,
      }));
    const rawAdaptQueue = Array.isArray(save.adaptQueue) ? save.adaptQueue.slice(0, adaptQueueMax) : [];
    const adaptQueue = [];
    for (const qItem of rawAdaptQueue) {
      if (!qItem || !qItem.id || !qItem.to) continue;
      const found = combinedById[String(qItem.id)];
      if (!found) continue;
      const p = found.p;
      const toPos = String(qItem.to).trim().toUpperCase();
      const chk = (typeof T.canAdaptReason === 'function')
        ? T.canAdaptReason(p, toPos, ctLevel, 0)
        : { ok: true, code: null, reason: '' };
      adaptQueue.push({
        id: p.id,
        name: p.name,
        pos: p.pos,
        targetPos: toPos,
        teamTag: found.teamTag,
        swapMain: Boolean(qItem.swap),
        weeklyGain: (typeof T.adaptWeeklyGain === 'function') ? T.adaptWeeklyGain(p, toPos, ctLevel) : 0,
        weeksLeft: (typeof T.adaptWeeksLeft === 'function') ? T.adaptWeeksLeft(p, toPos, ctLevel) : 0,
        pausedByInjury: Boolean(p.injured),
        ineligibleCode: chk.ok ? null : chk.code,
        ineligibleReason: chk.ok ? '' : chk.reason,
      });
    }
    const adaptRecommendations = (typeof T.recommendPositionAdaptations === 'function')
      ? T.recommendPositionAdaptations(userRoster, activeFormation, ctLevel, holePositions)
      : [];
    const adaptAudit = {
      ctLevel,
      slots: adaptSlotsTotal,
      usedSlots: adaptActive.length,
      queueMax: adaptQueueMax,
      queue: adaptQueue,
      active: adaptActive,
      completed: adaptCompleted,
      recommendations: adaptRecommendations,
    };

    const skillSlotsTotal = (typeof T.skillSlots === 'function') ? T.skillSlots(ctLevel) : (ctLevel >= 5 ? 2 : 1);
    const skillActive = combinedSeniorB
      .filter(({ p }) => p.sk)
      .map(({ p, teamTag }) => ({
        id: p.id,
        name: p.name,
        pos: p.pos,
        teamTag,
        age: p.age,
        targetSkill: p.sk,
        slot: p.sks || 1,
        pct: U.roundTo(p.skv, 1),
        stage: p.skillStage || 'start',
        pausedByInjury: Boolean(p.injured),
        injuryDays: p.injuryDays || 0,
        weeklyGain: (typeof T.skillWeeklyGain === 'function') ? T.skillWeeklyGain(p, ctLevel) : 0,
        weeksLeft: (typeof T.skillWeeksLeft === 'function') ? T.skillWeeksLeft(p, ctLevel) : 0,
      }));
    const skillIneligible = userRoster
      .filter(p => !p.sk && (p.age > (C.SKILL_TRAIN_MAX_AGE || 33) || (p.skn !== null && Number(p.skn) === currentSeasonNum)))
      .slice(0, 8)
      .map(p => ({
        id: p.id,
        name: p.name,
        pos: p.pos,
        age: p.age,
        code: (p.age > (C.SKILL_TRAIN_MAX_AGE || 33)) ? 'age' : 'season',
        reason: (p.age > (C.SKILL_TRAIN_MAX_AGE || 33))
          ? `Usia ${p.age} thn > batas ${C.SKILL_TRAIN_MAX_AGE || 33} thn`
          : `Sudah ganti 1 skill musim M${currentSeasonNum}`,
      }));
    const skillAudit = {
      ctLevel,
      season: currentSeasonNum,
      slots: skillSlotsTotal,
      usedSlots: skillActive.filter(x => x.teamTag === 'Senior').length,
      totalActive: skillActive.length,
      hasQueue: false, // #2027: game tidak memiliki antrean skill (skillQueue tidak ada)
      active: skillActive,
      ineligible: skillIneligible,
    };

    function slimXi(xiObj) {
      return {
        ...xiObj,
        xi: xiObj.xi.map(a => ({
          slot: a.slot,
          ruleId: a.ruleId,
          sectorCode: a.sectorCode,
          wildcard: a.wildcard,
          droppedByBug: a.droppedByBug,
          score: U.roundTo(a.score, 1),
          wrongFoot: a.wrongFoot,
          compat: a.compat !== undefined ? a.compat : 1.0,
          id: a.player.id,
          name: a.player.name,
          pos: a.player.pos,
          ap: a.player.ap || null,
          apv: a.player.apv || 0,
          adaptedPos: a.player.adaptedPos || null,
          adaptingPos: a.player.adaptingPos || null,
          adaptStage: a.player.adaptStage || null,
          force: a.player.force,
          effForce: a.player.effForce,
          age: a.player.age,
          foot: a.player.foot,
          nat: a.player.nationality,
          s1: a.player.s1,
          s2: a.player.s2,
          stackPct: a.player.stackPct,
          energy: a.player.energy,
          star: a.player.star,
          starAwarded: a.player.starAwarded,
          top: a.player.top,
          integration: a.player.integration,
          rhythm: a.player.rhythm,
          minsDeficit: a.player.minsDeficit || 0,
        })),
        bench: xiObj.bench.slice(0, 12).map(p => ({
          id: p.id,
          name: p.name,
          pos: p.pos,
          foot: p.foot,
          ap: p.ap || null,
          apv: p.apv || 0,
          adaptedPos: p.adaptedPos || null,
          force: p.force,
          age: p.age,
          energy: p.energy,
          minPct: p.minPct || 0,
          reqPct: p.reqPct || 0,
          minsDeficit: p.minsDeficit || 0,
          gamesDeficit: p.gamesDeficit || 0,
          moodTier: p.moodTier || 0,
          s1: p.s1,
          s2: p.s2,
        })),
      };
    }

    // Port eksak #25045 findInterestedTeams + #24933 buyerAcceptsPlayer + #24930 passesMinForce + #24932 veteranFits:
    // Kelayakan klub AI pembeli TIDAK memakai batas kas/budget; syaratnya: skuad >= 5, divisi > 0,
    // Force <= REP_CEILING[repLevel], Force >= minForceFor(club) || Force >= minSeniorForce(>=21th), & veteranFits (30+).
    const minByDiv = C.BUYER_MIN_FORCE_BY_DIV || [1, 40, 30, 20, 5, 5];
    const minByRep = C.BUYER_MIN_FORCE_BY_REP || [1, 10, 20, 40, 50, 55];
    const repCeilTbl = C.REP_CEILING || { 0: 20, 1: 30, 2: 45, 3: 85, 4: 100, 5: 100 };
    const ownBId = bTeamInfo && bTeamInfo.bTeamId ? String(bTeamInfo.bTeamId) : '';
    const useRealWindows = Boolean(save.gameOptions && save.gameOptions.realTransferWindows && !save.onlineLeagueId);
    const isWindowOpenNow = save.transferWindow === 'open' || save.transferWindow === 'midseason';
    const canDeferredOutsideWindow = !isWindowOpenNow && useRealWindows && !save.onlineHumans && !save.choosingTeam;
    const filterBuyersByWindow = useRealWindows && !canDeferredOutsideWindow;
    const aiBuyersPool = [];
    let maxAiBudgetOpen = 0;
    let windowSkippedClubs = 0;
    for (const [tid, tObj] of Object.entries(compactTeams)) {
      if (!tObj || typeof tObj !== 'object' || tid === userId || (ownBId && tid === ownBId) || String(tid).endsWith('_B')) continue;
      const rawCm = clubsMeta ? clubsMeta[tid] : null;
      const isArrCm = Array.isArray(rawCm);
      const stCountry = isArrCm ? (rawCm[2] || '') : (rawCm ? (rawCm.country || '') : '');
      const stLeague = (!isArrCm && rawCm) ? (rawCm.league || '') : '';
      const stRep = isArrCm ? U.safeInt(rawCm[4], 50) : U.safeNum(rawCm && rawCm.rep, 50);
      const cCountry = String(tObj.country || stCountry || 'BR').toUpperCase();
      if (filterBuyersByWindow && typeof U.isWindowOpenOn === 'function' && !U.isWindowOpenOn(cCountry, currentDate)) {
        windowSkippedClubs++;
        continue;
      }
      let dynMap = null;
      const rawDyn = tObj.playerDynamic;
      if (Array.isArray(rawDyn)) {
        if (rawDyn.length) {
          dynMap = new Map();
          for (let di = 0; di < rawDyn.length; di++) {
            const row = rawDyn[di];
            if (Array.isArray(row)) {
              if (row.length >= 6 && row[0]) dynMap.set(row[0], row);
            } else if (row && typeof row === 'object') {
              const pid = row.id || row.playerId;
              if (pid) dynMap.set(pid, row);
            }
          }
        }
      } else if (rawDyn && typeof rawDyn === 'object') {
        dynMap = new Map();
        for (const [pid, dObj] of Object.entries(rawDyn)) {
          if (dObj && typeof dObj === 'object') dynMap.set(pid, dObj);
        }
      }
      let extraMap = null;
      if (Array.isArray(tObj.extraRows) && tObj.extraRows.length) {
        extraMap = new Map();
        for (let ei = 0; ei < tObj.extraRows.length; ei++) {
          const row = tObj.extraRows[ei];
          if (Array.isArray(row)) {
            if (row.length >= 14 && row[0]) extraMap.set(row[0], row);
          } else if (row && typeof row === 'object') {
            const pid = row.id || row.playerId;
            if (pid) extraMap.set(pid, row);
          }
        }
      }
      const rawPids = Array.isArray(tObj.playerIds) ? tObj.playerIds : [];
      if (rawPids.length < 5) continue;
      const forces = [];
      let minSeniorForce = Infinity;
      for (let pi = 0; pi < rawPids.length; pi++) {
        const rawPid = rawPids[pi];
        if (!rawPid) continue;
        const pid = typeof rawPid === 'string' ? rawPid.trim() : String(rawPid).trim();
        if (!pid) continue;
        const sp = staticPlayers[pid];
        const ex = extraMap ? extraMap.get(pid) : null;
        const dy = dynMap ? dynMap.get(pid) : null;
        let dyF, dyAge, dyYouth = false, dyLoaned = false;
        if (Array.isArray(dy)) {
          dyAge = dy[1];
          dyF = dy[2];
          const d6 = dy.length > 6 ? dy[6] : null;
          if (d6 && typeof d6 === 'object') {
            dyYouth = Boolean(d6.isYouth);
            dyLoaned = Boolean(d6.loanedFrom);
          }
        } else if (dy) {
          dyF = dy.force;
          dyAge = dy.age;
          dyYouth = Boolean(dy.isYouth);
          dyLoaned = Boolean(dy.loanedFrom);
        }
        let exF, exAge, exYouth = false, exLoaned = false;
        if (Array.isArray(ex)) {
          exAge = ex[3];
          exF = ex[6];
          const e15 = ex.length > 15 ? ex[15] : null;
          if (e15 && typeof e15 === 'object') {
            exYouth = Boolean(e15.isYouth);
            exLoaned = Boolean(e15.loanedFrom);
          }
        } else if (ex) {
          exF = ex.force;
          exAge = ex.age;
          exYouth = Boolean(ex.isYouth);
          exLoaned = Boolean(ex.loanedFrom);
        }
        const fRaw = (dyF !== undefined && dyF !== null) ? dyF : ((exF !== undefined && exF !== null) ? exF : (Array.isArray(sp) ? sp[7] : (sp && sp.force)));
        const pf = (typeof fRaw === 'number' && Number.isFinite(fRaw)) ? Math.trunc(fRaw) : U.safeInt(fRaw, 20);
        const aRaw = (dyAge !== undefined && dyAge !== null) ? dyAge : ((exAge !== undefined && exAge !== null) ? exAge : (Array.isArray(sp) ? sp[6] : (sp && sp.age)));
        const pAge = (typeof aRaw === 'number' && Number.isFinite(aRaw)) ? Math.trunc(aRaw) : U.safeInt(aRaw, 24);
        const pYouth = dyYouth || exYouth;
        const pLoaned = dyLoaned || exLoaned;
        forces.push(pf);
        if (!pYouth && !pLoaned && pAge >= 21 && pf < minSeniorForce) {
          minSeniorForce = pf;
        }
      }
      if (forces.length < 5) continue;
      const lgStr = tObj.league || stLeague || '';
      let cDiv = Math.min(5, U.estimateDivisionFromLeague(lgStr, worldComps) || 1);
      if (tObj.econDiv) cDiv = Math.min(5, Math.round(U.safeNum(tObj.econDiv, cDiv)));
      if (cDiv <= 0) continue;
      const cRep = U.safeNum(tObj.reputation, stRep);
      const cRepLv = T.repToLevel(cRep);
      const repCeil = repCeilTbl[cRepLv] !== undefined ? repCeilTbl[cRepLv] : 100;
      const minF = cDiv > 0 ? (minByDiv[cDiv] !== undefined ? minByDiv[cDiv] : 5) : (minByRep[cRepLv] !== undefined ? minByRep[cRepLv] : 1);
      forces.sort((a, b) => b - a);
      const topN = Math.min(11, forces.length);
      let topSum = 0;
      for (let ti = 0; ti < topN; ti++) topSum += forces[ti];
      const top11Avg = topN > 0 ? (topSum / topN) : 0;
      const cBudget = Math.max(0, U.safeNum(tObj.budget, 0));
      if (cBudget > maxAiBudgetOpen) maxAiBudgetOpen = cBudget;
      aiBuyersPool.push({ repCeil, minF, minSeniorForce, top11Avg, budget: cBudget });
    }
    const userGkCount = userRoster.filter(x => x.pos === 'G').length;
    const maxAskMul = C.PURCHASE_OFFER_MAX_ASK_MUL || 1.10;
    const maxAucMul = C.AUCTION_MAX_MUL || 1.20;

    const rosterExport = userRoster.map(p => {
      const cp = { ...p };
      delete cp.clubHistory;
      delete cp.moodFrom;

      const mv = Math.max(0, U.safeNum(p.marketValue, 0));
      const effMV = p.injured ? Math.round(mv * U.safeNum(p.injurySaleMul, 1)) : Math.round(mv);
      const maxAskPrice = Math.round(effMV * maxAskMul);
      const maxAuctionPrice = Math.round(effMV * maxAucMul);
      const effAsk = (p.forSale && p.forSalePrice > 0) ? Math.round(p.forSalePrice) : effMV;
      const forSaleOverCap = Boolean(p.forSale && p.forSalePrice > maxAskPrice);
      const lastInPositionLock = Boolean(p.pos !== 'G' && typeof T.lastInPosition === 'function' && T.lastInPosition(p, userRoster, bRosterExport));
      const offerSlotsRange = p.force >= 50 ? '1–2' : (p.force >= 40 ? '1–3' : (p.force >= 30 ? '2–4' : '2–5'));

      let estBuyersCount = 0;
      let estAffordBuyersCount = 0;
      let buyerDemandTier = 'COLD';
      let buyerDemandNote = 'Belum ada klub AI yang memenuhi syarat level/usia di bursa — coba Pinjamkan (Loan) atau tunggu perkembangan skuad';
      if (p.loanedFrom) {
        buyerDemandTier = 'LOCKED';
        buyerDemandNote = 'Pemain pinjaman dari klub lain — tidak bisa dijual';
      } else if (p.freeSigned) {
        const remFree = p.freeSignedDays || (C.FREE_LOCK_DAYS || 365);
        buyerDemandTier = 'LOCKED';
        buyerDemandNote = `Terkunci aturan freeNoSale (${remFree} hari tersisa — perpanjang kontrak TIDAK membuka kunci ini; Free Agent 365h, Bosman 180h, tetap boleh dipinjamkan).`;
      } else if (p.pos === 'G' && userGkCount <= 1) {
        buyerDemandTier = 'LOCKED';
        buyerDemandNote = 'Terkunci aturan minimal 1 kiper di skuad';
      } else if (lastInPositionLock) {
        const secLbl = (C.EXACT_CAT && (p.pos in C.EXACT_CAT)) ? C.EXACT_CAT[p.pos] : p.pos;
        buyerDemandTier = 'LOCKED';
        buyerDemandNote = `Terkunci aturan lastInPosition (#25401): stok sektor ${secLbl} (Senior + Tim B) tersisa 1/1. Promosikan/beli 1 pemain ${secLbl} dulu agar bisa dijual.`;
      } else {
        const pf = U.safeNum(p.force, 20);
        const pAge = U.safeInt(p.age, 24);
        const vetTol = pAge >= 34 ? 0 : (pAge >= 32 ? 3 : 6);
        for (let i = 0; i < aiBuyersPool.length; i++) {
          const b = aiBuyersPool[i];
          if (pf > b.repCeil) continue;
          if (!(pf >= b.minF || pf >= b.minSeniorForce)) continue;
          if (pAge >= 30 && pf < (b.top11Avg - vetTol)) continue;
          estBuyersCount++;
          if (b.budget >= effAsk) estAffordBuyersCount++;
        }
        const injSuffix = p.injured
          ? ` ⚠ Sedang cedera: harga terpotong jadi ${Math.round((p.injurySaleMul || 1) * 100)}% MV — sebaiknya tunggu sembuh.`
          : '';
        const winSuffix = filterBuyersByWindow && windowSkippedClubs > 0
          ? ` (${windowSkippedClubs} klub di luar negeri tutup bursa pada ${currentDate})`
          : (canDeferredOutsideWindow ? ' [Bursa tutup → Deal Tertunda: pindah saat bursa buka]' : '');
        const askWarn = forSaleOverCap
          ? ` ⚠ Harga For Sale (${U.fmtMoney(p.forSalePrice)}) melebihi batas 1.10x MV (${U.fmtMoney(maxAskPrice)}) — game otomatis skip roll tawaran!`
          : '';
        const budgetWarn = (estBuyersCount > 0 && estAffordBuyersCount === 0 && maxAiBudgetOpen > 0)
          ? ` ⚠ Kas AI tertinggi di bursa terbuka saat ini ${U.fmtMoney(maxAiBudgetOpen)} — 0 klub berkas ≥ ${U.fmtMoney(effAsk)} (pertimbangkan harga ≤ kas AI atau tunggu bursa Eropa/Arab buka).`
          : (estAffordBuyersCount < estBuyersCount && estAffordBuyersCount > 0
            ? ` (${estAffordBuyersCount} di antaranya berkas ≥ ${U.fmtMoney(effAsk)}).`
            : '');
        if (estBuyersCount >= 50) {
          buyerDemandTier = 'HOT';
          buyerDemandNote = `Ramai peminat (${estBuyersCount} klub AI cocok syarat, tampil ${offerSlotsRange} tawaran/roll). Batas minta Purchase Offers ≤ ${U.fmtMoney(maxAskPrice)} (1.10x MV) atau Lelang maks ~${U.fmtMoney(maxAuctionPrice)}.${winSuffix}${askWarn}${budgetWarn}${injSuffix}`;
        } else if (estBuyersCount >= 10) {
          buyerDemandTier = 'WARM';
          buyerDemandNote = `Peminat cukup (${estBuyersCount} klub AI cocok syarat, tampil ${offerSlotsRange} tawaran/roll). Batas minta Purchase Offers ≤ ${U.fmtMoney(maxAskPrice)} (1.10x MV).${winSuffix}${askWarn}${budgetWarn}${injSuffix}`;
        } else if (estBuyersCount >= 1) {
          buyerDemandTier = 'LOW';
          buyerDemandNote = `Peminat terbatas (${estBuyersCount} klub AI cocok syarat, tampil ${offerSlotsRange} tawaran/roll). Jangan pasang harga > ${U.fmtMoney(maxAskPrice)} (1.10x MV) agar tawaran tetap muncul.${winSuffix}${askWarn}${budgetWarn}${injSuffix}`;
        }
      }
      cp.estBuyersCount = estBuyersCount;
      cp.estAffordBuyersCount = estAffordBuyersCount;
      cp.forSaleOverCap = forSaleOverCap;
      cp.lastInPositionLock = lastInPositionLock;
      cp.offerSlotsRange = offerSlotsRange;
      cp.maxAskPrice = maxAskPrice;
      cp.maxAuctionPrice = maxAuctionPrice;
      cp.buyerDemandTier = buyerDemandTier;
      cp.buyerDemandNote = buyerDemandNote;
      return cp;
    });

    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const parseSec = U.roundTo((t1 - t0) / 1000.0, 2);

    const now = new Date();
    const pad2 = n => String(n).padStart(2, '0');
    const generatedAt = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

    const nextCtLv = Math.min(10, ctLevel + 1);
    const ctUpgradeCost = ctLevel < 10
      ? Math.round((shopBasePayrollRef * ((C.CT_COST_SHARE && C.CT_COST_SHARE[nextCtLv]) || 0)) / 10000) * 10000
      : 0;
    const ctUpgrade = (ctLevel < 10 && ctUpgradeCost > 0)
      ? { from: ctLevel, to: nextCtLv, cost: ctUpgradeCost, buildDays: (C.CT_BUILD_DAYS && C.CT_BUILD_DAYS[nextCtLv]) || 0 }
      : null;

    const data = {
      cfg: C.getClientConfig(),
      meta: {
        version: 'v8.38.16 Web PWA (Engine v1.3.0 • OTA 4.0.0 fac5fb1f)',
        realScale: isRealScale,
        fieldCurve: C._activeFieldCurve,
        foreignLimitsOff,
        foreignLimitActive,
        xiForeignRule,
        xiForeignCap: bestXi.starterForeignCap,
        avgTop11Force: U.roundTo(avg11Senior, 2),
        generatedAt,
        parseSec,
        userId,
        teamName: userName,
        managerName: save.managerName || 'Manager',
        country: userCountry,
        leagueId,
        division: userDiv,
        season: U.safeInt(save.season, 1),
        week: U.safeInt(save.week, 1),
        currentDate,
        todayNum: U.safeInt(save.world && save.world.today, -1),
        phase: U.translatePhaseName(save.phase),
        transferWindow: save.transferWindow,
        budget: Math.round(budget),
        reputation: Math.round(reputation),
        repLevel,
        userTeamLevel,
        renewalSalaryContext: nativeXiRuleKnown ? {
          division: Math.min(5, Math.round(Number(uTeam.econDiv) >= 1 ? Number(uTeam.econDiv) : compTier)),
          level: userTeamLevel,
          europeTop5: U.isTop5Country(userCountry),
          realScale: isRealScale,
          fieldCurve: C._activeFieldCurve,
        } : null,
        buyerForceCeiling: buyerCeiling,
        boardConf: Math.round(boardConf),
        fanConf: Math.round(fanConf),
        ctLevel,
        ctCond,
        ctMaintOff,
        ctWork: uTeam.ctWork || null,
        youthCoach,
        bankLoan: Math.round(bankLoan),
        transferDebtCap: cashflowPayload.transferDebtCap,
        transferDebtRoom: cashflowPayload.transferDebtRoom,
        transferBanned: Boolean(cashflowPayload.transferBanned),
        payroll: Math.round(totalPayroll),
        youthPayroll: Math.round(youthPayroll),
        payrollRef: Math.round(payrollRef),
        squadValue: Math.round(totalSquadVal),
        activeFormation,
        activeFormationRaw: rawActiveFormation,
        isCustomFormation: rawActiveFormation.includes('~'),
        foreignCap,
        foreignMax,
        foreignSquadMax,
        foreignCountSquad,
        teamGames,
        unhappyCount: unhappyCnt,
        lockerHitPct: U.roundTo(lockerHit * 100, 1),
        xiHold: Boolean(uTeam.xiHold),
        aiUnhappyTotal,
        aiBosmanTotal,
        preContractStatus,
        maxAiBudgetOpen,
        windowSkippedClubs,
        scoutPoolCount: scoutPool.length,
        hasStaticDb: (() => { for (const _k in staticPlayers) return true; return false; })(),
      },
      autoGuard,
      fineSlumpPlayers,
      cashflow: cashflowPayload,
      cashflowCalendar,
      morale: moraleInfo,
      matchTelemetry,
      deltas,
      progression,
      alerts,
      holes,
      holePositions,
      roster: rosterExport,
      youth: youthRanked,
      youthScoutTargets,
      rivalYouthTargets,
      loanBuyWatch,
      idols: idolsList,
      trainAudit,
      skillAudit,
      adaptAudit,
      staffAudit,
      bestXi: slimXi(bestXi),
      rotXi: slimXi(rotXi),
      formCompare,
      formations: C.FORMATIONS,
      upcoming: upcomingMatches,
      simOpponents,
      liveCoach: C.LIVE_COACH_GUIDE,
      stadium: {
        sections,
        ticketSections,
        totalSeats,
        membersAttending: ticketMembers,
        opsMonthly: stadiumOps,
        basePrices: C.TICKETS_BASE[userDiv] || C.TICKETS_BASE[1],
        curMul: ticketMul,
        ticketMulBy,
        phases: ticketPhases,
        phasesByKind: ticketPhasesByKind,
        curSim,
        optLigaPrices: optLiga.prices,
        optLigaSim: optLiga.sim,
        optBigPrices: optBig.prices,
        optBigSim: optBig.sim,
        presetAudit,
        lastGate: uTeam.lastGate || null,
        construction: uTeam.stadiumConstruction || null,
      },
      member: memberAudit,
      shop: shopAudit,
      naming: uTeam.naming || null,
      fixedSponsor,
      sponsors: spContracts,
      safDeal: safAudit,
      presGoals: cleanPresGoals(uTeam.presGoals, worldComps),
      preContracts,
      ctMilestones: C.CT_MILESTONES,
      ctUpgrade,
      cashHistory: cashHist,
      statement: stmt35,
      recentMatches: recentMatches.slice(-10).reverse(),
      homeCrowdLog: homeCrowdLog.slice(-10).reverse(),
      standings: standingsRows,
      scoutPool,
      loanMarket: loanMarket || { loanedOut: [], loanIn: [] },
      quantInputs,
      nation: nationInfo,
      matchOrders: Array.isArray(rawOrders) ? rawOrders : [],
      matchOrdersAudit,
      bTeamInfo,
      lastLineup,
      raiseAsksAudit,
    };

    prog(100, `Selesai! (${parseSec}s)`);
    return { data, updatedHistory };
  }

  function buildTrainAudit(userRoster, rawTrainIds = [], ctLevel = 1, trainMode = 'auto', isRealScale = false) {
    const trainSlots = 3 + Math.floor((Math.max(1, Math.min(10, ctLevel)) - 1) / 2);
    const pById = {};
    for (const p of (Array.isArray(userRoster) ? userRoster : [])) pById[p.id] = p;

    const ratingScale = isRealScale ? 100 : 1;
    const eliteCap100 = (C && C.ELITE_CAP_100) || 97;
    const idealCount = Math.max(6, trainSlots + 2);

    // OTA 01a273a4 (#22459 weeklyEvolve): pada scale100, pertumbuhan ke atas dibatasi ELITE_CAP_100 (97)
    const eliteCap97Names = [];
    const pass1Train = (Array.isArray(userRoster) ? userRoster : [])
      .filter(p => {
        if (p.injured || p.age >= p.declineAge) return false;
        const effCap = U.getEffectiveGrowthCap(p.potCap, ratingScale);
        if (isRealScale && p.force >= eliteCap100 && p.potCap > eliteCap100) {
          eliteCap97Names.push(p.name);
          return false;
        }
        return (effCap - p.force) > 0;
      })
      .sort((a, b) => {
        const aGap = U.getEffectiveGrowthCap(a.potCap, ratingScale) - a.force;
        const bGap = U.getEffectiveGrowthCap(b.potCap, ratingScale) - b.force;
        return (bGap - aGap) || (a.age - b.age) || (b.growthFrac - a.growthFrac);
      });
    const pass1Ids = new Set(pass1Train.map(p => p.id));
    // #22099 Pass 2: jika slot masih kosong, izinkan pemain usia <= 30 dengan ruang over-cap (#21349, cap 97 pada scale100)
    const pass2Train = (Array.isArray(userRoster) ? userRoster : [])
      .filter(p => !pass1Ids.has(p.id) && !p.injured && p.age <= 30 && p.potCap > 0 && p.force < U.getOverCapLimit(p.potCap, isRealScale))
      .sort((a, b) => (a.age - b.age) || ((U.getOverCapLimit(b.potCap, isRealScale) - b.force) - (U.getOverCapLimit(a.potCap, isRealScale) - a.force)) || (b.growthFrac - a.growthFrac));
    const idealTrain = [...pass1Train, ...pass2Train].slice(0, idealCount);

    const wastedTrain = [];
    const seasonUpsideNames = [];
    const eliteCap97InSlotNames = [];
    const veteranSlowNames = [];
    const rawList = Array.isArray(rawTrainIds) ? rawTrainIds : [];
    for (const tid of rawList.slice(0, trainSlots)) {
      const tp = pById[tid];
      if (!tp) continue;
      if (tp.age >= tp.declineAge) {
        // #22459: pemain usia regresi di slot Special Training mendapat TRAIN_VETERAN_MUL (memperlambat penurunan)
        veteranSlowNames.push(tp.name);
        continue;
      }
      if (isRealScale && tp.force >= eliteCap100) {
        eliteCap97InSlotNames.push(tp.name);
        wastedTrain.push(tp.name);
        continue;
      }
      if (tp.force >= U.getOverCapLimit(tp.potCap, isRealScale) || (tp.force >= tp.potCap && tp.age > 30)) {
        const spProj = (tp.seasonPotCap && tp.seasonPotCap.status === 'projected') ? tp.seasonPotCap.projected : null;
        if (spProj !== null && spProj > tp.potCap && tp.age <= 28) {
          seasonUpsideNames.push(`${tp.name} (${tp.potCap}→${spProj})`);
        } else {
          wastedTrain.push(tp.name);
        }
      }
    }
    return {
      slots: trainSlots,
      mode: String(trainMode || 'auto'),
      currentIds: rawList.slice(0, trainSlots),
      currentNames: rawList.slice(0, trainSlots).filter(tid => tid in pById).map(tid => pById[tid].name),
      ideal: idealTrain.map(p => {
        const effCap = U.getEffectiveGrowthCap(p.potCap, ratingScale);
        const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? p.seasonPotCap.projected : p.potCap;
        return {
          id: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          force: p.force,
          potCap: p.potCap,
          effectiveGrowthCap: effCap,
          seasonPotCap: p.seasonPotCap,
          scenarioPotCap: spProj,
          gap: Math.max(0, effCap - p.force),
          scenarioGap: Math.max(0, U.getEffectiveGrowthCap(spProj, ratingScale) - p.force),
          overCap: p.force >= effCap,
          growthFrac: p.growthFrac,
          stackGrade: p.stackGrade,
          nonStack: p.nonStack,
        };
      }),
      wastedNames: wastedTrain,
      seasonUpsideNames,
      eliteCap97Names,
      eliteCap97InSlotNames,
      veteranSlowNames,
    };
  }

  LF.club = {
    auditAutoSettings,
    buildTrainAudit,
    computeDeltasAndHistory,
    buildProgressionPayload,
    cleanPresGoals,
    buildPriorityAlerts,
    analyzeSave,
  };
})(typeof window !== 'undefined' ? window : globalThis);
