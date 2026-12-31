/**
 * LigaFoot Optimizer Web Engine — roster.js
 * Port eksak 1:1 dari bytecode Hermes v1.2.0 (`disasm_v9.hasm`, `economyV = 9`):
 * - Ekstraksi `playerDynamic`, `extraRows`, `youthPlayers`, & `freePlayers`
 * - Chemistry (`ent[0]` integration & `rx` rhythm bitmask #21995)
 * - Salary Cut Lock (`salaryCuts >= 2` #3541), Termination Fee Tiers (#21000)
 * - Injured Sale Discount (#3542), Youth Scout Olheiro da Base (#23984), & Loan Buy-Option (#20496)
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;
  const T = LF.tactics;

  const EMPTY_OBJ = Object.freeze({});
  const EMPTY_ARR = Object.freeze([]);

  // Bytecode #25088 saleFeeRate = terminationFeeRate(contractDays) (Fixed/Auction/SellNow/PurchaseOffers),
  // sementara unsolicited incoming offer (#25025, termasuk Arab) memiliki noTerminationFee: true (0% fee).
  function calcNetSaleProceeds(grossFee, contractDays = 0, isIncomingOffer = false) {
    const feeRate = isIncomingOffer ? 0.0 : U.terminationFeeRate(contractDays);
    return Math.round(grossFee * (1.0 - feeRate));
  }

  function projectSeasonPotCap(player, realScale, curveVer) {
    const cap = Number(player.potCap);
    if (!Number.isFinite(cap) || cap <= 0) return { status: 'missing_cap' };
    if (player.careerPlayer || player.retired || Number(player.age || 25) > 28) return { status: 'ineligible', current: cap };
    if (player.gamesPlayed == null || !Number.isFinite(Number(player.gamesPlayed)) || !player.ratingByComp || typeof player.ratingByComp !== 'object' || Array.isArray(player.ratingByComp)) return { status: 'missing_data', current: cap };
    let count = 0, sum = 0;
    for (const r of Object.values(player.ratingByComp)) {
      if (Array.isArray(r) && Number(r[1]) > 0) { sum += Number(r[0]) || 0; count += Number(r[1]) || 0; }
    }
    const age = Number(player.age) || 25, games = Number(player.gamesPlayed) || 0, average = count ? sum / count : 0;
    const ratingReady = games >= 15 && count >= 15;
    const benchRisk = games < 5 && age >= 23;
    let delta = 0;
    if (ratingReady) {
      delta = average >= 7 ? 3 : average >= 6.7 ? 2 : average >= 6.5 ? 1 : average < 5.8 ? -1 : 0;
      if (delta > 0 && age > 23) delta = Math.ceil(delta / 2);
    } else if (benchRisk) delta = -1;
    const currentLegacy = Math.round(U.legacyForce(cap, realScale, curveVer));
    const forceLegacy = Math.max(1, Math.round(U.legacyForce(Number(player.force) || 20, realScale, curveVer)));
    const projectedLegacy = Math.max(forceLegacy, Math.min(86, currentLegacy + delta));
    const projected = delta ? U.saveForce(projectedLegacy, realScale, curveVer) : cap;
    if (!ratingReady && !benchRisk) {
      return { status: 'insufficient_data', current: cap, projected: cap, deltaInternal: 0, games, ratingCount: count, average, evaluatedAt: 'season_end' };
    }
    return { status: 'projected', current: cap, projected, deltaInternal: delta, games, ratingCount: count, average, evaluatedAt: 'season_end' };
  }

  function buildPlayerRecord(dynRaw, staticPlayers, isUserTeam = false, teamId = '', teamName = '', teamCountry = '', userDiv = 1, fallbackId = '', isYouthOverride = false) {
    let isArrDyn = Array.isArray(dynRaw);
    let dynExtra = null;
    let dyn = EMPTY_OBJ;
    let pid = fallbackId ? String(fallbackId) : '';
    let ageRaw, forceRaw, cyRaw, salRaw, mvRaw;

    if (isArrDyn) {
      if (dynRaw.length >= 14 && typeof dynRaw[1] === 'string') {
        // Compact extraRow [0:id, 1:name, 2:pos, 3:age, 4:nat, 5:foot, 6:force, 7:pot, 8:s1, 9:s2, 10:star, 11:sal, 12:mv, 13:cy, 14:photo, 15:extra]
        const extra15 = (dynRaw.length > 15 && dynRaw[15] && typeof dynRaw[15] === 'object' && !Array.isArray(dynRaw[15])) ? dynRaw[15] : EMPTY_OBJ;
        dyn = extra15;
        if (!pid && dynRaw[0]) pid = String(dynRaw[0]);
        dynExtra = {
          name: dynRaw[1],
          position: dynRaw[2],
          age: dynRaw[3],
          nationality: dynRaw[4],
          foot: dynRaw[5],
          force: dynRaw[6],
          potential: dynRaw[7],
          skill1: dynRaw[8],
          skill2: dynRaw[9],
          star: dynRaw[10],
          salary: dynRaw[11],
          marketValue: dynRaw[12],
          contractYears: dynRaw[13],
        };
      } else {
        // Compact dynamicRow [0:id, 1:age, 2:force, 3:contractYears, 4:salary, 5:marketValue, 6:extra]
        if (!pid && dynRaw[0]) pid = String(dynRaw[0]);
        ageRaw = dynRaw[1];
        forceRaw = dynRaw[2];
        cyRaw = dynRaw[3];
        salRaw = dynRaw[4];
        mvRaw = dynRaw[5];
        dyn = (dynRaw.length > 6 && dynRaw[6] && typeof dynRaw[6] === 'object' && !Array.isArray(dynRaw[6])) ? dynRaw[6] : EMPTY_OBJ;
      }
    } else if (dynRaw && typeof dynRaw === 'object') {
      dyn = dynRaw;
      if (!pid && (dyn.id || dyn.playerId)) pid = String(dyn.id || dyn.playerId);
    }

    const src = dynExtra || dyn;
    const statRaw = (staticPlayers && pid) ? staticPlayers[pid] : null;
    const isArrStat = Array.isArray(statRaw);
    const stName = isArrStat ? (statRaw[0] || '') : (statRaw ? (statRaw.name || '') : '');
    const stPos = isArrStat ? (statRaw[1] || '') : (statRaw ? (statRaw.pos || statRaw.position || '') : '');
    const stS1 = isArrStat ? (statRaw[2] || '') : (statRaw ? (statRaw.s1 || statRaw.skill1 || '') : '');
    const stS2 = isArrStat ? (statRaw[3] || '') : (statRaw ? (statRaw.s2 || statRaw.skill2 || '') : '');
    const stNat = isArrStat ? (statRaw[4] || '') : (statRaw ? (statRaw.nationality || '') : '');
    const stFoot = isArrStat ? (statRaw[5] || '') : (statRaw ? (statRaw.foot || '') : '');
    const stAge = isArrStat ? statRaw[6] : (statRaw ? statRaw.age : undefined);
    const stForce = isArrStat ? statRaw[7] : (statRaw ? statRaw.force : undefined);
    const stStar = isArrStat ? Boolean(statRaw[8]) : Boolean(statRaw && statRaw.star);
    const stHash = isArrStat ? statRaw[9] : (statRaw ? statRaw.hash : undefined);

    const starIn = src.star !== undefined ? src.star : (dyn.star !== undefined ? dyn.star : stStar);
    const hasDyn = dyn !== EMPTY_OBJ;
    const name = (dynExtra ? dynExtra.name : (hasDyn ? dyn.name : '')) || stName || pid || 'Unknown';
    // OTA 4.0.0 fac5fb1f — L1534907–1534910: dyn.mp menimpa posisi utama (position swap)
    const rawMp = (hasDyn && dyn.mp) ? String(dyn.mp).trim().toUpperCase() : '';
    const mp = (rawMp && C.EXACT_CAT && (rawMp in C.EXACT_CAT)) ? rawMp : (rawMp || null);
    const swappedMain = Boolean(mp);
    let posRaw = mp || (dynExtra && (dynExtra.position || dynExtra.pos)) || (hasDyn && (dyn.position || dyn.pos)) || stPos || 'MC';
    let pos = (typeof posRaw === 'string' && C.EXACT_CAT && (posRaw in C.EXACT_CAT))
      ? posRaw
      : (typeof posRaw === 'string' ? posRaw.toUpperCase() : String(posRaw).toUpperCase());
    if (C.EXACT_CAT && !(pos in C.EXACT_CAT)) pos = 'MC';
    // OTA 4.0.0 fac5fb1f — #25428 applyFootDone: dyn.fx === truthy menjadikan kaki kedua 'A' (Ambidextrous)
    const fx = Boolean(hasDyn && dyn.fx);
    const fp = (hasDyn && typeof dyn.fp === 'number' && Number.isFinite(dyn.fp)) ? dyn.fp : null;
    const footRaw = fx ? 'A' : ((dynExtra && dynExtra.foot) || (hasDyn && dyn.foot) || stFoot || 'D');
    const foot = (footRaw === 'D' || footRaw === 'E' || footRaw === 'A') ? footRaw : String(footRaw).toUpperCase();
    const natRaw = (dynExtra && dynExtra.nationality) || (hasDyn && dyn.nationality) || stNat || teamCountry || '';
    const nationality = (isArrStat && !hasDyn && !dynExtra && natRaw) ? natRaw : (typeof natRaw === 'string' ? natRaw.toUpperCase() : String(natRaw).toUpperCase());
    const s1Raw = (dynExtra && (dynExtra.skill1 || dynExtra.s1)) || (hasDyn && (dyn.skill1 || dyn.s1)) || stS1 || '';
    const s1Pre = (isArrStat && !hasDyn && !dynExtra) ? s1Raw : (typeof s1Raw === 'string' ? s1Raw.toUpperCase() : String(s1Raw).toUpperCase());
    const s2Raw = (dynExtra && (dynExtra.skill2 || dynExtra.s2)) || (hasDyn && (dyn.skill2 || dyn.s2)) || stS2 || '';
    const s2Pre = (isArrStat && !hasDyn && !dynExtra) ? s2Raw : (typeof s2Raw === 'string' ? s2Raw.toUpperCase() : String(s2Raw).toUpperCase());
    // OTA 4.0.0 fac5fb1f — finishDbPlayer #21889 & dbPlayerLean #23284 menormalisasi skill dengan POS_SKILL_POOL[pos]
    let [s1, s2] = (C && typeof C.normalizeSkillPair === 'function')
      ? C.normalizeSkillPair(pos, s1Pre, s2Pre)
      : [s1Pre, s2Pre];
    // OTA 4.0.0 fac5fb1f — #25448 applyChosenSkills: dyn.ms ("S1|S2") menimpa skill bawaan setelah selesai latihan skill
    let ms = null;
    if (hasDyn && typeof dyn.ms === 'string') {
      const msParts = dyn.ms.split('|');
      if (msParts.length === 2) {
        const m1 = msParts[0].trim().toUpperCase();
        const m2 = msParts[1].trim().toUpperCase();
        if (m1 && m2) {
          s1 = m1;
          s2 = m2;
          ms = `${m1}|${m2}`;
        }
      }
    }

    const ageIn = (ageRaw !== undefined && ageRaw !== null) ? ageRaw : ((src.age !== undefined && src.age !== null) ? src.age : stAge);
    const age = (typeof ageIn === 'number' && Number.isFinite(ageIn)) ? Math.trunc(ageIn) : U.safeInt(ageIn, 22);
    const fIn = (forceRaw !== undefined && forceRaw !== null) ? forceRaw : src.force;
    const force = (typeof fIn === 'number' && Number.isFinite(fIn)) ? Math.trunc(fIn) : U.safeInt(fIn, U.safeInt(stForce, 20));
    const potIn = (src.potential !== undefined && src.potential !== null) ? src.potential : (hasDyn ? dyn.potential : undefined);
    const capIn = (src.potCap !== undefined && src.potCap !== null) ? src.potCap : (hasDyn ? dyn.potCap : undefined);
    const potCapPre = (typeof capIn === 'number' && Number.isFinite(capIn)) ? Math.trunc(capIn) : (capIn !== undefined && capIn !== null ? U.safeInt(capIn, force) : force);
    const potential = (typeof potIn === 'number' && Number.isFinite(potIn)) ? Math.trunc(potIn) : (potIn !== undefined && potIn !== null ? U.safeInt(potIn, Math.max(force, potCapPre)) : Math.max(force, potCapPre));
    const potCap = (typeof capIn === 'number' && Number.isFinite(capIn)) ? Math.trunc(capIn) : (capIn !== undefined && capIn !== null ? U.safeInt(capIn, potential) : potential);
    const hashRaw = (hasDyn && dyn.hash !== undefined && dyn.hash !== null) ? dyn.hash : ((src.hash !== undefined && src.hash !== null) ? src.hash : stHash);
    const hashVal = (typeof hashRaw === 'number' && Number.isFinite(hashRaw)) ? Math.trunc(hashRaw) : Math.max(1, Math.min(10, Math.round(potCap / 10)));
    let growthFrac = 0.0;
    let effForce = force;
    if (hasDyn && dyn.growthFrac !== undefined && dyn.growthFrac !== null) {
      const gfNum = Number(dyn.growthFrac);
      if (Number.isFinite(gfNum) && gfNum !== 0) {
        growthFrac = Math.round(gfNum * 1000) / 1000;
        effForce = Math.round((force + growthFrac) * 100) / 100;
      }
    }

    const salIn = (salRaw !== undefined && salRaw !== null) ? salRaw : src.salary;
    const rawSalary = (typeof salIn === 'number' && Number.isFinite(salIn)) ? Math.round(salIn) : (salIn ? Math.round(U.safeNum(salIn, 0)) : 0);
    const loanShare = (hasDyn && typeof dyn.loanShare === 'number' && Number.isFinite(dyn.loanShare)) ? dyn.loanShare : 1.0;
    const salary = loanShare === 1.0 ? rawSalary : Math.round(rawSalary * loanShare);
    const mvIn = (mvRaw !== undefined && mvRaw !== null) ? mvRaw : src.marketValue;
    const marketValue = (typeof mvIn === 'number' && Number.isFinite(mvIn)) ? Math.round(mvIn) : (mvIn ? Math.round(U.safeNum(mvIn, 0)) : 0);
    const cyIn = (cyRaw !== undefined && cyRaw !== null) ? cyRaw : src.contractYears;
    const contractYears = (typeof cyIn === 'number' && Number.isFinite(cyIn)) ? Math.trunc(cyIn) : (cyIn !== undefined && cyIn !== null ? U.safeInt(cyIn, 1) : 1);
    const contractDays = (hasDyn && dyn.contractDays !== undefined && dyn.contractDays !== null)
      ? ((typeof dyn.contractDays === 'number' && Number.isFinite(dyn.contractDays)) ? Math.trunc(dyn.contractDays) : U.safeInt(dyn.contractDays, contractYears * 365))
      : (contractYears * 365);
    const energy = (hasDyn && dyn.energy !== undefined && dyn.energy !== null)
      ? ((typeof dyn.energy === 'number' && Number.isFinite(dyn.energy)) ? Math.trunc(dyn.energy) : U.safeInt(dyn.energy, 100))
      : 100;

    let injured = false, injuryDays = 0, injurySaleMul = 1.0;
    let suspended = false, natDuty = false, starAwarded = false, star = Boolean(starIn);
    let top = false, forSale = false, forSalePrice = 0, freeSigned = false, freeSignedDays = 0;
    let loanable = false, loanedFrom = null, loanDays = 0, loanBuyFee = 0;
    let squadRole = 'auto', noAutoRenew = false;
    let ent = null, integration = 100, rx = 7, rhythm = 1.0;
    let ap = null, apv = 0, ap0 = null, apm = false, adaptedPos = null, adaptingPos = null, adaptStage = null;
    let sk = null, skv = 0, sks = 0, skn = null, skillStage = null;
    let seasonMinutes = 0, paidIn = null, clubHistory = null;
    let coachBond = null, coachBondSeasons = 0;

    if (hasDyn) {
      injured = Boolean(dyn.injured);
      injuryDays = injured ? U.safeInt(dyn.injuryDays, U.safeInt(dyn.injuryWeeks, 0) * 7) : 0;
      injurySaleMul = injured ? U.injurySaleFactor(injuryDays) : 1.0;
      suspended = Boolean(dyn.suspended);
      natDuty = Boolean(dyn.natDuty);
      const rawCb = dyn.cb ? String(dyn.cb).trim().toLowerCase() : '';
      coachBond = (rawCb === 'i' || rawCb === 'idol') ? 'idol' : ((rawCb === 'd' || rawCb === 'foe') ? 'foe' : null);
      coachBondSeasons = U.safeInt(dyn.cbn, 0);
      starAwarded = Boolean(dyn.starAwarded);
      star = Boolean(starIn || starAwarded);
      top = Boolean(dyn.top);
      forSale = Boolean(dyn.forSale);
      forSalePrice = forSale ? Math.round(U.safeNum(dyn.forSalePrice, 0)) : 0;
      const rawFreeSigned = dyn.freeSigned;
      freeSigned = Boolean(typeof rawFreeSigned === 'number' ? rawFreeSigned > 0 : rawFreeSigned);
      freeSignedDays = (typeof rawFreeSigned === 'number' && Number.isFinite(rawFreeSigned) && rawFreeSigned > 0)
        ? Math.round(rawFreeSigned)
        : (freeSigned ? (C.FREE_LOCK_DAYS || 365) : 0);
      loanable = Boolean(dyn.loanable);
      loanedFrom = dyn.loanedFrom || null;
      loanDays = (loanable || loanedFrom) ? U.safeInt(dyn.loanDaysLeft !== undefined ? dyn.loanDaysLeft : dyn.loanDays, 0) : 0;
      loanBuyFee = (loanable || loanedFrom) ? Math.round(U.safeNum(dyn.loanBuyPrice !== undefined ? dyn.loanBuyPrice : dyn.loanBuyFee, 0)) : 0;
      squadRole = dyn.squadRole ? String(dyn.squadRole) : 'auto';
      noAutoRenew = Boolean(dyn.noAutoRenew);
      ent = Array.isArray(dyn.ent) ? dyn.ent : null;
      integration = ent ? T.integrationOf(dyn) : 100;
      rx = (dyn.rx !== undefined && dyn.rx !== null) ? U.safeInt(dyn.rx, 7) : 7;
      rhythm = (dyn.rx !== undefined && dyn.rx !== null) ? U.roundTo(T.rhythmOf(dyn), 2) : 1.0;
      const rawAp = dyn.ap ? String(dyn.ap).trim().toUpperCase() : '';
      ap = (rawAp && C.EXACT_CAT && (rawAp in C.EXACT_CAT)) ? rawAp : (rawAp || null);
      apv = ap ? U.clamp(U.safeNum(dyn.apv, 0), 0, C.ADAPT_DONE || 100) : 0;
      ap0 = (dyn.ap0 ? String(dyn.ap0).trim().toUpperCase() : null);
      apm = Boolean(dyn.apm);
      adaptedPos = (ap && apv >= (C.ADAPT_DONE || 100)) ? ap : null;
      adaptingPos = (ap && apv < (C.ADAPT_DONE || 100)) ? ap : null;
      adaptStage = !ap ? null : (apv >= (C.ADAPT_DONE || 100) ? 'done' : (apv >= (C.ADAPT_MID_AT || 34) ? 'mid' : 'start'));
      const rawSk = dyn.sk ? String(dyn.sk).trim().toUpperCase() : '';
      sk = rawSk || null;
      skv = sk ? U.clamp(U.safeNum(dyn.skv, 0), 0, C.SKILL_TRAIN_DONE || 100) : 0;
      sks = (dyn.sks !== undefined && dyn.sks !== null) ? U.safeInt(dyn.sks, 0) : 0;
      skn = (dyn.skn !== undefined && dyn.skn !== null) ? U.safeInt(dyn.skn, 0) : null;
      skillStage = !sk ? null : (skv >= (C.SKILL_TRAIN_DONE || 100) ? 'done' : (skv >= (C.SKILL_TRAIN_MID_AT || 34) ? 'mid' : 'start'));
      seasonMinutes = dyn.seasonMinutes ? Math.round(U.safeNum(dyn.seasonMinutes, 0)) : 0;
      paidIn = (dyn.paidIn && typeof dyn.paidIn === 'object') ? dyn.paidIn : null;
      clubHistory = (Array.isArray(dyn.clubHistory) && dyn.clubHistory.length) ? dyn.clubHistory : null;
    }
    const g = (hasDyn && dyn.g) ? String(dyn.g).trim().toUpperCase() : null;
    const photo = (dynExtra && dynExtra.photo) || (hasDyn && dyn.photo) || '';

    const stackInfo = T.evalSkillStacking(pos, s1, s2);
    const cat = (C.EXACT_CAT && (pos in C.EXACT_CAT)) ? C.EXACT_CAT[pos] : U.posCategory(pos);
    const isRealScale = Boolean(C && C._activeRealScale);
    const ratingScale = isRealScale ? 100 : 1;
    const eliteCap100 = (C && C.ELITE_CAP_100) || 97;
    const declineAge = U.getDeclineAge(pos, isRealScale);
    const sellWarnAge = declineAge - 1;
    const isDeclining = (age >= declineAge) || (growthFrac <= -0.15);
    const effectiveGrowthCap = U.getEffectiveGrowthCap(potCap, ratingScale);
    const atEliteCap100 = Boolean(isRealScale && force >= eliteCap100 && potCap > eliteCap100);
    const veteranDeclineEligible = Boolean(age >= declineAge);

    const seasonPotCap = isUserTeam
      ? projectSeasonPotCap({ potCap: capIn, force, age, gamesPlayed: dyn.gamesPlayed, ratingByComp: dyn.ratingByComp, careerPlayer: dyn.careerPlayer, retired: dyn.retired }, C._activeRealScale, C._activeFieldCurve)
      : null;
    const scenarioCapRaw = (seasonPotCap && seasonPotCap.status === 'projected' && Number.isFinite(Number(seasonPotCap.projected)))
      ? Math.round(Number(seasonPotCap.projected))
      : potCap;
    const maxPotCap = Math.max(potCap, Math.min(98, scenarioCapRaw));
    const potGap = potCap - force;
    const scenarioPotGap = maxPotCap - force;
    const isTrap = (potential - potCap) >= 4;
    const isGem = (maxPotCap - potential) >= 4 || (age <= 22 && scenarioPotGap >= 8) || (age <= 23 && scenarioPotGap >= 6 && !stackInfo.nonStack);
    const isSuperGem = Boolean(
      isGem && !isTrap && !stackInfo.nonStack && (
        (maxPotCap >= 70 && age <= 22 && scenarioPotGap >= 15)
        || (maxPotCap - potential >= 25 && age <= 21 && scenarioPotGap >= 20)
      )
    );

    const isYouthRec = Boolean(isYouthOverride || (hasDyn && dyn.isYouth));
    const gamesPlayed = hasDyn && dyn.gamesPlayed !== undefined && dyn.gamesPlayed !== null
      ? U.safeInt(dyn.gamesPlayed, Math.max(0, Math.round(seasonMinutes / 90.0)))
      : (seasonMinutes > 0 ? Math.round(seasonMinutes / 90.0) : 0);
    const rawAvgR = (hasDyn && dyn.avgRating) ? U.safeNum(dyn.avgRating, 0.0) : 0.0;
    const roleSore = hasDyn ? Boolean(dyn.roleSore) : false;
    const raiseSore = hasDyn ? Boolean(dyn.raiseSore) : false;

    // Jalur cepat AI/Scout (!isUserTeam): hanya bangun field yang dipakai scout, mood, & tactics
    if (!isUserTeam) {
      const avgRatingAi = rawAvgR > 0 ? Math.round(rawAvgR * 100) / 100 : 0.0;
      const youthScoutGap = potential - force;
      const youthScoutEligible = Boolean(!isYouthRec && age <= C.YOUTH_SCOUT.maxAge && youthScoutGap >= C.YOUTH_SCOUT.minGrowthMargin && !forSale);
      const youthScoutPrice = youthScoutEligible ? Math.round(Math.max(10000, marketValue) * C.YOUTH_SCOUT.priceFactor) : 0;
      const loanBuyChance = loanedFrom
        ? U.loanBuyDecisionChance({
            loanedFrom,
            loanBuyPrice: loanBuyFee,
            loanBuyFee,
            seasonGames: gamesPlayed,
            avgRating: avgRatingAi,
            forceTo: force,
            forceFrom: U.safeNum(dyn.loanForceFrom ?? dyn.forceFrom, force),
            marketValue,
          })
        : 0;
      return {
        id: pid,
        name,
        pos,
        cat,
        foot,
        nationality,
        age,
        force,
        effForce,
        growthFrac,
        potential,
        potCap,
        potGap,
        hash: hashVal,
        s1,
        s2,
        stackPct: stackInfo.stackPct,
        stackGrade: stackInfo.grade,
        nonStack: stackInfo.nonStack,
        salary,
        marketValue,
        contractYears,
        contractDays,
        energy,
        injured,
        injuryDays,
        injurySaleMul,
        suspended,
        natDuty,
        star,
        starAwarded,
        top,
        highlight: hasDyn ? Boolean(dyn.highlight) : false,
        status: hasDyn ? dyn.status : undefined,
        forSale,
        forSalePrice,
        freeSigned,
        freeSignedDays,
        loanable,
        loanedFrom,
        loanDays,
        loanBuyFee,
        loanBuyChance,
        squadRole,
        roleSore,
        raiseSore,
        ent,
        integration,
        rx,
        rhythm,
        ap,
        apv,
        ap0,
        apm,
        adaptedPos,
        adaptingPos,
        adaptStage,
        sk,
        skv,
        sks,
        skn,
        skillStage,
        ms,
        fx,
        fp,
        mp,
        swappedMain,
        g,
        photo,
        gamesPlayed,
        avgRating: avgRatingAi,
        seasonMinutes,
        fineSlump: (hasDyn && dyn.fineSlump) ? U.safeNum(dyn.fineSlump, 0.0) : 0.0,
        paidIn,
        clubHistory,
        isYouth: isYouthRec,
        declineAge,
        sellWarnAge,
        isDeclining,
        effectiveGrowthCap,
        atEliteCap100,
        veteranDeclineEligible,
        isTrap,
        isGem,
        isSuperGem,
        youthScoutGap,
        youthScoutEligible,
        youthScoutPrice,
        teamId,
        teamName,
        teamCountry,
      };
    }

    const injTier = U.injuryTier(injuryDays);
    const salaryCuts = U.safeInt(dyn.salaryCuts, 0);
    const renewRefusals = U.safeInt(dyn.renewRefusals, 0);
    const salaryCutLocked = Boolean(salaryCuts >= C.SALARY_CUT.maxCuts); // #24159: hanya salaryCuts, bukan renewRefusals

    const seasonGoals = U.safeInt(dyn.seasonGoals !== undefined ? dyn.seasonGoals : dyn.goals, 0);
    const seasonAssists = U.safeInt(dyn.seasonAssists !== undefined ? dyn.seasonAssists : dyn.assists, 0);
    const careerGoals = U.safeInt(dyn.careerGoals, 0);
    const careerGames = U.safeInt(dyn.careerGames, 0);
    const seasonInjuryDays = U.safeInt(dyn.seasonInjuryDays, 0);

    const rawSlump = U.safeNum(dyn.fineSlump, 0.0);
    const fineSlumpPct = rawSlump > 0 ? U.roundTo(rawSlump <= 1.0 ? rawSlump * 100.0 : rawSlump, 1) : 0.0;
    const fineSlumpDays = U.safeInt(dyn.fineSlumpDays, 0);

    const boughtPrice = Math.round(U.safeNum(dyn.boughtPrice, 0));
    const boughtDate = dyn.boughtDate || null;
    const cardsByComp = (dyn.cardsByComp && typeof dyn.cardsByComp === 'object' && !Array.isArray(dyn.cardsByComp))
      ? dyn.cardsByComp
      : EMPTY_OBJ;

    // #25088 saleFeeRate (terminationFeeRate kontrak untuk jual manual) vs #25025/#25089/#25091 (incoming & Arab 0% fee!)
    const termFeeRate = U.terminationFeeRate(contractDays);
    const effMV = Math.round(marketValue * injurySaleMul);
    const aiOfferMap = C.AI_OFFER_MUL || { young: 1.50, mid: 1.35, old: 1.30 };
    const aiOfferMul = age < 20 ? aiOfferMap.young : (age <= 24 ? aiOfferMap.mid : aiOfferMap.old);
    const gross25 = Math.round(effMV * C.COUNTER_AVG_REALIZED);
    const gross40 = Math.round(effMV * C.COUNTER_MAX_NORMAL);
    const arabLowGross = Math.round(effMV * (C.ARAB_OFFER_MIN_MUL || 2.50));
    const arabHighGross = Math.round(effMV * (C.ARAB_OFFER_MAX_MUL || 3.00));
    const estCounter25 = calcNetSaleProceeds(gross25, contractDays, true);
    const estCounter40 = calcNetSaleProceeds(gross40, contractDays, true);
    const estArabLow = calcNetSaleProceeds(arabLowGross, contractDays, true);
    const estArabHigh = calcNetSaleProceeds(arabHighGross, contractDays, true);
    const estArabNet = estArabLow;

    const directSaleTaxRate = termFeeRate;
    const estDirectSaleNet = calcNetSaleProceeds(effMV, contractDays, false);
    const estFixedMaxNet = calcNetSaleProceeds(Math.round(effMV * (C.PURCHASE_OFFER_MAX_ASK_MUL || 1.10)), contractDays, false);
    const estAuctionLowNet = calcNetSaleProceeds(Math.round(effMV * 0.85), contractDays, false);
    const estAuctionHighNet = calcNetSaleProceeds(Math.round(effMV * (C.AUCTION_MAX_MUL || 1.20)), contractDays, false);
    const estIncomingBase = Math.round(effMV * aiOfferMul);

    const estTerminationCost = Math.round(salary * (Math.max(0, contractDays) / 30.0) * termFeeRate);
    const endingSaleMul = loanedFrom ? 1.0 : U.endingSaleFactor(contractDays);
    const effSellDialogMV = Math.round(effMV * endingSaleMul);
    const estSellDialogNet = calcNetSaleProceeds(effSellDialogMV, contractDays, false);
    const endingSaleLossGross = Math.max(0, effMV - effSellDialogMV);
    const bondWageMul = U.bondWageMul(coachBond);
    const idolMinGames = (C.COACH_BOND && C.COACH_BOND.minGames) || 15;
    const idolSeasonsNeed = (C.COACH_BOND && C.COACH_BOND.idolSeasons) || 2;
    const nearIdolGamesLeft = (!coachBond && !loanedFrom && coachBondSeasons >= (idolSeasonsNeed - 1) && gamesPlayed < idolMinGames)
      ? Math.max(0, idolMinGames - gamesPlayed)
      : 0;
    const renew3yrDelta = U.renewalSalaryDelta(contractDays, 3);
    const renew3yrSaveMonth = Math.round(salary * -renew3yrDelta);
    const renew3yrWinEst = U.renewalWithBonus(salary, Math.min(59, Math.max(11, contractDays < 60 ? contractDays : 55)), 3, 0);
    const renewBonus30Est = U.renewalWithBonus(salary, contractDays, 3, 3);
    const disc3Pct = Math.round(-(C.RENEWAL_DISCOUNT ? C.RENEWAL_DISCOUNT[3] : -0.02) * 100);
    const discBestPct = Math.round(Math.abs(Math.min(0, ...(C.RENEWAL_DISCOUNT || [-0.05]))) * 100);
    const goldDiscMul = 1 + (C.RENEWAL_DISCOUNT ? C.RENEWAL_DISCOUNT[3] : -0.02);
    const doubleDipSaveYear = Math.round(salary * (1.0 - goldDiscMul * 0.90) * 12);

    const youthScoutGap = potential - force;
    const youthScoutEligible = false;
    const youthScoutPrice = 0;

    const retChance = U.retirementChance(age, pos, force, { top, star });
    const matchRatings = Array.isArray(dyn.matchRatings) ? dyn.matchRatings : EMPTY_ARR;
    const avgRating = rawAvgR > 0
      ? U.roundTo(rawAvgR, 2)
      : (matchRatings.length
        ? U.roundTo(matchRatings.reduce((s, x) => s + U.safeNum(Array.isArray(x) ? x[0] : (x && x.rating), 6.5), 0) / matchRatings.length, 2)
        : 0.0);
    const loanBuyChance = U.loanBuyDecisionChance({
      loanedFrom,
      loanBuyPrice: loanBuyFee,
      loanBuyFee,
      seasonGames: gamesPlayed,
      avgRating,
      forceTo: force,
      forceFrom: U.safeNum(dyn.loanForceFrom ?? dyn.forceFrom, force),
      marketValue,
    });
    const salPerForce = Math.round(salary / Math.max(1, force));
    clubHistory = clubHistory || EMPTY_ARR;
    const honors = Array.isArray(dyn.honors) ? dyn.honors : EMPTY_ARR;
    const moodFrom = dyn.moodFrom || null;
    const nearDrop = growthFrac <= -0.75;
    const nextStepGf = U.nextStepGrowthReq ? U.nextStepGrowthReq(force, C._activeRealScale, C._activeFieldCurve) : 1;
    const ageCapForce = (potCap > 0 && U.ageCapForceOf) ? U.ageCapForceOf(potCap, age, C._activeRealScale, C._activeFieldCurve) : potCap;
    const aheadOfAge = (potCap > 0 && U.isAheadOfAge) ? U.isAheadOfAge(force, potCap, age, C._activeRealScale, C._activeFieldCurve) : false;
    const gameUiStalled = Boolean(force < potCap && age < declineAge && growthFrac >= 1);
    const stackNote = stackInfo.nonStack
      ? 'Skill duplikat (tidak menumpuk di Match Engine v1.2.0)'
      : (pos === 'G'
        ? `Skill kiper memberi +${stackInfo.stackPct}% pengali penyelamatan (grade optimizer ${stackInfo.grade})`
        : `Kombinasi skill memberi +${stackInfo.stackPct}% kontribusi sektor posisi alami (grade optimizer ${stackInfo.grade}); efek lain bergantung situasi`);

    return {
      id: pid,
      name,
      pos,
      cat,
      foot,
      nationality,
      age,
      force,
      effForce,
      growthFrac,
      nearDrop,
      nextStepGf,
      ageCapForce,
      aheadOfAge,
      gameUiStalled,
      potential,
      potentialExact: potIn !== undefined && potIn !== null && Number.isFinite(Number(potIn)),
      potCap,
      potGap,
      hash: hashVal,
      s1,
      s2,
      stackPct: stackInfo.stackPct,
      paidIn,
      nonStack: stackInfo.nonStack,
      stackGrade: stackInfo.grade,
      stackNote,
      salary,
      rawSalary,
      loanShare,
      salPerForce,
      marketValue,
      contractDays,
      contractYears,
      energy,
      injured,
      injuryDays,
      injuryTier: injTier,
      injurySaleMul,
      endingSaleMul,
      effSellDialogMV,
      estSellDialogNet,
      endingSaleLossGross,
      coachBond,
      coachBondSeasons,
      bondWageMul,
      nearIdolGamesLeft,
      suspended,
      natDuty,
      star,
      starAwarded,
      top,
      forSale,
      forSalePrice,
      freeSigned,
      freeSignedDays,
      loanable,
      loanedFrom,
      loanDays,
      loanDaysLeft: loanDays,
      loanBuyFee,
      loanBuyPrice: loanBuyFee,
      loanBuyChance,
      squadRole,
      roleSore,
      raiseSore,
      noAutoRenew,
      salaryCuts,
      renewRefusals,
      salaryCutLocked,
      ent,
      integration,
      rx,
      rhythm,
      ap,
      apv,
      ap0,
      apm,
      adaptedPos,
      adaptingPos,
      adaptStage,
      sk,
      skv,
      sks,
      skn,
      skillStage,
      ms,
      fx,
      fp,
      mp,
      swappedMain,
      g,
      photo,
      seasonGoals,
      seasonAssists,
      goals: seasonGoals,
      assists: seasonAssists,
      gamesPlayed,
      avgRating,
      seasonPotCap,
      scenarioPotCap: scenarioCapRaw,
      scenarioPotGap,
      careerGoals,
      careerGames,
      seasonMinutes,
      seasonInjuryDays,
      fineSlump: rawSlump,
      fineSlumpPct,
      fineSlumpDays,
      boughtPrice,
      boughtDate,
      cardsByComp,
      clubHistory,
      honors,
      moodFrom,
      declineAge,
      sellWarnAge,
      isDeclining,
      effectiveGrowthCap,
      atEliteCap100,
      veteranDeclineEligible,
      isTrap,
      isGem,
      isSuperGem,
      estInitBid: marketValue,
      estIncomingBase,
      estRealSale: estCounter25,
      estCounter25,
      estCounter39: estCounter25,
      estCounter40,
      estFixedMaxNet,
      estAuctionLowNet,
      estAuctionHighNet,
      estArabNet,
      estArabLow,
      estArabHigh,
      directSaleTaxRate,
      estDirectSaleNet,
      termFeeRate,
      estTerminationCost,
      renew3yrSaveMonth,
      renew3yrWinEst,
      renewBonus30Est,
      doubleDipSaveYear,
      youthScoutGap,
      youthScoutEligible,
      youthScoutPrice,
      retirementChance: retChance,
      teamId,
      teamName,
      teamCountry,
    };
  }

  function classifyUserAction(p, rankIdx, isTop5Arab, moodsMap) {
    const moodInfo = (moodsMap && moodsMap[p.id]) || {};
    const mood = moodInfo.mood || 'ok';

    if (p.injured && p.forSale) {
      return { action: 'TARIK DARI JUAL (PENALTI CEDERA!)', cls: 'b-red' };
    }
    if (p.forSale && (p.endingSaleMul || 1) < 1.0 && !p.loanedFrom) {
      const cutPct = Math.round((1 - (p.endingSaleMul || 1)) * 100);
      return { action: `PERPANJANG DULU! (SELL -${cutPct}%)`, cls: 'b-red' };
    }

    const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? p.seasonPotCap.projected : null;
    if (p.contractDays >= C.RENEW_GOLDEN_MIN && p.contractDays <= C.RENEW_GOLDEN_MAX) {
      if (rankIdx < 16 || p.isGem || p.force >= 38) {
        return { action: 'RENEW GOLDEN SEKARANG (2Th −5% / 3Th −2%, 11–59h)', cls: 'b-gold' };
      }
      return { action: 'LEPAS GRATIS (HEMAT GAJI)', cls: 'b-muted' };
    }

    if (p.contractDays >= (C.RENEWAL_DISCOUNT_FROM_DAYS || 60) && p.contractDays <= (C.RENEWAL_ALERT_DAYS || 90)) {
      if ((rankIdx < 14 || p.isGem || p.force >= 40) && !p.loanedFrom) {
        return { action: 'TUNGGU 11–59h (2Th −5% / 3Th −2% · skrg +10–18%)', cls: 'b-amber' };
      }
    }

    if (p.contractDays <= 10) {
      if ((rankIdx < 14 || p.isGem || p.force >= 40) && !p.loanedFrom) {
        if (p.noAutoRenew) {
          return { action: 'MATIKAN noAutoRenew → LOOPHOLE 0%', cls: 'b-red' };
        }
        return { action: 'LOOPHOLE AUTO-RENEW 0% (+180d)', cls: 'b-red' };
      }
      return { action: 'BIARKAN HABIS (JANGAN RENEW)', cls: 'b-muted' };
    }

    if (isTop5Arab && p.age >= p.sellWarnAge) {
      return { action: 'ARAB WATCH (2.5–3.0x MV, 0% FEE)', cls: 'b-gold' };
    }
    if (rankIdx < 5 && p.age === 25 && p.force >= 42) {
      return { action: 'TAHAN S.D. 26TH (BUKA ARAB 2.5–3x)', cls: 'b-gold' };
    }
    if (p.isDeclining && rankIdx >= 11) {
      return { action: 'JUAL SEGERA (FASE REGRESI)', cls: 'b-red' };
    }
    if (p.isTrap && rankIdx >= 14) {
      return { action: 'JUAL FLIP (TRAP POTCAP)', cls: 'b-amber' };
    }
    if (p.force >= p.potCap && p.age >= 24 && rankIdx >= 11 && !p.isGem) {
      if (spProj !== null && spProj > p.potCap) {
        return { action: `MENTOK KINI (PROYEKSI +${spProj - p.potCap} → ${spProj})`, cls: 'b-info' };
      }
      return { action: 'MENTOK POTCAP — JUAL (+40% CTR)', cls: 'b-amber' };
    }
    if (mood === 'unhappy' && rankIdx >= 11) {
      return { action: 'SET ROLE RESERVE / ROTASI', cls: 'b-amber' };
    }
    if (p.force >= p.potCap && spProj !== null && spProj > p.potCap && rankIdx < 11 && !p.isDeclining) {
      return { action: `MENTOK KINI (PROYEKSI → ${spProj})`, cls: 'b-info' };
    }
    if ((p.isGem && (p.potCap - p.force) >= 6) || ((p.potCap - p.force) >= 6 && p.age <= 22)) {
      return { action: `SLOT TRAINING (+${p.potCap - p.force}F RUANG)`, cls: 'b-cyan' };
    }
    if (rankIdx < 11) {
      return { action: 'INTI (STARTER XI)', cls: 'b-green' };
    }
    if (rankIdx < 18) {
      return { action: 'ROTASI / SUPERSUB', cls: 'b-blue' };
    }
    return { action: 'CADANGAN (SET RESERVE)', cls: 'b-muted' };
  }

  function findInternalReplacement(p, roster = [], bTeamRoster = [], youth = []) {
    if (!p || !p.pos) return null;
    const targetForce = U.safeInt(p.force, 0);
    const pool = [];
    for (const x of (Array.isArray(roster) ? roster : [])) {
      if (!x || x.id === p.id || x.pos !== p.pos || x.injured) continue;
      const xf = U.safeInt(x.force, 0);
      const xc = U.safeInt(x.potCap, xf);
      if (xf >= targetForce - 6 || xc >= targetForce - 2) {
        pool.push({ name: x.name, source: 'Senior', force: xf, potCap: xc, score: xf * 1.2 + xc * 0.3 });
      }
    }
    for (const x of (Array.isArray(bTeamRoster) ? bTeamRoster : [])) {
      if (!x || x.id === p.id || x.pos !== p.pos || x.injured) continue;
      const xf = U.safeInt(x.force, 0);
      const xc = U.safeInt(x.potCap, xf);
      if (xf >= targetForce - 8 || xc >= targetForce - 2) {
        pool.push({ name: x.name, source: 'Tim B', force: xf, potCap: xc, score: xf * 1.1 + xc * 0.3 });
      }
    }
    for (const x of (Array.isArray(youth) ? youth : [])) {
      if (!x || x.pos !== p.pos) continue;
      const yf = U.safeInt(x.promoForceMin ?? x.force, 0);
      const yc = U.safeInt(x.estPotCap ?? x.potCap, yf);
      if (yf >= targetForce - 8 || yc >= targetForce - 2) {
        pool.push({ name: x.name, source: 'Akademi', force: yf, potCap: yc, score: yf + yc * 0.35 });
      }
    }
    if (!pool.length) return null;
    pool.sort((a, b) => (b.score - a.score) || (b.force - a.force) || (b.potCap - a.potCap));
    const best = pool[0];
    return { name: best.name, source: best.source, force: best.force, potCap: best.potCap };
  }

  function buildSquadDecision(p, ctx = {}) {
    if (!p) return null;
    const starterIds = ctx.starterIds instanceof Set ? ctx.starterIds : new Set();
    const gkCount = U.safeInt(ctx.gkCount, 1);
    const budget = U.safeNum(ctx.budget, 0);
    const monthlyNet = U.safeNum(ctx.monthlyNet, 0);
    const force = U.safeInt(p.force, 0);
    const potCap = U.safeInt(p.potCap, force);
    const age = U.safeInt(p.age, 25);
    const contractDays = U.safeInt(p.contractDays, 365);
    const squadRank = U.safeInt(p.squadRank, 99);
    const isStarter = starterIds.has(p.id);
    const replacement = findInternalReplacement(p, ctx.roster, ctx.bTeamRoster, ctx.youth);
    const hasReplacement = Boolean(replacement);
    const age30to32Eval = age >= 30 && age <= 32;
    const sellLocked = Boolean(p.loanedFrom || p.freeSigned || p.lastInPositionLock || p.injured || (p.pos === 'G' && gkCount <= 1));
    const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? U.safeInt(p.seasonPotCap.projected, potCap) : null;
    const projSeasonUp = spProj !== null && spProj > potCap;
    const cashTight = budget < 0 || monthlyNet < 0;
    const factors = {
      isStarter,
      hasReplacement,
      replacement,
      age30to32Eval,
      contractUrgent: contractDays <= 59,
      sellLocked,
    };
    const mk = (label, cls, reason, alternative = null) => ({ label, cls, reason, alternative, factors });

    // Priority 1: Injured + listed for sale safety override
    if (p.injured && p.forSale) {
      return mk('Pertahankan', 'b-good', 'Tarik dari daftar jual: cedera memotong nilai jual secara signifikan.', null);
    }

    // Priority 2: Perpanjang (EndingSale on listed players or <=59d contract window)
    if (p.forSale && (p.endingSaleMul || 1) < 1 && !p.loanedFrom) {
      return mk(
        'Perpanjang',
        'b-warn',
        'Sedang dijual saat kontrak ≤365h (terpotong Ending Sale); perpanjang >365h dulu sebelum menjual.',
        'Alternatif: jual langsung hanya jika butuh kas segera dan rela terpotong.'
      );
    }
    if (!p.loanedFrom && contractDays <= 59 && (isStarter || squadRank <= 16 || p.isGem || force >= 40)) {
      const reason = contractDays <= 10
        ? (p.noAutoRenew
          ? `Kontrak ≤10h (${contractDays}h): matikan noAutoRenew agar aktif Auto-Renew 0% (+180d).`
          : `Kontrak ≤10h (${contractDays}h): Loophole Auto-Renew 0% siap amankan kontrak.`)
        : `Golden Window (${contractDays}h): perpanjang sekarang untuk diskon gaji (2Th −5% / 3Th −2%).`;
      const alt = (age >= 30 || p.isTop5Arab || hasReplacement)
        ? `Alternatif: biarkan habis atau jual setelah perpanjang jika ${hasReplacement ? `${replacement.name} (${replacement.source})` : 'pengganti'} siap mengisi posisinya.`
        : null;
      return mk('Perpanjang', 'b-warn', reason, alt);
    }

    // Priority 3: Pertahankan (Best XI starters including age 30-32, prospects, depth locks)
    if (isStarter) {
      if (age >= 30 || p.isDeclining) {
        const reason = `Starter penting di Best XI (F${force}, ${age}th); ${hasReplacement ? `pelapis internal ${replacement.name} (${replacement.source}, F${replacement.force}) mulai siap` : 'belum ada pengganti internal sepadan'}.`;
        const alt = hasReplacement
          ? `Alternatif: pertimbangkan jual jika tawaran memenuhi target dan ${replacement.name} siap menggantikan.`
          : 'Alternatif: cari pengganti di Pasar Global / Akademi dulu sebelum mempertimbangkan penjualan.';
        return mk('Pertahankan', 'b-good', reason, alt);
      }
      if (contractDays >= 60 && contractDays <= 90 && !p.loanedFrom) {
        return mk(
          'Pertahankan',
          'b-good',
          `Starter Best XI; kontrak ${contractDays}h — tunggu turun ke 11–59h (Golden Window) agar hemat gaji.`,
          p.isTop5Arab ? 'Alternatif: pertimbangkan jual hanya jika ada tawaran jackpot Arab (0% fee) dan pengganti siap.' : null
        );
      }
      const alt = p.isTop5Arab
        ? 'Alternatif: pertimbangkan jual jika ada tawaran jackpot Arab dan pengganti tersedia.'
        : (p.atEliteCap100 ? 'Catatan: plafon pertumbuhan skala 100 di Force 97 (status bukti #23317 OTA fac5fb1f; jalur lain sedang diverifikasi).' : null);
      return mk('Pertahankan', 'b-good', `Starter inti Best XI (F${force}→${potCap}, kontrak ${contractDays}h).`, alt);
    }

    if (p.isGem || (age <= 22 && (potCap - force) >= 6)) {
      return mk(
        'Pertahankan',
        'b-good',
        `Prospek/aset pengembangan (F${force}→${potCap}, +${Math.max(0, potCap - force)}F ruang).`,
        contractDays <= 90 ? 'Alternatif: pantau jendela Golden Window (11–59h) untuk perpanjangan murah.' : null
      );
    }

    if (p.lastInPositionLock || (p.pos === 'G' && gkCount <= 1)) {
      return mk(
        'Pertahankan',
        'b-good',
        `Terkunci kedalaman lini (${p.pos === 'G' ? 'minimal 1 kiper' : 'stok posisi 1/1'}) — tidak aman dijual sebelum ada pelapis.`,
        'Alternatif: promosikan/beli pelapis dulu jika ingin menjual.'
      );
    }

    // Priority 4: Jual (only non-starter & not sellLocked)
    const isCappedNonStarter = force >= potCap && age >= 24 && !age30to32Eval && squadRank >= 12 && !p.isGem && !projSeasonUp;
    const isAge3032Sellable = age30to32Eval && (hasReplacement || cashTight);
    if (!sellLocked && (p.isDeclining || (p.isTrap && squadRank >= 14) || isCappedNonStarter || isAge3032Sellable)) {
      let reason = `Non-starter (F${force}→${potCap}, ${age}th)`;
      if (p.isTrap && squadRank >= 14) reason = `Trap PotCap (F${force}→${potCap}) di luar inti — cocok dijual untuk flip kas.`;
      else if (p.isDeclining) reason = `Non-starter memasuki fase regresi (${age}th, F${force})${hasReplacement ? `; pelapis ${replacement.name} (${replacement.source}) tersedia` : ''}.`;
      else if (isAge3032Sellable) reason = `Cadangan usia ${age}th (F${force})${hasReplacement ? ` dengan pengganti ${replacement.name} (${replacement.source}, F${replacement.force})` : ' saat tekanan kas klub'}; layak diuangkan.`;
      else if (isCappedNonStarter) reason = `Sudah mentok PotCap (${force}/${potCap}) di luar XI utama${hasReplacement ? `; ${replacement.name} siap melapis` : ''}.`;
      const alt = (p.endingSaleMul || 1) < 1
        ? 'Alternatif: perpanjang >365h dulu sebelum menjual agar tidak terpotong Ending Sale.'
        : 'Alternatif: pertahankan sementara sebagai pelapis jika gaji terjangkau dan jadwal padat.';
      return mk('Jual', 'b-crit', reason, alt);
    }

    // Priority 5: Pantau (rotation / age 30-32 without replacement / locked freeSigned / waiting window)
    if (age30to32Eval) {
      return mk(
        'Pantau',
        'b-info',
        `Cadangan usia ${age}th tanpa pengganti internal langsung — pantau kebutuhan skuad sebelum melepas.`,
        'Alternatif: jual jika ada pengganti dari Akademi/Pasar atau tawaran tinggi.'
      );
    }
    if (p.freeSigned) {
      return mk(
        'Pantau',
        'b-info',
        `Terkunci freeNoSale (${U.safeInt(p.freeSignedDays, 365)}h tersisa); tidak bisa dijual sekarang meski kontrak diperpanjang.`,
        'Alternatif: manfaatkan menit bermain sampai masa kunci freeNoSale berakhir.'
      );
    }
    if (squadRank <= 5 && age === 25 && force >= 42) {
      return mk(
        'Pantau',
        'b-info',
        'Aset top-5 usia 25th — pantau hingga 26th untuk membuka peluang tawaran Arab (0% fee).',
        'Alternatif: pertahankan jangka panjang jika menjadi poros utama XI.'
      );
    }
    return mk(
      'Pantau',
      'b-info',
      `Rotasi/pelapis (F${force}→${potCap}, kontrak ${contractDays}h) — pantau menit bermain dan kebutuhan posisi.`,
      !sellLocked ? 'Alternatif: jual jika ada tawaran di atas nilai pasar dan stok posisi aman.' : null
    );
  }

  function attachSquadDecisions(roster, ctx = {}) {
    const list = Array.isArray(roster) ? roster : [];
    const starterIds = new Set(
      (ctx.bestXi && Array.isArray(ctx.bestXi.xi) ? ctx.bestXi.xi : [])
        .map(x => (x && (x.id || (x.player && x.player.id))))
        .filter(Boolean)
    );
    const gkCount = list.filter(x => x && x.pos === 'G').length;
    const fullCtx = {
      ...ctx,
      starterIds,
      gkCount,
      roster: list,
    };
    for (const p of list) {
      p.decision = buildSquadDecision(p, fullCtx);
    }
    return list;
  }

  function extractTeamRoster(teamObj, staticPlayers, isUserTeam = false, teamId = '', teamName = '', teamCountry = '', userDiv = 1) {
    const tobj = (teamObj && typeof teamObj === 'object') ? teamObj : {};
    const seenIds = new Set();
    const roster = [];

    // Buat peta dynamic override dari playerDynamic (tanpa alokasi U.parseDynamicRow per entri AI!)
    let dynMap = null;
    const rawDyn = tobj.playerDynamic;
    if (Array.isArray(rawDyn)) {
      if (rawDyn.length) {
        dynMap = new Map();
        for (let i = 0; i < rawDyn.length; i++) {
          const row = rawDyn[i];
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
        if (dObj && typeof dObj === 'object') {
          dynMap.set(pid, dObj);
        }
      }
    }

    // Buat peta extraRows (pemain regens / promosi akademi / transfer tambahan) tanpa unpack array sampai diperlukan
    let extraMap = null;
    const rawExtras = tobj.extraRows;
    if (Array.isArray(rawExtras) && rawExtras.length) {
      extraMap = new Map();
      for (let i = 0; i < rawExtras.length; i++) {
        const row = rawExtras[i];
        if (Array.isArray(row)) {
          if (row.length >= 14 && row[0]) extraMap.set(row[0], row);
        } else if (row && typeof row === 'object') {
          const pid = row.id || row.playerId;
          if (pid) extraMap.set(pid, row);
        }
      }
    }

    // #22553 & #22557: Iterasi tobj.playerIds terlebih dahulu (menggabungkan extraRows + playerDynamic + staticPlayers[pid])
    if (Array.isArray(tobj.playerIds)) {
      for (let i = 0; i < tobj.playerIds.length; i++) {
        const rawPid = tobj.playerIds[i];
        if (!rawPid) continue;
        const pid = typeof rawPid === 'string' ? rawPid.trim() : String(rawPid).trim();
        if (!pid || seenIds.has(pid)) continue;
        const ex = extraMap ? extraMap.get(pid) : null;
        const dy = dynMap ? dynMap.get(pid) : null;
        let dObj;
        if (ex && dy) {
          const [, exObj] = Array.isArray(ex) ? U.parseExtraRow(ex) : [pid, ex];
          const [, dyObj] = Array.isArray(dy) ? U.parseDynamicRow(dy) : [pid, dy];
          dObj = { ...exObj, ...dyObj, id: pid };
        } else {
          dObj = dy || ex || EMPTY_OBJ;
        }
        seenIds.add(pid);
        roster.push(buildPlayerRecord(dObj, staticPlayers, isUserTeam, teamId, teamName, teamCountry, userDiv, pid));
      }
    }

    // Tambahkan entri playerDynamic atau extraRows yang mungkin belum ada di playerIds
    if (dynMap) {
      for (const [pid, dy] of dynMap.entries()) {
        if (!seenIds.has(pid)) {
          const ex = extraMap ? extraMap.get(pid) : null;
          let dObj = dy;
          if (ex) {
            const [, exObj] = Array.isArray(ex) ? U.parseExtraRow(ex) : [pid, ex];
            const [, dyObj] = Array.isArray(dy) ? U.parseDynamicRow(dy) : [pid, dy];
            dObj = { ...exObj, ...dyObj, id: pid };
          }
          seenIds.add(pid);
          roster.push(buildPlayerRecord(dObj, staticPlayers, isUserTeam, teamId, teamName, teamCountry, userDiv, pid));
        }
      }
    }

    if (extraMap) {
      for (const [pid, ex] of extraMap.entries()) {
        if (!seenIds.has(pid)) {
          seenIds.add(pid);
          roster.push(buildPlayerRecord(ex, staticPlayers, isUserTeam, teamId, teamName, teamCountry, userDiv, pid));
        }
      }
    }

    const YOUTH_PEAK_RANGES = [
      [25, 30], [27, 33], [30, 36], [33, 39], [36, 43],
      [40, 48], [45, 53], [51, 60], [58, 68], [66, 78],
    ];
    const YOUTH_CAP_100 = [[55,62],[58,65],[61,68],[64,71],[67,74],[70,77],[75,85],[80,90],[85,93],[88,95]];
    const youth = [];
    const isRealScale = Boolean(C && C._activeRealScale);
    for (const yRow of (Array.isArray(tobj.youthPlayers) ? tobj.youthPlayers : [])) {
      if (!yRow || typeof yRow !== 'object') continue;
      const yRec = buildPlayerRecord(yRow, staticPlayers, isUserTeam, teamId, teamName, teamCountry, userDiv, '', true);
      yRec.development = U.safeInt(yRow.development, 50);
      yRec.isYouth = true;
      // Bytecode #22385 youthPeakEstimate + #20086 youthCareerCap100 (cap100 bila scale100 saat createJunior)
      const useCap100 = isRealScale && Boolean(yRow.cap100);
      const rawStar = U.safeInt(yRow.shownPotential !== undefined && yRow.shownPotential !== null ? yRow.shownPotential : yRec.hash, 1);
      const potStar = U.clamp(yRec.star ? Math.max(8, rawStar) : rawStar, 1, 10);
      const rollStar = U.clamp(yRec.star ? Math.max(8, U.safeInt(yRow.hash, rawStar)) : U.safeInt(yRow.hash, rawStar), 1, 10);
      const rng = YOUTH_PEAK_RANGES[potStar - 1] || [25, 30];
      const starBump = yRec.star ? 4 : 0;
      const basePeak = Math.round(((rng[0] + rng[1]) / 2) / 5) * 5;
      const rawPeak = basePeak + starBump;
      const range100 = YOUTH_CAP_100[potStar - 1] || [55, 62];
      const rollRange100 = yRec.top ? [86, 95] : (YOUTH_CAP_100[rollStar - 1] || [55, 62]).map(v => v + (yRec.star ? 3 : 0));
      const estPeak = useCap100
        ? Math.min(100, Math.round((Math.round((range100[0] + range100[1]) / 10) * 5 + (yRec.star ? 3 : 0)) / 5) * 5)
        : (isRealScale ? Math.min(100, Math.round(U.toScale100(rawPeak) / 5) * 5) : Math.min(86, Math.round(rawPeak / 5) * 5));
      yRec.shownPotential = rawStar;
      yRec.estPotRange = useCap100
        ? [Math.min(96, Math.max(yRec.force, rollRange100[0])), Math.min(96, Math.max(yRec.force, rollRange100[1]))]
        : (isRealScale
          ? [Math.min(96, U.saveForce(rng[0] + starBump, true)), Math.min(96, U.saveForce(rng[1] + starBump, true))]
          : [Math.min(86, rng[0] + starBump), Math.min(86, rng[1] + starBump)]);
      yRec.estPotCap = Math.max(yRec.force, estPeak);
      if (yRow.potential === undefined || yRow.potential === null) {
        const midLeg = Math.round((rng[0] + rng[1]) / 2);
        yRec.potential = Math.max(yRec.force, useCap100 ? Math.round((range100[0] + range100[1]) / 2) : (isRealScale ? Math.min(96, U.saveForce(midLeg, true)) : midLeg));
      }
      if (yRow.potCap === undefined || yRow.potCap === null) {
        yRec.potCap = yRec.estPotCap;
        yRec.potGap = yRec.potCap - yRec.force;
      }
      youth.push(yRec);
    }

    roster.sort((a, b) => (b.force - a.force) || (b.effForce - a.effForce));
    return { roster, youth };
  }

  /**
   * Simulasi ETA mencapai PotCap berdasarkan #22061 weeklyGrowthRate & #21349 weeklyEvolve.
   */
  function estimatePeakEta(age, force, potCap, growthFrac = 0, clubLevel = 12, ctLevel = 1, declineAge = 32, opts = {}) {
    const a0 = U.safeInt(age, 20);
    const f0 = U.safeInt(force, 20);
    const cap = U.safeInt(potCap, f0);
    if (f0 >= cap || a0 >= declineAge) return null;

    const o = (opts && typeof opts === 'object') ? opts : {};
    const lv = U.clamp(U.safeInt(clubLevel, 12), 1, 25);
    const ct = U.clamp(U.safeInt(ctLevel, 1), 1, 10);
    const isRealScale = o.realScale !== undefined ? Boolean(o.realScale) : Boolean(C && C._activeRealScale);
    const fieldCurve = o.fieldCurve;

    function runSim(played, trained) {
      let curAge = a0;
      let curF = f0;
      let gf = U.clamp(U.safeNum(growthFrac, 0), -0.99, 0.99);
      let weeks = 0;
      const maxWeeks = Math.max(1, (declineAge - curAge) * 52);

      if (isRealScale && typeof U.legacyForce === 'function' && typeof U.toScale100 === 'function') {
        let curLeg = Math.max(1, Math.round(U.legacyForce(f0, true, fieldCurve)));
        const capLeg = Math.max(curLeg, Math.round(U.legacyForce(cap, true, fieldCurve)));
        while (curLeg < capLeg && curF < cap && weeks < maxWeeks) {
          const rate = U.estimateWeeklyGrowthRate(
            {
              age: curAge,
              force: curF,
              top: Boolean(o.top),
              star: Boolean(o.star),
              development: o.development || 0,
              hash: o.hash || 0,
            },
            { clubLevel: lv, ctLevel: ct, played, inTrain: trained, unhappy: Boolean(o.unhappy), country: o.country || '', realScale: true, fieldCurve }
          );
          gf += rate;
          while (gf >= 1.0 && curLeg < capLeg) {
            gf -= 1.0;
            curLeg++;
            curF = Math.min(100, Math.floor(U.toScale100(curLeg, fieldCurve) + 1e-9));
          }
          weeks++;
          if (weeks % 52 === 0) curAge++;
        }
        const reached = curF >= cap || curLeg >= capLeg;
        return {
          reached,
          endForce: reached ? cap : Math.min(cap, Math.max(f0, curF)),
          peakAge: U.roundTo(a0 + weeks / 52, 1),
          years: U.roundTo(weeks / 52, 1),
          weeks,
        };
      }

      while (curF < cap && weeks < maxWeeks) {
        const rate = U.estimateWeeklyGrowthRate(
          {
            age: curAge,
            force: curF,
            top: Boolean(o.top),
            star: Boolean(o.star),
            development: o.development || 0,
            hash: o.hash || 0,
          },
          { clubLevel: lv, ctLevel: ct, played, inTrain: trained, unhappy: Boolean(o.unhappy), country: o.country || '', realScale: false }
        );
        gf += rate;
        while (gf >= 1.0 && curF < cap) {
          gf -= 1.0;
          curF++;
        }
        weeks++;
        if (weeks % 52 === 0) curAge++;
      }
      return {
        reached: curF >= cap,
        endForce: curF,
        peakAge: U.roundTo(a0 + weeks / 52, 1),
        years: U.roundTo(weeks / 52, 1),
        weeks,
      };
    }

    return {
      train: runSim(true, true),
      normal: runSim(true, false),
    };
  }

  const PROMO_OFFSET_BY_HASH = [-34, -32, -30, -28, -26, -24, -22, -20, -18, -16];

  /**
   * Bytecode #21284 startersAverage, #21285 youthTargetForce & #21286 promotionForce:
   * Menghitung rentang Force saat promosi (sekarang atau di Dev override, mis. 100%) dalam skala save aktif.
   */
  function estimatePromotionForce(y, clubCtx = {}, avg11 = 0, devOverride = null) {
    const h = U.clamp(Math.round(U.safeNum(y && y.hash, 1)) || 1, 1, 10);
    const dev = U.clamp(
      devOverride !== null && devOverride !== undefined ? Number(devOverride) : U.safeNum(y && y.development, 50),
      0,
      100
    );
    const ctx = (clubCtx && typeof clubCtx === 'object') ? clubCtx : {};
    const div = U.safeInt(ctx.division, 1);
    let divBase;
    if (div > 0) {
      divBase = div === 1 ? 22 : (div === 2 ? 17 : (div === 3 ? 14 : 7));
    } else {
      const repTier = U.clamp(Math.round(U.safeNum(ctx.reputation, 50) / 20), 0, 5);
      divBase = repTier === 5 ? 20 : (repTier === 4 ? 15 : (repTier === 3 ? 12 : (repTier === 2 ? 7 : 5)));
    }
    if (U.countryGroup(ctx.country) === 0) divBase += 5;

    const aMin = h + Math.round((divBase + 0) * dev / 100);
    const aMax = h + Math.round((divBase + 4) * dev / 100) + (h >= 9 ? 9 : 0);
    const avg11Legacy = (ctx.avg11Legacy !== undefined && ctx.avg11Legacy !== null)
      ? Number(ctx.avg11Legacy)
      : (avg11 > 0 ? U.legacyForce(avg11) : 0);
    const targetLegacy = avg11Legacy > 0
      ? Math.round((avg11Legacy + PROMO_OFFSET_BY_HASH[h - 1]) * (0.5 + 0.5 * dev / 100))
      : 0;
    const capLegacy = (Boolean(y && y.star) || h >= 10) ? 72 : 68;
    const loLegacy = Math.min(capLegacy, Math.max(1, Math.max(aMin, targetLegacy)));
    const hiLegacy = Math.min(capLegacy, Math.max(1, Math.max(aMax, targetLegacy)));
    const lo = U.saveForce(loLegacy);
    const hi = U.saveForce(hiLegacy);
    const targetForce = targetLegacy > 0 ? U.saveForce(Math.min(capLegacy, Math.max(1, targetLegacy))) : 0;
    const cap = U.saveForce(capLegacy);
    return { lo, hi, targetForce, exact: lo === hi, cap };
  }

  // OTA 4.0.0 / e3de7030 #25618..#25622 Weak Foot Retraining (module #2231)
  function evaluateFootRetrain(player, ctLevel = 1, activeCount = 0) {
    const cfg = C.FOOT_TRAIN_CFG || {
      target: 100, maxAge: 34, baseWeeksYoung: 10, baseWeeksMid: 14, baseWeeksOld: 20, ctStep: 0.04, doubleSlotCtLevel: 5,
    };
    const p = player || {};
    const pos = String(p.pos || p.position || '').toUpperCase();
    const foot = String(p.foot || 'D').toUpperCase();
    const age = U.safeInt(p.age, 25);
    const ct = Math.max(1, U.safeInt(ctLevel, 1));
    const maxSlots = ct >= (cfg.doubleSlotCtLevel || 5) ? 2 : 1;
    const baseWeeks = age <= 23 ? cfg.baseWeeksYoung : (age <= 29 ? cfg.baseWeeksMid : cfg.baseWeeksOld);
    const ctMul = Math.max(0.5, 1 - cfg.ctStep * Math.max(0, ct - 1));
    const weeklyStep = Math.round((cfg.target / (baseWeeks * ctMul)) * 10) / 10;
    const curProgress = (typeof p.fp === 'number' && Number.isFinite(p.fp) && foot !== 'A') ? Math.max(0, p.fp) : 0;
    const weeksLeft = (foot === 'A' || p.fx)
      ? 0
      : Math.max(1, Math.ceil((cfg.target - curProgress) / (cfg.target / (baseWeeks * ctMul))));

    let blockReason = null;
    if (p.careerPlayer) blockReason = 'career';
    else if (pos === 'G') blockReason = 'keeper';
    else if (foot === 'A' || p.fx || (foot !== 'D' && foot !== 'E')) blockReason = 'both';
    else if (typeof p.fp === 'number' && foot !== 'A') blockReason = 'busy';
    else if (age > cfg.maxAge) blockReason = 'age';
    else if (U.safeInt(activeCount, 0) >= maxSlots) blockReason = 'full';

    return {
      canStart: blockReason === null,
      blockReason,
      pausedByInjury: Boolean(p.injured && typeof p.fp === 'number'),
      progress: curProgress,
      target: cfg.target,
      weeklyStep,
      weeksLeft,
      maxSlots,
      baseWeeks,
      ctMul: Math.round(ctMul * 1000) / 1000,
    };
  }

  // OTA 4.0.0 / e3de7030 #23650 Mentoring (module #2104)
  function mentorSectorOfPos(pos) {
    const p = String(pos || '').toUpperCase();
    if (p === 'G') return 'G';
    if (p === 'LD' || p === 'LE' || p === 'ZD' || p === 'ZE') return 'D';
    if (p === 'PD' || p === 'PE' || p === 'SA' || p === 'ATA') return 'A';
    return 'M';
  }

  function findMentorPairs(roster = []) {
    const cfg = C.MENTOR_CFG || { veteranMinAge: 30, youngMaxAge: 21, maxMentees: 2, bonusConst: 0.012 };
    const list = Array.isArray(roster) ? roster : [];
    const veterans = list.filter(p => p && !p.careerPlayer && U.safeInt(p.age, 0) >= cfg.veteranMinAge);
    const youngsters = list.filter(p => p && !p.careerPlayer && U.safeInt(p.age, 99) <= cfg.youngMaxAge);
    const pairs = [];
    for (const v of veterans) {
      const vSec = mentorSectorOfPos(v.pos || v.position);
      const matches = youngsters
        .filter(y => y.id !== v.id && mentorSectorOfPos(y.pos || y.position) === vSec)
        .sort((a, b) => (U.safeNum(b.potGap, 0) - U.safeNum(a.potGap, 0)) || (U.safeNum(b.potCap, 0) - U.safeNum(a.potCap, 0)))
        .slice(0, cfg.maxMentees);
      if (matches.length) {
        pairs.push({ mentor: v, sector: vSec, mentees: matches, maxMentees: cfg.maxMentees, bonusConst: cfg.bonusConst });
      }
    }
    return pairs;
  }

  LF.roster = {
    calcNetSaleProceeds,
    buildPlayerRecord,
    projectSeasonPotCap,
    classifyUserAction,
    findInternalReplacement,
    buildSquadDecision,
    attachSquadDecisions,
    extractTeamRoster,
    estimatePeakEta,
    estimatePromotionForce,
    evaluateFootRetrain,
    mentorSectorOfPos,
    findMentorPairs,
  };
})(typeof window !== 'undefined' ? window : globalThis);
