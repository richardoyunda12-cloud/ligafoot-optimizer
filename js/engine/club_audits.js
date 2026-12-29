/**
 * LigaFoot Optimizer — Club Audits, Telemetry & Quant Inputs (R4 split from club.js)
 * Wajib dimuat SEBELUM js/engine/club.js.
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

  function auditAutoSettings(save, uTeam, userRoster, trainAudit) {
    const cfgSave = (save.settings && typeof save.settings === 'object') ? save.settings : {};

    function pickFlag(keys, defVal) {
      for (const src of [uTeam, save, cfgSave]) {
        if (src && typeof src === 'object') {
          for (const k of keys) {
            if (k in src && src[k] !== null && src[k] !== undefined) return src[k];
          }
        }
      }
      return defVal;
    }

    const trainMode = String(pickFlag(['trainMode'], 'auto')).toLowerCase();
    const rawFine = pickFlag(['fineAuto', 'autoFine'], 'off');
    const fineAuto = (rawFine !== false && rawFine !== 'off' && rawFine !== '' && rawFine !== 0 && rawFine !== '0');
    const autoRenew = Boolean(pickFlag(['autoRenewContracts', 'autoRenew', 'renewAuto'], false));
    let autoBy = 'manual';
    if (uTeam.lastLineup && typeof uTeam.lastLineup === 'object') {
      if (uTeam.lastLineup.auto === false) {
        autoBy = 'manual';
      } else if (uTeam.lastLineup.autoBy) {
        autoBy = String(uTeam.lastLineup.autoBy).toLowerCase();
      } else if (uTeam.lastLineup.auto === true) {
        autoBy = String(pickFlag(['autoBy', 'autoLineupMode'], 'force')).toLowerCase();
      }
    } else {
      autoBy = String(pickFlag(['autoBy', 'autoLineupMode'], 'manual')).toLowerCase();
      if (pickFlag(['autoLineup'], false) === true && autoBy === 'manual') {
        autoBy = 'force';
      }
    }
    const ctMaintOff = Boolean(pickFlag(['ctMaintOff'], false));
    const xiHoldRaw = uTeam.xiHold;
    const xiHoldCnt = (xiHoldRaw && typeof xiHoldRaw === 'object' && !Array.isArray(xiHoldRaw))
      ? Object.keys(xiHoldRaw).length
      : (xiHoldRaw ? 1 : 0);

    // #20912: Loophole Auto-Renew 0% hanya bekerja jika !p.noAutoRenew
    const hasTrapCore = userRoster.some(
      p => p.contractDays <= 10 && !p.noAutoRenew && (p.force >= 40 || p.isGem || (p.squadRank || 99) <= 14) && !p.loanedFrom
    );

    const items = [
      {
        key: 'trainMode',
        label: 'Auto Special Training',
        val: trainMode === 'auto' ? 'AUTO' : 'MANUAL',
        status: trainMode === 'auto' ? 'crit' : 'ok',
        advice: trainMode === 'auto'
          ? 'MATIKAN! Mode auto (#22099) Pass 1 memilih usia termuda <32 thn tanpa cek potCap, lalu Pass 2 isi sisa slot over-cap usia ≤30.'
          : `Manual aktif ✓ (${trainAudit.slots} slot bisa diarahkan ke gap potCap terbesar).`,
      },
      {
        key: 'fineAuto',
        label: 'Auto Fine Kartu Merah',
        val: fineAuto ? 'ON' : 'OFF',
        status: fineAuto ? 'crit' : 'ok',
        advice: fineAuto
          ? 'MATIKAN! Auto-Fine denda 100%/50% (50%/25% peluang slump). Denda manual 20% = 0% risiko + uang gratis!'
          : 'OFF ✓ — Beri denda manual 20% ke starter yang kena kartu merah (uang gratis, 0% slump).',
      },
      {
        key: 'autoBy',
        label: 'Auto Lineup',
        val: autoBy.toUpperCase(),
        status: autoBy === 'force' ? 'warn' : 'ok',
        advice: autoBy === 'force'
          ? "MATIKAN mode 'force'! Otomatis menimpa taktik ke marking:light, buta skill stack, & skip FIN slot 2."
          : 'Aman ✓ — Pakai formasi & taktik manual sesuai War Room Tab 2.',
      },
      {
        key: 'autoRenew',
        label: 'Auto Renew Kontrak',
        val: autoRenew ? 'ON' : 'OFF',
        status: (autoRenew && !hasTrapCore) ? 'warn' : 'ok',
        advice: (autoRenew && hasTrapCore)
          ? 'Aktif taktis ✓ — Siap menangkap Loophole 0% (+180d) untuk pemain inti <=10 hari (pastikan !noAutoRenew pada inti & noAutoRenew pada cadangan!).'
          : (autoRenew
            ? 'MATIKAN saat normal! Auto-Renew bikin kamu kehilangan Golden Window 11–59 hari (diskon gaji 2Th -5% / 3Th -2%).'
            : (hasTrapCore
              ? 'OFF — Ada pemain inti <=10 hari! Pertimbangkan nyalakan sementara untuk Loophole 0% (+180d).'
              : 'OFF ✓ — Renew manual di 11–59 hari (Golden Window: 2Th -5% / 3Th -2%) untuk potong gaji gratis.')),
      },
      {
        key: 'ctMaint',
        label: 'Maintenance CT',
        val: ctMaintOff ? 'OFF' : 'ON',
        status: ctMaintOff ? 'crit' : 'ok',
        advice: ctMaintOff
          ? 'NYALAKAN SEGERA! CT turun -4/bln lalu kena renovasi 40% biaya upgrade.'
          : 'ON ✓ — Kondisi CT terjaga tanpa biaya renovasi.',
      },
      {
        key: 'xiHold',
        label: 'xiHold (Kunci Starter)',
        val: xiHoldCnt ? `${xiHoldCnt} terkunci` : 'Siap',
        status: 'ok',
        advice: 'Aman ✓ — Starter cedera/skorsing otomatis dikembalikan ke kursinya saat sembuh.',
      },
    ];

    const badCnt = items.filter(x => x.status === 'crit' || x.status === 'warn').length;
    return { items, issueCount: badCnt, trainMode, fineAuto, autoRenew, autoBy, hasTrapCore };
  }

  function computeDeltasAndHistory(historyStore, currentDate, teamId, snapshotData) {
    const hist = (historyStore && typeof historyStore === 'object' && !Array.isArray(historyStore))
      ? JSON.parse(JSON.stringify(historyStore))
      : {};
    if (!hist[teamId] || typeof hist[teamId] !== 'object') {
      hist[teamId] = {};
    }
    const clubHist = hist[teamId];
    const prevDates = Object.keys(clubHist).filter(d => d < currentDate).sort();
    const prevDate = prevDates.length ? prevDates[prevDates.length - 1] : null;
    const prevSnap = prevDate ? clubHist[prevDate] : null;

    const daysElapsed = prevDate ? Math.max(1, U.daysBetweenIso(prevDate, currentDate)) : 0;
    const weeksElapsed = daysElapsed ? U.roundTo(daysElapsed / 7, 1) : 0;

    const optDiff = (curVal, prevVal, precision = 2) => {
      if (prevVal === undefined || prevVal === null || curVal === undefined || curVal === null) return null;
      const a = Number(curVal), b = Number(prevVal);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      return U.roundTo(a - b, precision);
    };

    const deltas = {
      prevDate,
      daysElapsed,
      weeksElapsed,
      budgetDelta: 0,
      payrollDelta: 0,
      membersDelta: 0,
      bestXiDelta: null,
      leaguePosDelta: null,
      leaguePtsDelta: null,
      unhappyDelta: null,
      repDelta: null,
      playerChanges: [],
      addedPlayers: [],
      removedPlayers: [],
      forceUpPlayers: [],
      forceDownPlayers: [],
      youthChanges: [],
      bTeamChanges: [],
      summaryBullets: [],
    };

    if (prevSnap) {
      deltas.budgetDelta = Math.round(U.safeNum(snapshotData.budget, 0) - U.safeNum(prevSnap.budget, 0));
      deltas.payrollDelta = Math.round(U.safeNum(snapshotData.payroll, 0) - U.safeNum(prevSnap.payroll, 0));
      deltas.membersDelta = U.safeInt(snapshotData.members, 0) - U.safeInt(prevSnap.members, 0);
      deltas.bestXiDelta = optDiff(snapshotData.bestXiAvg, prevSnap.bestXiAvg, 2);
      if (prevSnap.leaguePos !== undefined && prevSnap.leaguePos !== null && snapshotData.leaguePos !== undefined && snapshotData.leaguePos !== null) {
        const curPos = Number(snapshotData.leaguePos), pPos = Number(prevSnap.leaguePos);
        if (Number.isFinite(curPos) && Number.isFinite(pPos)) deltas.leaguePosDelta = pPos - curPos; // positif = naik peringkat
      }
      deltas.leaguePtsDelta = optDiff(snapshotData.leaguePts, prevSnap.leaguePts, 0);
      deltas.unhappyDelta = optDiff(snapshotData.unhappyCount, prevSnap.unhappyCount, 0);
      deltas.repDelta = optDiff(snapshotData.reputation, prevSnap.reputation, 0);

      const curPls = snapshotData.players || {};
      const prevPls = prevSnap.players || {};

      for (const [pid, curP] of Object.entries(curPls)) {
        if (pid in prevPls) {
          const pp = prevPls[pid] || {};
          const curF = U.safeInt(curP.force, 0);
          const prevF = U.safeInt(pp.force, curF);
          const df = curF - prevF;
          const dmv = Math.round(U.safeNum(curP.mv, 0) - U.safeNum(pp.mv, curP.mv));
          const dgf = U.roundTo(U.safeNum(curP.gf, 0) - U.safeNum(pp.gf, curP.gf), 3);
          const chg = {
            id: pid,
            name: curP.name,
            pos: curP.pos || pp.pos || '-',
            curForce: curF,
            curPotCap: U.safeInt(curP.potCap, curF),
            forceDelta: df,
            mvDelta: dmv,
            gfDelta: dgf,
          };
          if (df !== 0 || Math.abs(dmv) >= 50000 || Math.abs(dgf) >= 0.15) {
            deltas.playerChanges.push(chg);
          }
          if (df > 0 || dgf >= 0.15) deltas.forceUpPlayers.push(chg);
          else if (df < 0 || dgf <= -0.15) deltas.forceDownPlayers.push(chg);
        } else {
          deltas.addedPlayers.push({
            id: pid,
            name: curP.name,
            pos: curP.pos || '-',
            force: U.safeInt(curP.force, 0),
            potCap: U.safeInt(curP.potCap, curP.force || 0),
            mv: Math.round(U.safeNum(curP.mv, 0)),
          });
        }
      }

      for (const [pid, pp] of Object.entries(prevPls)) {
        if (!(pid in curPls)) {
          deltas.removedPlayers.push({
            id: pid,
            name: (pp && pp.name) || pid,
            pos: (pp && pp.pos) || '-',
            force: U.safeInt(pp && pp.force, 0),
            mv: Math.round(U.safeNum(pp && pp.mv, 0)),
          });
        }
      }

      const rankChg = (a, b) => (
        (Math.abs(b.forceDelta) * 10 + Math.abs(b.gfDelta) * 2 + Math.abs(b.mvDelta) / 1e6) -
        (Math.abs(a.forceDelta) * 10 + Math.abs(a.gfDelta) * 2 + Math.abs(a.mvDelta) / 1e6)
      );
      deltas.playerChanges.sort(rankChg);
      deltas.forceUpPlayers.sort(rankChg);
      deltas.forceDownPlayers.sort(rankChg);

      const prevYouth = prevSnap.youth || {};
      for (const [yid, curY] of Object.entries(snapshotData.youth || {})) {
        if (yid in prevYouth) {
          const py = prevYouth[yid] || {};
          const devDelta = U.safeInt(curY.dev, 0) - U.safeInt(py.dev, curY.dev || 0);
          const forceDelta = U.safeInt(curY.force, 0) - U.safeInt(py.force, curY.force || 0);
          if (devDelta !== 0 || forceDelta !== 0) {
            deltas.youthChanges.push({
              id: yid,
              name: curY.name,
              pos: curY.pos || '-',
              curForce: U.safeInt(curY.force, 0),
              curDev: U.safeInt(curY.dev, 0),
              devDelta,
              forceDelta,
            });
          }
        }
      }

      const prevB = prevSnap.bTeam || {};
      for (const [bid, curB] of Object.entries(snapshotData.bTeam || {})) {
        if (bid in prevB) {
          const pb = prevB[bid] || {};
          const forceDelta = U.safeInt(curB.force, 0) - U.safeInt(pb.force, curB.force || 0);
          const gfDelta = U.roundTo(U.safeNum(curB.gf, 0) - U.safeNum(pb.gf, curB.gf || 0), 3);
          if (forceDelta !== 0 || Math.abs(gfDelta) >= 0.15) {
            deltas.bTeamChanges.push({
              id: bid,
              name: curB.name,
              pos: curB.pos || '-',
              curForce: U.safeInt(curB.force, 0),
              forceDelta,
              gfDelta,
            });
          }
        }
      }

      if (deltas.budgetDelta !== 0) {
        deltas.summaryBullets.push(`Kas ${deltas.budgetDelta >= 0 ? '+' : ''}${U.fmtMoney(deltas.budgetDelta)} (${daysElapsed} hari vs ${prevDate})`);
      }
      if (deltas.bestXiDelta !== null && deltas.bestXiDelta !== 0) {
        deltas.summaryBullets.push(`Best XI ${deltas.bestXiDelta >= 0 ? '+' : ''}${deltas.bestXiDelta} (${U.safeNum(snapshotData.bestXiAvg, 0)})`);
      }
      if (deltas.leaguePosDelta !== null && deltas.leaguePosDelta !== 0) {
        deltas.summaryBullets.push(`Peringkat liga ${deltas.leaguePosDelta > 0 ? 'naik +' : 'turun '}${deltas.leaguePosDelta} (kini #${snapshotData.leaguePos})`);
      }
      if (deltas.forceUpPlayers.length) {
        const pureUps = deltas.forceUpPlayers.filter(x => x.forceDelta > 0).length;
        deltas.summaryBullets.push(`${deltas.forceUpPlayers.length} pemain bertumbuh (${pureUps} naik Force)`);
      }
      if (deltas.addedPlayers.length || deltas.removedPlayers.length) {
        deltas.summaryBullets.push(`Mutasi skuad: +${deltas.addedPlayers.length} masuk, -${deltas.removedPlayers.length} keluar`);
      }
      if (!deltas.summaryBullets.length) {
        deltas.summaryBullets.push(`Snapshot diperbarui (${daysElapsed} hari sejak ${prevDate}) tanpa perubahan signifikan.`);
      }
    }

    clubHist[currentDate] = snapshotData;
    const allDates = Object.keys(clubHist).sort();
    if (allDates.length > 40) {
      for (const oldK of allDates.slice(0, allDates.length - 40)) {
        delete clubHist[oldK];
      }
    }
    hist[teamId] = clubHist;
    return { deltas, updatedHistory: hist, clubHistory: clubHist };
  }

  function buildProgressionPayload(clubHist, currentDate, ctx = {}) {
    const histMap = (clubHist && typeof clubHist === 'object') ? clubHist : {};
    const dates = Object.keys(histMap).sort();
    const clubTimeline = dates.map(d => {
      const s = histMap[d] || {};
      return {
        date: d,
        budget: Math.round(U.safeNum(s.budget, 0)),
        payroll: Math.round(U.safeNum(s.payroll, 0)),
        members: U.safeInt(s.members, 0),
        bestXiAvg: (s.bestXiAvg !== undefined && s.bestXiAvg !== null) ? U.safeNum(s.bestXiAvg, 0) : null,
        squadAvg: (s.squadAvg !== undefined && s.squadAvg !== null) ? U.safeNum(s.squadAvg, 0) : null,
        leaguePos: (s.leaguePos !== undefined && s.leaguePos !== null) ? U.safeInt(s.leaguePos, 0) : null,
        leaguePts: (s.leaguePts !== undefined && s.leaguePts !== null) ? U.safeInt(s.leaguePts, 0) : null,
        ctLevel: (s.ctLevel !== undefined && s.ctLevel !== null) ? U.safeInt(s.ctLevel, 1) : null,
        rep: (s.reputation !== undefined && s.reputation !== null) ? Math.round(U.safeNum(s.reputation, 0)) : null,
      };
    });

    const userRoster = Array.isArray(ctx.userRoster) ? ctx.userRoster : [];
    const bRosterExport = Array.isArray(ctx.bRosterExport) ? ctx.bRosterExport : [];
    const youthRanked = Array.isArray(ctx.youthRanked) ? ctx.youthRanked : [];
    const trainCurSet = new Set((ctx.trainAudit && Array.isArray(ctx.trainAudit.currentIds)) ? ctx.trainAudit.currentIds : []);
    const clubLevel = U.safeInt(ctx.clubLevel, 15);
    const country = String(ctx.userCountry || '').toUpperCase();
    const ctLevel = U.clamp(U.safeInt(ctx.ctLevel, 1), 1, 10);

    const candidates = [];
    const seenIds = new Set();

    for (const p of userRoster) {
      if (!p || !p.id || seenIds.has(p.id)) continue;
      if (p.potCap > p.force && !p.isDeclining) {
        seenIds.add(p.id);
        candidates.push({ src: 'roster', pl: p, inTrain: trainCurSet.has(p.id) });
      }
    }

    const bTop = [...bRosterExport]
      .filter(p => p && p.id && !seenIds.has(p.id) && ((p.potCap || p.force) - p.force) >= 6 && p.age <= 23)
      .sort((a, b) => (((b.potCap || b.force) - b.force) - ((a.potCap || a.force) - a.force)) || (b.force - a.force))
      .slice(0, 12);
    for (const p of bTop) {
      seenIds.add(p.id);
      candidates.push({ src: 'bteam', pl: p, inTrain: false });
    }

    const yTop = [...youthRanked]
      .filter(y => y && y.id && !seenIds.has(y.id) && y.age <= 20)
      .sort((a, b) => (b.pipeScore || 0) - (a.pipeScore || 0))
      .slice(0, 10);
    for (const y of yTop) {
      seenIds.add(y.id);
      candidates.push({ src: 'youth', pl: y, inTrain: false });
    }

    const wonderkids = candidates.map(({ src, pl, inTrain }) => {
      const cap = Math.max(U.safeInt(pl.force, 10), U.safeInt(pl.potCap !== undefined ? pl.potCap : pl.estPotCap, pl.force || 10));
      const spc = pl.seasonPotCap || null;
      const projSeasonCap = (spc && spc.status === 'projected' && Number.isFinite(Number(spc.projected)))
        ? Math.max(U.safeInt(pl.force, 10), Math.min(98, Math.round(Number(spc.projected))))
        : cap;
      const curGf = U.roundTo(U.safeNum(pl.growthFrac, 0), 3);
      const curEff = U.roundTo(pl.effForce !== undefined && pl.effForce !== null ? U.safeNum(pl.effForce, pl.force + curGf) : (pl.force + curGf), 2);
      const projOpts = {
        clubLevel,
        country,
        ctLevel,
        inTrain,
        gkBoost: U.safeNum(ctx.trainAudit && ctx.trainAudit.gkStaffBoost, 0),
        played: src === 'youth' ? true : ((pl.seasonMinutes || 0) > 0 || (pl.gamesPlayed || 0) > 0),
        unhappy: pl.mood === 'unhappy' || Boolean(pl.roleSore) || Boolean(pl.raiseSore),
        realScale: Boolean(C && C._activeRealScale),
        fieldCurve: C._activeFieldCurve,
      };
      const proj = U.calcGrowthProjection({ ...pl, potCap: cap }, projOpts);
      const projSeason = projSeasonCap !== cap
        ? U.calcGrowthProjection({ ...pl, potCap: projSeasonCap }, projOpts)
        : null;

      const obsPoints = [];
      for (const d of dates) {
        const snap = histMap[d] || {};
        const rec = (snap.players && snap.players[pl.id])
          || (snap.bTeam && snap.bTeam[pl.id])
          || (snap.youth && snap.youth[pl.id])
          || null;
        if (!rec) continue;
        const rf = U.safeInt(rec.force, pl.force);
        const rgf = U.roundTo(U.safeNum(rec.gf, 0), 3);
        const rEff = U.roundTo(rf + rgf, 2);
        obsPoints.push({
          date: d,
          force: rf,
          effForce: rEff,
          gf: rgf,
          dev: (rec.dev !== undefined && rec.dev !== null) ? U.safeInt(rec.dev, 0) : null,
          mv: Math.round(U.safeNum(rec.mv, 0)),
        });
      }

      if (!obsPoints.length || obsPoints[obsPoints.length - 1].date !== currentDate) {
        obsPoints.push({
          date: currentDate,
          force: U.safeInt(pl.force, 0),
          effForce: curEff,
          gf: curGf,
          dev: src === 'youth' ? U.safeInt(pl.development, 0) : null,
          mv: Math.round(U.safeNum(pl.marketValue, 0)),
        });
      }

      let obsDeltaEff = 0;
      let obsWeeks = 0;
      let obsWeeklyRate = null;
      let paceRatio = null;
      let paceStatus = 'BASELINE';
      let paceNote = `Proyeksi engine +${proj.weeklyRate.toFixed(3)} F/pkn${proj.aheadOfAge ? ' (Ahead-of-Age ×0.5)' : ''} — simpan save berikutnya untuk mengukur laju aktual.`;

      if (obsPoints.length >= 2) {
        const first = obsPoints[0];
        const last = obsPoints[obsPoints.length - 1];
        const daysSpan = Math.max(0, U.daysBetweenIso(first.date, last.date));
        obsWeeks = U.roundTo(daysSpan / 7, 1);
        obsDeltaEff = U.roundTo(last.effForce - first.effForce, 2);
        if (obsWeeks >= 0.5) {
          obsWeeklyRate = U.roundTo(obsDeltaEff / obsWeeks, 4);
          paceRatio = U.roundTo(obsWeeklyRate / Math.max(0.01, proj.weeklyRate), 2);
          if (paceRatio >= 1.15) {
            paceStatus = 'AHEAD';
            paceNote = `Lebih cepat (${Math.round(paceRatio * 100)}% dari target +${proj.weeklyRate.toFixed(3)}/pkn).`;
          } else if (paceRatio >= 0.75) {
            paceStatus = 'ON_TRACK';
            paceNote = `Sesuai jalur (${Math.round(paceRatio * 100)}% dari target +${proj.weeklyRate.toFixed(3)}/pkn).`;
          } else {
            paceStatus = 'BEHIND';
            paceNote = `Di bawah target (${Math.round(paceRatio * 100)}%) — cek menit main, mood, atau masukkan ke slot CT.`;
          }
        }
      }

      const gap = Math.max(0, cap - U.safeInt(pl.force, 0));
      return {
        id: pl.id,
        src,
        name: pl.name,
        pos: pl.pos,
        age: U.safeInt(pl.age, 20),
        force: U.safeInt(pl.force, 0),
        potCap: cap,
        projSeasonPotCap: projSeasonCap,
        seasonPotCap: spc,
        projSeasonWeeksToCap: projSeason ? projSeason.weeksToCap : null,
        projSeasonEtaMonths: projSeason ? projSeason.etaMonthsToCap : null,
        projSeasonCurve: projSeason ? projSeason.projectedCurve : null,
        gap,
        scenarioGap: Math.max(gap, projSeasonCap - U.safeInt(pl.force, 0)),
        growthFrac: curGf,
        effForce: curEff,
        inTrain,
        mins: U.safeInt(pl.seasonMinutes, 0),
        dev: src === 'youth' ? U.safeInt(pl.development, 0) : null,
        hash: U.safeInt(pl.hash, 0),
        estWeeklyRate: proj.weeklyRate,
        rateIfTrained: proj.rateIfTrained,
        aheadOfAge: Boolean(proj.aheadOfAge),
        nextStepGf: proj.nextStepGf || 1,
        weeksToNext: proj.weeksToNext,
        weeksToCap: proj.weeksToCap,
        etaMonthsToCap: proj.etaMonthsToCap,
        projectedCurve: proj.projectedCurve,
        obsPoints,
        obsDeltaEff,
        obsWeeks,
        obsWeeklyRate,
        paceRatio,
        paceStatus,
        paceNote,
      };
    });

    const srcOrder = { roster: 0, bteam: 1, youth: 2 };
    wonderkids.sort((a, b) => {
      if (a.inTrain !== b.inTrain) return a.inTrain ? -1 : 1;
      const so = (srcOrder[a.src] ?? 9) - (srcOrder[b.src] ?? 9);
      if (so !== 0) return so;
      return (Math.max(b.gap, b.scenarioGap || b.gap) - Math.max(a.gap, a.scenarioGap || a.gap)) || (a.age - b.age);
    });

    return {
      snapshotCount: dates.length,
      oldestDate: dates.length ? dates[0] : currentDate,
      latestDate: dates.length ? dates[dates.length - 1] : currentDate,
      clubTimeline,
      wonderkids,
    };
  }

  function cleanPresGoals(rawPg, worldComps = null) {
    if (!rawPg || typeof rawPg !== 'object' || Array.isArray(rawPg)) return rawPg || {};
    const pg = JSON.parse(JSON.stringify(rawPg));
    const comps = (worldComps && typeof worldComps === 'object') ? worldComps : {};
    for (const k of ['league', 'cup', 'cont']) {
      if (pg[k] && typeof pg[k] === 'object') {
        const cid = String(pg[k].comp || '');
        const wcName = cid && comps[cid] && comps[cid].name ? comps[cid].name : '';
        pg[k].name = U.translateCompName(pg[k].name || wcName || cid, cid);
      }
    }
    if (pg.last && typeof pg.last === 'object') {
      for (const k of ['league', 'cup', 'cont']) {
        if (pg.last[k] && typeof pg.last[k] === 'object') {
          const cid = String(pg.last[k].comp || '');
          const wcName = cid && comps[cid] && comps[cid].name ? comps[cid].name : '';
          pg.last[k].name = U.translateCompName(pg.last[k].name || wcName || cid, cid);
        }
      }
    }
    if (Array.isArray(pg.extras)) {
      pg.extras = pg.extras.map(ex => {
        if (!ex || typeof ex !== 'object') return ex;
        const cid = String(ex.comp || '');
        if (cid) {
          const wcName = comps[cid] && comps[cid].name ? comps[cid].name : '';
          return { ...ex, name: U.translateCompName(ex.name || wcName || cid, cid) };
        }
        return ex;
      });
    }
    return pg;
  }

  function auditMatchOrdersList(rawOrders, rosterById, xiIds) {
    const orders = Array.isArray(rawOrders) ? rawOrders : [];
    const rMap = rosterById instanceof Map ? rosterById : new Map();
    const xSet = xiIds instanceof Set ? xiIds : new Set();
    let activeOrderCnt = 0;
    let hasTiredSubOrder = false;
    let elseBranchCnt = 0;
    const orderIssues = [];
    for (const ord of orders) {
      if (!ord || typeof ord !== 'object' || ord.on === false) continue;
      activeOrderCnt++;
      const oName = String(ord.name || 'Order #' + activeOrderCnt);
      const when = ord.when || {};
      const does = Array.isArray(ord.does) ? ord.does : [];
      const elseDoes = Array.isArray(ord.elseDoes) ? ord.elseDoes : [];
      if (elseDoes.length) elseBranchCnt++;

      const inspectBranch = (actions, branchTag) => {
        const bLbl = branchTag ? ` (${branchTag})` : '';
        if ((when.redUs || when.redThem) && actions.some(a => a && a.kind === 'formation')) {
          orderIssues.push({ severity: 'CRITICAL', title: `Order "${oName}"${bLbl}: Ubah Formasi Diblokir Kartu Merah`, detail: 'Aksi ganti formasi otomatis gagal (formationBlocked) saat kondisi redUs/redThem aktif. Hapus aksi formasi pada order ini.' });
        }
        for (const act of actions) {
          if (!act || act.kind !== 'sub') continue;
          if (act.out && act.out.mode === 'tired') hasTiredSubOrder = true;
          if (act.out && act.out.mode === 'player' && act.out.id) {
            const po = rMap.get(act.out.id);
            if (!po) orderIssues.push({ severity: 'CRITICAL', title: `Order "${oName}"${bLbl}: Pemain Keluar Hilang`, detail: 'Pemain target substitusi keluar sudah tidak ada di skuad — ubah ke mode "The most tired".' });
            else if (po.injured || po.suspended) orderIssues.push({ severity: 'WARN', title: `Order "${oName}"${bLbl}: ${po.name} Cedera/Skorsing`, detail: 'Pemain tidak akan berada di lapangan; pertimbangkan pakai mode "The most tired".' });
            else if (!xSet.has(po.id)) orderIssues.push({ severity: 'INFO', title: `Order "${oName}"${bLbl}: ${po.name} Tidak di Best XI`, detail: 'Sub hanya berjalan jika pemain ini menjadi starter.' });
          }
          if (act.in && act.in.mode === 'player' && act.in.id) {
            const pi = rMap.get(act.in.id);
            if (!pi) orderIssues.push({ severity: 'CRITICAL', title: `Order "${oName}"${bLbl}: Pemain Masuk Hilang`, detail: 'Pemain pengganti sudah tidak ada di skuad — ubah ke mode "Best sub / Same slot".' });
            else if (pi.injured || pi.suspended) orderIssues.push({ severity: 'WARN', title: `Order "${oName}"${bLbl}: ${pi.name} Cedera/Skorsing`, detail: 'Pemain pengganti tidak tersedia untuk masuk.' });
            else if (xSet.has(pi.id)) orderIssues.push({ severity: 'WARN', title: `Order "${oName}"${bLbl}: ${pi.name} Sudah Starter`, detail: 'Starter tidak bisa masuk dari bangku cadangan — ubah ke "Same slot".' });
          }
        }
      };

      inspectBranch(does, '');
      if (elseDoes.length) inspectBranch(elseDoes, 'ELSE');
    }
    return {
      count: orders.length,
      activeCount: activeOrderCnt,
      elseBranchCount: elseBranchCnt,
      hasTiredSub: hasTiredSubOrder,
      issues: orderIssues,
    };
  }

  /**
   * Ekstraksi Analitik Forensik & Telemetri Pasca-Laga dari `save.matchLog` (pos, sh, so, pa, g, cd, f, l).
   * Catatan skema: `m.pos` & `m.sh/so/pa/f/l/cd` memakai indeks/sisi [0 = home, 1 = away].
   */
  function buildMatchTelemetry(save, userId, userRoster, currentSeason) {
    const rawLog = Array.isArray(save.matchLog) ? save.matchLog : [];
    const userMatches = rawLog.filter(m => m && (m.h === userId || m.a === userId));
    const curS = U.safeInt(currentSeason, 1);
    const seasonMatches = userMatches.filter(m => U.safeInt(m.s, 0) === curS);

    const rosterById = new Map();
    const rosterByName = new Map();
    for (const p of (Array.isArray(userRoster) ? userRoster : [])) {
      rosterById.set(p.id, p);
      const low = String(p.name || '').trim().toLowerCase();
      const prev = rosterByName.get(low);
      if (!prev || p.force > prev.force) rosterByName.set(low, p);
    }

    function bucketIdx(min) {
      const m = U.safeNum(min, 45);
      if (m <= 15) return 0;
      if (m <= 30) return 1;
      if (m <= 45) return 2;
      if (m <= 65) return 3;
      if (m <= 80) return 4;
      return 5;
    }

    function aggregateScope(list) {
      let games = 0, wins = 0, draws = 0, losses = 0, gf = 0, ga = 0, cleanSheets = 0;
      let posSum = 0, posCnt = 0;
      let shFor = 0, shAg = 0, soFor = 0, soAg = 0, shCnt = 0;
      let paForSum = 0, paAgSum = 0, paCnt = 0;
      let yellows = 0, reds = 0;
      const bLabels = ["0–15'", "16–30'", "31–45+'", "46–65'", "66–80'", "81–90+'"];
      const minuteBuckets = bLabels.map(lbl => ({ label: lbl, gf: 0, ga: 0 }));
      const formMap = new Map();
      const oppFormMap = new Map();
      const pStats = new Map();

      for (const m of list) {
        const isHome = m.h === userId;
        const uSide = isHome ? 0 : 1;
        const oSide = 1 - uSide;
        const ug = U.safeInt(isHome ? m.hg : m.ag, 0);
        const og = U.safeInt(isHome ? m.ag : m.hg, 0);
        games++;
        gf += ug;
        ga += og;
        if (ug > og) wins++;
        else if (ug === og) draws++;
        else losses++;
        if (og === 0) cleanSheets++;

        const upos = typeof m.pos === 'number' ? (isHome ? m.pos : (100 - m.pos)) : null;
        if (upos !== null && Number.isFinite(upos)) {
          posSum += upos;
          posCnt++;
        }
        if (Array.isArray(m.sh) && m.sh.length >= 2) {
          shFor += U.safeInt(m.sh[uSide], 0);
          shAg += U.safeInt(m.sh[oSide], 0);
          shCnt++;
        }
        if (Array.isArray(m.so) && m.so.length >= 2) {
          soFor += U.safeInt(m.so[uSide], 0);
          soAg += U.safeInt(m.so[oSide], 0);
        }
        if (Array.isArray(m.pa) && m.pa.length >= 2) {
          paForSum += U.safeNum(m.pa[uSide], 0);
          paAgSum += U.safeNum(m.pa[oSide], 0);
          paCnt++;
        }
        if (Array.isArray(m.cd) && m.cd.length >= 4) {
          yellows += U.safeInt(m.cd[uSide * 2], 0);
          reds += U.safeInt(m.cd[uSide * 2 + 1], 0);
        }

        const pGoalsThisMatch = new Map();
        for (const g of (Array.isArray(m.g) ? m.g : [])) {
          if (!Array.isArray(g)) continue;
          const bi = bucketIdx(g[0]);
          if (g[1] === uSide) {
            minuteBuckets[bi].gf++;
            const sn = String(g[3] || '').trim().toLowerCase();
            if (sn) pGoalsThisMatch.set(sn, (pGoalsThisMatch.get(sn) || 0) + 1);
          } else {
            minuteBuckets[bi].ga++;
          }
        }
        const pCardsThisMatch = new Map();
        for (const k of (Array.isArray(m.k) ? m.k : [])) {
          if (!Array.isArray(k)) continue;
          if (k[1] === uSide) {
            const kn = String(k[3] || '').trim().toLowerCase();
            if (kn) pCardsThisMatch.set(kn, (pCardsThisMatch.get(kn) || 0) + 1);
          }
        }

        const uForm = Array.isArray(m.f) ? String(m.f[uSide] || '-').trim() : '-';
        const oForm = Array.isArray(m.f) ? String(m.f[oSide] || '-').trim() : '-';
        const updMap = (mp, key) => {
          let row = mp.get(key);
          if (!row) {
            row = { key, games: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, posSum: 0, posCnt: 0 };
            mp.set(key, row);
          }
          row.games++;
          if (ug > og) row.w++;
          else if (ug === og) row.d++;
          else row.l++;
          row.gf += ug;
          row.ga += og;
          if (upos !== null) { row.posSum += upos; row.posCnt++; }
        };
        updMap(formMap, uForm);
        updMap(oppFormMap, oForm);

        const uLine = (Array.isArray(m.l) && Array.isArray(m.l[uSide])) ? m.l[uSide] : [];
        for (const pl of uLine) {
          if (!Array.isArray(pl) || pl.length < 3) continue;
          const nm = String(pl[0] || '').trim();
          const low = nm.toLowerCase();
          const pos = String(pl[1] || '-');
          const rawRt = pl[2];
          const hasRt = typeof rawRt === 'number' && Number.isFinite(rawRt) && rawRt > 0;
          const rt = hasRt ? rawRt : 0;
          const subMin = pl.length >= 4 ? U.safeInt(pl[3], 0) : 0;
          let st = pStats.get(low);
          if (!st) {
            const rp = rosterByName.get(low) || null;
            st = {
              id: rp ? rp.id : null,
              name: rp ? rp.name : nm,
              pos: rp ? rp.pos : pos,
              force: rp ? rp.force : 0,
              isCurrent: Boolean(rp),
              apps: 0,
              ratedApps: 0,
              starts: 0,
              subs: 0,
              ratedSubs: 0,
              ratingSum: 0,
              subRatingSum: 0,
              goals: 0,
              cards: 0,
            };
            pStats.set(low, st);
          }
          st.apps++;
          if (subMin > 0) {
            st.subs++;
            if (hasRt) {
              st.ratedSubs++;
              st.subRatingSum += rt;
            }
          } else {
            st.starts++;
          }
          if (hasRt) {
            st.ratedApps++;
            st.ratingSum += rt;
          }
          st.goals += (pGoalsThisMatch.get(low) || 0);
          st.cards += (pCardsThisMatch.get(low) || 0);
        }
      }

      const finForm = mp => Array.from(mp.values()).map(r => ({
        formation: r.key,
        oppForm: r.key,
        games: r.games,
        w: r.w,
        d: r.d,
        l: r.l,
        gf: r.gf,
        ga: r.ga,
        gd: r.gf - r.ga,
        winPct: r.games ? U.roundTo((r.w / r.games) * 100, 1) : 0,
        ppg: r.games ? U.roundTo((r.w * 3 + r.d) / r.games, 2) : 0,
        gfPg: r.games ? U.roundTo(r.gf / r.games, 2) : 0,
        gaPg: r.games ? U.roundTo(r.ga / r.games, 2) : 0,
        avgPos: r.posCnt ? U.roundTo(r.posSum / r.posCnt, 1) : 50,
      })).sort((a, b) => (b.games - a.games) || (b.ppg - a.ppg));

      const h1 = {
        gf: minuteBuckets[0].gf + minuteBuckets[1].gf + minuteBuckets[2].gf,
        ga: minuteBuckets[0].ga + minuteBuckets[1].ga + minuteBuckets[2].ga,
      };
      const mid2 = { gf: minuteBuckets[3].gf, ga: minuteBuckets[3].ga };
      const orderZone = {
        gf: minuteBuckets[4].gf + minuteBuckets[5].gf,
        ga: minuteBuckets[4].ga + minuteBuckets[5].ga,
      };
      const lateShareGa = ga > 0 ? U.roundTo((orderZone.ga / ga) * 100, 1) : 0;
      const lateShareGf = gf > 0 ? U.roundTo((orderZone.gf / gf) * 100, 1) : 0;
      let orderVerdict = 'Seimbang di menit akhir (66–90+\').';
      if (games > 0) {
        if (orderZone.gf >= orderZone.ga * 2 && lateShareGa <= 32) {
          orderVerdict = `Match Orders menit akhir dominan: cetak ${orderZone.gf} gol (${lateShareGf}% total gol) vs hanya kebobolan ${orderZone.ga} (${lateShareGa}%).`;
        } else if (lateShareGa >= 36 && orderZone.ga > orderZone.gf) {
          orderVerdict = `WASPADA menit 66–90+': ${lateShareGa}% kebobolan (${orderZone.ga} gol) terjadi di menit akhir! Aktifkan Order Lock the Door + sub pemain <60% stamina lebih awal.`;
        } else if (lateShareGa >= 34) {
          orderVerdict = `Cukup rapat tapi ${lateShareGa}% kebobolan (${orderZone.ga} dari ${ga}) muncul di menit 66–90+'. Pertimbangkan sub bertahan menit 65.`;
        } else {
          orderVerdict = `Stabil di menit 66–90+': ${orderZone.gf} gol vs ${orderZone.ga} kebobolan (${lateShareGa}% dari total GA).`;
        }
      }

      const rawPlayers = Array.from(pStats.values()).map(s => ({
        ...s,
        avgRating: s.ratedApps ? U.roundTo(s.ratingSum / s.ratedApps, 2) : 0,
        subAvgRating: s.ratedSubs ? U.roundTo(s.subRatingSum / s.ratedSubs, 2) : 0,
      }));
      const curList = rawPlayers.filter(p => p.isCurrent);
      const poolForRank = curList.length >= 6 ? curList : rawPlayers;
      const ratedPool = poolForRank.filter(x => x.ratedApps > 0);
      const teamAvgRt = ratedPool.length
        ? U.roundTo(ratedPool.reduce((sum, x) => sum + x.avgRating * x.ratedApps, 0) / Math.max(1, ratedPool.reduce((sum, x) => sum + x.ratedApps, 0)), 2)
        : 6.5;
      const minApps = games >= 25 ? 4 : (games >= 8 ? 2 : 1);
      const overperformers = [...poolForRank]
        .filter(p => p.ratedApps >= minApps && p.avgRating > 0)
        .sort((a, b) => (b.avgRating - a.avgRating) || (b.goals - a.goals))
        .slice(0, 6);
      const supersubs = [...poolForRank]
        .filter(p => p.ratedSubs >= (games >= 25 ? 2 : 1) && p.subAvgRating > 0)
        .sort((a, b) => (b.subAvgRating - a.subAvgRating) || (b.ratedSubs - a.ratedSubs))
        .slice(0, 6);
      const underperformers = [...poolForRank]
        .filter(p => p.ratedApps >= minApps && p.avgRating > 0 && p.avgRating < teamAvgRt)
        .sort((a, b) => (a.avgRating - b.avgRating) || (b.force - a.force))
        .slice(0, 5);

      return {
        games,
        wins,
        draws,
        losses,
        winPct: games ? U.roundTo((wins / games) * 100, 1) : 0,
        ppg: games ? U.roundTo((wins * 3 + draws) / games, 2) : 0,
        gf,
        ga,
        gd: gf - ga,
        cleanSheets,
        avgPos: posCnt ? U.roundTo(posSum / posCnt, 1) : 0,
        avgShotsFor: shCnt ? U.roundTo(shFor / shCnt, 1) : 0,
        avgShotsAg: shCnt ? U.roundTo(shAg / shCnt, 1) : 0,
        avgOnTargetFor: shCnt ? U.roundTo(soFor / shCnt, 1) : 0,
        avgOnTargetAg: shCnt ? U.roundTo(soAg / shCnt, 1) : 0,
        shotAccPct: shFor ? U.roundTo((soFor / shFor) * 100, 1) : 0,
        convShotPct: shFor ? U.roundTo((gf / shFor) * 100, 1) : 0,
        convOtPct: soFor ? U.roundTo((gf / soFor) * 100, 1) : 0,
        avgPassFor: paCnt ? U.roundTo(paForSum / paCnt, 1) : 0,
        avgPassAg: paCnt ? U.roundTo(paAgSum / paCnt, 1) : 0,
        yellows,
        reds,
        minuteBuckets,
        phases: { h1, mid2, orderZone, lateShareGf, lateShareGa },
        orderVerdict,
        byFormation: finForm(formMap),
        vsOppFormation: finForm(oppFormMap).slice(0, 10),
        playerTelemetry: {
          teamAvgRating: teamAvgRt,
          overperformers,
          supersubs,
          underperformers,
          allPlayers: [...rawPlayers].sort((a, b) => b.avgRating - a.avgRating).slice(0, 30),
        },
      };
    }

    return {
      currentSeason: curS,
      all: aggregateScope(userMatches),
      season: aggregateScope(seasonMatches),
    };
  }

  function buildRaiseAsksAudit(save, userRoster) {
    const curSeason = U.safeInt(save && save.season, 1);
    const rawAsks = Array.isArray(save && save.raiseAsks) ? save.raiseAsks : [];
    const byId = new Map((userRoster || []).map(p => [String(p.id), p]));
    const openAsks = [];
    const acceptedResetCuts = [];

    for (const a of rawAsks) {
      if (!a || typeof a !== 'object') continue;
      const pid = String(a.pid || '');
      const p = byId.get(pid);
      if (!p) continue;
      const st = String(a.status || '').toLowerCase();
      const oldSal = Math.round(U.safeNum(a.oldSalary, p.salary));
      const askSal = Math.round(U.safeNum(a.salary, p.salary));
      const incPct = oldSal > 0 ? Math.round(((askSal - oldSal) / oldSal) * 100) : 0;

      if (st === 'open') {
        const entry = {
          id: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          force: p.force,
          squadRank: p.squadRank || 99,
          contractDays: p.contractDays,
          oldSalary: oldSal,
          askSalary: askSal,
          increasePct: incPct,
        };
        openAsks.push(entry);
        p.openRaiseAsk = { oldSalary: oldSal, askSalary: askSal, increasePct: incPct };
      } else if (
        st === 'accepted'
        && U.safeInt(a.season, curSeason) === curSeason
        && !p.salaryCutLocked
        && p.contractDays >= (C.RENEWAL_DISCOUNT_FROM_DAYS || 60)
        && p.salary >= 50000
      ) {
        acceptedResetCuts.push({
          id: p.id,
          name: p.name,
          pos: p.pos,
          force: p.force,
          salary: p.salary,
          floorFactor: p.salaryFloorFactor || 0.90,
          estSaveMo: Math.round(p.salary * Math.max(0, 1 - (p.salaryFloorFactor || 0.90))),
        });
      }
    }

    acceptedResetCuts.sort((a, b) => b.estSaveMo - a.estSaveMo);
    return {
      season: curSeason,
      maxOpen: 3,
      openCount: openAsks.length,
      slotsFull: openAsks.length >= 3,
      openAsks,
      acceptedResetCuts,
    };
  }

  function buildSafDealAudit(save, userId, userCountry, userDiv) {
    const cfg = C.SAF_DEAL || { seasons: 3, share: 0.5, needHits: 2, caps: {} };
    const capsMap = (cfg.caps && (cfg.caps[userCountry] || cfg.caps.OTHER)) || { 1: 28500000, 2: 18700000, 3: 11300000, 4: 5900000 };
    const divKey = String(Math.max(1, Math.min(4, U.safeInt(userDiv, 1))));
    const capDiv = U.safeNum(capsMap[divKey] ?? capsMap[1], 0);
    const divCap1 = U.safeNum(capsMap['1'] ?? capsMap[1], capDiv);
    const raw = (save && save.safDeal && typeof save.safDeal === 'object') ? save.safDeal : null;
    const standings = (save && Array.isArray(save.standings)) ? save.standings : [];
    const divSize = standings.length;
    const uIdx = standings.findIndex(r => r && (r.teamId || r.id) === userId);
    const curPos = uIdx >= 0 ? (uIdx + 1) : null;
    const targetPos = divSize > 0 ? Math.ceil(divSize / 2) : null;
    const onTrack = (curPos !== null && targetPos !== null) ? (curPos <= targetPos) : null;

    if (!raw || (raw.teamId && String(raw.teamId) !== String(userId))) {
      return {
        active: false,
        open: false,
        renewable: false,
        capDiv,
        divCap1,
        annualCapEst: Math.round((capDiv * (cfg.share || 0.5)) / 1000) * 1000,
        seasons: cfg.seasons || 3,
        needHits: cfg.needHits || 2,
        share: cfg.share || 0.5,
        curPos,
        divSize,
        targetPos,
        onTrack,
      };
    }

    const amount = Math.round(U.safeNum(raw.amount, 0));
    const share = cfg.share || 0.5;
    const annualPay = Math.max(0, Math.round((amount * share) / 1000) * 1000);
    const turns = U.safeInt(raw.turns, 0);
    const hits = U.safeInt(raw.hits, 0);
    const seasons = cfg.seasons || 3;
    const needHits = cfg.needHits || 2;
    const open = Boolean(raw.open);
    const renewable = Boolean(!open && raw.renewable);
    return {
      active: Boolean(open || renewable || amount > 0),
      open,
      renewable,
      teamId: raw.teamId || userId,
      amount,
      annualPay,
      turns,
      turnsLeft: Math.max(0, seasons - turns),
      hits,
      hitsNeededMore: Math.max(0, needHits - hits),
      seasons,
      needHits,
      share,
      capDiv,
      divCap1,
      curPos,
      divSize,
      targetPos,
      onTrack,
    };
  }

  function buildPriorityAlerts(
    userRoster, youthRanked, moodsMap, unhappyCnt, lockerHit,
    namingObj, sponsorsObj, ticketMul, shopAudit, memberAudit,
    holes, upcomingMatches, trainAudit, preContracts, userDiv,
    autoGuard = null, bestXi = null, optLigaPrices = null, activeFormation = '4-3-3',
    bTeamInfo = null, presetAudit = null, raiseAsksAudit = null, staffAudit = null, safAudit = null
  ) {
    const alerts = [];
    const add = (sev, cat, title, action) => alerts.push({ sev, cat, title, action });

    if (activeFormation === '3-4-3') {
      add('CRITICAL', 'Bug Engine 3-4-3', 'Formasi aktif 3-4-3 terkena Bug Engine v1.2.0 (#34992)!',
        'Di bytecode #34992 slotSector, slot penyerang ke-11 pada 3-4-3 memakai rule ID 18 yang jatuh ke sektor "X" (bukan "A"), sehingga ATK kehilangan -33%! Segera ganti ke 4-2-3-1, 4-3-3, atau 3-4-2-1.');
    }

    if (autoGuard && typeof autoGuard === 'object') {
      if (autoGuard.fineAuto) {
        add('CRITICAL', 'Auto-Guard', 'Auto-Fine Kartu Merah masih ON!',
          'Matikan segera! Auto-Fine langsung denda 100%/50% (risiko slump 50%/25%). Beri denda manual 20% = 0% risiko + uang gratis.');
      }
      if (autoGuard.trainMode === 'auto') {
        add('HIGH', 'Auto-Guard', 'Auto Special Training masih ON (Prioritas Usia Termuda)!',
          'Ubah ke Manual! Mode auto (#22099) Pass 1 hanya memilih usia termuda <32 thn tanpa cek potCap (lalu Pass 2 over-cap usia ≤30), bukan Wonderkid & Skill Stack terbaik.');
      }
      if (autoGuard.autoBy === 'force') {
        add('HIGH', 'Auto-Guard', "Auto Lineup mode 'force' aktif!",
          'Matikan agar game tidak menimpa taktik ke marking:light & melewatkan penendang penalti FIN slot 2.');
      }
      if (autoGuard.autoRenew && !autoGuard.hasTrapCore) {
        add('MEDIUM', 'Auto-Guard', 'Auto-Renew Kontrak sedang ON!',
          'Matikan saat normal agar kamu bisa mengincar diskon gaji Golden Window 11–59 hari (2Th -5% / 3Th -2%).');
      }
    }

    for (const p of userRoster) {
      if (p.injured && p.forSale) {
        const discPct = Math.round((1.0 - (p.injurySaleMul || 0.72)) * 100);
        add('CRITICAL', 'Transfer v9', `${p.name} sedang CEDERA (${p.injuryDays}d) tapi status For Sale!`,
          `Segera tarik dari daftar jual! Di v1.2.0 (#3542), menjual pemain cedera ${p.injuryTier} terkena potongan harga -${discPct}%. Tunggu sembuh dulu.`);
      }
    }

    const trapCore = userRoster.filter(
      p => p.contractDays <= 10 && (p.force >= 40 || p.isGem || (p.squadRank || 99) <= 14) && !p.loanedFrom
    );
    const trapCoreIds = new Set(trapCore.map(p => p.id));
    const trapOther = userRoster.filter(p => p.contractDays <= 10 && !trapCoreIds.has(p.id));
    if (trapCore.length) {
      const blockedNoAuto = trapCore.filter(p => p.noAutoRenew);
      const names = trapCore.slice(0, 4).map(p => `${p.name} (${p.contractDays}d${p.noAutoRenew ? ', noAutoRenew!' : ''})`).join(', ');
      const extraWarn = blockedNoAuto.length
        ? ` PENTING: Matikan dulu centang noAutoRenew pada ${blockedNoAuto.map(p => p.name).join(', ')}!`
        : '';
      add('CRITICAL', 'Loophole 0%', `${trapCore.length} pemain inti masuk Zona Jebakan <=10 hari!`,
        `${names}. Jangan renew manual (+25%–48%)! Nyalakan Auto-Renew sementara (tandai noAutoRenew di cadangan) agar diperpanjang 180d dengan gaji 0% naik!${extraWarn}`);
    } else if (trapOther.length) {
      const names = trapOther.slice(0, 4).map(p => `${p.name} (${p.contractDays}d)`).join(', ');
      add('HIGH', 'Kontrak', `${trapOther.length} pemain cadangan kontrak <=10 hari.`,
        `Pemain: ${names}. Pastikan Auto-Renew OFF / noAutoRenew ON agar pergi gratis menghemat gaji.`);
    }

    const namingWarnMonths = C.NAMING_WARN_MONTHS || 3;
    if (namingObj && typeof namingObj === 'object' && U.safeInt(namingObj.monthsLeft, 99) <= namingWarnMonths) {
      const ml = U.safeInt(namingObj.monthsLeft, 0);
      add('CRITICAL', 'Naming Rights', `Naming Rights tinggal ${ml} bulan (${namingObj.name || '-'})!`,
        'Saat habis, WAJIB pilih kontrak 1 TAHUN (pengali 1.15x/thn, +30.7% lebih besar dari 5 tahun) di kapasitas stadion terbaru.');
    } else if (!namingObj) {
      add('CRITICAL', 'Naming Rights', 'Belum ada kontrak Naming Rights stadion aktif!',
        'Segera tanda tangani Naming Rights durasi 1 TAHUN (1.15x).');
    }

    if (unhappyCnt >= C.LOCKER_UNHAPPY_MIN) {
      add('CRITICAL', 'Ruang Ganti', `${unhappyCnt} pemain UNHAPPY — Penalti Tim -${Math.round(lockerHit * 100)}% AKTIF!`,
        "Atur pemain cadangan (#12 ke bawah) jadi squadRole = 'reserve' (kebal unhappy selama tidak roleSore / raiseSore) atau beri menit main sesuai target kuota.");
    }

    const slumped = userRoster.filter(p => (p.fineSlump || 0) > 0);
    if (slumped.length) {
      const sTxt = slumped.slice(0, 4).map(p => `${p.name} (-${Math.round(p.fineSlumpPct)}%, ${p.fineSlumpDays}d)`).join(', ');
      add('HIGH', 'Fine Slump', `${slumped.length} pemain sedang terkena penalti denda (fineSlump)!`,
        `${sTxt}. Performa mereka terpotong di lapangan sampai durasi habis. Ke depan gunakan denda maksimal 20% (0% risiko).`);
    }

    const endSaleRisks = userRoster.filter(
      p => !p.loanedFrom && (p.endingSaleMul || 1) < 1.0
        && (p.forSale || (p.endingSaleLossGross >= 500000 && (p.isDeclining || (p.squadRank || 99) >= 12)))
    );
    if (endSaleRisks.length) {
      const topLoss = endSaleRisks.slice(0, 4).map(p => `${p.name} (-${Math.round((1 - p.endingSaleMul) * 100)}% / rugi ~${U.fmtMoney(p.endingSaleLossGross)})`).join(', ');
      const hasForSale = endSaleRisks.some(p => p.forSale);
      add(hasForSale ? 'CRITICAL' : 'HIGH', 'Ending Sale', `${endSaleRisks.length} pemain terkena potongan ENDING_SALE (kontrak <=365h)!`,
        `${topLoss}. Di SellDialog (#22262), kontrak <=90h/180h/365h dipotong jadi 45%/60%/80% MV! Perpanjang dulu >365h sebelum jual jika ingin harga 100%.`);
    }

    const nearIdols = userRoster.filter(p => (p.nearIdolGamesLeft || 0) > 0 && p.gamesPlayed >= 10);
    if (nearIdols.length) {
      const iTxt = nearIdols.slice(0, 4).map(p => `${p.name} (${p.gamesPlayed}/15 laga)`).join(', ');
      add('MEDIUM', 'Coach Bond', `${nearIdols.length} pemain tinggal sedikit laga lagi menuju IDOL (-15% gaji permanen)!`,
        `${iTxt}. Penuhi 15 laga musim ini (tahun ke-2) untuk mengunci status Idol (#21356: gaji 0.85×).`);
    }

    const goldC = userRoster.filter(p => p.contractDays >= C.RENEW_GOLDEN_MIN && p.contractDays <= C.RENEW_GOLDEN_MAX && !p.loanedFrom);
    if (goldC.length) {
      const names = goldC.slice(0, 5).map(p => `${p.name} (${p.contractDays}d)`).join(', ');
      add('HIGH', 'Kontrak Golden', `${goldC.length} pemain di GOLDEN WINDOW (11–59 hari)!`,
        `${names}. Di OTA 3.1.0 (#23542), Golden Window 11–59 hari memberi diskon -5% (2Th) / -2% (3Th) — lebih murah dari ≥60h (+10–18%) dan ≤10h (+25–38%). Perpanjang sekarang sebelum turun <=10 hari!`);
    }

    if (safAudit && safAudit.renewable) {
      add('HIGH', 'SAF Deal', `SAF Deal siap DIPERPANJANG (${safAudit.hits}/${safAudit.seasons} target tercapai)!`,
        `Segera buka menu Keuangan di game dan perpanjang SAF Deal untuk siklus ${safAudit.seasons} musim berikutnya.`);
    } else if (safAudit && safAudit.open) {
      const posTxt = (safAudit.curPos !== null && safAudit.targetPos !== null)
        ? `Posisi #${safAudit.curPos}/${safAudit.divSize} vs target paruh atas <=#${safAudit.targetPos} (${safAudit.onTrack ? 'ON TRACK ✓' : 'BELUM MASUK ⚠'})`
        : 'Target paruh atas klasemen / promosi';
      add(safAudit.onTrack === false ? 'HIGH' : 'INFO', 'SAF Deal',
        `SAF Deal Musim ${safAudit.turns + 1}/${safAudit.seasons} (Pencapaian ${safAudit.hits}/${safAudit.needHits}): Cair +${U.fmtMoney(safAudit.annualPay)}/musim`,
        `${posTxt}. Capai ${safAudit.needHits}/${safAudit.seasons} musim paruh atas/promosi agar SAF bisa diperpanjang terus!`);
    }

    const bpDiv = C.TICKETS_BASE[userDiv] || C.TICKETS_BASE[1];
    const curPLiga = {};
    for (const s of ['geral', 'arquibancada', 'cadeiras', 'camarotes']) {
      curPLiga[s] = Math.max(1, Math.round(bpDiv[s] * (ticketMul[s] ?? 1.0)));
    }
    const optP = optLigaPrices || {
      geral: Math.round(bpDiv.geral * 1.2),
      arquibancada: Math.round(bpDiv.arquibancada * 1.4),
      cadeiras: Math.round(bpDiv.cadeiras * 1.92),
      camarotes: Math.round(bpDiv.camarotes * 2.0),
    };
    const ticketGaps = [];
    if (curPLiga.arquibancada < optP.arquibancada - 1) ticketGaps.push(`Stands ${curPLiga.arquibancada}→${optP.arquibancada}`);
    if (curPLiga.cadeiras < optP.cadeiras - 1) ticketGaps.push(`Seats ${curPLiga.cadeiras}→${optP.cadeiras}`);
    if (curPLiga.camarotes < optP.camarotes - 2) ticketGaps.push(`Boxes ${curPLiga.camarotes}→${optP.camarotes}`);
    if (ticketGaps.length) {
      add('HIGH', 'Tiket Stadion v9', `Harga tiket Liga Normal di bawah optimal v9 (${ticketGaps.join(', ')})!`,
        'Sesuaikan harga tiket di Tab 5B sesuai kurva BASE_ATTENDANCE #19915 untuk profit ekstra sambil menjaga penonton >70%.');
    }
    if (curPLiga.geral > optP.geral + 1) {
      add('HIGH', 'Tiket General', `Tiket General (${curPLiga.geral}) di atas titik optimal (${optP.geral})!`,
        `Turunkan General ke ${optP.geral} agar pendapatan optimal dan total penonton tetap >70% (bonus +2% Tengah).`);
    }

    if (!shopAudit.is_optimal) {
      add('HIGH', 'Club Shop v9', `Harga Jersey Club Shop di ${shopAudit.cur_m.toFixed(2)}x (bukan puncak 1.00x)!`,
        `Sesuai rumus eksak priceFactor v1.2.0 (#21317), titik puncak pendapatan jersey adalah tepat 1.00x (+${shopAudit.gain_pct.toFixed(2)}% potensi naik).`);
    }

    if (!memberAudit.is_optimal) {
      add('HIGH', 'Member Plan v9', `Setelan Member saat ini ${memberAudit.cur_m.toFixed(2)}x / diskon ${memberAudit.cur_d}% (${U.roundTo(memberAudit.cur_parcel / 1000, 1)}K/bln)!`,
        `Ubah ke ${memberAudit.opt_m.toFixed(2)}x + Diskon Tahunan ${memberAudit.opt_d}% (#21325–#21335) untuk puncak pendapatan (${U.roundTo(memberAudit.opt_parcel / 1000, 1)}K/bln, +${memberAudit.gain_pct.toFixed(2)}%).`);
    }

    const footHoles = holes.filter(h => h.kind === 'FOOT_HOLE');
    if (footHoles.length) {
      add('HIGH', 'Lubang Fullback', `Lubang kaki dominan Fullback di: ${footHoles.map(h => U.posEn(h.pos)).join(', ')}!`,
        'Penalti wrongFoot (-5%) aktif di RB/LB & Wingback. Cari pengganti di Akademi atau Auto-Scout.');
    }

    let sContracts = [];
    if (sponsorsObj && typeof sponsorsObj === 'object') {
      const rc = sponsorsObj.contracts;
      if (Array.isArray(rc)) sContracts = rc;
      else if (rc && typeof rc === 'object') sContracts = Object.values(rc);
    }
    if (sContracts.length < 3) {
      add('HIGH', 'Sponsor', `Baru ${sContracts.length}/3 slot Sponsor Jersey terisi!`,
        'Negosiasikan slot kosong dengan perusahaan Tier 3 (minta +7% s.d. +12% sesuai performa klasemen & fanConfidence di percobaan 1, lalu terima counter di percobaan 2).');
    } else {
      const renewWin = C.SPONSOR_RENEW_WINDOW || 6;
      const renewSp = sContracts.filter(c => {
        if (!c || typeof c !== 'object') return false;
        const left = c.paymentsLeft !== undefined ? U.safeInt(c.paymentsLeft, 99) : U.safeInt(c.monthsLeft, 99);
        return left >= 1 && left <= renewWin && !c.renewal && !c.noRenew;
      });
      if (renewSp.length) {
        const spNames = renewSp.map(c => `${c.name || c.company || 'Sponsor'} (${c.paymentsLeft ?? c.monthsLeft} bln)`).join(', ');
        add('MEDIUM', 'Sponsor', `${renewSp.length} sponsor masuk Window Perpanjangan <=${renewWin} bln: ${spNames}!`,
          'Perpanjang di menu Sponsor (0.98–1.08× base + bonus rep/peringkat/gelar) saat klub sedang di puncak performa.');
      }
      // #19870: save v9 memakai `paymentsLeft` (atau fallback `monthsLeft`)
      const expSp = sContracts.filter(c => {
        if (!c || typeof c !== 'object') return false;
        const left = c.paymentsLeft !== undefined ? U.safeInt(c.paymentsLeft, 99) : U.safeInt(c.monthsLeft, 99);
        return left <= 2;
      });
      if (expSp.length) {
        const spNames = expSp.map(c => `${c.name || c.company || 'Sponsor'} (${c.paymentsLeft ?? c.monthsLeft} bln)`).join(', ');
        add('MEDIUM', 'Sponsor', `${expSp.length} kontrak sponsor sisa <=2 bulan: ${spNames}!`,
          'Siapkan negosiasi ulang saat tim di puncak klasemen & fanConfidence tinggi.');
      }
    }

    if (bestXi && Array.isArray(bestXi.setPieceWarnings) && bestXi.setPieceWarnings.length) {
      add('MEDIUM', 'Set-Piece Manual', 'Tombol Auto Set-Piece punya titik buta di XI kamu!',
        bestXi.setPieceWarnings.join(' | '));
    }

    const vetWarn = userRoster.filter(p => (p.isDeclining || p.age >= p.sellWarnAge) && !p.injured);
    if (vetWarn.length) {
      const names = vetWarn.slice(0, 4).map(p => `${p.name} (${U.posEn(p.pos)} ${p.age}th, turun@${p.declineAge})`).join(', ');
      add('MEDIUM', 'Regresi v9', `${vetWarn.length} pemain senior di ambang/fase regresi posisi!`,
        `${names}. Pertimbangkan jual dengan counter +40% sebelum nilai pasar anjlok.`);
    }

    if (trainAudit.eliteCap97InSlotNames && trainAudit.eliteCap97InSlotNames.length) {
      add('MEDIUM', 'Training (Plafon 97)', `Di slot latihan walau Force ≥ 97: ${trainAudit.eliteCap97InSlotNames.join(', ')}.`,
        'Pada skala 100 (#23317 OTA fac5fb1f), pertumbuhan ke atas berhenti di 97 meski PotCap save 98/99; pindahkan slot ke pemain muda di bawah 97 (kecuali veteran usia regresi untuk menahan penurunan).');
    } else if (trainAudit.wastedNames && trainAudit.wastedNames.length) {
      add('MEDIUM', 'Training', `Slot latihan terbuang di pemain mentok potCap: ${trainAudit.wastedNames.join(', ')}!`,
        'Pindahkan trainMode ke Manual dan isi slot dengan pemain muda ber-gap (potCap - force) terbesar.');
    }
    if (trainAudit.seasonUpsideNames && trainAudit.seasonUpsideNames.length) {
      add('LOW', 'Training', `Mentok sementara sampai evaluasi akhir musim: ${trainAudit.seasonUpsideNames.join(', ')}.`,
        'PotCap saat ini sudah tercapai, tetapi berproyeksi naik akhir musim; selama musim berjalan slot bisa diisi sementara kandidat lain yang masih punya ruang tumbuh.');
    }

    const readyY = youthRanked.filter(y => y.action === 'PROMOSIKAN SEKARANG');
    if (readyY.length) {
      const ynames = readyY.slice(0, 3).map(y => `${y.name} (${U.posEn(y.pos)} ${y.age}th, ★${y.hash})`).join(', ');
      add('MEDIUM', 'Akademi', `${readyY.length} pemain akademi siap promosi!`,
        `${ynames}. Pemain akademi tumbuh tercepat di usia 20 (rate 0.35, berhenti di >20 / usia 21+) dan dipromosikan otomatis saat pergantian tahun di usia >=20.`);
    }

    if (upcomingMatches.length && upcomingMatches[0].yellowRisks && upcomingMatches[0].yellowRisks.length) {
      const yr = upcomingMatches[0].yellowRisks.map(x => x.name).join(', ');
      add('MEDIUM', 'Kartu Kuning', `Waspada skorsing di laga vs ${upcomingMatches[0].oppName}: ${yr} (2 kuning)!`,
        'Pertimbangkan rotasi atau tarik keluar di menit 60 jika sudah unggul agar tidak absen di laga penting berikutnya.');
    }

    if (bTeamInfo && bTeamInfo.hasBTeam) {
      if ((bTeamInfo.superGemCount || 0) > 0 && Array.isArray(bTeamInfo.superGems)) {
        const sgNames = bTeamInfo.superGems.slice(0, 3)
          .map(x => `${x.name} (${U.posEn(x.pos)} ${x.age}th, F${x.force}→${x.potCap}${x.stackGrade === 'GOD' ? ' GOD' : ''})`)
          .join(', ');
        add('MEDIUM', 'Tim B Super Gem', `${bTeamInfo.superGemCount} Super Gem berkembang di ${bTeamInfo.bTeamName || 'Tim B'}!`,
          `${sgNames}. Pastikan main rutin di Tim B atau tarik promosi gratis (0€) bila dibutuhkan Tim Utama.`);
      }
      if ((bTeamInfo.contractAlertCount || 0) > 0) {
        add('MEDIUM', 'Tim B', `${bTeamInfo.contractAlertCount} pemain ${bTeamInfo.bTeamName || 'Tim B'} masuk Kontrak Kritis / Golden Window!`,
          'Buka Tab 3E (Tim B) untuk cek sisa kontrak & ekspor pemain Tim B agar tidak terlewat.');
      }
      if (bTeamInfo.seasonStarted && (bTeamInfo.zeroMinPayrollLeak || 0) >= 150000) {
        const leakK = Math.round(bTeamInfo.zeroMinPayrollLeak / 1000);
        add('MEDIUM', 'Tim B Gaji Bocor', `${bTeamInfo.zeroMinLeakCount} pemain ${bTeamInfo.bTeamName || 'Tim B'} mencatat 0 menit main (${leakK}K/bln terbuang)!`,
          'Buka Tab 3E (Tim B) untuk audit pemain cadangan Tim B yang makan gaji tanpa bermain.');
      }
    }

    if (presetAudit && (presetAudit.summaryAlert || presetAudit.runinAlert)) {
      add('MEDIUM', 'Preset Tiket',
        presetAudit.summaryAlert || presetAudit.runinAlert,
        'Buka Tab 5B (Tiket & Preset) untuk mengganti preset aktif & memperbaiki tarif Run-in.');
    }

    if (raiseAsksAudit && raiseAsksAudit.openCount > 0) {
      const raNames = raiseAsksAudit.openAsks
        .map(x => `${x.name} (+${x.increasePct}%, ${Math.round(x.askSalary / 1000)}K)`)
        .join(', ');
      const quotaNote = raiseAsksAudit.slotsFull
        ? 'Slot antrean 3/3 PENUH — membiarkannya open aman (0 unhappy) dan menahan pemain lain agar tidak ikut meminta! '
        : '';
      const unSafely = unhappyCnt < (C.LOCKER_UNHAPPY_MIN || 4) - 1
        ? `Total unhappy masih ${unhappyCnt}/3 (aman tolak maks ${Math.max(0, 3 - unhappyCnt)} lagi tanpa penalti tim).`
        : `Total unhappy sudah ${unhappyCnt} (JANGAN tolak kalau tidak ingin memicu penalti ruang ganti ≥4 unhappy!).`;
      add('MEDIUM', 'Naik Gaji',
        `${raiseAsksAudit.openCount}/3 permintaan naik gaji status 'open': ${raNames}.`,
        `${quotaNote}${unSafely} Jika Terima: salaryCuts otomatis reset ke 0 sehingga kamu bisa langsung Potong Gaji lagi!`);
    }

    if (raiseAsksAudit && raiseAsksAudit.acceptedResetCuts && raiseAsksAudit.acceptedResetCuts.length) {
      const topCuts = raiseAsksAudit.acceptedResetCuts.slice(0, 4)
        .map(x => `${x.name} (${Math.round(x.salary / 1000)}K, hemat -${Math.round(x.estSaveMo / 1000)}K)`)
        .join(', ');
      add('HIGH', 'Potong Gaji',
        `${raiseAsksAudit.acceptedResetCuts.length} pemain pasca-naik gaji terbuka lagi jatah Potong Gaji (salaryCuts = 0)!`,
        `${topCuts}. Terima naik gaji me-reset salaryCuts ke 0 (#39924) — potong -10% (0 risiko mood) atau cadangkan #12+ dulu sebelum renew Golden (-5%/-2%).`);
    }

    if (staffAudit && staffAudit.hasSaveStaff) {
      if (Array.isArray(staffAudit.vacantRoles) && staffAudit.vacantRoles.length > 0) {
        add('HIGH', 'Staf Kosong',
          `${staffAudit.vacantRoles.length} posisi Staf kosong (${staffAudit.vacantRoles.join(', ')}) kena penalti -1.25 (#25396 — lebih buruk dari 1★)!`,
          'Buka Tab 5A (Arus Kas & Staf) lalu kontrak minimal 3★ di game agar seluruh penalti -1.25 hilang.');
      }
      if (Array.isArray(staffAudit.retiringRoles) && staffAudit.retiringRoles.length > 0) {
        add('MEDIUM', 'Staf Pensiun',
          `${staffAudit.retiringRoles.length} staf pensiun akhir musim: ${staffAudit.retiringRoles.join(', ')}.`,
          'Siapkan pengganti di Market Komisi pada awal tahun baru agar area tidak kosong (-1.25).');
      }
      const mktRole = (staffAudit.roles || []).find(r => r.role === 'marketing');
      const mRoi = staffAudit.marketingRoi;
      if (mRoi && mRoi.net5Star > 0 && (!mktRole || mktRole.stars < 5)) {
        add('LOW', 'Staf ROI',
          `Upgrade Agen Marketing ke 5★ surplus bersih +${Math.round(mRoi.net5Star / 1000)}K/bln!`,
          `Bonus sponsor +4% (+${Math.round(mRoi.bonus5Star / 1000)}K/bln) jauh melebihi estimasi gaji 5★ (${Math.round(mRoi.salary5Star / 1000)}K/bln). Cek Tab 5A.`);
      }
    }

    return alerts;
  }

  function buildQuantInputs(save, userId, leagueId, compactTeams, staticPlayers, clubsMeta, userCountry, foreignCap) {
    const world = (save && save.world && typeof save.world === 'object') ? save.world : {};
    const worldComps = (world.comps && typeof world.comps === 'object') ? world.comps : {};
    const powCache = new Map();

    function getTeamPower(tid) {
      if (powCache.has(tid)) return powCache.get(tid);
      const tObj = compactTeams[tid];
      const cm = U.getStaticClub(clubsMeta, tid);
      const name = (tObj && tObj.name) || cm.name || tid;
      const isUser = tid === userId;
      const ctry = String((tObj && tObj.country) || cm.country || (isUser ? userCountry : '') || '').toUpperCase();
      const fkRaw = String((tObj && tObj.formation) || (isUser && save.lastLineup && save.lastLineup.formation) || '4-3-3');
      const fk = fkRaw || '4-3-3';
      const roster = tObj ? (R.extractTeamRoster(tObj, staticPlayers, isUser, tid, name, ctry, 1).roster || []) : [];
      const repLevel = U.reputationLevel(U.safeNum(tObj && tObj.reputation, U.safeNum(cm.rep, 50)));
      const xi = T.solveBestXi(roster, fk, isUser ? foreignCap : 99, isUser ? userCountry : '', null, false, repLevel, isUser);
      const savedTactics = isUser && save.lastLineup && typeof save.lastLineup === 'object' ? save.lastLineup : {};
      const powerOpts = { crowdOver70: true, style: savedTactics.playStyle || 'Balanced', marking: savedTactics.marking || 'Light',
        defenseLine: savedTactics.defenseLine, passStyle: savedTactics.passStyle, focus: savedTactics.attackFocus,
        falseNineId: savedTactics.falseNineId || null, captainId: savedTactics.captain || null };
      const powH = T.computeEngineSectorPower(xi, xi.formation, { ...powerOpts, isHome: true });
      const powA = T.computeEngineSectorPower(xi, xi.formation, { ...powerOpts, isHome: false });
      // AI-fast uses fieldForce of the selected starters, not sector power.
      // This XI is an optimizer estimate, since future AI lineups are unknown.
      const fastStrength = xi.valid && xi.xi.length === 11
        ? xi.xi.reduce((sum, item) => sum + U.fieldForce(U.safeNum(item.player.force, 0)), 0) / 11
          * T.chemistryMul(T.teamChemistry(xi.xi))
        : null;
      const entry = { id: tid, name, isUser, xi: xi.avgScore, powH, powA,
        fastStrength, fastEdge: U.safeNum(tObj && tObj.forceEdge, 0) };
      powCache.set(tid, entry);
      return entry;
    }

    function collectStageMatches(stage) {
      const list = [];
      if (!stage || typeof stage !== 'object') return list;
      if (Array.isArray(stage.matches)) {
        for (let i = 0; i < stage.matches.length; i++) list.push(stage.matches[i]);
      }
      if (Array.isArray(stage.rounds)) {
        for (let ri = 0; ri < stage.rounds.length; ri++) {
          const rd = stage.rounds[ri];
          const arr = Array.isArray(rd && rd.matches) ? rd.matches : (Array.isArray(rd) ? rd : []);
          for (let mi = 0; mi < arr.length; mi++) list.push(arr[mi]);
        }
      }
      return list;
    }

    function buildCompInput(comp, teamIds, matches, advanceTop, stage) {
      const idxOf = new Map();
      const teams = [];
      for (let i = 0; i < teamIds.length; i++) {
        const tid = String(teamIds[i] || '');
        if (!tid || idxOf.has(tid)) continue;
        idxOf.set(tid, teams.length);
        const tp = getTeamPower(tid);
        teams.push({ ...tp, pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, played: 0 });
      }
      const unplayed = [];
      const playedResults = [];
      let missingResultsCount = 0;
      let missingCardsCount = 0;
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i];
        if (!m) continue;
        const h = String(m.home || m.homeId || m.h || '');
        const a = String(m.away || m.awayId || m.a || '');
        const hi = idxOf.get(h);
        const ai = idxOf.get(a);
        if (hi === undefined || ai === undefined) continue;
        const hg = m.result?.homeGoals ?? m.hg ?? m.homeGoals ?? m.scoreH;
        const ag = m.result?.awayGoals ?? m.ag ?? m.awayGoals ?? m.scoreA;
        if (m.played || (typeof hg === 'number' && typeof ag === 'number')) {
          if (!Number.isFinite(hg) || !Number.isFinite(ag)) { missingResultsCount++; continue; }
          const g1 = Number(hg) || 0;
          const g2 = Number(ag) || 0;
          const cards = Array.isArray(m.result?.c) ? m.result.c : null;
          if (!cards || cards.length < 4) missingCardsCount++;
          playedResults.push({ h: hi, a: ai, hg: g1, ag: g2,
            ycH: cards ? U.safeInt(cards[0], 0) : 0, rcH: cards ? U.safeInt(cards[1], 0) : 0,
            ycA: cards ? U.safeInt(cards[2], 0) : 0, rcA: cards ? U.safeInt(cards[3], 0) : 0,
            cardsKnown: Boolean(cards && cards.length >= 4) });
          teams[hi].played++; teams[ai].played++;
          teams[hi].gf += g1; teams[hi].ga += g2;
          teams[ai].gf += g2; teams[ai].ga += g1;
          if (g1 > g2) { teams[hi].pts += 3; teams[hi].w++; teams[ai].l++; }
          else if (g1 < g2) { teams[ai].pts += 3; teams[ai].w++; teams[hi].l++; }
          else { teams[hi].pts++; teams[ai].pts++; teams[hi].d++; teams[ai].d++; }
        } else {
          unplayed.push({ h: hi, a: ai, neutral: Boolean(m.neutral), cond: m.cond || null });
        }
      }
      return {
        compId: String(comp.id || ''),
        compName: U.translateCompName(comp.id, comp.name || comp.id),
        kind: String(comp.kind || ''),
        tieBreakMode: ['uefa', 'lc', 'pl', 'efl', 'nl', 'fr', 'sc', 'pt', 'it', 'tr', 'br'].includes(stage?.meta?.tb) ? stage.meta.tb
          : (['uefa', 'lc', 'pl', 'efl', 'nl', 'fr', 'sc', 'pt', 'it', 'tr', 'br'].includes(comp.tieBreakMode) ? comp.tieBreakMode : 'standard'),
        advance: advanceTop,
        missingResultsCount,
        missingCardsCount,
        teams,
        playedResults,
        unplayed,
      };
    }

    let league = null;
    const lgComp = leagueId ? worldComps[leagueId] : null;
    if (lgComp && Array.isArray(lgComp.teams) && lgComp.teams.length >= 2) {
      const st = Array.isArray(lgComp.stages) ? (lgComp.stages[U.safeInt(lgComp.stageIdx, 0)] || lgComp.stages[0]) : null;
      const matches = collectStageMatches(st);
      if (matches.length) {
        league = buildCompInput(lgComp, lgComp.teams, matches, 4, st);
      }
    }

    const tournaments = [];
    for (const c of Object.values(worldComps)) {
      if (!c || c.id === leagueId || !Array.isArray(c.teams) || !c.teams.includes(userId)) continue;
      if (!Array.isArray(c.stages) || !c.stages.length) continue;
      const st = c.stages[U.safeInt(c.stageIdx, 0)] || c.stages[0];
      if (!st) continue;
      const allMatches = collectStageMatches(st);
      if (!allMatches.length) continue;
      if (Array.isArray(st.groups) && st.groups.length) {
        const ug = st.groups.find(g => g && Array.isArray(g.teams) && g.teams.includes(userId));
        if (!ug) continue;
        const gSet = new Set(ug.teams.map(String));
        const grpMatches = allMatches.filter(m => m && (ug.label ? m.grp === ug.label : (gSet.has(String(m.home || '')) && gSet.has(String(m.away || '')))));
        const built = buildCompInput(c, ug.teams, grpMatches, U.safeInt(st.advance, 2), st);
        if (built.teams.length >= 2 && built.unplayed.length > 0) {
          built.groupLabel = ug.label || st.name || 'Grup';
          tournaments.push(built);
        }
      }
      if (tournaments.length >= 4) break;
    }

    return { league, tournaments };
  }


  LF.clubAudits = {
    auditAutoSettings,
    computeDeltasAndHistory,
    buildProgressionPayload,
    cleanPresGoals,
    auditMatchOrdersList,
    buildMatchTelemetry,
    buildRaiseAsksAudit,
    buildSafDealAudit,
    buildPriorityAlerts,
    buildQuantInputs,
  };
})(typeof window !== 'undefined' ? window : globalThis);
