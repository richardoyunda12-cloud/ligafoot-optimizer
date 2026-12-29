/**
 * LigaFoot Optimizer Web Engine — tactics.js
 * Port eksak 1:1 dari bytecode Hermes v1.2.0 (`disasm_v9.hasm`, `economyV = 9`):
 * - Skill Stacking Matrix (#35011, #21893)
 * - RULE_SLOTS 15 Formasi (#3575, #3576), Wildcard slots 10 & 17, & Bug 3-4-3 (#34992)
 * - Fixed Sector Denominators DEF/5, MID/5, ATK/3 (#21891)
 * - isPlayerStar (#20906/#21882) & Continuous energyFactor (#21876/#35011)
 * - Team Chemistry (#21995–#22002): integration ent[0] & rhythm bitmask rx
 * - Squad Moods (#21546, #3544): starter 40%, minGames 6, injDiv 4
 * - Transfer Policy & Refusal Matrix (#23839–#23850, #23919, #24474)
 */
(function (root) {
  'use strict';

  const LF = (root.LFEngine = root.LFEngine || {});
  const C = LF.config;
  const U = LF.utils;

  // Bytecode #19854 reputationLevel: <20->0, <35->1, <50->2, <68->3, <82->4, >=82->5
  function repToLevel(rep) {
    return U.reputationLevel(rep);
  }

  /**
   * Bytecode #35011 & #21893: Evaluasi bonus skill di Match Engine v1.2.0.
   * - Mendukung kode posisi penuh: G, LD, LE, LAT, ZD, ZE, ZAG, Z, VOL, V, MC, MD, ME, MA, MO, MEI, PD, PE, SA, ATA, A.
   * - Mendukung kode skill penuh: REF, COL, SAI, DPE, PEN, DES, MAR, CAB, VEL, RES, CRU, PAS, ARM, DRI, FIN.
   * - DES+MAR di DEF tidak menumpuk (cuma +5% sekali); PAS+ARM di MID tidak menumpuk (cuma +3% sekali).
   * - GK SAI: +3% di s1, +1% di s2 (#35011).
   */
  /**
   * Bytecode #36792 (pv / sectorSkillBonus) OTA 2.1.0:
   * Evaluasi bonus skill murni berdasarkan sektor TARGET slot ('G'|'D'|'M'|'A'|'X').
   * - 'G' / 'X': 0% bonus sektor (REF/COL hanya memengaruhi keeperSaveMul #22455).
   * - 'D': (DES||MAR)+5%, VEL+2%, CAB+4%
   * - 'M': (PAS||ARM)+3%, DRI+2%
   * - 'A': VEL+2%, DRI+3%, CAB+3%
   */
  function evalSkillStackingForSector(sectorCode, s1Raw, s2Raw) {
    const sec = String(sectorCode || 'M').toUpperCase();
    const s1 = String(s1Raw || '').trim().toUpperCase();
    const s2 = String(s2Raw || '').trim().toUpperCase();
    const skills = new Set([s1, s2].filter(Boolean));
    let bonus = 1.0;
    if (sec === 'D') {
      if (skills.has('DES') || skills.has('MAR')) bonus *= 1.05;
      if (skills.has('VEL')) bonus *= 1.02;
      if (skills.has('CAB')) bonus *= 1.04;
    } else if (sec === 'M') {
      if (skills.has('PAS') || skills.has('ARM')) bonus *= 1.03;
      if (skills.has('DRI')) bonus *= 1.02;
    } else if (sec === 'A') {
      if (skills.has('VEL')) bonus *= 1.02;
      if (skills.has('DRI')) bonus *= 1.03;
      if (skills.has('CAB')) bonus *= 1.03;
    }
    return {
      mul: bonus,
      stackPct: U.roundTo((bonus - 1.0) * 100, 2),
    };
  }

  /**
   * Bytecode #35011, #21893, #36792: Evaluasi badge skill di Roster / UI.
   * - GK: REF/COL (+4% s1, +2% s2 Save), SAI (+2% s1, +1% s2 Save). Tidak menambah sector power.
   */
  const _stackInfoCache = new Map();

  function evalSkillStacking(posCode, s1Raw, s2Raw) {
    const pos = typeof posCode === 'string' ? posCode.toUpperCase() : String(posCode || 'MC').toUpperCase();
    const cat = (C.EXACT_CAT && (pos in C.EXACT_CAT)) ? C.EXACT_CAT[pos] : U.posCategory(pos);
    const s1 = s1Raw ? (typeof s1Raw === 'string' ? s1Raw.trim().toUpperCase() : String(s1Raw).trim().toUpperCase()) : '';
    const s2 = s2Raw ? (typeof s2Raw === 'string' ? s2Raw.trim().toUpperCase() : String(s2Raw).trim().toUpperCase()) : '';
    const cacheKey = `${cat}|${s1}|${s2}`;
    const cached = _stackInfoCache.get(cacheKey);
    if (cached) return cached;
    const skills = new Set([s1, s2].filter(Boolean));

    let res;
    if (cat === 0) {
      let saveBonus = 1.0;
      const notes = [];
      if (s1 === 'REF' || s1 === 'COL') {
        saveBonus += 0.04;
        notes.push(`${U.skillEn(s1)}(s1)+4%Save`);
      } else if (s1 === 'SAI') {
        saveBonus += 0.02;
        notes.push('RUS(s1)+2%Save'); // #22455 keeperSaveMul: s1 SAI = +2% save
      }
      if (s2 === 'REF' || s2 === 'COL') {
        saveBonus += 0.02;
        notes.push(`${U.skillEn(s2)}(s2)+2%Save`);
      } else if (s2 === 'SAI') {
        saveBonus += 0.01;
        notes.push('RUS(s2)+1%Save'); // #22455 keeperSaveMul: s2 SAI = +1% save
      }
      if (skills.has('DPE') || skills.has('PEN')) notes.push('PEN(+8% penalti)');
      const pct = U.roundTo((saveBonus - 1.0) * 100, 2);
      const grade = pct >= 5.0 ? 'GOD' : (pct >= 3.0 ? 'GOOD' : 'STD');
      res = { stackPct: pct, pct, grade, nonStack: false, note: notes.join(' ') || 'Standar' };
    } else if (cat === 1 || cat === 2) {
      const nonStack = (skills.has('DES') && skills.has('MAR')) || (s1 && s2 && s1 === s2);
      let bonus = 1.0;
      const notes = [];
      if (skills.has('DES') || skills.has('MAR')) {
        bonus *= 1.05;
        notes.push('TCK/MRK+5%');
      }
      if (skills.has('CAB')) {
        bonus *= 1.04;
        notes.push('HDG+4%');
      }
      if (skills.has('VEL')) {
        bonus *= 1.02;
        notes.push('PAC+2%');
      }
      if (skills.has('RES')) notes.push('STA(kurangi kuras energi)');
      if (skills.has('CRU') && cat === 1) notes.push('CRS(Corner)');
      const pct = U.roundTo((bonus - 1.0) * 100, 2);
      if (nonStack) {
        res = { stackPct: pct, pct, grade: 'NON-STACK', nonStack: true, note: 'TCK+MRK tidak stack (cuma +5%)' };
      } else {
        const grade = (pct >= 7.0 || (pct >= 5.0 && skills.has('RES'))) ? 'GOD' : (pct >= 4.0 ? 'GOOD' : 'STD');
        res = { stackPct: pct, pct, grade, nonStack: false, note: notes.join(' ') || 'Standar' };
      }
    } else if (cat === 3) {
      const nonStack = (skills.has('PAS') && skills.has('ARM')) || (s1 && s2 && s1 === s2);
      let bonus = 1.0;
      const notes = [];
      if (skills.has('PAS') || skills.has('ARM')) {
        bonus *= 1.03;
        notes.push('PAS/PLY+3%');
      }
      if (skills.has('DRI')) {
        bonus *= 1.02;
        notes.push('DRI+2%');
      }
      // #35011: DES/MAR di MID tidak menambah sector power +2%
      if (skills.has('RES')) notes.push('STA(kurangi kuras energi)');
      if (skills.has('FIN')) notes.push('FIN(+5% konv)');
      const pct = U.roundTo((bonus - 1.0) * 100, 2);
      if (nonStack) {
        res = { stackPct: pct, pct, grade: 'NON-STACK', nonStack: true, note: 'PAS+PLY tidak stack (cuma +3%)' };
      } else {
        const grade = (pct >= 5.0 || (pct >= 3.0 && skills.has('RES'))) ? 'GOD' : (pct >= 3.0 ? 'GOOD' : 'STD');
        res = { stackPct: pct, pct, grade, nonStack: false, note: notes.join(' ') || 'Standar' };
      }
    } else {
      // cat === 4: Penyerang / Sayap (PD, PE, SA, ATA, A)
      // #35201: DRI+3%, CAB+3%, VEL+2% pada ATK; FIN memberi 0% sector bonus (+5% konversi di #21833 & +4 bobot shooter di #21835)
      const nonStack = Boolean(s1 && s2 && s1 === s2);
      let bonus = 1.0;
      const notes = [];
      if (skills.has('DRI')) { bonus *= 1.03; notes.push('DRI+3%'); }
      if (skills.has('CAB')) { bonus *= 1.03; notes.push('HDG+3%'); }
      if (skills.has('VEL')) { bonus *= 1.02; notes.push('PAC+2%'); }
      if (skills.has('FIN')) { notes.push('FIN(+5% konv & +4 tembak)'); }
      if (skills.has('RES')) notes.push('STA(kurangi kuras energi)');
      if (skills.has('CRU')) notes.push('CRS(Corner)');
      const pct = U.roundTo((bonus - 1.0) * 100, 2);
      const grade = nonStack ? 'NON-STACK' : ((pct >= 5.0 || (pct >= 3.0 && skills.has('FIN'))) ? 'GOD' : (pct >= 3.0 ? 'GOOD' : 'STD'));
      res = { stackPct: pct, pct, grade, nonStack, note: notes.join(' ') || 'Standar' };
    }
    _stackInfoCache.set(cacheKey, res);
    return res;
  }

  // Bytecode #21995–#22002: Team Chemistry (integration ent[0] & rhythm bitmask rx)
  function integrationOf(p) {
    if (p && Array.isArray(p.ent) && p.ent.length >= 1) {
      return U.clamp(U.safeNum(p.ent[0], 100), 0, 100);
    }
    if (p && typeof p.integration === 'number') {
      return U.clamp(p.integration, 0, 100);
    }
    return 100;
  }

  function rhythmOf(p) {
    const rawRx = (p && p.rx !== undefined && p.rx !== null) ? U.safeInt(p.rx, 7) : 7;
    const m = rawRx & 7;
    return ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1)) / 3.0;
  }

  function teamChemistry(xiPlayers) {
    const list = Array.isArray(xiPlayers) ? xiPlayers : [];
    if (!list.length) return 100;
    let sumInt = 0;
    let sumRhy = 0;
    for (const item of list) {
      const p = (item && item.player) ? item.player : item;
      sumInt += integrationOf(p);
      sumRhy += rhythmOf(p);
    }
    const avgInt = sumInt / list.length;
    const avgRhy = sumRhy / list.length;
    return Math.max(0, Math.round(avgInt - 10.0 * (1.0 - avgRhy)));
  }

  function chemistryMul(chem) {
    return 1.0 - 0.06 * (1.0 - U.clamp(U.safeNum(chem, 100), 0, 100) / 100.0);
  }

  function arriveAtClubInit(ctLevel = 1, sameNationality = false) {
    const ctFrac = (U.clamp(U.safeInt(ctLevel, 1), 1, 10) - 1) / 9.0;
    return Math.round(Math.min(95, 50 + 25 * ctFrac + (sameNationality ? 10 : 0)));
  }

  /**
   * Bytecode #21754, #21757 & #3726: Simulasi `squadMoods` v1.2.0:
   * - Tier natural (hanya pemain fit !injured && !suspended, serta age > 19):
   *   - Tier 2 (natural starter, 40%): Top 1 GK + Top 10 Outfield
   *   - Tier 1 (natural sub, 8%): Outfield indeks 10..16 (7 pemain berikutnya) dengan age > 19
   *   - Tier 0 (0%, kebal di mode auto): sisanya, termasuk pemain dengan age <= 19!
   * - Role eksplisit: roleSore / 'starter' -> 40%; 'rotation' -> cap Math.min(tier, 1) (8%);
   *   'youth' -> 0% jika age<=19 else cap Math.min(tier, 1); 'reserve' -> 0% (kecuali roleSore=true di save)
   * - moodFrom: [baseTeamGames, baseSeasonMinutes, baseGamesPlayed] dikurangkan dari teamGames & seasonMinutes
   * - lockerRoomHit (#21831): min(0.04, max(0, unhappyCount - 3) * 0.01) -> baru aktif di >= 4 unhappy!
   */
  const AI_UNHAPPY_ENTRY = Object.freeze({ mood: 'unhappy' });

  function computeSquadMoodsV9(roster, isAiTeam = false, explicitTeamGames = null) {
    if (!roster || !roster.length) {
      return { moods: {}, unhappyCount: 0, lockerHit: 0.0, teamGames: 0 };
    }

    let computedTeamGames = 0;
    for (let i = 0; i < roster.length; i++) {
      const rp = roster[i];
      const gp = rp.gamesPlayed ? Math.trunc(rp.gamesPlayed) : 0;
      const sm = rp.seasonMinutes ? Math.ceil(rp.seasonMinutes / 90.0) : 0;
      const g = gp > sm ? gp : sm;
      if (g > computedTeamGames) computedTeamGames = g;
    }
    const teamGames = explicitTeamGames !== null && explicitTeamGames !== undefined
      ? Math.max(0, U.safeInt(explicitTeamGames, 0))
      : computedTeamGames;

    // Fast path untuk tim AI saat teamGames < 6: hanya raiseSore yang dapat membuat unhappy
    if (isAiTeam && teamGames < 6) {
      const moods = {};
      let unhappyCount = 0;
      for (let i = 0; i < roster.length; i++) {
        const p = roster[i];
        if (p && p.raiseSore) {
          moods[p.id] = AI_UNHAPPY_ENTRY;
          unhappyCount++;
        }
      }
      const lockerHit = unhappyCount >= C.LOCKER_UNHAPPY_MIN
        ? Math.min(C.LOCKER_HIT_CAP, (unhappyCount - (C.LOCKER_UNHAPPY_MIN - 1)) * C.LOCKER_HIT_PER_PLAYER)
        : 0.0;
      return { moods, unhappyCount, lockerHit, teamGames };
    }

    const idCmp = (a, b) => (a < b ? -1 : (a > b ? 1 : 0));
    const availGks = roster
      .filter(p => !p.injured && !p.suspended && p.pos === 'G')
      .sort((a, b) => (b.force - a.force) || idCmp(String(a.id), String(b.id)));
    const availOutfield = roster
      .filter(p => !p.injured && !p.suspended && p.pos !== 'G')
      .sort((a, b) => (b.force - a.force) || idCmp(String(a.id), String(b.id)));

    const tier2Ids = new Set();
    if (availGks.length > 0) tier2Ids.add(availGks[0].id);
    for (let i = 0; i < availOutfield.length && i < 10; i++) tier2Ids.add(availOutfield[i].id);

    const tier1Ids = new Set();
    for (let i = 10; i < availOutfield.length && i < 17; i++) {
      if ((availOutfield[i].age || 20) > 19) tier1Ids.add(availOutfield[i].id);
    }

    const moods = {};
    let unhappyCount = 0;

    for (const p of roster) {
      const pid = p.id;
      const naturalStarter = tier2Ids.has(pid);
      const naturalSub = tier1Ids.has(pid);

      let tier = 0;
      if ((p.age || 20) > 19) {
        if (naturalStarter) tier = 2;
        else if (naturalSub) tier = 1;
      }

      const role = String(p.squadRole || 'auto').toLowerCase();
      const mf = (Array.isArray(p.moodFrom) && p.moodFrom.length >= 2) ? p.moodFrom : null;
      const baseGames = mf ? Math.min(teamGames, Math.max(0, U.safeInt(mf[0], 0))) : 0;
      const baseMins = mf ? Math.max(0, U.safeNum(mf[1], 0)) : 0;
      const minsNow = Math.max(0, Math.round(U.safeNum(p.seasonMinutes, 0) - baseMins));
      const injDays = U.safeInt(p.seasonInjuryDays, 0);
      const injGames = Math.floor(injDays / 4); // #3726 injuryDaysPerGame = 4
      const remGames = Math.max(0, teamGames - baseGames);
      const effGames = Math.max(0, remGames - Math.min(remGames, injGames));
      const minRatio = effGames > 0 ? (minsNow / (effGames * 90.0)) : 1.0;

      const roleSore = Boolean(p.roleSore);
      const raiseSore = Boolean(p.raiseSore);
      const mc = C.MOOD_CFG || {};
      const natStarterQuota = mc.starterQuota !== undefined ? mc.starterQuota : 0.25;
      const expStarterQuota = mc.explicitStarterQuota !== undefined ? mc.explicitStarterQuota : 0.40;
      const youngQuota = mc.youngQuota !== undefined ? mc.youngQuota : 0.08;
      let reqRatio = 0.0;
      let immune = false;
      let reason = 'Aman';

      if (p.injured || p.suspended) {
        immune = true;
        if (!isAiTeam) reason = p.injured ? 'Cedera (kebal sementara)' : 'Skorsing';
      } else if (roleSore) {
        reqRatio = expStarterQuota;
        if (!isAiTeam) reason = 'Menolak turun role (roleSore, wajib 40% menit)';
      } else if (role === 'starter') {
        reqRatio = expStarterQuota;
      } else if (role === 'reserve') {
        immune = true;
        reqRatio = 0.0;
        if (!isAiTeam) reason = 'Role Reserve (Kebal Unhappy)';
      } else if (role === 'rotation') {
        const rotTier = Math.min(tier, 1);
        if (rotTier >= 1) {
          reqRatio = youngQuota;
        } else {
          immune = true;
          reqRatio = 0.0;
          if (!isAiTeam) reason = 'Role Rotation (Kebal Unhappy)';
        }
      } else if (role === 'youth') {
        reqRatio = (p.age || 20) <= 19 ? 0.0 : (Math.min(tier, 1) >= 1 ? youngQuota : 0.0);
        if (reqRatio === 0.0) immune = true;
      } else {
        if (tier === 2) reqRatio = natStarterQuota;
        else if (tier === 1) reqRatio = youngQuota;
        else {
          reqRatio = 0.0;
          immune = true;
        }
      }

      let mood = 'ok';
      let nearQuota = false;
      const isUnhappyCond = !immune && teamGames >= 6 && effGames >= 6 && reqRatio > 0 && minRatio < reqRatio;

      if (isAiTeam) {
        if (isUnhappyCond || raiseSore) {
          moods[pid] = AI_UNHAPPY_ENTRY;
          unhappyCount++;
        }
        continue;
      }

      const minsReq = Math.ceil(reqRatio * effGames * 90);
      const minsDeficit = Math.max(0, minsReq - minsNow);
      const gamesDeficit = Math.ceil(minsDeficit / 90.0);

      if (isUnhappyCond) {
        mood = 'unhappy';
        unhappyCount++;
        reason = `Menit kurang (${Math.round(minRatio * 100)}% < ${Math.round(reqRatio * 100)}%, kurang ${minsDeficit} mnt / ~${gamesDeficit} laga)`;
      } else if (!immune && teamGames >= 6 && effGames >= 6 && (
        (tier === 2 && minRatio >= (mc.happyTop || 0.60))
        || (tier === 1 && minRatio >= (mc.happySub || 0.35))
        || (tier === 0 && minRatio >= (mc.happyRes || 0.15))
      )) {
        mood = 'happy';
        reason = `Bahagia (${Math.round(minRatio * 100)}% menit main)`;
      } else if (!immune && teamGames >= 6 && effGames >= 6 && reqRatio > 0 && minRatio < reqRatio + 0.05) {
        nearQuota = true;
        reason = `Ambang batas menit (${Math.round(minRatio * 100)}% / target ${Math.round(reqRatio * 100)}%)`;
      }

      // OTA 2.1.0 (#22494 squadMoods & #25354 answerRaise): tolak minta naik gaji -> p.raiseSore memaksa UNHAPPY
      if (raiseSore) {
        if (mood !== 'unhappy') {
          mood = 'unhappy';
          unhappyCount++;
          nearQuota = false;
          reason = 'Kecewa kenaikan gaji ditolak (raiseSore — UNHAPPY)';
        } else {
          reason = `raiseSore · ${reason}`;
        }
      }

      moods[pid] = {
        mood,
        nearQuota,
        tier,
        minPct: U.roundTo(minRatio * 100.0, 1),
        reqPct: U.roundTo(reqRatio * 100.0, 1),
        immune,
        roleSore,
        raiseSore,
        effGames,
        minsNow,
        minsReq,
        minsDeficit,
        gamesDeficit,
        reason,
      };
    }

    // #21831 lockerRoomHit: min(0.04, max(0, unhappyCount - 3) * 0.01)
    let lockerHit = 0.0;
    if (unhappyCount >= C.LOCKER_UNHAPPY_MIN) {
      lockerHit = Math.min(C.LOCKER_HIT_CAP, Math.max(0, unhappyCount - (C.LOCKER_UNHAPPY_MIN - 1)) * C.LOCKER_HIT_PER_PLAYER);
    }

    return {
      moods,
      unhappyCount,
      lockerHit: U.roundTo(lockerHit, 4),
      teamGames,
    };
  }

  // ==================== OTA 3.0.0: POSITION ADAPTATION & PLAY STYLE FX ====================

  function normalizeStyleKey(style) {
    const raw = String(style || 'balanced').trim();
    const low = raw.toLowerCase().replace(/[\s_-]+/g, '');
    if (low === 'possession' || low === 'posse') return 'possession';
    if (low === 'vertical' || low === 'verticaltika') return 'vertical';
    if (low === 'direct' || low === 'direto' || low === 'longball') return 'direct';
    if (low === 'highpress' || low === 'pressaoalta' || low === 'gegenpress') return 'highPress';
    if (low === 'counterpress' || low === 'contrapressao') return 'counterPress';
    if (low === 'lowblock' || low === 'blocobaixo' || low === 'parkbus') return 'lowBlock';
    if (low.includes('counter') || low.includes('balik') || low.includes('contra')) return 'counter';
    if (low.includes('off') || low.includes('serang') || low.includes('ofensiv')) return 'offensive';
    if (low.includes('def') || low.includes('bertahan')) return 'defensive';
    return 'balanced';
  }

  function styleDisplayLabel(styleOrKey) {
    const key = normalizeStyleKey(styleOrKey);
    return (C.PLAY_STYLE_LABELS && C.PLAY_STYLE_LABELS[key]) || 'Balanced';
  }

  /**
   * Bytecode OTA 3.0.0 styleFx (#24078 / #42681 / #59244):
   * - fit = fit[0] + (fit[1] - fit[0]) * min(1, matchRatio / fit[2])
   * - energy = energy > 0 ? 1 + energy * (1 - 0.5 * resRatio) : 1 + energy
   * - card = 1 + cfg.card
   */
  function styleFx(style, xiPlayers = []) {
    const key = normalizeStyleKey(style);
    const label = styleDisplayLabel(key);
    const cfg = C.STYLE_EFFECTS && C.STYLE_EFFECTS[key];
    if (!cfg) {
      return { key, label, fit: 1.0, matchRatio: 0.0, resRatio: 0.0, energy: 1.0, card: 1.0, isNew: false };
    }
    const rawList = Array.isArray(xiPlayers) ? xiPlayers : [];
    const out = rawList
      .map(x => (x && x.player ? x.player : x))
      .filter(p => p && String(p.pos || '').toUpperCase() !== 'G');
    if (!out.length) {
      return {
        key,
        label: cfg.label || label,
        fit: cfg.fit[0],
        matchRatio: 0.0,
        resRatio: 0.0,
        energy: U.roundTo(1.0 + cfg.energy, 3),
        card: U.roundTo(1.0 + cfg.card, 3),
        isNew: true,
      };
    }
    const matchCnt = out.filter(p => cfg.skills.some(sk => p.s1 === sk || p.s2 === sk)).length;
    const matchRatio = matchCnt / out.length;
    const fitSpan = cfg.fit[1] - cfg.fit[0];
    const fit = cfg.fit[0] + fitSpan * Math.min(1.0, matchRatio / Math.max(0.01, cfg.fit[2]));
    const resCnt = out.filter(p => p.s1 === 'RES' || p.s2 === 'RES').length;
    const resRatio = resCnt / out.length;
    const energy = cfg.energy > 0
      ? (1.0 + cfg.energy * (1.0 - 0.5 * resRatio))
      : (1.0 + cfg.energy);
    const card = 1.0 + cfg.card;
    return {
      key,
      label: cfg.label || label,
      fit: U.roundTo(fit, 3),
      matchRatio: U.roundTo(matchRatio, 3),
      resRatio: U.roundTo(resRatio, 3),
      energy: U.roundTo(energy, 3),
      card: U.roundTo(card, 3),
      isNew: true,
    };
  }

  function adaptSlots(ctLevel = 1) {
    return U.safeInt(ctLevel, 1) >= 5 ? 2 : 1;
  }

  function adaptedPos(p) {
    if (!p || !p.ap) return null;
    return U.safeNum(p.apv, 0) >= (C.ADAPT_DONE || 100) ? String(p.ap).trim().toUpperCase() : null;
  }

  function adaptingPos(p) {
    if (!p || !p.ap) return null;
    return U.safeNum(p.apv, 0) < (C.ADAPT_DONE || 100) ? String(p.ap).trim().toUpperCase() : null;
  }

  function adaptStage(p) {
    if (!p || !p.ap) return null;
    const v = U.safeNum(p.apv, 0);
    if (v >= (C.ADAPT_DONE || 100)) return 'done';
    if (v >= (C.ADAPT_MID_AT || 34)) return 'mid';
    return 'start';
  }

  function adaptWeeklyGain(p, targetPos, ctLevel = 1) {
    if (!p || !targetPos) return 0;
    const fromPos = String(p.pos || '').toUpperCase();
    const toPos = String(targetPos || '').toUpperCase();
    const pairTbl = C.ADAPT_PAIRS && C.ADAPT_PAIRS[fromPos];
    const diff = pairTbl ? pairTbl[toPos] : null;
    if (!diff) return 0;
    const weeksMap = C.ADAPT_DIFF_WEEKS || { 1: 8, 2: 14 };
    const base = 100.0 / (weeksMap[diff] || 14);
    const age = U.safeNum(p.age, 24);
    const ageMul = age <= 20 ? 1.5 : age <= 23 ? 1.3 : age <= 27 ? 1.0 : age <= 30 ? 0.8 : age <= 33 ? 0.6 : 0.45;
    const helpers = (C.ADAPT_HELPERS && C.ADAPT_HELPERS[toPos]) || [];
    const matches = (helpers.includes(p.s1) ? 1 : 0) + (helpers.includes(p.s2) ? 1 : 0);
    const skillMul = matches === 0 ? 1.0 : (matches === 1 ? 1.25 : 1.5);
    const ctMul = 1.0 + (C.ADAPT_CT_BONUS || 0.04) * (Math.max(1, U.safeInt(ctLevel, 1)) - 1);
    return U.roundTo(base * ageMul * skillMul * ctMul, 2);
  }

  function adaptWeeksLeft(p, targetPos = null, ctLevel = 1) {
    if (!p) return 99;
    const toPos = String(targetPos || p.ap || '').toUpperCase();
    if (!toPos) return 99;
    const curV = (p.ap && String(p.ap).toUpperCase() === toPos) ? U.safeNum(p.apv, 0) : 0;
    const rem = Math.max(0, (C.ADAPT_DONE || 100) - curV);
    if (rem <= 0) return 0;
    const g = adaptWeeklyGain(p, toPos, ctLevel);
    return g > 0 ? Math.max(1, Math.ceil(rem / g)) : 99;
  }

  // Bytecode #21987 startAdapt: pair / same / done / full (no age gate to start; adaptWeekStep pauses while injured)
  function canAdaptReason(p, targetPos, ctLevel = 1, busyCount = 0) {
    if (!p || !targetPos) return { ok: false, code: 'pair', reason: 'Posisi tujuan tidak valid' };
    const fromPos = String(p.pos || '').toUpperCase();
    const toPos = String(targetPos || '').toUpperCase();
    const pairs = C.ADAPT_PAIRS && C.ADAPT_PAIRS[fromPos];
    if (!pairs || !pairs[toPos]) return { ok: false, code: 'pair', reason: `${U.posEn(fromPos)} tidak bisa adaptasi ke ${U.posEn(toPos)}` };
    const apCur = p.ap ? String(p.ap).toUpperCase() : '';
    const apvCur = U.safeNum(p.apv, 0);
    if (apCur === toPos) {
      if (apvCur >= (C.ADAPT_DONE || 100)) return { ok: false, code: 'done', reason: `Sudah selesai adaptasi ke ${U.posEn(toPos)}` };
      return { ok: false, code: 'same', reason: `Sedang adaptasi ke ${U.posEn(toPos)}` };
    }
    if (apCur && apvCur < (C.ADAPT_DONE || 100)) return { ok: false, code: 'busy', reason: `Sedang adaptasi ${U.posEn(apCur)} (${Math.round(apvCur)}%)` };
    const slots = adaptSlots(ctLevel);
    if (busyCount >= slots) return { ok: false, code: 'full', reason: `Slot adaptasi penuh (${busyCount}/${slots})` };
    return { ok: true, code: null, reason: p.injured ? 'Bisa mulai, namun progres mingguan dijeda selama cedera' : 'Memenuhi syarat' };
  }

  // Bytecode #18655 & #23078..#23092: Skill Training (pool posisi, tanpa skillQueue, jeda saat cedera)
  function getSkillPoolForPosition(pos) {
    const u = String(pos || '').trim().toUpperCase();
    const pools = C.POSITION_SKILL_POOLS || {};
    if (u && Array.isArray(pools[u])) return pools[u].slice();
    if (u === 'G') return (C.GK_SKILLS || ['COL', 'REF', 'SAI', 'DPE']).slice();
    return (C.FIELD_SKILLS || ['FIN', 'PAS', 'DES', 'MAR', 'CAB', 'CRU', 'DRI', 'ARM', 'VEL', 'RES']).slice();
  }

  function skillSlots(ctLevel = 1) {
    return U.safeInt(ctLevel, 1) >= 5 ? 2 : 1;
  }

  function skillWeeklyGain(p, ctLevel = 1) {
    if (!p) return 0;
    const age = U.safeNum(p.age, 25);
    const bw = C.SKILL_BASE_WEEKS || { young: 8, mid: 10, old: 14 };
    const baseWeeks = age <= 23 ? (bw.young || 8) : (age <= 29 ? (bw.mid || 10) : (bw.old || 14));
    const slope = C.SKILL_CT_BONUS !== undefined ? C.SKILL_CT_BONUS : 0.04;
    const factor = Math.max(0.5, 1 - slope * Math.max(0, U.safeInt(ctLevel, 1) - 1));
    return U.roundTo((C.SKILL_TRAIN_DONE || 100) / (baseWeeks * factor), 2);
  }

  function skillWeeksLeft(p, ctLevel = 1) {
    if (!p || !p.sk) return 0;
    const cur = U.safeNum(p.skv, 0);
    const rem = Math.max(0, (C.SKILL_TRAIN_DONE || 100) - cur);
    if (rem <= 0) return 0;
    const g = skillWeeklyGain(p, ctLevel);
    return g > 0 ? Math.max(1, Math.ceil(rem / g)) : 99;
  }

  function estimateNewSkillWeeks(p, ctLevel = 1) {
    if (!p) return 0;
    const g = skillWeeklyGain(p, ctLevel);
    return g > 0 ? Math.max(1, Math.ceil((C.SKILL_TRAIN_DONE || 100) / g)) : 99;
  }

  function canStartSkillReason(p, ctLevel = 1, busyCount = 0, currentSeason = null, targetSkill = null, slot = 1) {
    if (!p) return { ok: false, code: 'pool', reason: 'Data pemain tidak valid' };
    if (p.sk) return { ok: false, code: 'busy', reason: `Sedang melatih skill ${U.skillEn(p.sk)} (${Math.round(p.skv || 0)}%)` };
    const age = U.safeNum(p.age, 25);
    const maxAge = C.SKILL_TRAIN_MAX_AGE || 33;
    if (age > maxAge) return { ok: false, code: 'age', reason: `Usia ${age} thn > batas ${maxAge} thn` };
    if (currentSeason !== null && p.skn !== null && p.skn !== undefined && Number(p.skn) === Number(currentSeason)) {
      return { ok: false, code: 'season', reason: `Sudah ganti skill musim ini (M${currentSeason})` };
    }
    const tgt = targetSkill ? String(targetSkill).trim().toUpperCase() : '';
    const s1 = String(p.s1 || p.skill1 || '').trim().toUpperCase();
    const s2 = String(p.s2 || p.skill2 || '').trim().toUpperCase();
    if (tgt && (tgt === s1 || tgt === s2)) {
      return { ok: false, code: 'same', reason: `Sudah memiliki skill ${U.skillEn(tgt)}` };
    }
    if (tgt) {
      const pool = getSkillPoolForPosition(p.pos);
      if (!pool.includes(tgt)) {
        return {
          ok: false,
          code: 'pool',
          reason: `${U.skillEn(tgt)} tidak masuk pool latihan posisi ${U.posEn(p.pos || 'MC')}`,
        };
      }
    }
    if (slot !== 1 && slot !== 2) return { ok: false, code: 'pool', reason: 'Slot skill harus 1 atau 2' };
    const slots = skillSlots(ctLevel);
    if (busyCount >= slots) return { ok: false, code: 'full', reason: `Slot skill penuh (${busyCount}/${slots})` };
    return { ok: true, code: null, reason: p.injured ? 'Bisa mulai, namun progres dijeda selama cedera' : 'Memenuhi syarat' };
  }

  function checkSkillPlanStatus(p, ctLevel = 1, busyCount = 0, currentSeason = null, targetSkill = null, slot = 1) {
    const chk = canStartSkillReason(p, ctLevel, busyCount, currentSeason, targetSkill, slot);
    let planGroup = 'unavailable';
    if (chk.ok) planGroup = 'startable';
    else if (chk.code === 'busy' || chk.code === 'season' || chk.code === 'full') planGroup = 'planned';
    return { ...chk, planGroup };
  }

  function recommendPositionAdaptations(roster, activeFormation = '4-3-3', ctLevel = 1, holePositions = []) {
    const spec = resolveFormationSpec(activeFormation);
    const formPosSet = new Set(spec.slots || []);
    const holeSet = new Set(holePositions || []);
    const posCounts = {};
    for (const p of (roster || [])) {
      posCounts[p.pos] = (posCounts[p.pos] || 0) + 1;
      const apDone = adaptedPos(p);
      if (apDone) posCounts[apDone] = (posCounts[apDone] || 0) + 1;
    }

    const cands = [];
    for (const p of (roster || [])) {
      if (!p || p.pos === 'G' || p.injured || p.ap || (p.age || 25) > 29) continue;
      const pairs = C.ADAPT_PAIRS && C.ADAPT_PAIRS[p.pos];
      if (!pairs) continue;
      for (const [toPos, diff] of Object.entries(pairs)) {
        const weeklyGain = adaptWeeklyGain(p, toPos, ctLevel);
        if (weeklyGain <= 0) continue;
        const weeksEst = adaptWeeksLeft(p, toPos, ctLevel);
        const helpers = (C.ADAPT_HELPERS && C.ADAPT_HELPERS[toPos]) || [];
        const helperMatches = (helpers.includes(p.s1) ? 1 : 0) + (helpers.includes(p.s2) ? 1 : 0);
        const fillsHole = holeSet.has(toPos);
        const inForm = formPosSet.has(toPos);
        const thinDepth = (posCounts[toPos] || 0) < 2;
        const unlocksOtherFlank = (p.pos === 'LD' && toPos === 'LE') || (p.pos === 'LE' && toPos === 'LD') || (p.pos === 'PD' && toPos === 'PE') || (p.pos === 'PE' && toPos === 'PD');
        let score = (p.force || 20) * 1.1 + Math.max(0, (p.potCap || p.force) - p.force) * 0.6 + weeklyGain * 1.4 + helperMatches * 4.0;
        if (fillsHole) score += 18.0;
        else if (inForm && thinDepth) score += 10.0;
        else if (inForm) score += 4.0;
        if (unlocksOtherFlank && p.foot === 'A') score += 8.0;
        if (diff === 1) score += 3.0;
        const whyParts = [];
        if (fillsHole) whyParts.push(`Tutup lubang ${U.posEn(toPos)}`);
        else if (inForm) whyParts.push(`Pelapis formasi ${U.posEn(toPos)}`);
        if (helperMatches > 0) whyParts.push(`${helperMatches} skill cocok (+${helperMatches === 2 ? 50 : 25}%)`);
        if (p.foot === 'A' && (toPos === 'LD' || toPos === 'LE')) whyParts.push('Kaki Both (0% penalti)');
        cands.push({
          id: p.id,
          name: p.name,
          pos: p.pos,
          targetPos: toPos,
          age: p.age,
          force: p.force,
          potCap: p.potCap,
          diff,
          weeklyGain,
          weeksEst,
          helperMatches,
          fillsHole,
          score: U.roundTo(score, 1),
          reason: whyParts.join(' · ') || `Adaptasi Tier ${diff}`,
        });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const seenPid = new Set();
    const out = [];
    for (const c of cands) {
      if (seenPid.has(c.id)) continue;
      seenPid.add(c.id);
      out.push(c);
      if (out.length >= 6) break;
    }
    return out;
  }

  function basePosCompatFactor(playerPos, targetSlot, ruleId = null) {
    if (ruleId !== null && ruleId !== undefined && C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[ruleId]) {
      const ri = C.RULE_SLOT_INFO[ruleId];
      if (ri.wildcard) {
        return 1.00; // #3639: Slot 10 & 17 wildcard (category: null) menerima pemain tanpa penalti OOP
      }
      if (ri.cat === 0 || targetSlot === 'G') {
        return playerPos === 'G' ? 1.00 : 0.70;
      }
      if (playerPos === 'G') {
        return 0.70;
      }
      if (Array.isArray(ri.exact) && ri.exact.includes(playerPos)) {
        return 1.00;
      }
      const pCat5 = (C.EXACT_CAT && (playerPos in C.EXACT_CAT)) ? C.EXACT_CAT[playerPos] : U.posCategory(playerPos);
      return pCat5 === ri.cat ? 1.00 : 0.70;
    }
    if (targetSlot === 'G') {
      return playerPos === 'G' ? 1.00 : 0.70;
    }
    if (playerPos === 'G') {
      return 0.70;
    }
    if (playerPos === targetSlot) {
      return 1.00;
    }
    const pCat5 = (C.EXACT_CAT && (playerPos in C.EXACT_CAT)) ? C.EXACT_CAT[playerPos] : U.posCategory(playerPos);
    const tCat5 = (C.EXACT_CAT && (targetSlot in C.EXACT_CAT)) ? C.EXACT_CAT[targetSlot] : U.posCategory(targetSlot);
    return pCat5 === tCat5 ? 1.00 : 0.70;
  }

  // Bytecode #21826 + OTA 3.0.0 Position Adaptation:
  // apv >= 100 -> compat penuh (1.00); 34 <= apv < 100 -> partial mul (0.85) pada target posisi adaptasi.
  function slotCompatFactor(playerPos, targetSlot, ruleId = null, playerObj = null) {
    const base = basePosCompatFactor(playerPos, targetSlot, ruleId);
    if (base >= 1.00 || !playerObj) return base;
    const apDone = adaptedPos(playerObj);
    if (apDone && basePosCompatFactor(apDone, targetSlot, ruleId) >= 1.00) {
      return 1.00;
    }
    if (adaptStage(playerObj) === 'mid') {
      const apMid = adaptingPos(playerObj);
      if (apMid && basePosCompatFactor(apMid, targetSlot, ruleId) >= 1.00) {
        return Math.max(base, C.ADAPT_PARTIAL_MUL || 0.85);
      }
    }
    return base;
  }

  function isPlayerStar(p) {
    return Boolean(p && (p.star || p.top || p.starAwarded));
  }

  function normalizeSlotCode(pos) {
    const u = String(pos || '').toUpperCase();
    if (u === 'A') return 'ATA';
    if (u === 'Z') return 'ZD';
    if (u === 'V') return 'VOL';
    if (u === 'MO') return 'MA';
    return u;
  }

  /**
   * Bytecode #21807, #21813, #21826, #35201: Evaluasi kontribusi efektif pemain pada slot formasi.
   */
  /**
   * Evaluasi kontribusi pertandingan dari entryValue dan skill sektor.
   * - Skill stacking dihitung dari sektor TARGET slot (bukan posisi alami pemain).
   * - isPlayerStar dicek sebelum p.top -> starMul = 1.05 (rep >= 70) / 1.02.
   * - humanBoost = isHuman ? 1.05 : 1.00 (berlaku flat untuk tim user saja, tidak digate OOP).
   */
  function evalPlayerForSlot(p, targetSlot, includeEnergy = true, repLevel = 3, ruleId = null, isHuman = true) {
    const compat = slotCompatFactor(p.pos, targetSlot, ruleId, p);

    // Native wrongFoot applies only to fullback slots, outside the OOP branch.
    let wrongFoot = false;
    const fallbackFoot = ['LE', 'ZE', 'ME', 'PE'].includes(String(p.pos || '').toUpperCase()) ? 'E' : 'D';
    const foot = String(p.foot || fallbackFoot).toUpperCase();
    let checkSide = null;
    const ri = (ruleId !== null && ruleId !== undefined && C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[ruleId])
      ? C.RULE_SLOT_INFO[ruleId] : null;
    if (ri) {
      if (!ri.wildcard && ri.cat === 1 && ri.sec === 'D') checkSide = ri.side;
    } else if (targetSlot === 'LD') {
      checkSide = 'D';
    } else if (targetSlot === 'LE') {
      checkSide = 'E';
    }
    if (compat >= 1 && checkSide === 'D' && foot !== 'D' && foot !== 'A') wrongFoot = true;
    else if (compat >= 1 && checkSide === 'E' && foot !== 'E' && foot !== 'A') wrongFoot = true;
    const footMul = wrongFoot ? 0.95 : 1.00;

    // #36792: skill bonus dihitung berdasarkan sektor TARGET slot ('G'|'D'|'M'|'A'|'X')
    let targetSec = ri ? ri.sec : null;
    if (!targetSec) {
      const tCat5 = (C.EXACT_CAT && (targetSlot in C.EXACT_CAT)) ? C.EXACT_CAT[targetSlot] : U.posCategory(targetSlot);
      targetSec = tCat5 === 0 ? 'G' : (tCat5 <= 2 ? 'D' : (tCat5 === 3 ? 'M' : 'A'));
    }
    const stackBonus = evalSkillStackingForSector(targetSec, p.s1, p.s2).stackPct;

    // #24089 OTA 4.0.0: cek star dulu (1.05 jika repLevel > 3, else 1.02), baru p.top (1.10 / 1.05)
    let starMul = 1.00;
    const playerRepLevel = p && p.clubId != null && typeof p.clubRep === 'number'
      ? U.clamp(Math.round(p.clubRep / 20), 0, 5) : repLevel;
    if (p && (p.star || p.starAwarded)) {
      starMul = playerRepLevel > 3 ? 1.05 : 1.02;
    } else if (p && p.top) {
      starMul = playerRepLevel > 3 ? 1.10 : 1.05;
    }

    // #22444: +5% flat untuk tim human saja (AI = 1.00), tidak bergantung OOP
    const humanBoostMul = isHuman ? 1.05 : 1.00;

    // #22444: pemain unhappy terkena * 0.97 (-3%)
    const moodMul = (p && p.mood === 'unhappy') ? 0.97 : 1.00;

    // #22444: fineSlump dibatasi maksimal 0.20 (lantai 0.80)
    const slumpVal = U.safeNum(p.fineSlump, 0.0);

    // Native energyFactor depends on current energy; RES reduces future drain,
    // not the effect of an already depleted energy value.
    let energyMul = 1.00;
    if (includeEnergy) {
      const en = U.clamp(U.safeNum(p.energy, 100), 0, 100);
      const deficit = 100.0 - en;
      energyMul = Math.max(0.92, 1.0 - 0.001 * deficit);
    }

    const baseF = U.safeNum(p.force, 10.0);
    let entry = Math.round(U.fieldForce(baseF));
    if (compat < 1) entry = Math.round(entry * compat);
    else if (wrongFoot) entry = Math.round(entry * footMul);
    if (starMul !== 1) entry = Math.round(entry * starMul);
    if (isHuman) entry = Math.round(entry * humanBoostMul);
    if (slumpVal > 0) entry = Math.round(entry * (1 - Math.min(.2, slumpVal)));
    if (p && p.mood === 'unhappy') entry = Math.round(entry * moodMul);
    if (isHuman && p && (p.cb === 'i' || p.coachBond === 'idol')) entry = Math.round(entry * 1.03);
    const engineScore = entry * (1.0 + stackBonus / 100.0) * energyMul;
    // Keep display-space scores compatible with existing UI and portfolio code.
    const fieldBase = U.fieldForce(baseF);
    const score = fieldBase > 0 ? engineScore * baseF / fieldBase : engineScore;

    // Optimizer selection heuristic; native auto-picker has a separate scoring policy.
    const normTarget = normalizeSlotCode(targetSlot);
    const normPos = normalizeSlotCode(p.pos);
    const apDoneRaw = adaptedPos(p);
    const apDone = apDoneRaw ? normalizeSlotCode(apDoneRaw) : null;
    const compatList = (C.SLOT_COMPATIBILITY && C.SLOT_COMPATIBILITY[normTarget])
      ? C.SLOT_COMPATIBILITY[normTarget] : [normTarget];
    const isLatRule = Boolean(ri && ri.cat === 1);
    const isExact = isLatRule
      ? (Array.isArray(ri.exact) && (ri.exact.includes(normPos) || (apDone && ri.exact.includes(apDone))))
      : ((normPos === normTarget) || (apDone === normTarget));
    const isSlotCompat = isLatRule
      ? (compat >= 0.99)
      : (compatList.includes(normPos) || (apDone ? compatList.includes(apDone) : false));
    const isWildcard = Boolean(ri && ri.wildcard);
    const fitStatus = isExact ? 'exact' : (isSlotCompat ? 'compat' : (isWildcard ? 'wildcard' : 'oop'));
    // Compatibility and wrong-foot effects are already reflected in engineScore.
    // Do not add invented positional penalties or bonuses to the optimizer.
    const pickScore = engineScore;

    return {
      score,
      engineScore,
      pickScore,
      fitStatus,
      wrongFoot,
      compat,
    };
  }

  /**
   * Audit Set-Piece & Kapten (#22450, #23468, #36781 OTA 2.1.0):
   * - Captain (#22450): auto memilih starter tertua (sort by age desc, force desc — tanpa filter >=28);
   *   HANYA aktif saat Babak 2 & sedang tertinggal (+6% MID jika >=28th, +3% MID jika <28th) + kurangi kartu (-10% >=28th, -5% <28th).
   * - Penalty (#23468/#22450): s1==='FIN' (+8%), s2==='FIN' (+4%); auto hanya cek s1==='FIN' else outfield.
   * - Free Kick (#22450/#22454): hanya FIN (+2% konv); auto fallback sama dengan autoPk (hanya s1==='FIN'!).
   * - Corner (#22450/#22454): s1 CRU (+3% konv & +4 header), s2 CRU (+1.5% konv & +4 header); auto cek s1||s2 CRU.
   */
  function auditSetPieces(xiPlayers) {
    if (!xiPlayers || !xiPlayers.length) {
      return { captain: [], freeKick: [], corner: [], penalty: [], warnings: [], autoSame: {} };
    }

    const capRanked = [...xiPlayers].sort((a, b) => ((b.age || 0) - (a.age || 0)) || (b.force - a.force));

    const fkRanked = [...xiPlayers].sort((a, b) => {
      const finA = (a.s1 === 'FIN' || a.s2 === 'FIN') ? 1 : 0;
      const finB = (b.s1 === 'FIN' || b.s2 === 'FIN') ? 1 : 0;
      return (finB - finA) || (b.force - a.force);
    });

    const ckRanked = [...xiPlayers].sort((a, b) => {
      const cruA = a.s1 === 'CRU' ? 2 : (a.s2 === 'CRU' ? 1 : 0);
      const cruB = b.s1 === 'CRU' ? 2 : (b.s2 === 'CRU' ? 1 : 0);
      return (cruB - cruA) || (b.force - a.force);
    });

    // #23468 penaltyKickAdj: s1 FIN (+8%) > s2 FIN (+4%)
    const pkRanked = [...xiPlayers].sort((a, b) => {
      const finA = a.s1 === 'FIN' ? 2 : (a.s2 === 'FIN' ? 1 : 0);
      const finB = b.s1 === 'FIN' ? 2 : (b.s2 === 'FIN' ? 1 : 0);
      return (finB - finA) || (b.force - a.force);
    });

    // #22450 autoPk: hanya cek s1 === 'FIN', fallback pemain outfield pertama (pos !== 'G')
    const autoPk = [...xiPlayers].sort((a, b) => {
      const s1A = a.s1 === 'FIN' ? 2 : (a.pos !== 'G' ? 1 : 0);
      const s1B = b.s1 === 'FIN' ? 2 : (b.pos !== 'G' ? 1 : 0);
      return (s1B - s1A) || (b.force - a.force) || (U.safeNum(b.energy, 100) - U.safeNum(a.energy, 100));
    });

    // #22450 L632 autoFk: memanggil resolver yang sama dengan autoPk (buta s2==='FIN'!)
    const autoFk = [...autoPk];

    // #22450 autoCk: cek s1 === 'CRU' || s2 === 'CRU' (tanpa membedakan s1 vs s2)
    const autoCk = [...xiPlayers].sort((a, b) => {
      const cA = (a.s1 === 'CRU' || a.s2 === 'CRU') ? 1 : 0;
      const cB = (b.s1 === 'CRU' || b.s2 === 'CRU') ? 1 : 0;
      return (cB - cA) || (b.force - a.force);
    });

    const warnings = [];
    if (pkRanked[0].id !== autoPk[0].id) {
      const gapNote = pkRanked[0].s1 === 'FIN' ? 's1 FIN (+8%)' : 'FIN slot 2 (+4%)';
      warnings.push(
        `Penalti (#22450/#23468): Auto memilih ${autoPk[0].name} (F${autoPk[0].force}), padahal ${pkRanked[0].name} (F${pkRanked[0].force}, ${U.skillEn(pkRanked[0].s1)}/${U.skillEn(pkRanked[0].s2)}) punya ${gapNote} — Auto hanya membaca s1==='FIN'!`
      );
    }
    if (fkRanked[0].id !== autoFk[0].id) {
      warnings.push(
        `Freekick (#22450): Auto fallback ke algo Penalti (${autoFk[0].name}), padahal ${fkRanked[0].name} punya FIN di slot 2 (+2% konversi FK). Set FK manual!`
      );
    }
    if (ckRanked[0].id !== autoCk[0].id) {
      warnings.push(
        `Corner (#22454): Set manual ke ${ckRanked[0].name} (${U.skillEn(ckRanked[0].s1)}/${U.skillEn(ckRanked[0].s2)}) karena CRS di slot 1 memberi +3% konversi (slot 2 hanya +1.5%).`
      );
    }
    if ((capRanked[0].age || 0) < 28) {
      warnings.push(
        `Kapten (#22450): Starter tertua ${capRanked[0].name} (${capRanked[0].age}th < 28th) hanya memberi +3% MID comeback & -5% kartu (≥28th memberi +6% comeback & -10% kartu).`
      );
    }

    const fmtTaker = (p, roleType) => {
      const sk = [U.skillEn(p.s1), U.skillEn(p.s2)].filter(Boolean).join('/');
      let reason = `F:${p.force}`;
      if (roleType === 'cap') {
        reason = (p.age >= 28)
          ? `Usia ${p.age}th (+6% Comeback H2 Kalah, -10% Kartu)`
          : `Usia ${p.age}th (+3% Comeback H2 Kalah, -5% Kartu)`;
      } else if (roleType === 'pk' && p.s1 === 'FIN') reason = 'FIN Slot 1 (+8% Penalti #23468)';
      else if (roleType === 'pk' && p.s2 === 'FIN') reason = 'FIN Slot 2 (+4% Penalti, Lewat di Auto!)';
      else if (roleType === 'fk' && p.s1 === 'FIN') reason = 'FIN Slot 1 (+2% Konversi Freekick)';
      else if (roleType === 'fk' && p.s2 === 'FIN') reason = 'FIN Slot 2 (+2% Konv FK, Lewat di Auto!)';
      else if (roleType === 'ck' && p.s1 === 'CRU') reason = 'CRS Slot 1 (+3% Konv & +4 Header)';
      else if (roleType === 'ck' && p.s2 === 'CRU') reason = 'CRS Slot 2 (+1.5% Konv & +4 Header)';
      return {
        id: p.id,
        name: p.name,
        pos: U.posEn(p.pos),
        force: p.force,
        s1: U.skillEn(p.s1),
        s2: U.skillEn(p.s2),
        skills: sk,
        reason,
        label: `${p.name} (${U.posEn(p.pos)} ${p.force}${sk ? ' · ' + sk : ''})`,
      };
    };

    const capList = capRanked.slice(0, 2).map(p => fmtTaker(p, 'cap'));
    const fkList = fkRanked.slice(0, 2).map(p => fmtTaker(p, 'fk'));
    const ckList = ckRanked.slice(0, 2).map(p => fmtTaker(p, 'ck'));
    const pkList = pkRanked.slice(0, 2).map(p => fmtTaker(p, 'pk'));

    return {
      captain: capList[0] ? capList[0].label : '-',
      freeKick: fkList[0] ? fkList[0].label : '-',
      corner: ckList[0] ? ckList[0].label : '-',
      penalty: pkList[0] ? pkList[0].label : '-',
      takers: {
        captain: capList,
        freeKick: fkList,
        corner: ckList,
        penalty: pkList,
      },
      autoPick: {
        freeKick: fmtTaker(autoFk[0], 'fk'),
        corner: fmtTaker(autoCk[0], 'ck'),
        penalty: fmtTaker(autoPk[0], 'pk'),
      },
      autoSame: {
        fk: fkRanked[0].id === autoFk[0].id,
        ck: ckRanked[0].id === autoCk[0].id,
        pk: pkRanked[0].id === autoPk[0].id,
      },
      warnings,
    };
  }

  /**
   * Solver Best XI / Rotation XI untuk formasi tertentu dengan RULE_SLOTS bytecode (#3575/#3576),
   * kuota pemain asing lapangan, filter skorsing/cedera, dan perhitungan Team Chemistry (#21998).
   */
  /**
   * Bytecode #19558 parseVariantKey: Memecah key custom formation (mis. '3-5-2~4MC~7MC~10PD')
   * menjadi `{ base, overrides, overrideList, key, isCustom }`.
   */
  function parseFormationKey(formKey) {
    const raw = String(formKey || '4-3-3').trim();
    const parts = raw.split('~');
    const rawBase = String(parts[0] || '4-3-3').trim();
    const base = (rawBase in C.FORMATIONS) ? rawBase : '4-3-3';
    const overrides = {};
    const rx = /^(\d{1,2})(VOL|MC|MA|PD|PE|SA|ATA)$/;
    for (let i = 1; i < parts.length; i++) {
      const m = rx.exec(String(parts[i] || '').trim().toUpperCase());
      if (!m) continue;
      const idx = Number(m[1]);
      if (Number.isInteger(idx) && idx >= 0 && idx < 11) {
        overrides[idx] = m[2];
      }
    }
    const overrideList = Object.keys(overrides)
      .map(Number)
      .sort((a, b) => a - b)
      .map(idx => ({ idx, role: overrides[idx] }));
    const key = overrideList.length
      ? `${base}~${overrideList.map(o => `${o.idx}${o.role}`).join('~')}`
      : base;
    return { base, overrides, overrideList, key, isCustom: overrideList.length > 0 };
  }

  /**
   * Bytecode #22023 resolveVariant & #19555 buildRoles: Memetakan slots, ruleSlots, shape,
   * serta delta atkMod/defMod dari formasi standar maupun custom (`~4MC~7MC~10PD`).
   */
  function resolveFormationSpec(formKey) {
    const parsed = parseFormationKey(formKey);
    const base = parsed.base;
    const baseSlots = C.FORMATIONS[base] || C.FORMATIONS['4-3-3'];
    const baseRules = (C.FORMATION_RULE_SLOTS && C.FORMATION_RULE_SLOTS[base]) || [0, 1, 2, 3, 5, 6, 8, 12, 15, 16, 15];
    const baseMods = (C.FORMATION_MODS && C.FORMATION_MODS[base]) || { atkMod: 0, defMod: 0 };

    const slots = [...baseSlots];
    const ruleSlots = [...baseRules];
    const midRoles = C.CUSTOM_MID_ROLES || ['VOL', 'MC', 'MA', 'PD', 'PE'];
    const atkRoles = C.CUSTOM_ATK_ROLES || ['ATA', 'SA', 'PD', 'PE'];
    const midOff = C.CUSTOM_MID_OFF || { VOL: 0, MC: 1, MA: 2, PD: 2, PE: 2 };
    const atkOff = C.CUSTOM_ATK_OFF || { SA: 1, ATA: 2, PD: 2, PE: 2 };
    const midRuleMap = C.CUSTOM_MID_RULE_ID || { VOL: 6, MC: 8, MA: 12, PD: 11, PE: 14 };
    const atkRuleMap = C.CUSTOM_ATK_RULE_ID || { ATA: 16, SA: 15, PD: 15, PE: 15 };
    const deltaCap = C.CUSTOM_DELTA_CAP !== undefined ? C.CUSTOM_DELTA_CAP : 3;

    let deltaSum = 0;
    const appliedList = [];
    const appliedMap = {};
    for (const { idx, role } of parsed.overrideList) {
      const bRule = baseRules[idx];
      const ri = (C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[bRule]) || null;
      const bSlot = baseSlots[idx];
      if (!ri || role === bSlot) continue;
      if (ri.sec === 'M' && midRoles.includes(role)) {
        slots[idx] = role;
        ruleSlots[idx] = midRuleMap[role] !== undefined ? midRuleMap[role] : bRule;
        deltaSum += (midOff[role] ?? 1) - (midOff[bSlot] ?? 1);
        appliedMap[idx] = role;
        appliedList.push({ idx, from: bSlot, role, sec: 'M' });
      } else if (ri.sec === 'A' && atkRoles.includes(role)) {
        slots[idx] = role;
        ruleSlots[idx] = atkRuleMap[role] !== undefined ? atkRuleMap[role] : bRule;
        deltaSum += (atkOff[role] ?? 2) - (atkOff[bSlot] ?? 2);
        appliedMap[idx] = role;
        appliedList.push({ idx, from: bSlot, role, sec: 'A' });
      }
    }

    const delta = U.clamp(deltaSum, -deltaCap, deltaCap);
    const shape = { D: 0, M: 0, A: 0, X: 0 };
    let hasBug = false;
    for (let i = 1; i < ruleSlots.length; i++) {
      const ri = C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[ruleSlots[i]];
      const sec = ri ? ri.sec : 'M';
      if (sec === 'D') shape.D++;
      else if (sec === 'M') shape.M++;
      else if (sec === 'A') shape.A++;
      else if (sec === 'X') { shape.X++; hasBug = true; }
    }
    const baseShape = (C.FORMATION_SHAPE && C.FORMATION_SHAPE[base]) || { width: 'NARROW' };
    shape.width = baseShape.width;

    const key = appliedList.length
      ? `${base}~${appliedList.map(o => `${o.idx}${o.role}`).join('~')}`
      : base;

    return {
      key,
      base,
      isCustom: appliedList.length > 0,
      overrides: appliedMap,
      overrideList: appliedList,
      slots,
      ruleSlots,
      delta,
      atkMod: baseMods.atkMod + delta,
      defMod: baseMods.defMod - delta,
      shape,
      hasBug,
      bugInfo: hasBug && C.FORMATION_BUGS ? (C.FORMATION_BUGS[base] || null) : null,
    };
  }

  // Native foreign limits, OTA 3.1.0 module #1864.
  const MATCH_FOREIGN_LIMITS = {"BR":{"max":9,"tiers":2,"maxFrom":{"2027":8,"2028":7,"2029":6,"2030":5},"note":"BR"},"AR":{"max":5,"tiers":1},"CL":{"field":5,"tiers":1},"PY":{"field":5,"tiers":1},"CO":{"field":4,"tiers":1},"PE":{"field":7,"tiers":1},"MX":{"field":7,"tiers":1},"JM":{"max":6,"tiers":1},"BO":{"max":6,"field":4,"tiers":2,"regOnly":true,"divs":{"2":{"field":4}}},"EC":{"max":8,"tiers":1,"regOnly":true},"VE":{"max":8,"field":6,"tiers":1,"regOnly":true},"PA":{"max":5,"field":3,"tiers":2,"regOnly":true},"SV":{"max":4,"field":4,"tiers":1},"CR":{"max":5,"tiers":1,"regOnly":true},"NI":{"max":6,"field":4,"tiers":1,"regOnly":true},"CA":{"max":7,"tiers":1,"regOnly":true},"AU":{"max":5,"tiers":1,"regOnly":true,"exempt":["NZ"]},"RU":{"max":12,"field":7,"tiers":1},"UA":{"field":7,"tiers":1},"TR":{"max":14,"tiers":1},"GR":{"field":5,"tiers":1,"nonEU":true},"HR":{"field":5,"tiers":1},"BA":{"max":3,"field":3,"tiers":1,"nonEU":true,"exempt":["HR","RS","SI","ME","MK"]},"ME":{"max":4,"field":3,"tiers":1},"XK":{"field":8,"tiers":2},"SI":{"max":4,"tiers":1,"nonEU":true},"LV":{"max":15,"tiers":1},"CZ":{"field":5,"tiers":1,"nonEU":true,"euPlus":true},"CH":{"field":5,"tiers":1,"nonEU":true},"CY":{"max":7,"tiers":1,"nonEU":true,"regOnly":true},"KZ":{"max":12,"tiers":1,"regOnly":true},"SA":{"max":8,"tiers":1},"JP":{"max":5,"tiers":1},"KR":{"max":5,"field":5,"tiers":1},"CN":{"max":5,"field":5,"tiers":1},"HK":{"max":7,"field":6,"tiers":1},"ID":{"max":9,"field":7,"squadMax":11,"tiers":2,"divs":{"2":{"max":3}}},"MY":{"max":9,"field":6,"tiers":1,"exempt":["BN"]},"VN":{"max":4,"field":4,"tiers":1},"TH":{"field":7,"tiers":1},"SG":{"field":7,"tiers":1},"TJ":{"field":5,"tiers":1},"IQ":{"field":6,"tiers":1,"exempt":["SY","YE"]},"LB":{"max":4,"tiers":1},"QA":{"field":5,"tiers":2,"divs":{"2":{"field":8}}},"EG":{"max":6,"tiers":1},"SD":{"max":5,"tiers":1},"GH":{"max":10,"field":5,"tiers":1,"regOnly":true,"note":"GH"},"DZ":{"max":4,"tiers":1,"regOnly":true,"note":"DZ"},"TN":{"max":6,"field":4,"tiers":1,"regOnly":true}};
  const MATCH_FOREIGN_LIMITS_EU = {"ES":{"max":3,"tiers":2,"nonEU":true,"regOnly":true,"divs":{"2":{"max":2,"nonEU":true,"regOnly":true}}},"FR":{"max":4,"tiers":1,"nonEU":true,"regOnly":true}};
  const MATCH_EU = new Set(['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE']);
  const MATCH_EU_PLUS = new Set(['IS','LI','NO','AL','BA','GE','MD','ME','MK','RS','TR','UA']);
  // OTA 3.1.0 module #1865: the second nationality is keyed by player ID
  // and applies only when the first listed nationality is the player's current one.
  const MATCH_SECOND_NATIONALITY = {
    'pl-vasco-14':['IT','BR'], 'pl-flarj-8':['IT','BR'],
    'pl-juventude-8':['PT','BR'], 'pl-chapecoense-bra-24':['ES','BR'],
    'pl-palmeiras-9':['PY','BR'], 'pl-saopaulo-bra-37':['PY','BR'],
    'pl-botafogorj-bra-15':['UY','BR'], 'pl-internacional-bra-19':['SE','BR'],
    'pl-guaranisp-bra-39':['BG','BR'], 'pl-amazonas-am-41':['US','BR'],
    'pl-pousoalegre-mg-10':['IT','BR'],
  };
  function isForeignForRule(player, rule) {
    if (!player || !rule || !player.nationality) return false;
    const country = String(rule.country || '').toUpperCase();
    const nat = String(player.nationality).toUpperCase();
    const pair = MATCH_SECOND_NATIONALITY[player.id];
    const second = pair && pair[0] === nat ? pair[1] : '';
    const exempt = Array.isArray(rule.exempt) ? rule.exempt : [];
    const qualifies = n => Boolean(n) && (n === country || exempt.includes(n)
      || (rule.nonEU && (MATCH_EU.has(n) || (rule.euPlus && MATCH_EU_PLUS.has(n)))));
    return !qualifies(nat) && !qualifies(second);
  }

  // #21395 limitOfDivision and #21374 foreignRuleFor. A null return
  // represents no rule. Pass modForeign only when the active mod is known.
  function resolveForeignRule({ country, tier, year, euRules = false, modForeign, foreignLimitsOff = false }) {
    if (foreignLimitsOff) return null;
    country = String(country || '').toUpperCase();
    tier = Number(tier) || 0;
    if (tier > 0 && typeof modForeign === 'number') {
      if (modForeign < 0) return null;
      const base = resolveForeignRule({ country, tier, year, euRules });
      return { country, max: modForeign, ...(base && base.squadMax != null ? { squadMax: Math.max(base.squadMax, modForeign) } : {}) };
    }
    const entry = MATCH_FOREIGN_LIMITS[country] || (euRules && MATCH_FOREIGN_LIMITS_EU[country]);
    if (!entry || tier <= 0 || (entry.tiers && tier > entry.tiers)) return null;
    const { divs, maxFrom, ...base } = entry;
    const override = divs && divs[tier];
    if (override === null) return null;
    let result = { ...base };
    if (override) {
      delete result.max; delete result.field; delete result.squadMax; delete result.regOnly;
      result = { ...result, ...override };
    } else if (maxFrom && Number.isFinite(Number(year))) {
      for (const y of Object.keys(maxFrom).map(Number).sort((a,b) => a-b))
        if (Number(year) >= y) result.max = maxFrom[y];
    }
    return { country, max: result.max, field: result.field, nonEU: result.nonEU,
      euPlus: result.euPlus, exempt: result.exempt, regOnly: result.regOnly, squadMax: result.squadMax };
  }

  function foreignRuleForMatch(rule, kind, competitionId, country) {
    if (!rule || typeof rule !== 'object') return rule;
    if (kind && !['league','cup','estadual','state','supercup'].includes(kind)) return { country: country || rule.country };
    if (competitionId === 'cup:asean:clubes') {
      const copy = { ...rule };
      delete copy.max; delete copy.regOnly;
      return copy;
    }
    return rule;
  }

  // Native energyPerDraw (#21313). This primitive does not imply that the
  // approximate match simulator has reproduced the native draw schedule.
  function energyPerDraw(age, player, options = {}) {
    if (options.noDrain) return 0;
    const a = Number(age) || 25;
    const base = a <= 21 ? 1.9 : a <= 26 ? 2.4 : a <= 32 ? 3 : a <= 36 ? 4 : 4.8;
    const pos = player && (player.position || player.pos);
    if (pos === 'G') return Math.round(base * 0.35 * 100) / 100;
    if (options.enabled === false || !player) return base;
    const weights = { ZD:0.88, ZE:0.88, LD:1.12, LE:1.12, VOL:1.06, MC:1.08, MD:1.12, ME:1.12, MA:1, PD:1.12, PE:1.12, SA:0.96, ATA:0.94 };
    const id = String(player.id ?? '');
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
    const idFactor = 0.88 + (Math.abs(hash) % 1000) / 1000 * 0.24;
    const hasRes = (player.skill1 || player.s1) === 'RES' || (player.skill2 || player.s2) === 'RES';
    return Math.round(Math.max(0.6, (base - (hasRes ? 1 : 0)) * (weights[pos] ?? 1) * idFactor) * 100) / 100;
  }

  // Regular-time draw schedule in OTA #22227. Stoppage and human-clock
  // offset are explicit because future matches need not use the same clock.
  function energyDrawsRegular(startMinute, endMinute, goalkeeper, firstStoppage = 1, secondStoppage = 3, clockOffset = 0) {
    let draws = 0;
    const lengths = [45 + firstStoppage, 45 + secondStoppage];
    for (let half = 0; half < 2; half++) {
      if (goalkeeper && half === 0) continue;
      for (let tick = 0; tick < lengths[half]; tick++) {
        if ((tick + clockOffset) % 7 !== 0) continue;
        const minute = half ? 46 + tick : Math.min(tick + 1, 45);
        if ((startMinute <= 0 || minute > startMinute) && minute <= endMinute) draws++;
      }
    }
    return draws;
  }

  // Equivalent to the game's realtime display, not the final post-match
  // energy calculation, which includes conditions and actual minutes played.
  function realtimeEnergy(player, minute, options = {}) {
    const start = U.safeNum(options.startMinute, 0);
    const initial = U.safeNum(player && player.energy, 100);
    const draws = energyDrawsRegular(start, minute, (player.position || player.pos) === 'G',
      U.safeNum(options.firstStoppage, 1), U.safeNum(options.secondStoppage, 3), options.humanClock ? 1 : 0);
    return Math.round(Math.max(1, initial - draws * energyPerDraw(player.age, player)));
  }

  // Relative player-selection weight within an injury event, not the chance
  // that an injury occurs. OTA injuryRisk #21329.
  function injurySelectionWeight(player, energy = null) {
    const age = Number(player && player.age) || 25;
    const ageMul = age <= 22 ? 0.8 : age <= 28 ? 1 : age <= 32 ? 1.2 : age <= 35 ? 1.45 : 1.7;
    const en = U.clamp(energy == null ? 100 : Number(energy), 0, 100);
    return ageMul * (1 + ((100 - en) / 100) * 1.2) / 1.12;
  }

  function solveBestXi(
    roster, formationKey = '4-3-3', foreignCap = 7, userCountry = '',
    excludeIds = null, rotationMode = false, repLevel = 3, isHuman = true, sectorMultipliers = null
  ) {
    const spec = resolveFormationSpec(formationKey);
    const fk = spec.key;
    const slots = spec.slots;
    const ruleSlots = spec.ruleSlots;
    const exSet = excludeIds ? new Set(excludeIds) : new Set();
    const explicitRule = foreignCap && typeof foreignCap === 'object' ? foreignCap : null;
    const foreign = p => explicitRule ? isForeignForRule(p, explicitRule)
      : Boolean(userCountry && p.nationality && p.nationality !== userCountry);
    // #21392 starterCap: both max and field constrain starters, including
    // regOnly rules. The game raises the cap if too few domestic players
    // are fit and available (national-team duty also removes availability).
    const limits = explicitRule ? [explicitRule.max, explicitRule.field].filter(x => x != null) : [];
    const domesticAvailable = explicitRule ? (roster || []).filter(p =>
      p && !p.injured && !p.suspended && !p.natDuty && !foreign(p)).length : 0;
    const actualCap = explicitRule
      ? (limits.length ? Math.max(Math.min(...limits), 11 - domesticAvailable) : 11)
      : foreignCap;

    const seenAvailable = new Set();
    const avail = (roster || []).filter(p => {
      if (!p || p.id == null || p.injured || p.suspended || p.natDuty || exSet.has(p.id) || seenAvailable.has(p.id)) return false;
      seenAvailable.add(p.id);
      return true;
    });

    const usedIds = new Set();
    let foreignUsed = 0;
    const assigned = new Array(slots.length).fill(null);

    // Maximum-weight assignment under goalkeeper and foreign-cap constraints.
    // Residual edges permit replacing earlier choices instead of greedy lock-in.
    const source = 0, localNode = 1, foreignNode = 2, playerBase = 3;
    const slotBase = playerBase + avail.length, sink = slotBase + slots.length;
    const graph = Array.from({ length: sink + 1 }, () => []);
    const sectorSeen = { D: 0, M: 0, A: 0 };
    const slotWeights = ruleSlots.map(rule => {
      const sec = C.RULE_SLOT_INFO[rule]?.sec;
      if (sec === 'D' || sec === 'M') return ++sectorSeen[sec] <= 5 ? 0.6 : 0;
      if (sec === 'A') return ++sectorSeen.A <= 3 ? 1 : 0;
      return sec === 'G' ? 1 : 0;
    });
    function edge(a, b, cap, cost, data = null) {
      const f = { to: b, rev: graph[b].length, cap, cost, data };
      const r = { to: a, rev: graph[a].length, cap: 0, cost: -cost, data: null };
      graph[a].push(f); graph[b].push(r);
    }
    edge(source, localNode, slots.length, 0);
    edge(source, foreignNode, Math.max(0, Math.min(slots.length, U.safeInt(actualCap, 7))), 0);
    for (let i = 0; i < avail.length; i++) {
      const p = avail[i];
      const isF = foreign(p);
      edge(isF ? foreignNode : localNode, playerBase + i, 1, 0);
      for (let j = 0; j < slots.length; j++) {
        const slot = slots[j], rule = ruleSlots[j];
        if ((slot === 'G') !== (p.pos === 'G')) continue;
        const ev = evalPlayerForSlot(p, slot, true, repLevel, rule, isHuman);
        // The match engine divides DEF/MID by five and ATK by three; X is
        // discarded. Weight assignment by the actual sector contribution.
        const sector = C.RULE_SLOT_INFO[rule]?.sec;
        const multiplier = sectorMultipliers && Number.isFinite(sectorMultipliers[sector]) ? sectorMultipliers[sector] : 1;
        let value = ev.pickScore * slotWeights[j] * multiplier;
        if (rotationMode) {
          value += (U.safeNum(p.energy, 100) - 80) * 0.35;
          if (p.moodTier === 1 && U.safeNum(p.minPct, 100) < 12) value += 4.5;
          else if (p.mood === 'unhappy' || p.nearQuota || p.mood === 'warn') value += 3;
          if ((p.potCap - p.force) >= 6 && p.age <= 22) value += 2;
        }
        edge(playerBase + i, slotBase + j, 1, -value, { p, ev, j });
      }
    }
    for (let j = 0; j < slots.length; j++) edge(slotBase + j, sink, 1, 0);
    for (let flow = 0; flow < slots.length; flow++) {
      const dist = Array(graph.length).fill(Infinity), prev = Array(graph.length).fill(null);
      const inQueue = Array(graph.length).fill(false), queue = [source];
      dist[source] = 0; inQueue[source] = true;
      for (let qi = 0; qi < queue.length; qi++) {
        const u = queue[qi]; inQueue[u] = false;
        for (let k = 0; k < graph[u].length; k++) {
          const e = graph[u][k];
          if (e.cap <= 0 || dist[e.to] <= dist[u] + e.cost + 1e-9) continue;
          dist[e.to] = dist[u] + e.cost; prev[e.to] = [u, k];
          if (!inQueue[e.to]) { queue.push(e.to); inQueue[e.to] = true; }
        }
      }
      if (!prev[sink]) break;
      for (let v = sink; v !== source;) {
        const [u, k] = prev[v], e = graph[u][k];
        e.cap--; graph[v][e.rev].cap++; v = u;
      }
    }
    for (let i = 0; i < avail.length; i++) for (const e of graph[playerBase + i]) {
      if (!e.data || e.cap !== 0) continue;
      const { p, ev, j } = e.data, ri = C.RULE_SLOT_INFO[ruleSlots[j]];
      usedIds.add(p.id);
      if (foreign(p)) foreignUsed++;
      assigned[j] = { slotIdx:j, slot:slots[j], ruleId:ruleSlots[j], sectorCode:ri ? ri.sec : 'M',
        wildcard:Boolean(ri && ri.wildcard), droppedByBug:Boolean(ri && ri.sec === 'X'), player:p,
        score:U.roundTo(ev.score,2), engineScore:ev.engineScore, pickScore:ev.pickScore,
        fitStatus:ev.fitStatus, wrongFoot:ev.wrongFoot, compat:ev.compat };
    }

    const xiClean = assigned.filter(Boolean);
    const gkScores = [];
    const defScores = [];
    const midScores = [];
    const atkScores = [];
    let hasDedicatedStriker = false;

    for (const item of xiClean) {
      const p = item.player;
      const sec = item.sectorCode;
      if (sec === 'G') gkScores.push(item.score);
      else if (sec === 'D') defScores.push(item.score);
      else if (sec === 'M') midScores.push(item.score);
      else if (sec === 'A') atkScores.push(item.score);
      // Catatan: sec === 'X' (slot ke-11 pada 3-4-3, rule 18) diabaikan oleh #34992 slotSector!
      if (p.pos === 'ATA' || p.pos === 'A' || p.pos === 'SA') {
        hasDedicatedStriker = true;
      }
    }

    const FALSE_NINE_POS = ['MA', 'MO', 'ATA', 'A', 'SA']; // #42849 PartidaScreen picker: hanya MA/ATA/SA (bukan winger PE/PD)
    const f9Players = xiClean
      .filter(x => x.sectorCode === 'A' && x.player && FALSE_NINE_POS.includes(String(x.player.pos || '').toUpperCase()))
      .map(x => x.player)
      .filter(p => p.s1 === 'PAS' || p.s1 === 'ARM' || p.s2 === 'PAS' || p.s2 === 'ARM')
      .map(p => p.name);
    const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0.0);

    // Rata-rata per pemain di tiap lini (tanpa penalti fiktif noDedicatedStriker — terverifikasi #22453)
    const gkAvg = avg(gkScores);
    const defAvg = avg(defScores);
    const midAvg = avg(midScores);
    const atkAvg = avg(atkScores);

    // Power Sektor Engine #22453 + OTA 3.0.0 effectiveSectors (.slice(0,5) D/M, .slice(0,3) A, 4-2-4 minMid=2)
    const defSlice = defScores.slice(0, 5);
    const midSlice = midScores.slice(0, 5);
    const atkSlice = atkScores.slice(0, 3);
    const minMidReq = String(spec.base || fk).startsWith('4-2-4') ? 2 : 3;
    const engineDef = defSlice.length >= 3 ? defSlice.reduce((a, b) => a + b, 0) / 5.0 : 0.01;
    const engineMid = midSlice.length >= minMidReq ? midSlice.reduce((a, b) => a + b, 0) / 5.0 : 0.01;
    const engineAtk = atkSlice.length >= 1 ? atkSlice.reduce((a, b) => a + b, 0) / 3.0 : 0.01;

    const totalScore = xiClean.reduce((acc, x) => acc + x.score, 0);
    const avgScore = xiClean.length ? totalScore / xiClean.length : 0.0;

    const xiPlayers = xiClean.map(x => x.player);
    const hasLeader = xiPlayers.some(p => p.s1 === 'LID' || p.s2 === 'LID');
    const spAudit = auditSetPieces(xiPlayers);
    const bench = avail.filter(p => !usedIds.has(p.id)).sort((a, b) => b.force - a.force);

    const chem = teamChemistry(xiPlayers);
    const chemMul = chemistryMul(chem);
    const bugInfo = spec.bugInfo;

    return {
      formation: fk,
      baseFormation: spec.base,
      isCustom: spec.isCustom,
      atkMod: spec.atkMod,
      defMod: spec.defMod,
      xi: xiClean,
      valid: xiClean.length === slots.length,
      missingSlots: slots.map((slot, i) => assigned[i] ? null : { index: i, slot }).filter(Boolean),
      starterForeignCap: actualCap,
      foreignRuleScope: explicitRule ? 'provided-rule' : (userCountry ? 'nationality-cap-approximation' : 'not-applied'),
      bench: bench.slice(0, 12),
      totalScore: U.roundTo(totalScore, 2),
      avgScore: U.roundTo(avgScore, 2),
      sectors: {
        GK: U.roundTo(gkAvg, 1),
        DEF: U.roundTo(defAvg, 1),
        MID: U.roundTo(midAvg, 1),
        ATK: U.roundTo(atkAvg, 1),
      },
      engineSectors: {
        GK: U.roundTo(gkAvg, 1),
        DEF: U.roundTo(engineDef, 1),
        MID: U.roundTo(engineMid, 1),
        ATK: U.roundTo(engineAtk, 1),
      },
      chemistry: chem,
      chemMul: U.roundTo(chemMul, 4),
      hasFormationBug: spec.hasBug,
      formationBugInfo: bugInfo,
      foreignCount: foreignUsed,
      hasLeader,
      falseNine: atkScores.length >= 2 && f9Players.length >= 1,
      falseNinePlayers: f9Players,
      noDedicatedStriker: !hasDedicatedStriker,
      wrongFootCount: xiClean.filter(x => x.wrongFoot).length,
      setPieces: spAudit,
      setPieceWarnings: spAudit.warnings,
    };
  }

  /**
   * Bytecode #21891 & #34992: Menghitung Kekuatan Sektor Aktual di Match Engine (`DEF`, `MID`, `ATK`, `GK`).
   * Denominator sektor tetap: DEF = sum(D)/5, MID = sum(M)/5, ATK = sum(A)/3 (tanpa atkMod/defMod).
   * Pada 3-4-3, slot ke-11 (rule 18) jatuh ke sektor 'X' sehingga tidak terhitung di ATK.
   */
  function coachOrderEffects(kind, entries, leading) {
    const effects = { lockDoor:[.015,0,-.015], timeWaste:[.01,.005,-.015], longBall:[0,-.012,.012], crosses:[0,-.01,.01], passing:[0,.012,-.006], allOut:[-.015,0,.015], clearIt:[.012,-.012,0] };
    const vals = effects[kind];
    if (!vals) return { DEF:0, MID:0, ATK:0, fit:1 };
    let [def,mid,atk] = vals, fit = 1;
    const list = Array.isArray(entries) ? entries : [];
    const attackers = list.filter(e => e.sectorCode === 'A' && !e.droppedByBug);
    const has = (item, skill) => { const p = item.player || item; return p.s1 === skill || p.s2 === skill || p.skill1 === skill || p.skill2 === skill; };
    if (kind === 'timeWaste' && !leading) { def = 0; mid = 0; }
    if (kind === 'longBall') fit = attackers.some(e => has(e,'CAB') || has(e,'VEL')) ? 1 : .3;
    if (kind === 'crosses') {
      const header = attackers.some(e => has(e,'CAB'));
      const crosser = list.some(e => { const p=e.player || e; const pos=p.pos || p.position; return e.sectorCode !== 'G' && (['PD','PE','LD','LE'].includes(pos)) && has(e,'CRU'); });
      fit = .3 + .7 * ((header ? .5 : 0) + (crosser ? .5 : 0));
    }
    return { DEF:def, MID:mid, ATK:atk*fit, fit };
  }

  function scoreBrakeWeights(goals, conceded, attackerRep, defenderRep) {
    let goal = goals >= 6 ? 4 : goals >= 5 ? 4.5 : goals >= 3 ? 4.9 : 5.5;
    let other = goals >= 3 ? 40.55 : 35.55;
    if (attackerRep != null && defenderRep != null && goals >= 2 && defenderRep - attackerRep >= 2) { goal = 3; other = 40.55; }
    if (goals - conceded >= 8) goal *= .8;
    if (goals >= 15) goal = 0;
    return { goal, other };
  }

  function computeEngineSectorPower(xiObj, formationKey = null, opts = {}) {
    const spec = resolveFormationSpec(formationKey || (xiObj && xiObj.formation) || '4-3-3');
    const fk = spec.key;
    const ruleSlots = spec.ruleSlots;

    const isHome = opts.isHome !== undefined ? Boolean(opts.isHome) : true;
    const neutral = Boolean(opts.neutral);
    const crowdOver70 = opts.crowdOver70 !== undefined ? Boolean(opts.crowdOver70) : true;
    const style = String(opts.style || 'Balanced').toLowerCase();
    const marking = String(opts.marking || 'Light').toLowerCase();
    const shout = String(opts.shout || 'none').toLowerCase();
    const lockerHitPct = U.safeNum(opts.lockerHitPct, 0.0);

    const useRealScale = (opts.realScale !== undefined) ? Boolean(opts.realScale) : Boolean(C && C._activeRealScale);
    const fieldCurve = U.safeInt(opts.fieldCurve !== undefined ? opts.fieldCurve : (C && C._activeFieldCurve), 2);
    const toRawEngine = (val) => {
      const v = U.safeNum(val, 15);
      if (!useRealScale) return v;
      return Math.max(1, Math.round(U.fieldForce(v, true, fieldCurve)));
    };

    let sumG = 0, sumD = 0, sumM = 0, sumMNoF9 = 0, sumA = 0;
    let sumG_e = 0, sumD_e = 0, sumMNoF9_e = 0, sumA_e = 0, f9MidBonus_e = 0;
    let cntG = 0, cntD = 0, cntM = 0, cntA = 0;
    const defList = [], midList = [], atkList = [];
    const defList_e = [], midList_e = [], atkList_e = [];
    let f9MidBonus = 0;

    const xiList = (xiObj && Array.isArray(xiObj.xi)) ? xiObj.xi : [];
    const f9Id = opts.falseNineId ? String(opts.falseNineId) : null;
    const F9_ELIGIBLE_POS = ['MA', 'MO', 'ATA', 'A', 'SA']; // #42849 PartidaScreen picker
    let f9Applied = false;
    let midWeightNum = 0, midWeightDen = 0, atkRawSum = 0;
    let midWeightNum_e = 0, atkRawSum_e = 0;
    let velCount = 0, amxCount = 0;
    let captainAge = U.safeNum(opts.captainAge, 0);
    const hasCaptainAge = opts.captainAge != null && Number.isFinite(Number(opts.captainAge));
    const specifiedCaptain = opts.captainId != null ? xiList.find(item => String((item.player || item).id) === String(opts.captainId)) : null;
    if (specifiedCaptain) captainAge = U.safeNum((specifiedCaptain.player || specifiedCaptain).age, 0);
    let maxCapAge = -1, maxCapForce = -1;
    if (xiList.length) {
      xiList.forEach((item, idx) => {
        const p = item.player || item;
        const sc = U.safeNum(item.score !== undefined ? item.score : p.force, 0);
        const baseF = U.safeNum(p && (p.effForce !== undefined ? p.effForce : p.force), sc);
        const sc_e = item.engineScore !== undefined ? U.safeNum(item.engineScore, 0) : ((useRealScale && baseF > 0) ? sc * (toRawEngine(baseF) / baseF) : sc);
        const rId = item.ruleId !== undefined ? item.ruleId : ruleSlots[idx];
        const ri = (C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[rId]) || null;
        const sec = item.sectorCode || (ri ? ri.sec : (idx === 0 ? 'G' : 'M'));
        const pAge = U.safeNum(p && p.age, 25);
        const pForce = U.safeNum(p && p.force, sc);
        if (pAge > maxCapAge || (pAge === maxCapAge && pForce > maxCapForce)) {
          maxCapAge = pAge;
          maxCapForce = pForce;
          if (!specifiedCaptain && !hasCaptainAge) captainAge = pAge;
        }
        if (sec === 'A' || sec === 'M' || sec === 'X') {
          amxCount++;
          if (p && (p.s1 === 'VEL' || p.s2 === 'VEL')) velCount++;
        }
        if (sec === 'G') { sumG += sc; sumG_e += sc_e; cntG++; }
        else if (sec === 'D') { defList.push(sc); defList_e.push(sc_e); }
        else if (sec === 'M') {
          midList.push(sc);
          midList_e.push(sc_e);
          if (midList.length <= 5) {
            const isMidPm = Boolean(p && (p.s1 === 'PAS' || p.s2 === 'PAS' || p.s1 === 'ARM' || p.s2 === 'ARM'));
            const mw = isMidPm ? 1.5 : 1.0; // #36802/#36803
            midWeightNum += sc * mw;
            midWeightNum_e += sc_e * mw;
            midWeightDen += mw;
          }
        }
        else if (sec === 'A') {
          if (atkList.length < 3) {
            atkRawSum += sc;
            atkRawSum_e += sc_e;
          }
          const pPos = String((p && p.pos) || '').toUpperCase();
          if (f9Id && p && String(p.id) === f9Id && F9_ELIGIBLE_POS.includes(pPos)) {
            // #22453 effectiveSectors: f9Atk = 0.6, f9MidPlaymaker (PAS/ARM) = 0.5, f9MidOther = 0.35
            const isPm = (p.s1 === 'PAS' || p.s2 === 'PAS' || p.s1 === 'ARM' || p.s2 === 'ARM');
            atkList.push(sc * 0.6);
            atkList_e.push(sc_e * 0.6);
            const f9Mul = isPm ? 0.5 : 0.35;
            f9MidBonus += sc * f9Mul;
            f9MidBonus_e += sc_e * f9Mul;
            f9Applied = true;
          } else {
            atkList.push(sc);
            atkList_e.push(sc_e);
          }
        }
      });
      // OTA 3.0.0 effectiveSectors: DEF.slice(0,5), MID.slice(0,5), ATK.slice(0,3)
      const defSl = defList.slice(0, 5);
      const midSl = midList.slice(0, 5);
      const atkSl = atkList.slice(0, 3);
      cntD = defSl.length;
      cntM = midSl.length;
      cntA = atkSl.length;
      sumD = defSl.reduce((a, b) => a + b, 0);
      sumMNoF9 = midSl.reduce((a, b) => a + b, 0);
      sumM = sumMNoF9 + f9MidBonus;
      sumA = atkSl.reduce((a, b) => a + b, 0);
      sumD_e = defList_e.slice(0, 5).reduce((a, b) => a + b, 0);
      sumMNoF9_e = midList_e.slice(0, 5).reduce((a, b) => a + b, 0);
      sumA_e = atkList_e.slice(0, 3).reduce((a, b) => a + b, 0);
    } else {
      const sec = (xiObj && xiObj.sectors) || {};
      const shape = spec.shape || { D: 4, M: 3, A: 3 };
      const gVal = U.safeNum(sec.GK, 15);
      const dVal = U.safeNum(sec.DEF, 15);
      const mVal = U.safeNum(sec.MID, 15);
      const aVal = U.safeNum(sec.ATK, 15);
      sumG = gVal; cntG = 1;
      cntD = Math.min(5, shape.D);
      cntM = Math.min(5, shape.M);
      cntA = Math.min(3, shape.A);
      sumD = dVal * cntD;
      sumMNoF9 = mVal * cntM;
      sumM = sumMNoF9;
      sumA = aVal * cntA;
      atkRawSum = sumA;
      midWeightNum = sumM;
      midWeightDen = Math.max(1, cntM);
      sumG_e = toRawEngine(gVal);
      sumD_e = toRawEngine(dVal) * cntD;
      sumMNoF9_e = toRawEngine(mVal) * cntM;
      sumA_e = toRawEngine(aVal) * cntA;
      atkRawSum_e = sumA_e;
      midWeightNum_e = sumMNoF9_e;
      if (!captainAge) captainAge = 28;
    }

    const sfx = styleFx(opts.style || 'Balanced', xiList);
    const lockerMul = Math.max(0.96, 1.0 - lockerHitPct / 100.0);
    const chem = (xiObj && xiObj.chemistry !== undefined) ? xiObj.chemistry : 100;
    const chemMul = chemistryMul(chem);
    const altHitSide = (!neutral && !isHome) ? Math.max(0, U.safeNum(opts.altHit, 0)) : 0.0;
    const altMul = altHitSide > 0 ? Math.max(0.85, 1.0 - 0.12 * altHitSide) : 1.00; // #22453 L1159: diterapkan SETELAH clamp ±8%
    const condEnergyMul = U.safeNum(opts.energyMul, 1.0) * (sfx.energy !== undefined ? sfx.energy : 1.0);
    const condFatigueMul = condEnergyMul > 1.0 ? Math.max(0.95, 1.0 - 0.001 * ((condEnergyMul - 1.0) * 14.0)) : 1.0;
    const outfieldGlobalMul = lockerMul * chemMul * condFatigueMul;

    // #24101 OTA 4.0.0: markAdj (0 / 0.04 / 0.08) DITAMBAH flat ke sumM sebelum dibagi 5 (bukan dikali!)
    const markAdjTable = C.MARK_ADJ_FLAT || { light: 0, heavy: 0.04, veryHeavy: 0.08 };
    const isVeryHeavyMark = marking.includes('very') || marking.includes('sangat');
    const isHeavyMark = !isVeryHeavyMark && (marking.includes('heavy') || marking.includes('ketat'));
    const markKey = isVeryHeavyMark ? 'veryHeavy' : (isHeavyMark ? 'heavy' : 'light');
    const markAdj = markAdjTable[markKey] !== undefined ? markAdjTable[markKey] : 0;

    // #22453 + OTA 4.0.0: minMid = 2 untuk 4-2-4 / 4-2-4 Joga, lainnya 3; denominator tetap /5, /5, /3
    const minMidReq = String(spec.base || fk).startsWith('4-2-4') ? 2 : 3;
    const baseGk = (cntG > 0 ? sumG / cntG : 15.0);
    const baseDef = cntD >= 3 ? (sumD / 5.0) : 0.01;
    const baseMid = cntM >= minMidReq ? ((sumMNoF9 + markAdj + f9MidBonus) / 5.0) : 0.01;
    const baseAtk = cntA >= 1 ? (sumA / 3.0) : 0.01;

    const baseGk_e = (cntG > 0 ? sumG_e / cntG : toRawEngine(15.0));
    const baseDef_e = cntD >= 3 ? (sumD_e / 5.0) : 0.01;
    const baseMid_e = cntM >= minMidReq ? ((sumMNoF9_e + markAdj + f9MidBonus_e) / 5.0) : 0.01;
    const baseAtk_e = cntA >= 1 ? (sumA_e / 3.0) : 0.01;

    // Native shout values are indexed by score state and affect one sector.
    const shoutRep = [1.0, 0.5, 0.0][Math.min(2, Math.max(0, U.safeInt(opts.shoutCount, 0)))];
    let shoutSector = null, shoutValues = [0, 0, 0], shoutCardAdj = 0;
    if (shout.includes('encourage') || shout.includes('incentivar')) {
      shoutSector = 'M'; shoutValues = [0.010, 0.012, 0.012];
    } else if (shout.includes('demand') || shout.includes('cobrar')) {
      shoutSector = 'A'; shoutValues = [-0.008, 0.010, 0.012]; shoutCardAdj = 0.05;
    } else if (shout.includes('fire') || shout.includes('incendiar') || shout.includes('motiv')) {
      shoutSector = 'A'; shoutValues = [0, 0.008, 0.012]; shoutCardAdj = 0.15;
    } else if (shout.includes('focus') || shout.includes('concentrar') || shout.includes('tighten')) {
      shoutSector = 'D'; shoutValues = [0.012, 0.010, 0.006]; shoutCardAdj = -0.05;
    } else if (shout.includes('praise') || shout.includes('elogiar')) {
      shoutSector = 'M'; shoutValues = [0.012, 0.004, -0.008];
    } else if (shout.includes('calm') || shout.includes('calma')) {
      shoutSector = 'D'; shoutValues = [0.012, 0.006, 0]; shoutCardAdj = -0.10;
    }
    const shoutIndex = opts.losing ? 2 : (opts.leading ? 0 : 1);
    const shoutRaw = shoutValues[shoutIndex];
    const shoutDelta = shoutRaw > 0 ? shoutRaw * shoutRep : shoutRaw;
    // FX.talk arrays are indexed by the halftime score, not by sector.
    const talkDefs = {
      praise: { sector: 'M', values: [0.03, 0.01, -0.02] },
      demand: { sector: 'M', values: [-0.02, 0.01, 0.03] },
      calm: { sector: 'D', values: [0.03, 0.01, 0] },
      motivate: { sector: 'A', values: [0.01, 0.02, 0.02] },
    };
    const talkInput = opts.halftimeTalk;
    const talk = opts.secondHalf && talkInput && talkDefs[String(talkInput.kind || '').toLowerCase()];
    const talkDiff = U.safeNum(talkInput && talkInput.diff, 0);
    const talkDelta = talk ? talk.values[talkDiff > 0 ? 0 : talkDiff === 0 ? 1 : 2] : 0;

    // #24101 OTA 4.0.0: captainMid hanya aktif Babak 2 saat kalah & kapten masih di lapangan
    const captainOnPitch = opts.captainId != null ? Boolean(specifiedCaptain) : true;
    const captainComebackPct = captainOnPitch ? (captainAge >= 28 ? 6 : 3) : 0;
    const captainCardCutPct = captainOnPitch ? (captainAge >= 28 ? 10 : 5) : 0;
    const speedRatio = amxCount > 0 ? (velCount / amxCount) : 0.33;
    let convBonusPct = 0.0;
    const stCfg = C.STYLE_EFFECTS && C.STYLE_EFFECTS[sfx.key];
    if (sfx.key === 'counter') {
      convBonusPct = U.roundTo((0.06 + 0.06 * speedRatio) * 100.0, 1);
    }

    const lineKey = normalizeDefenseLine(opts.defenseLine !== undefined ? opts.defenseLine : opts.line);
    const passKey = normalizePassStyle(opts.passStyle !== undefined ? opts.passStyle : opts.pass);
    const lineTable = C.MATCH_LINE_MUL || { low: [0.08, -0.06, -0.04], normal: [0, 0, 0], high: [-0.08, 0.06, 0.04] };
    const passTable = C.MATCH_PASS_MUL || { short: [0, 0.06, -0.04], mixed: [0, 0, 0], long: [0, -0.06, 0.05] };
    const lm = lineTable[lineKey] || [0, 0, 0];
    const pm = passTable[passKey] || [0, 0, 0];

    // #2095 env[74..76] & #24124/#24125 OTA 4.0.0: redMarkMul, yellowMarkAdd, secondYellow, cardBase (10/9)
    const rmmTable = C.RED_MARK_MUL || { light: 0.45, heavy: 0.50, veryHeavy: 1.20 };
    const ymaTable = C.YELLOW_MARK_ADD || { light: 30, heavy: 10, veryHeavy: 0 };
    const syTable = C.SECOND_YELLOW_PROB || { light: 0.60, heavy: 0.60, veryHeavy: 1.00 };
    const redMarkMul = rmmTable[markKey] !== undefined ? rmmTable[markKey] : 0.50;
    const yellowMarkAdd = ymaTable[markKey] !== undefined ? ymaTable[markKey] : 10;
    const secondYellowProb = syTable[markKey] !== undefined ? syTable[markKey] : 0.60;
    const cardBase = C.CARD_BASE !== undefined ? C.CARD_BASE : (10 / 9);

    let cardRiskLabel = 'Rendah (merah 0.45×, kuning +30 denom)';
    const staminaDrainLabel = (sfx.energy !== undefined && sfx.energy >= 1.08) ? 'Tinggi' : ((sfx.energy !== undefined && sfx.energy <= 0.96) ? 'Hemat' : 'Normal');
    if (isVeryHeavyMark) {
      cardRiskLabel = 'Tinggi (merah 1.20×, kuning-2 100% merah)';
    } else if (isHeavyMark) {
      cardRiskLabel = 'Rendah-Sedang (merah 0.50× · FB assist+)';
    }
    const shoutCardMul = Math.max(0.5, 1.0 + shoutCardAdj);
    const styleCardMul = sfx.card !== undefined ? sfx.card : 1.0;
    const baseCardM = U.safeNum(opts.cardMul, 1.0);
    const effCardMul = cardBase * (1.0 - captainCardCutPct / 100.0) * shoutCardMul * Math.max(0.5, baseCardM * styleCardMul);
    // Expected per-match direct red + 2nd-yellow red from #24124/#24125 (approx 48 checks/side across 2 halves)
    const expDirectRed = (0.0623 * effCardMul * redMarkMul);
    const expYellows = effCardMul * ((24 / (52 + yellowMarkAdd)) + (24 / (39 + yellowMarkAdd)));
    // P(2nd yellow on same player across 10 outfielders) ≈ 0.5 * E[Y]^2 / 10 * secondYellowProb
    const expSecondYellowRed = Math.min(0.20, (0.048 * expYellows * expYellows) * secondYellowProb);
    const redProb = Math.min(0.35, expDirectRed + expSecondYellowRed);
    const applyRedPenalty = !opts.skipRedMul;

    const bugInfo = (C.FORMATION_BUGS && C.FORMATION_BUGS[fk]) || null;

    // #22455 keeperSaveMul (REF/COL + SAI), #36800 Wings Crosser (tanpa MD/ME), #20988 pickShooter + corner/FK conversionMul
    let wingCrossers = 0;
    let centerPlaymakers = 0;
    let finAttackers = 0;
    let gkSaveBonus = 0.0;
    let shooterNum = 0, shooterDen = 0;
    let shooterNum_e = 0;
    let finPickW = 0, totPickW = 0;
    if (xiList.length) {
      let outSumE = 0, outCntE = 0;
      for (const item of xiList) {
        const p = item.player || item;
        const sec = item.sectorCode || 'M';
        if (sec !== 'G' && sec !== 'X') {
          const sc = U.safeNum(item.score !== undefined ? item.score : p.force, 0);
          const baseF = U.safeNum(p && (p.effForce !== undefined ? p.effForce : p.force), sc);
          outSumE += item.engineScore !== undefined ? U.safeNum(item.engineScore, 0) : ((useRealScale && baseF > 0) ? sc * (toRawEngine(baseF) / baseF) : sc);
          outCntE++;
        }
      }
      const avgOutE = outCntE > 0 ? outSumE / outCntE : 15;
      xiList.forEach((item, idx) => {
        const p = item.player || item;
        const pos = String(p.pos || item.slot || '').toUpperCase();
        const s1 = String(p.s1 || '').toUpperCase();
        const s2 = String(p.s2 || '').toUpperCase();
        const rId = item.ruleId !== undefined ? item.ruleId : ruleSlots[idx];
        const sec = item.sectorCode || 'M';
        if (sec === 'G') {
          if (s1 === 'REF' || s1 === 'COL') gkSaveBonus += 0.04;
          else if (s1 === 'SAI') gkSaveBonus += 0.02;
          if (s2 === 'REF' || s2 === 'COL') gkSaveBonus += 0.02;
          else if (s2 === 'SAI') gkSaveBonus += 0.01;
        }
        // #36800: hanya LD, LE, LAT, PD, PE (TIDAK termasuk MD/ME!)
        if (['LD', 'LE', 'LAT', 'PD', 'PE'].includes(pos) && (s1 === 'CRU' || s2 === 'CRU')) {
          wingCrossers++;
        }
        if (sec === 'M' && (s1 === 'PAS' || s2 === 'PAS' || s1 === 'ARM' || s2 === 'ARM')) {
          centerPlaymakers++;
        }
        if (sec === 'A' && (s1 === 'FIN' || s2 === 'FIN')) {
          finAttackers++;
        }
        if (sec !== 'G' && sec !== 'X') {
          let w = sec === 'A' ? 5.0 : sec === 'M' ? 2.0 : 0.4;
          if (s1 === 'FIN' || s2 === 'FIN') w += 4.0;
          if (p && p.top) w *= 1.4;
          else if (isPlayerStar(p)) w *= 1.25;
          const sc = U.safeNum(item.score !== undefined ? item.score : p.force, 0);
          const baseF = U.safeNum(p && (p.effForce !== undefined ? p.effForce : p.force), sc);
          const sc_e = item.engineScore !== undefined ? U.safeNum(item.engineScore, 0) : ((useRealScale && baseF > 0) ? sc * (toRawEngine(baseF) / baseF) : sc);
          shooterNum += sc * w;
          shooterNum_e += sc_e * w;
          shooterDen += w;

          // Exact #20988 pickShooter expected probability weighting for shooterFin (+5%)
          let pw = (rId !== undefined && rId !== null)
            ? (rId <= 9 ? 1 : rId === 10 ? 8 : rId <= 13 ? 4 : rId <= 17 ? 8 : 22)
            : (sec === 'D' ? 1 : sec === 'M' ? 5 : 22);
          if (s1 === 'FIN' || s2 === 'FIN') pw += 4;
          else if (s1 === 'CAB' || s2 === 'CAB') pw += 2;
          const rel = Math.max(0.4, Math.min(2.5, sc_e / Math.max(0.1, avgOutE)));
          pw *= Math.pow(rel, 1.5) * ((p && p.top) ? 1.4 : isPlayerStar(p) ? 1.25 : 1.0);
          totPickW += pw;
          if (s1 === 'FIN' || s2 === 'FIN') finPickW += pw;
        }
      });
    }

    const finProb = totPickW > 0 ? (finPickW / totPickW) : 0;
    const finBonusMul = totPickW > 0
      ? (1.0 + 0.05 * finProb)
      : (1.0 + Math.min(0.05, finAttackers * 0.025));

    // Set piece takers (#20988 cornerTaker CRU +3%/+1.5% & freeKickTaker FIN +2%)
    let cornerMul = 1.0, fkMul = 1.0;
    const xiPlayersSp = xiList.map(it => it.player || it).filter(Boolean);
    if (xiPlayersSp.length) {
      const ckP = opts.cornerTaker || [...xiPlayersSp].sort((a, b) => ((b.s1 === 'CRU' || b.s2 === 'CRU' ? 1 : 0) - (a.s1 === 'CRU' || a.s2 === 'CRU' ? 1 : 0)) || ((b.force || 0) - (a.force || 0)))[0];
      if (ckP) {
        if (ckP.s1 === 'CRU') cornerMul = 1.03;
        else if (ckP.s2 === 'CRU') cornerMul = 1.015;
      }
      const fkP = opts.freeKickTaker || [...xiPlayersSp].sort((a, b) => ((b.s1 === 'FIN' ? 2 : b.pos !== 'G' ? 1 : 0) - (a.s1 === 'FIN' ? 2 : a.pos !== 'G' ? 1 : 0)) || ((b.force || 0) - (a.force || 0)) || (U.safeNum(b.energy, 100) - U.safeNum(a.energy, 100)))[0];
      if (fkP && (fkP.s1 === 'FIN' || fkP.s2 === 'FIN')) fkMul = 1.02;
    }

    const gkSaveMul = U.clamp(1.0 + gkSaveBonus, 0.92, 1.08);
    const conversionMul = 0.965 * U.clamp((1.0 + convBonusPct / 100.0) * finBonusMul * cornerMul * fkMul, 0.88, 1.12);

    const clampCap = (val, base) => base > 0 ? U.clamp(val, base * 0.92, base * 1.08) : val;
    const focusOpt = String(opts.focus || opts.attackFocus || '').toLowerCase();
    const wingMul = wingCrossers > 0 ? (1.0 + 0.02 * Math.min(3, wingCrossers)) : 0.96;

    function finalizeScaleSectors(bGk, bDef, bMid, bAtk, mWNum, aRawS) {
      let rDef = bDef * outfieldGlobalMul;
      let rMid = bMid * outfieldGlobalMul;
      let rAtk = bAtk * outfieldGlobalMul;
      if (opts.secondHalf && opts.losing) rMid *= (1.0 + captainComebackPct / 100.0);
      if (isHome && crowdOver70) rMid *= 1.02;
      if (opts.morale !== undefined && opts.morale !== null && Number(opts.morale) !== 0) {
        rMid *= (1.0 + 0.03 * U.clamp(U.safeNum(opts.morale, 0), -1.0, 1.0));
      }
      if (stCfg) {
        const [dMod, mMod, aMod] = stCfg.sec;
        rDef *= 1.0 + (dMod > 0 ? dMod * sfx.fit : dMod);
        rMid *= 1.0 + (mMod > 0 ? mMod * sfx.fit : mMod);
        rAtk *= 1.0 + (aMod > 0 ? aMod * sfx.fit : aMod);
      } else if (sfx.key === 'offensive') { rAtk *= 1.08; rDef *= 0.92; }
      else if (sfx.key === 'defensive') { rAtk *= 0.92; rDef *= 1.08; }
      else if (sfx.key === 'counter') { rMid *= 0.94; }

      rDef *= (1.0 + lm[0]) * (1.0 + pm[0]);
      rMid *= (1.0 + lm[1]) * (1.0 + pm[1]);
      rAtk *= (1.0 + lm[2]) * (1.0 + pm[2]);

      if (applyRedPenalty) {
        // Rata-rata ekspektasi penalti man-down (#24128 manUp=0.35) setengah laga tersisa ≈ redProb * 0.16
        const redMul = 1.0 - redProb * 0.16;
        rDef *= redMul; rMid *= redMul; rAtk *= redMul;
      }
      // Efek kelelahan styleEnergy rata-rata babak 2 (untuk screening cepat DP; full drain ada di Stage-2 Lances)
      if (opts.includeStyleFatigue && sfx.energy !== undefined && sfx.energy !== 1.0) {
        const halfDrainDiff = (sfx.energy - 1.0) * 14.0; // ~14 poin drain rata-rata paruh laga
        const stFatigueMul = U.clamp(1.0 - (C.ENERGY_SLOPE || 0.001) * halfDrainDiff, 0.96, 1.03);
        rDef *= stFatigueMul; rMid *= stFatigueMul; rAtk *= stFatigueMul;
      }

      if (talk && talk.sector === 'D') rDef *= 1.0 + talkDelta;
      else if (talk && talk.sector === 'M') rMid *= 1.0 + talkDelta;
      else if (talk && talk.sector === 'A') rAtk *= 1.0 + talkDelta;
      if (shoutSector === 'D') rDef *= (1.0 + shoutDelta);
      else if (shoutSector === 'M') rMid *= (1.0 + shoutDelta);
      else if (shoutSector === 'A') rAtk *= (1.0 + shoutDelta);
      const order = coachOrderEffects(opts.order, xiList, Boolean(opts.leading));
      rDef *= 1 + order.DEF; rMid *= 1 + order.MID; rAtk *= 1 + order.ATK;

      const mAvgW = midWeightDen > 0 ? (mWNum / midWeightDen) : 0;
      const aAvgP = cntA > 0 ? (aRawS / cntA) : 0;
      const cRatioMul = (mAvgW > 0 && aAvgP > 0) ? (0.8 + 0.2 * (mAvgW / aAvgP)) : 1.0;

      const fDef = clampCap(rDef, bDef) * altMul;
      const fMid = clampCap(rMid, bMid) * altMul;
      const fAtkCenter = clampCap(rAtk * cRatioMul, bAtk) * altMul;
      const fAtkWings = clampCap(rAtk * wingMul, bAtk) * altMul;
      const fAtk = clampCap(rAtk, bAtk) * altMul;
      return { GK: bGk, DEF: fDef, MID: fMid, ATK: fAtk, atkCenter: fAtkCenter, atkWings: fAtkWings };
    }

    const dispS = finalizeScaleSectors(baseGk, baseDef, baseMid, baseAtk, midWeightNum, atkRawSum);
    const engS = finalizeScaleSectors(baseGk_e, baseDef_e, baseMid_e, baseAtk_e, midWeightNum_e, atkRawSum_e);

    const shooterVal = shooterDen > 0
      ? shooterNum / shooterDen
      : U.safeNum(xiObj && xiObj.avgScore, (dispS.GK + dispS.DEF + dispS.MID + dispS.ATK) / 4);
    const shooterVal_e = shooterDen > 0
      ? shooterNum_e / shooterDen
      : toRawEngine(U.safeNum(xiObj && xiObj.avgScore, (dispS.GK + dispS.DEF + dispS.MID + dispS.ATK) / 4));

    let effAtk = dispS.ATK;
    let effAtk_e = engS.ATK;
    if (focusOpt.includes('wing') || focusOpt.includes('sayap')) { effAtk = dispS.atkWings; effAtk_e = engS.atkWings; }
    else if (focusOpt.includes('center') || focusOpt.includes('tengah')) { effAtk = dispS.atkCenter; effAtk_e = engS.atkCenter; }

    const totalPower = dispS.DEF + dispS.MID + effAtk + dispS.GK * 0.35;

    return {
      formation: fk,
      shape: { D: cntD, M: cntM, A: cntA },
      GK: U.roundTo(dispS.GK, 1),
      DEF: U.roundTo(dispS.DEF, 1),
      MID: U.roundTo(dispS.MID, 1),
      ATK: U.roundTo(effAtk, 1),
      rawATK: U.roundTo(dispS.ATK, 1),
      atkCenter: U.roundTo(dispS.atkCenter, 1),
      atkWings: U.roundTo(dispS.atkWings, 1),
      wingCrossers,
      centerPlaymakers,
      finBonusMul: U.roundTo(finBonusMul, 4),
      gkSaveMul: U.roundTo(gkSaveMul, 4),
      conversionMul: U.roundTo(conversionMul, 4),
      speedRatio: U.roundTo(speedRatio, 3),
      redProb: U.roundTo(redProb, 4),
      markKey,
      markAdj,
      redMarkMul,
      yellowMarkAdd,
      secondYellowProb,
      captainAge,
      captainComebackPct,
      captainCardCutPct,
      altMul: U.roundTo(altMul, 4),
      shooterVal: U.roundTo(shooterVal, 1),
      engineSec: {
        GK: U.roundTo(engS.GK, 2),
        DEF: U.roundTo(engS.DEF, 2),
        MID: U.roundTo(engS.MID, 2),
        ATK: U.roundTo(effAtk_e, 2),
        rawATK: U.roundTo(engS.ATK, 2),
        atkCenter: U.roundTo(engS.atkCenter, 2),
        atkWings: U.roundTo(engS.atkWings, 2),
        shooterVal: U.roundTo(shooterVal_e, 2),
      },
      totalPower: U.roundTo(totalPower, 1),
      convBonusPct,
      cardRiskLabel,
      staminaDrainLabel,
      chemistry: chem,
      hasFormationBug: Boolean(bugInfo && bugInfo.hasBug),
      formationBugInfo: bugInfo,
      defenseLine: lineKey,
      passStyle: passKey,
      styleKey: sfx.key,
      styleLabel: sfx.label,
      styleFit: sfx.fit,
      styleEnergy: sfx.energy,
      styleCard: sfx.card,
      atkCapped4: atkList.length > 3,
    };
  }

  const LINE_LABELS = { low: 'Rendah', normal: 'Normal', high: 'Tinggi' };
  const PASS_LABELS = { short: 'Pendek', mixed: 'Campuran', long: 'Panjang' };

  function normalizeDefenseLine(val) {
    const k = String(val || '').toLowerCase();
    if (k.includes('low') || k.includes('rendah')) return 'low';
    if (k.includes('high') || k.includes('tinggi')) return 'high';
    return 'normal';
  }

  function normalizePassStyle(val) {
    const k = String(val || '').toLowerCase();
    if (k.includes('short') || k.includes('pendek')) return 'short';
    if (k.includes('long') || k.includes('panjang')) return 'long';
    return 'mixed';
  }

  /**
   * Evaluasi seluruh 9 kombinasi Garis Pertahanan x Gaya Umpan (#3988/#23507) dengan sectorCap ±8%.
   */
  function evaluateLinePassCombos(xiObj, formationKey, oppPow, simOpts = {}, secOpts = {}) {
    const lineKeys = ['low', 'normal', 'high'];
    const passKeys = ['short', 'mixed', 'long'];
    const combos = [];
    for (const lnTry of lineKeys) {
      for (const psTry of passKeys) {
        const pow = computeEngineSectorPower(xiObj, formationKey, {
          ...secOpts,
          defenseLine: lnTry,
          passStyle: psTry,
        });
        const sim = simulateMatchExpectation(pow, oppPow, simOpts);
        combos.push({
          line: lnTry,
          pass: psTry,
          lineLabel: LINE_LABELS[lnTry],
          passLabel: PASS_LABELS[psTry],
          pow,
          sim,
          winPct: sim.winPct,
          drawPct: sim.drawPct,
          lossPct: sim.lossPct,
          xPts: sim.xPts,
          xGF: sim.xGF,
          xGA: sim.xGA,
          possPct: sim.possPct,
        });
      }
    }
    const baseRow = combos.find(c => c.line === 'normal' && c.pass === 'mixed') || combos[4];
    combos.sort((a, b) => (b.xPts - a.xPts) || (b.winPct - a.winPct) || ((a.line === 'normal' && a.pass === 'mixed') ? -1 : 0));
    const top = combos[0];
    const useTop = top && (top.xPts >= baseRow.xPts + 0.008);
    const chosen = useTop ? top : baseRow;
    const deltaWin = U.roundTo(chosen.winPct - baseRow.winPct, 1);
    const deltaPts = U.roundTo(chosen.xPts - baseRow.xPts, 3);

    const compare = combos.slice(0, 5).map(c => ({
      line: c.line,
      pass: c.pass,
      lineLabel: c.lineLabel,
      passLabel: c.passLabel,
      winPct: c.winPct,
      drawPct: c.drawPct,
      lossPct: c.lossPct,
      xPts: c.xPts,
      xGF: c.xGF,
      xGA: c.xGA,
      possPct: c.possPct,
      isRec: c.line === chosen.line && c.pass === chosen.pass,
      isBase: c.line === 'normal' && c.pass === 'mixed',
    }));
    if (!compare.some(c => c.isBase)) {
      compare.push({
        line: baseRow.line,
        pass: baseRow.pass,
        lineLabel: baseRow.lineLabel,
        passLabel: baseRow.passLabel,
        winPct: baseRow.winPct,
        drawPct: baseRow.drawPct,
        lossPct: baseRow.lossPct,
        xPts: baseRow.xPts,
        xGF: baseRow.xGF,
        xGA: baseRow.xGA,
        possPct: baseRow.possPct,
        isRec: chosen === baseRow,
        isBase: true,
      });
    }

    const dMid = U.roundTo(chosen.pow.MID - baseRow.pow.MID, 1);
    const dDef = U.roundTo(chosen.pow.DEF - baseRow.pow.DEF, 1);
    const dAtk = U.roundTo(chosen.sim.effAtkUser - baseRow.sim.effAtkUser, 1);
    let why = '';
    if (chosen.line === 'high' && chosen.pass === 'short') {
      why = `Tinggi + Pendek mendorong MID (+${dMid}, dipotong batas ±8% #23507) sambil menjaga ATK (${dAtk >= 0 ? '+' : ''}${dAtk}) dan hanya melepas DEF (${dDef >= 0 ? '+' : ''}${dDef}): +${deltaWin}% Win vs Normal/Campuran.`;
    } else if (chosen.line === 'normal' && chosen.pass === 'mixed') {
      why = `Normal + Campuran paling efisien (${chosen.winPct}% Win) — opsi lain terbentur batas cap ±8% atau penalti sektor tidak sebanding.`;
    } else {
      why = `Simulasi tertinggi di Garis ${chosen.lineLabel} + Umpan ${chosen.passLabel} (${chosen.winPct}% Win · ${deltaWin >= 0 ? '+' : ''}${deltaWin}% vs Normal/Campuran; ΔMID ${dMid >= 0 ? '+' : ''}${dMid}, ΔATK ${dAtk >= 0 ? '+' : ''}${dAtk}, ΔDEF ${dDef >= 0 ? '+' : ''}${dDef}).`;
    }

    return {
      defenseLine: chosen.line,
      passStyle: chosen.pass,
      defenseLineLabel: chosen.lineLabel,
      passStyleLabel: chosen.passLabel,
      chosenPow: chosen.pow,
      chosenSim: chosen.sim,
      deltaWin,
      deltaPts,
      why,
      compare,
    };
  }

  // #21806 gapDamp: skala engine (/10 dari skor tampilan): linear s.d. knee 1.6 (16 di tampilan), lalu slope 0.8
  function gapDamp(diffEngine) {
    const abs = Math.abs(diffEngine);
    if (abs <= 1.6) return diffEngine;
    return (diffEngine < 0 ? -1 : 1) * (1.6 + (abs - 1.6) * 0.8);
  }

  /**
   * Resolusi faktor kondisi laga (#21362/#21365/#21366/#21367/#22073):
   * Menghasilkan missMul, energyMul & cardMul untuk masing-masing sisi (User vs Opponent)
   * dari objek `autoCond` maupun override manual UI (cuaca/wasit).
   */
  // Native scaleGoalWeight rescales the goal probability while preserving
  // the weights of the non-goal outcomes.
  function scaleGoalWeight(goal, other, multiplier = 1) {
    if (multiplier === 1 || goal <= 0 || other <= 0) return goal;
    const probability = Math.min(0.9, goal / (goal + other) * multiplier);
    return probability * other / (1 - probability);
  }

  // The live tick applies the early-lance factor to the goal weight before
  // scaleGoalWeight; multiplying the resulting probability is not equivalent.
  function goalConversionProbability(goalWeight, otherWeight, conversionMul, earlyMul, goalMul) {
    const goal = scaleGoalWeight(goalWeight * conversionMul * earlyMul, otherWeight, goalMul);
    return goal + otherWeight > 0 ? goal / (goal + otherWeight) : 0;
  }

  function resolveMatchCondFactors(cond, isHome, neutral = false) {
    const c = (cond && typeof cond === 'object') ? cond : {};
    const weather = String(c.weather || c.weatherKey || 'clear').toLowerCase();
    const refStyle = String(c.refStyle || c.refKey || 'normal').toLowerCase();
    const altHit = neutral ? 0 : Math.max(0, U.safeNum(c.altHit, 0));
    const alt = neutral ? 0 : Math.max(0, U.safeNum(c.alt, 0));
    const varOn = Boolean(c.varOn);

    const Cond = LF.conditions || null;
    const missMul = (c.missMul !== undefined)
      ? Math.max(0.8, U.safeNum(c.missMul, 1.0))
      : (Cond && typeof Cond.condMissMul === 'function'
        ? Cond.condMissMul(weather)
        : (weather === 'rain' ? 1.12 : (weather === 'snow' ? 1.18 : 1.0)));

    const energyFromWeatherAlt = (side) => {
      if (Cond && typeof Cond.condEnergyMul === 'function') {
        return Cond.condEnergyMul(weather, altHit, side);
      }
      const wm = weather === 'heat' ? 1.12 : (weather === 'snow' ? 1.05 : 1.0);
      const am = (side === 'away' && altHit > 0) ? (1 + 0.35 * altHit) : 1.0;
      return wm * am;
    };
    const cardFromRef = (side) => {
      if (Cond && typeof Cond.condCardMul === 'function') {
        return Cond.condCardMul(refStyle, side);
      }
      if (refStyle === 'strict') return 1.2;
      if (refStyle === 'lenient') return 0.82;
      if (refStyle === 'home') return side === 'home' ? 0.85 : 1.2;
      return 1.0;
    };

    const eHome = (c.energyMulHome !== undefined) ? U.safeNum(c.energyMulHome, 1.0) : energyFromWeatherAlt('home');
    const eAway = (c.energyMulAway !== undefined) ? U.safeNum(c.energyMulAway, 1.0) : energyFromWeatherAlt('away');
    const kHome = (c.cardMulHome !== undefined) ? U.safeNum(c.cardMulHome, 1.0) : cardFromRef('home');
    const kAway = (c.cardMulAway !== undefined) ? U.safeNum(c.cardMulAway, 1.0) : cardFromRef('away');

    return {
      weather,
      refStyle,
      alt,
      altHit,
      varOn,
      goalMul: U.safeNum(c.goalMul, 1),
      missMul: U.roundTo(missMul, 3),
      userEnergyMul: U.roundTo(isHome ? eHome : eAway, 3),
      oppEnergyMul: U.roundTo(isHome ? eAway : eHome, 3),
      userCardMul: U.roundTo(isHome ? kHome : kAway, 3),
      oppCardMul: U.roundTo(isHome ? kAway : kHome, 3),
    };
  }

  /**
   * Model analitik berdasarkan sebagian rumus peluang pada _loop5:
   * Menghitung peluang menang/seri/kalah, ekspektasi gol (xG), penguasaan bola, dan jumlah tembakan
   * mengaproksimasi peluang dengan rumus berikut:
   *   1) Duel MID: (55 * pAtt) / (55 * pAtt + 45 * pDef) dengan div=8 & homeBonus=+0.3
   *   2) Shot Attempt (jika menang MID): sAtt / (sAtt + sDef)
   *   3) Goal vs GK Save vs Miss: gkVal - shooterVal (base 35.55 / 40.55 + 15 * missMul vs 5.5 / 4.5 / 3.0)
   */
  function simulateMatchExpectation(uPow, oPow, opts = {}) {
    const isHome = Boolean(opts.isHome);
    const neutral = Boolean(opts.neutral);
    const focus = String(opts.focus || 'Center').toLowerCase();
    const oFocus = String(opts.oppFocus || 'Center').toLowerCase();
    const uStyle = String(opts.style || 'Balanced').toLowerCase();
    const oStyle = String(opts.oppStyle || 'Balanced').toLowerCase();
    const condRef = (opts.autoCond || opts.cond) ? resolveMatchCondFactors(opts.autoCond || opts.cond, isHome, neutral) : null;
    const missMul = Math.max(0.8, U.safeNum(opts.missMul, condRef ? condRef.missMul : 1.0));
    const goalMul = U.safeNum(opts.goalMul, condRef ? condRef.goalMul : 1);

    const useRealScale = (opts.realScale !== undefined) ? Boolean(opts.realScale) : Boolean(C && C._activeRealScale);
    const fieldCurve = U.safeInt(opts.fieldCurve !== undefined ? opts.fieldCurve : (C && C._activeFieldCurve), 2);
    const toRawScale = (v) => {
      const n = U.safeNum(v, 30);
      if (!useRealScale) return n;
      return Math.max(1, U.fieldForce(n, true, fieldCurve));
    };
    const pickSec = (pow, focusStr) => {
      const src = (pow && pow.engineSec) ? pow.engineSec : null;
      if (src) {
        const aVal = focusStr.includes('wing')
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
      const aDisp = focusStr.includes('wing')
        ? U.safeNum(pow && pow.atkWings, pow && pow.ATK)
        : U.safeNum(pow && pow.atkCenter, ((pow && pow.ATK || 30) * 0.8 + (pow && pow.MID || 30) * 0.2));
      return {
        GK: toRawScale(U.safeNum(pow && pow.GK, 35)) / 10,
        DEF: toRawScale(U.safeNum(pow && pow.DEF, 30)) / 10,
        MID: toRawScale(U.safeNum(pow && pow.MID, 30)) / 10,
        ATK: toRawScale(aDisp) / 10,
        shooter: toRawScale(U.safeNum(pow && pow.shooterVal, 40)) / 10,
      };
    };
    const uAtk = focus.includes('wing')
      ? U.safeNum(uPow && uPow.atkWings, uPow && uPow.ATK)
      : U.safeNum(uPow && uPow.atkCenter, (((uPow && uPow.ATK) || 30) * 0.8 + ((uPow && uPow.MID) || 30) * 0.2));
    const oAtk = oFocus.includes('wing')
      ? U.safeNum(oPow && oPow.atkWings, oPow && oPow.ATK)
      : U.safeNum(oPow && oPow.atkCenter, (((oPow && oPow.ATK) || 30) * 0.8 + ((oPow && oPow.MID) || 30) * 0.2));
    const uSec = pickSec(uPow, focus);
    const oSec = pickSec(oPow, oFocus);

    // #22454 conversionMul: 0.965 * clamp(0.88, 1.12, counterMul * finBonusMul * ...)
    const uFinMul = U.safeNum(uPow.finBonusMul, 1.025);
    const oFinMul = U.safeNum(oPow.finBonusMul, 1.025);
    const uGkSaveMul = U.safeNum(uPow.gkSaveMul, 1.0);
    const oGkSaveMul = U.safeNum(oPow.gkSaveMul, 1.0);
    const uConvMul = U.safeNum(uPow.conversionMul, 0.965 * U.clamp((uStyle.includes('counter') ? 1.09 : 1.0) * uFinMul, 0.88, 1.12));
    const oConvMul = U.safeNum(oPow.conversionMul, 0.965 * U.clamp((oStyle.includes('counter') ? 1.09 : 1.0) * oFinMul, 0.88, 1.12));
    const homeMid = C.MATCH_HOME_MID !== undefined ? C.MATCH_HOME_MID : 0.3;
    const homeShot = C.MATCH_HOME_SHOT !== undefined ? C.MATCH_HOME_SHOT : 0.0;
    const hU = (!neutral && isHome) ? homeMid : 0.0;
    const hO = (!neutral && !isHome) ? homeMid : 0.0;
    const nPerSide = 48; // 96 total lances rata-rata per laga

    function sideRates(att, def, attHomeBonus, attIsHome, convMul, defGkSaveMul) {
      const midD = gapDamp(att.MID - def.MID);
      const pAtt = Math.max(0.2, 1 + midD / 8 + attHomeBonus);
      const pDef = Math.max(0.2, 1 - midD / 8);
      const duelProb = (55 * pAtt) / (55 * pAtt + 45 * pDef);

      const atkD = gapDamp(att.ATK - def.DEF);
      const sAtt = Math.max(0.2, 1 + atkD / 8 + attHomeBonus);
      const sDef = Math.max(0.2, 1 - atkD / 8);
      const shotGivenDuel = sAtt / (sAtt + sDef);

      const diffGk = def.GK - att.shooter;
      const dampGk = diffGk < 0 ? gapDamp(diffGk) : diffGk;
      // #3841 FX.homeShot = 0 & #51163 (_loop5): penalti/bonus kandang pada shot dihapus (0.0)
      const sideHomeAdj = neutral ? 0.0 : (attIsHome ? homeShot : -homeShot);
      const gkF = Math.max(0.2, 1 + dampGk / 8 + sideHomeAdj) * defGkSaveMul;
      const missF = Math.max(0.2, 1 - dampGk / 8 + sideHomeAdj);

      // Ordinary-shot score brake; this marginal approximation omits score-lead and reputation effects.
      const mkConv = (numC, gkDen) => {
        const other = gkDen * gkF + 15 * missF * missMul;
        const earlyComp = C.EARLY_GOAL_COMP || 1.08;
        return [0.125, 0.25, 0.45, earlyComp].map(early =>
          goalConversionProbability(numC, other, convMul, early, goalMul));
      };
      const convLt3 = mkConv(5.5, 35.55);
      const conv34 = mkConv(4.9, 40.55);
      const conv5 = mkConv(4.5, 40.55);
      const conv69 = mkConv(4.0, 40.55);
      return { duelProb, shotProb: duelProb * shotGivenDuel, convLt3, conv34, conv5, conv69 };
    }

    const rU = sideRates(uSec, oSec, hU, isHome, uConvMul, oGkSaveMul);
    const rO = sideRates(oSec, uSec, hO, !isHome, oConvMul, uGkSaveMul);

    function goalDist(r) {
      const maxG = 15;
      let dp = new Array(maxG + 1).fill(0);
      dp[0] = 1;
      for (let i = 0; i < nPerSide; i++) {
        // Approximate minute bands across 48 chances per side.
        const earlyIndex = Math.min(i, 3);
        const ndp = new Array(maxG + 1).fill(0);
        for (let g = 0; g <= maxG; g++) {
          if (dp[g] === 0) continue;
          const baseC = g >= 15 ? 0 : (g >= 6 ? r.conv69 : (g === 5 ? r.conv5 : (g >= 3 ? r.conv34 : r.convLt3)));
          const pGoal = g >= maxG ? 0 : r.shotProb * baseC[earlyIndex];
          ndp[g] += dp[g] * (1 - pGoal);
          if (g < maxG) ndp[g + 1] += dp[g] * pGoal;
          else ndp[g] += dp[g] * pGoal;
        }
        dp = ndp;
      }
      return dp;
    }

    const dpU = goalDist(rU);
    const dpO = goalDist(rO);
    let pWin = 0, pDraw = 0, pLoss = 0, xGF = 0, xGA = 0;
    for (let gu = 0; gu < dpU.length; gu++) {
      xGF += gu * dpU[gu];
      for (let go = 0; go < dpO.length; go++) {
        const p = dpU[gu] * dpO[go];
        if (gu > go) pWin += p;
        else if (gu === go) pDraw += p;
        else pLoss += p;
      }
    }
    for (let go = 0; go < dpO.length; go++) xGA += go * dpO[go];

    const possPct = (rU.duelProb / Math.max(0.01, rU.duelProb + rO.duelProb)) * 100;
    return {
      ...(opts.includeGoalDistribution ? { goalDistGF: dpU, goalDistGA: dpO } : {}),
      winPct: U.roundTo(pWin * 100, 1),
      drawPct: U.roundTo(pDraw * 100, 1),
      lossPct: U.roundTo(pLoss * 100, 1),
      xPts: U.roundTo(pWin * 3 + pDraw, 3),
      xGF: U.roundTo(xGF, 2),
      xGA: U.roundTo(xGA, 2),
      possPct: U.roundTo(possPct, 1),
      uShots: U.roundTo(nPerSide * rU.shotProb, 1),
      oShots: U.roundTo(nPerSide * rO.shotProb, 1),
      effAtkUser: U.roundTo(uAtk, 1),
      effAtkOpp: U.roundTo(oAtk, 1),
      missMul: U.roundTo(missMul, 3),
      condApplied: condRef
        ? { weather: condRef.weather, refStyle: condRef.refStyle, altHit: condRef.altHit }
        : (missMul !== 1.0 ? { missMul: U.roundTo(missMul, 3) } : null),
    };
  }

  // Bytecode #24016 / OTA 3.0.0 chooseAITactics:
  // Bobot probabilitas gaya main berdasarkan diff + VEL + styleFx fit^2
  // #22139 uses the best eleven fit/unsuspended players sorted by displayed
  // force, then averages each player's fieldForce (not fieldForce of the mean).
  function aiTopPlayers(roster) {
    return (Array.isArray(roster) ? roster : []).filter(p => p && !p.injured && !p.suspended)
      .slice().sort((a, b) => U.safeNum(b.force, 0) - U.safeNum(a.force, 0)).slice(0, 11);
  }
  function aiTopFieldAverage(roster) {
    const top = aiTopPlayers(roster);
    return top.length ? top.reduce((sum, p) => sum + U.fieldForce(U.safeNum(p.force, 0)), 0) / top.length : null;
  }

  function predictAiTacticsDetail(oppForce, userForce, oppIsHome = false, oppXiPlayers = null) {
    const diff = oppForce - userForce;
    let velDefCount = 0;
    let velTotalCount = 0;
    let wingCruCount = 0;
    let centerTags = 0;
    const wingNames = [];
    const centerNames = [];

    for (const p of (oppXiPlayers || [])) {
      const pos = p.pos || '';
      const s1 = p.s1 || '';
      const s2 = p.s2 || '';
      if (s1 === 'VEL' || s2 === 'VEL') {
        velTotalCount++;
        if (!['G', 'ZD', 'ZE', 'ZAG', 'Z'].includes(pos)) {
          velDefCount++;
        }
      }
      if (['LD', 'LE', 'LAT', 'PD', 'PE'].includes(pos) && (s1 === 'CRU' || s2 === 'CRU')) {
        wingCruCount++;
        if (wingNames.length < 3) wingNames.push(`${p.name || U.posEn(pos)}(CRS)`);
      }
      if (['VOL', 'V', 'MC', 'MA', 'MO', 'MEI', 'SA', 'ATA', 'A'].includes(pos) && (s1 === 'PAS' || s2 === 'PAS' || s1 === 'ARM' || s2 === 'ARM')) {
        centerTags++;
        if (centerNames.length < 3) centerNames.push(`${p.name || U.posEn(pos)}(${U.skillEn(s1)})`);
      }
    }

    const fitSq = (stKey) => {
      const f = styleFx(stKey, oppXiPlayers || []).fit;
      return f * f;
    };

    let weights = {};
    if (diff <= -4.0) {
      if (velDefCount >= 2) {
        weights = {
          counter: 50,
          counterPress: 10 * fitSq('counterPress'),
          lowBlock: 25 * fitSq('lowBlock'),
          balanced: 15,
        };
      } else {
        weights = {
          defensive: 25,
          lowBlock: 35 * fitSq('lowBlock'),
          balanced: 40,
        };
      }
    } else if (diff >= 6.0) {
      weights = {
        offensive: 30,
        highPress: 20 * fitSq('highPress'),
        possession: 20 * fitSq('possession'),
        vertical: 8 * fitSq('vertical'),
        balanced: 22,
      };
    } else {
      weights = {
        balanced: 52,
        counter: velDefCount >= 3 ? 8 : 2,
        possession: 9 * fitSq('possession'),
        vertical: 6 * fitSq('vertical'),
        direct: 5 * fitSq('direct'),
        highPress: 6 * fitSq('highPress'),
        counterPress: 4 * fitSq('counterPress'),
        lowBlock: 3 * fitSq('lowBlock'),
      };
    }

    const totW = Math.max(0.01, Object.values(weights).reduce((s, v) => s + v, 0));
    const aiStyleProbs = Object.entries(weights)
      .map(([k, w]) => ({
        styleKey: k,
        style: styleDisplayLabel(k),
        probPct: U.roundTo((w / totW) * 100, 1),
      }))
      .sort((a, b) => b.probPct - a.probPct);

    const topAi = aiStyleProbs[0] || { styleKey: 'balanced', style: 'Balanced', probPct: 100 };
    const aiStyle = topAi.style;
    const aiStyleKey = topAi.styleKey;
    const topSummary = aiStyleProbs.slice(0, 3).map(x => `${x.style} ${x.probPct}%`).join(' / ');
    let styleReason = `Selisih Force (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}, OTA 3.0.0) → peluang AI: ${topSummary}`;
    if (diff <= -4.0 && velDefCount >= 2) {
      styleReason = `Lawan kalah Force ${diff.toFixed(1)} (≤ -4.0) & punya ${velDefCount} VEL → favorit AI: ${topSummary}`;
    } else if (diff >= 6.0) {
      styleReason = `Lawan unggul Force +${diff.toFixed(1)} (≥ +6.0) → favorit AI: ${topSummary}`;
    }

    let aiFocus = 'Center';
    let focusReason = `Pemain sayap (RB/LB/RW/LW) ber-skill CRS hanya ${wingCruCount} (< 2 di #24891) → AI otomatis fokus Center`;
    if (wingCruCount >= 2) {
      aiFocus = 'Wings';
      focusReason = `Lawan punya ${wingCruCount} pemain RB/LB/RW/LW ber-skill CRS (≥ 2 di #24891: ${wingNames.join(', ')}) → AI otomatis fokus Wings`;
    }

    let counterTip = 'Balanced';
    if (aiStyleKey === 'offensive' || aiStyleKey === 'highPress') {
      counterTip = 'Counter-Attack / Vertical (+konversi saat DEF lawan terbuka / high press boros stamina)';
    } else if (aiStyleKey === 'defensive' || aiStyleKey === 'lowBlock') {
      counterTip = 'Possession (+MID) atau Offensive (+ATK) untuk membongkar parkir bus lawan';
    } else if (aiStyleKey === 'counter' || aiStyleKey === 'counterPress') {
      counterTip = 'Possession / Balanced (+PAS/ARM) untuk menjaga penguasaan tanpa membuka transisi';
    } else {
      counterTip = 'Dominasi H2H Lini Tengah + Marking Heavy / gaya dengan Style Fit tertinggi';
    }

    return {
      aiStyle,
      aiStyleKey,
      aiStyleProbs,
      aiFocus,
      diff: U.roundTo(diff, 1),
      wingTags: wingCruCount,
      centerTags,
      velDefCount,
      velTotalCount,
      styleReason,
      focusReason,
      counterTip,
    };
  }

  function predictAiTactics(oppForce, userForce, oppIsHome = false, oppXiPlayers = null) {
    const det = predictAiTacticsDetail(oppForce, userForce, oppIsHome, oppXiPlayers);
    return {
      aiStyle: det.aiStyle,
      aiFocus: det.aiFocus,
      counterTip: det.counterTip,
    };
  }

  /**
   * Rekomendasi Taktik & Matchup H2H Spesifik Lawan:
   * Hanya menggunakan opsi taktik valid di bytecode #3492:
   * - Play Style: Balanced | Offensive | Counter-Attack
   * - Attack Focus: Wings | Center (TIDAK ADA Mixed)
   * - Marking: Light (0%) | Heavy (+4% DEF) | Very Heavy (+8% DEF) (TIDAK ADA Normal)
   */
  /**
   * Auto Custom-Slot Optimizer (#19555/#19558/#22023):
   * Menguji hingga <=10 varian custom slot berdampak tertinggi pada formasi dasar `baseFk`
   * (mengubah slot MID wildcard/wrong-foot ke MC/MA/role alami & menyelaraskan slot ATK ke PD/PE/SA)
   * untuk mencari kombinasi xPts tertinggi dengan penalti salah kaki minimal.
   */
  function optimizeCustomSlots(baseFk, userRoster, oppPow, opts = {}) {
    const baseSpec = resolveFormationSpec(baseFk);
    const canonBase = baseSpec.base;
    const baseSlots = C.FORMATIONS[canonBase] || C.FORMATIONS['4-3-3'];
    const baseRules = (C.FORMATION_RULE_SLOTS && C.FORMATION_RULE_SLOTS[canonBase]) || [];
    const midRoles = C.CUSTOM_MID_ROLES || ['VOL', 'MC', 'MA', 'PD', 'PE'];
    const atkRoles = C.CUSTOM_ATK_ROLES || ['ATA', 'SA', 'PD', 'PE'];

    const isHome = Boolean(opts.isHome);
    const foreignCap = opts.foreignCap !== undefined ? opts.foreignCap : 7;
    const userCountry = opts.userCountry || '';
    const excludeIds = opts.excludeIds || null;
    const rotationMode = Boolean(opts.rotationMode);
    const repLevel = opts.repLevel !== undefined ? opts.repLevel : 3;
    const style = opts.style || 'Balanced';
    const marking = opts.marking || 'Heavy';
    const oppFocus = opts.oppFocus || 'Center';
    const oppStyle = opts.oppStyle || 'Balanced';
    const missMul = U.safeNum(opts.missMul, 1.0);
    const goalMul = U.safeNum(opts.goalMul, 1.0);
    const defenseLine = opts.defenseLine || opts.line || 'normal';
    const passStyle = opts.passStyle || opts.pass || 'mixed';
    const uCondOpts = {
      altHit: U.safeNum(opts.altHit, 0),
      energyMul: U.safeNum(opts.energyMul, 1.0),
      cardMul: opts.cardMul,
      captainId: opts.captainId,
    };

    function evalKey(fk) {
      const res = solveBestXi(userRoster, fk, foreignCap, userCountry, excludeIds, rotationMode, repLevel);
      const uPow = computeEngineSectorPower(res, fk, {
        isHome, crowdOver70: true, style, marking, defenseLine, passStyle, ...uCondOpts,
      });
      const simC = simulateMatchExpectation(uPow, oppPow, {
        isHome, neutral: false, focus: 'Center', oppFocus, style, oppStyle, missMul, goalMul,
      });
      const simW = simulateMatchExpectation(uPow, oppPow, {
        isHome, neutral: false, focus: 'Wings', oppFocus, style, oppStyle, missMul, goalMul,
      });
      const optFocus = simC.xPts >= simW.xPts ? 'Center' : 'Wings';
      const sim = optFocus === 'Center' ? simC : simW;
      const spec = resolveFormationSpec(fk);
      const score = sim.xPts * 40.0;
      return {
        key: spec.key,
        base: spec.base,
        isCustom: spec.isCustom,
        overrides: spec.overrideList,
        atkMod: spec.atkMod,
        defMod: spec.defMod,
        res,
        uPow: { ...uPow, ATK: sim.effAtkUser, atkMod: spec.atkMod, defMod: spec.defMod },
        sim,
        optFocus,
        score: U.roundTo(score, 2),
      };
    }

    const baseEval = evalKey(canonBase);
    const candKeys = new Set();
    const pushKey = (k) => {
      if (candKeys.size >= 10) return;
      const sp = resolveFormationSpec(k);
      if (sp.isCustom && sp.key !== canonBase) candKeys.add(sp.key);
    };

    if (opts.activeFormationRaw) {
      const actSp = resolveFormationSpec(opts.activeFormationRaw);
      if (actSp.base === canonBase && actSp.isCustom) pushKey(actSp.key);
    }

    const naturalTokens = [];
    const wfMcTokens = [];
    const wfMaTokens = [];
    const atkNaturalTokens = [];
    for (let i = 1; i < baseSlots.length; i++) {
      const assign = (baseEval.res.xi || []).find(a => a.slotIdx === i) || baseEval.res.xi[i];
      if (!assign || !assign.player) continue;
      const bRole = baseSlots[i];
      const ri = C.RULE_SLOT_INFO && C.RULE_SLOT_INFO[baseRules[i]];
      if (!ri) continue;
      const pPos = assign.player.pos;
      const isWild = baseRules[i] === 10 || baseRules[i] === 17;
      if (ri.sec === 'M') {
        if (midRoles.includes(pPos) && pPos !== bRole) {
          naturalTokens.push(`${i}${pPos}`);
        }
        if (assign.wrongFoot || isWild || assign.compat < 0.99) {
          if (bRole !== 'MC') wfMcTokens.push(`${i}MC`);
          if (bRole !== 'MA') wfMaTokens.push(`${i}MA`);
          if (pPos === 'PD' || pPos === 'PE') pushKey(`${canonBase}~${i}${pPos}`);
          else if (bRole !== 'MC') pushKey(`${canonBase}~${i}MC`);
        }
      } else if (ri.sec === 'A') {
        if (atkRoles.includes(pPos) && pPos !== bRole) {
          atkNaturalTokens.push(`${i}${pPos}`);
          pushKey(`${canonBase}~${i}${pPos}`);
        }
      }
    }

    if (wfMcTokens.length) pushKey(`${canonBase}~${wfMcTokens.join('~')}`);
    if (wfMaTokens.length) pushKey(`${canonBase}~${wfMaTokens.join('~')}`);
    if (naturalTokens.length) pushKey(`${canonBase}~${naturalTokens.join('~')}`);
    if (wfMcTokens.length && atkNaturalTokens.length) {
      pushKey(`${canonBase}~${[...wfMcTokens, ...atkNaturalTokens].join('~')}`);
    }
    if (naturalTokens.length && atkNaturalTokens.length) {
      pushKey(`${canonBase}~${[...naturalTokens, ...atkNaturalTokens].join('~')}`);
    }

    let bestCustom = null;
    for (const ck of candKeys) {
      const ev = evalKey(ck);
      if (!bestCustom || ev.score > bestCustom.score) {
        bestCustom = ev;
      }
    }

    if (!bestCustom) return null;
    const deltaPts = U.roundTo(bestCustom.sim.xPts - baseEval.sim.xPts, 3);
    const deltaWin = U.roundTo(bestCustom.sim.winPct - baseEval.sim.winPct, 1);
    const wfSaved = baseEval.res.wrongFootCount - bestCustom.res.wrongFootCount;
    const isUpgrade = (deltaPts >= 0.002) || (wfSaved > 0 && deltaPts >= -0.002) || (bestCustom.score > baseEval.score + 0.05);
    if (!isUpgrade) return null;

    return {
      baseKey: canonBase,
      customKey: bestCustom.key,
      label: bestCustom.overrides.map(o => `#${o.idx + 1} ${o.from}→${o.role}`).join(' · '),
      overrides: bestCustom.overrides,
      winPct: bestCustom.sim.winPct,
      drawPct: bestCustom.sim.drawPct,
      lossPct: bestCustom.sim.lossPct,
      xPts: bestCustom.sim.xPts,
      xGF: bestCustom.sim.xGF,
      xGA: bestCustom.sim.xGA,
      possPct: bestCustom.sim.possPct,
      optFocus: bestCustom.optFocus,
      wrongFootCount: bestCustom.res.wrongFootCount,
      wfSaved,
      atkMod: bestCustom.atkMod,
      defMod: bestCustom.defMod,
      deltaPts,
      deltaWin,
      avgScore: bestCustom.res.avgScore,
      uPow: bestCustom.uPow,
    };
  }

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

    if (refusesStatus(p, sLv, bLv, rankInClub, 0)) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseLevel', code: 'REFUSE_LVL', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }
    if (!isUnattached && refusesDistance(p, sCountry, buyerCountry, sLv, bLv, 0, bDiv, ex.contSlack || 0)) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseDistance', code: 'REFUSE_DIST', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }

    const ceil = buyerForceCeiling(buyerRep, buyerDiv, avgTop11, ctLevel);
    let doubleSalary = pol.clubPolicy === 'doubleSalary';
    if ((p.force || 0) > ceil + 5) {
      return { status: 'REFUSE', mult: pol.mult, reason: 'refuseLevel', code: 'REFUSE_LVL', isKeyTop: pol.isKeyTop, isYoungStar: pol.isYoungStar, stance: pol.stance || null };
    }
    if ((p.force || 0) > ceil) {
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

    if (refusesDistance(p, sellerCountry, buyerCountry, sLv, bLv, bp.levelGap || 2, bDiv, ex.contSlack || 0)) return false;
    if (refusesStatus(p, sLv, bLv, rankInClub, bp.levelGap || 2)) return false;

    if (ex.buyerRep !== undefined) {
      const ceil = buyerForceCeiling(ex.buyerRep, bDiv, ex.avgTop11 || 0, ex.ctLevel || 1);
      if ((p.force || 0) > ceil + 5 + (bp.forceOver || 5)) return false;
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

  LF.tactics = {
    repToLevel,
    classifyFormationFit,
    attachFormationFitTiers,
    normalizeStyleKey,
    styleDisplayLabel,
    styleFx,
    adaptSlots,
    adaptedPos,
    adaptingPos,
    adaptStage,
    adaptWeeklyGain,
    adaptWeeksLeft,
    canAdaptReason,
    getSkillPoolForPosition,
    skillSlots,
    skillWeeklyGain,
    skillWeeksLeft,
    estimateNewSkillWeeks,
    canStartSkillReason,
    checkSkillPlanStatus,
    recommendPositionAdaptations,
    evalSkillStacking,
    evalSkillStackingForSector,
    integrationOf,
    rhythmOf,
    teamChemistry,
    chemistryMul,
    arriveAtClubInit,
    computeSquadMoodsV9,
    computeTeamMoraleV9,
    slotCompatFactor,
    isPlayerStar,
    evalPlayerForSlot,
    auditSetPieces,
    parseFormationKey,
    resolveFormationSpec,
    scaleGoalWeight,
    goalConversionProbability,
    resolveMatchCondFactors,
    solveBestXi,
    resolveForeignRule,
    foreignRuleForMatch,
    isForeignForRule,
    computeEngineSectorPower,
    evaluateLinePassCombos,
    normalizeDefenseLine,
    normalizePassStyle,
    simulateMatchExpectation,
    optimizeCustomSlots,
    aiTopPlayers,
    energyPerDraw,
    energyDrawsRegular,
    realtimeEnergy,
    injurySelectionWeight,
    coachOrderEffects,
    scoreBrakeWeights,
    aiTopFieldAverage,
    predictAiTacticsDetail,
    predictAiTactics,
    recommendMatchupForOpponent,
    buildSkillContextSignature,
    resolveSkillPlanContext,
    evaluateSkillChange,
    recommendSkillTraining,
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
  };
})(typeof window !== 'undefined' ? window : globalThis);
