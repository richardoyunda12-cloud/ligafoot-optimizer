// ==================== RENDER TAB 1: BERANDA (v8.2 — AUDIT FIX COMPLETE) ====================
let guardExpanded = false;
let aqFilter = 'ALL'; // 'ALL' | 'CRIT'
let aqShowAll = false;
let whatsNewDismissed = false;

function toggleAqShowAll() {
  aqShowAll = !aqShowAll;
  renderActionQueue();
}

function dismissWhatsNew() {
  whatsNewDismissed = true;
  renderWhatsNewCard();
  if (typeof renderTab1 === 'function') renderTab1();
}

function renderWhatsNewCard() {
  const el = document.getElementById('t1-whats-new');
  if (!el) return;
  const dl = D.deltas || {};
  if (!dl.prevDate || whatsNewDismissed) {
    el.innerHTML = '';
    return;
  }

  const m = D.meta || {};
  const isDrive = m.loadSource === 'gdrive';
  const days = dl.daysElapsed || 0;
  const wks = dl.weeksElapsed || 0;

  const metricPills = [];
  metricPills.push(`<span class="badge ${dl.budgetDelta >= 0 ? 'b-good' : 'b-crit'} mono">Kas ${dl.budgetDelta >= 0 ? '+' : ''}${fmtM(dl.budgetDelta)}</span>`);
  metricPills.push(`<span class="badge ${dl.payrollDelta <= 0 ? 'b-good' : 'b-warn'} mono">Gaji ${dl.payrollDelta >= 0 ? '+' : ''}${fmtM(dl.payrollDelta)}</span>`);
  if (dl.bestXiDelta !== null && dl.bestXiDelta !== undefined) {
    metricPills.push(`<span class="badge ${dl.bestXiDelta >= 0 ? 'b-good' : 'b-crit'} mono">Best XI ${dl.bestXiDelta >= 0 ? '+' : ''}${dl.bestXiDelta}</span>`);
  }
  if (dl.leaguePosDelta !== null && dl.leaguePosDelta !== undefined) {
    const pTxt = dl.leaguePosDelta === 0 ? 'Rank ±0' : (dl.leaguePosDelta > 0 ? `Rank ↑+${dl.leaguePosDelta}` : `Rank ↓${dl.leaguePosDelta}`);
    metricPills.push(`<span class="badge ${dl.leaguePosDelta > 0 ? 'b-good' : (dl.leaguePosDelta < 0 ? 'b-crit' : 'b-info')} mono">${pTxt}</span>`);
  }
  metricPills.push(`<span class="badge ${dl.membersDelta >= 0 ? 'b-info' : 'b-warn'} mono">Member ${dl.membersDelta >= 0 ? '+' : ''}${dl.membersDelta}</span>`);
  if (dl.unhappyDelta !== null && dl.unhappyDelta !== undefined && dl.unhappyDelta !== 0) {
    metricPills.push(`<span class="badge ${dl.unhappyDelta < 0 ? 'b-good' : 'b-crit'} mono">Unhappy ${dl.unhappyDelta > 0 ? '+' : ''}${dl.unhappyDelta}</span>`);
  }

  const chgChips = [];
  (dl.forceUpPlayers || []).slice(0, 6).forEach(c => {
    const fStr = c.forceDelta > 0 ? `F+${c.forceDelta}` : `gf${c.gfDelta >= 0 ? '+' : ''}${Number(c.gfDelta).toFixed(2)}`;
    const pid = c.id || findRosterIdByName(c.name);
    const clk = pid ? `onclick="openPlayerDrawer('roster','${escJs(pid)}')"` : '';
    chgChips.push(`<span class="badge b-good delta-chip" ${clk}>⬆ ${esc(c.name)} <b>${fStr}</b></span>`);
  });
  (dl.forceDownPlayers || []).slice(0, 4).forEach(c => {
    const fStr = c.forceDelta < 0 ? `F${c.forceDelta}` : `gf${Number(c.gfDelta).toFixed(2)}`;
    const pid = c.id || findRosterIdByName(c.name);
    const clk = pid ? `onclick="openPlayerDrawer('roster','${escJs(pid)}')"` : '';
    chgChips.push(`<span class="badge b-crit delta-chip" ${clk}>⬇ ${esc(c.name)} <b>${fStr}</b></span>`);
  });
  (dl.addedPlayers || []).slice(0, 4).forEach(c => {
    const clk = c.id ? `onclick="openPlayerDrawer('roster','${escJs(c.id)}')"` : '';
    chgChips.push(`<span class="badge b-info delta-chip" ${clk}>🆕 ${esc(c.name)} <b>F${c.force}</b></span>`);
  });
  (dl.removedPlayers || []).slice(0, 4).forEach(c => {
    chgChips.push(`<span class="badge b-muted">📤 ${esc(c.name)} (F${c.force})</span>`);
  });
  (dl.bTeamChanges || []).slice(0, 3).forEach(c => {
    const fStr = c.forceDelta !== 0 ? `F${c.forceDelta > 0 ? '+' : ''}${c.forceDelta}` : `gf${c.gfDelta >= 0 ? '+' : ''}${Number(c.gfDelta).toFixed(2)}`;
    chgChips.push(`<span class="badge b-accent delta-chip" onclick="openPlayerDrawer('bteam','${escJs(c.id)}')">🅱️ ${esc(c.name)} <b>${fStr}</b></span>`);
  });
  (dl.youthChanges || []).slice(0, 3).forEach(c => {
    const dStr = c.devDelta !== 0 ? `Dev${c.devDelta > 0 ? '+' : ''}${c.devDelta}%` : `F${c.forceDelta > 0 ? '+' : ''}${c.forceDelta}`;
    chgChips.push(`<span class="badge b-info delta-chip" onclick="openPlayerDrawer('youth','${escJs(c.id)}')">🌱 ${esc(c.name)} <b>${dStr}</b></span>`);
  });

  el.innerHTML = `
    <div class="card mb-8" style="border-color:rgba(56,189,248,.45);background:linear-gradient(135deg,rgba(56,189,248,.07),rgba(16,185,129,.05))">
      <div class="flex-between mb-8" style="gap:6px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0">
          <strong style="font-size:13.5px">🔄 Apa yang Berubah Sejak ${esc(dl.prevDate)}?</strong>
          <span class="badge b-info mono">${days} hari / ${wks} pkn</span>
          <span class="badge ${isDrive ? 'b-info' : 'b-muted'}">${isDrive ? '☁️ Google Drive' : '📂 Save Lokal'}</span>
        </div>
        <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">
          <button type="button" class="btn btn-sm btn-green" onclick="goToView('t3','t3-train')">📈 Tracker Wonderkid →</button>
          <button type="button" class="btn btn-sm" onclick="dismissWhatsNew()" title="Tutup ringkasan">✕</button>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${metricPills.join('')}</div>
      ${chgChips.length ? `<div style="display:flex;flex-wrap:wrap;gap:5px">${chgChips.join('')}</div>` : `<div class="c-muted" style="font-size:11.5px">${(dl.summaryBullets || []).map(b => esc(b)).join(' · ') || 'Tidak ada mutasi pemain antara dua save.'}</div>`}
    </div>`;
}

function getCheckKey() {
  return 'lf_opt_v8_chk_' + (D.meta && D.meta.userId ? D.meta.userId : 'u') + '_' + (D.meta && D.meta.currentDate ? D.meta.currentDate : 'd');
}
function loadChk() {
  try { return JSON.parse(localStorage.getItem(getCheckKey()) || '{}'); } catch { return {}; }
}
function saveChk(o) {
  try { localStorage.setItem(getCheckKey(), JSON.stringify(o)); } catch {}
}

/**
 * Kunci stabil berbasis cat + title (BUKAN index array) agar status centang
 * tidak pernah bergeser ketika 1 alert selesai atau bertambah!
 */
function stableAlertId(a) {
  const raw = `${a.cat || ''}|${a.title || ''}`.toLowerCase().replace(/\d+/g, '#').trim();
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'aq_' + ((h >>> 0).toString(36));
}

function formatMatchCountdown(fx) {
  if (!fx || fx.day === null || fx.day === undefined || fx.day === '') return '';
  const dRaw = fx.day;
  let diff = null;
  if (typeof dRaw === 'string' && dRaw.includes('-')) {
    const a = Date.parse(String(D.meta.currentDate || '').slice(0, 10) + 'T00:00:00Z');
    const b = Date.parse(dRaw.slice(0, 10) + 'T00:00:00Z');
    if (Number.isFinite(a) && Number.isFinite(b)) diff = Math.round((b - a) / 86400000);
  } else {
    const fxDay = Number(dRaw);
    const todayNum = Number(D.meta && D.meta.todayNum);
    if (Number.isFinite(fxDay) && Number.isFinite(todayNum) && todayNum >= 0) {
      diff = Math.round(fxDay - todayNum);
      if (diff < -180) diff += 365;
    }
  }
  if (diff === null || diff < 0 || diff > 120) return '';
  if (diff === 0) return 'Hari Ini';
  if (diff === 1) return 'Besok';
  return `${diff} hari lagi`;
}

function getAlertActionSpec(a) {
  const c = String(a.cat || '').toLowerCase();
  const t = String(a.title || '').toLowerCase();

  if (c.includes('auto-guard')) {
    if (t.includes('training')) return { lbl: 'Atur Training →', act: "goToView('t3','t3-train')" };
    return { lbl: 'Cek Auto-Guard ↑', act: 'expandAutoGuardAndScroll()' };
  }
  if (c.includes('training') || c.includes('ruang ganti') || c.includes('mood')) {
    return { lbl: 'Buka Ruang Ganti →', act: "goToView('t3','t3-train')" };
  }
  if (c.includes('akademi')) {
    return { lbl: 'Buka Akademi →', act: "goToView('t3','t3-acad')" };
  }
  if (c.includes('kontrak golden') || c.includes('kontrak -12%') || t.includes('golden window')) {
    return { lbl: 'Filter Golden →', act: "openSquadWithFilter('GOLDEN')" };
  }
  if (c.includes('ending sale') || c.includes('coach bond')) {
    return { lbl: 'Cek di Skuad →', act: "openSquadWithFilter('ALL')" };
  }
  if (c.includes('saf deal')) {
    return { lbl: 'Cek Keuangan →', act: "goToView('t5','t5-ov')" };
  }
  if (c.includes('loophole')) {
    return { lbl: 'Filter Loophole →', act: "openSquadWithFilter('LOOPHOLE')" };
  }
  if (c.includes('slump')) {
    return { lbl: 'Filter Slump →', act: "openSquadWithFilter('SLUMP')" };
  }
  if (c.includes('tim b')) {
    return { lbl: 'Buka Tim B →', act: "goToView('t3','t3-bteam')" };
  }
  if (c.includes('naik gaji') || c.includes('potong gaji')) {
    return { lbl: 'Cek Radar Gaji →', act: "goToView('t3','t3-squad')" };
  }
  if (c.includes('regresi')) {
    return { lbl: 'Filter Regresi →', act: "openSquadWithFilter('DECLINE')" };
  }
  if (c.includes('transfer v9') && t.includes('cedera')) {
    return { lbl: 'Cek di Skuad →', act: "openSquadWithFilter('ALL')" };
  }
  if (c.includes('kontrak')) {
    return { lbl: 'Cek Kontrak →', act: "openSquadWithFilter('ALL')" };
  }
  if (c.includes('lubang') || c.includes('transfer')) {
    return { lbl: 'Buka Belanja →', act: "goToView('t4','t4-bp')" };
  }
  if (c.includes('tiket')) {
    return { lbl: 'Atur Tiket →', act: "goToView('t5','t5-tkt')" };
  }
  if (c.includes('shop')) {
    return { lbl: 'Atur Shop →', act: "goToView('t5','t5-ov')" };
  }
  if (c.includes('member') || c.includes('naming') || c.includes('sponsor')) {
    return { lbl: 'Buka Keuangan →', act: "goToView('t5','t5-ov')" };
  }
  if (c.includes('kartu') || c.includes('set-piece')) {
    return { lbl: 'Buka War Room →', act: 'openWarRoomOfficial(0)' };
  }
  return { lbl: 'Lihat Taktik →', act: "goToView('t3','t3-xi')" };
}

function expandAutoGuardAndScroll() {
  const det = document.getElementById('t1-classic-details');
  if (det) det.open = true;
  guardExpanded = true;
  renderAutoGuard();
  const el = document.getElementById('t1-autoguard-wrap');
  if (el && el.scrollIntoView) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function setAqFilter(mode) {
  aqFilter = mode;
  renderActionQueue();
}

function findRosterIdByName(name) {
  const n = String(name || '').toLowerCase();
  const hit = (D.roster || []).find(p => String(p.name || '').toLowerCase() === n);
  return hit ? hit.id : '';
}

function renderMiniPitchSvg(formationKey) {
  const clean = String(formationKey || '4-2-3-1').split('~')[0].replace(/[^\d-]/g, '');
  const parts = clean.split('-').map(n => parseInt(n, 10)).filter(n => n > 0);
  const lines = parts.length >= 2 ? parts : [4, 2, 3, 1];
  const dots = [{ x: 60, y: 80 }];
  const span = lines.length;
  lines.forEach((cnt, idx) => {
    const y = Math.round(64 - (idx * (48 / Math.max(1, span - 1))));
    for (let i = 0; i < cnt; i++) {
      const x = Math.round(cnt === 1 ? 60 : 18 + (i * (84 / (cnt - 1))));
      dots.push({ x, y });
    }
  });
  const circles = dots.slice(0, 11).map((d, i) =>
    `<circle cx="${d.x}" cy="${d.y}" r="${i === 0 ? 3.8 : 4.2}" fill="${i === 0 ? '#fde047' : '#86efac'}" stroke="#052e16" stroke-width="1.2" />`
  ).join('');
  return `<svg viewBox="0 0 120 90" width="100%" aria-hidden="true" style="display:block">
    <rect x="3" y="3" width="114" height="84" rx="6" fill="none" stroke="rgba(74,222,128,.45)" stroke-width="1.2" />
    <line x1="3" y1="45" x2="117" y2="45" stroke="rgba(74,222,128,.3)" stroke-width="1" />
    <circle cx="60" cy="45" r="11" fill="none" stroke="rgba(74,222,128,.3)" stroke-width="1" />
    <rect x="34" y="3" width="52" height="14" fill="none" stroke="rgba(74,222,128,.3)" stroke-width="1" />
    <rect x="34" y="73" width="52" height="14" fill="none" stroke="rgba(74,222,128,.3)" stroke-width="1" />
    ${circles}
  </svg>`;
}

let planMarketMode = 'ready'; // 'ready' | 'potcap' | 'need'
let planBudgetMode = 'normal'; // 'conservative' | 'normal' | 'aggressive'

function setPlanMarketMode(mode) {
  planMarketMode = ['ready', 'potcap', 'need'].includes(mode) ? mode : 'ready';
  renderPlanHome();
}

function setPlanBudgetMode(mode) {
  planBudgetMode = ['conservative', 'normal', 'aggressive'].includes(mode) ? mode : 'normal';
  renderPlanHome();
}

function runPlanHomeCrossScenarioMc() {
  if (typeof runTab3UniversalMC === 'function') {
    runTab3UniversalMC(400);
  } else {
    goToView('t3', 't3-xi');
  }
}

function resolvePlanHomeStrategy() {
  const m = D.meta || {};
  const fc = Array.isArray(D.formCompare) ? D.formCompare : [];
  const mcSnap = (typeof getLatestMcSnapshot === 'function') ? getLatestMcSnapshot() : null;
  const tac = window.LFEngine && window.LFEngine.tactics;
  const curSig = (tac && typeof tac.buildSkillContextSignature === 'function') ? tac.buildSkillContextSignature(D) : '';
  const mcValid = Boolean(mcSnap && mcSnap.best && (!curSig || mcSnap.signature === curSig));

  const styleLabels = (window.LFEngine && LFEngine.config && LFEngine.config.PLAY_STYLE_LABELS) || {};
  const fmtStyle = st => styleLabels[st] || st || 'Balanced';

  if (mcValid && mcSnap.best) {
    const b = mcSnap.best;
    const lv = mcSnap.lancesVerification || null;
    const lvTop = (lv && Array.isArray(lv.top5) && lv.top5.length) ? lv.top5 : [];
    const lvAlt = lvTop.find(r => r.formation !== b.formation) || null;
    const alt = lvAlt
      ? { formation: lvAlt.formation, bestStyle: lvAlt.style, winPct: lvAlt.winPct, avgEndEnergy: lvAlt.avgEndEnergy }
      : ((mcSnap.rows || []).find(r => r.formation !== b.formation) || fc.find(r => r.formation !== b.formation));
    const verdict = mcSnap.comparisonVerdict
      || (window.LFEngine && LFEngine.quant && typeof LFEngine.quant.classifyComparisonVerdict === 'function'
        ? LFEngine.quant.classifyComparisonVerdict(mcSnap.comparison)
        : null);
    const strongBest = mcSnap.scenarioBest && mcSnap.scenarioBest.strong;
    const useStrongAlt = Boolean(strongBest && strongBest.formation && strongBest.formation !== b.formation && strongBest.deltaVsOverallBest >= 1.5);
    const altForm = useStrongAlt ? strongBest.formation : (alt ? alt.formation : '-');
    const altNote = useStrongAlt
      ? `Alternatif lawan kuat (${fmtStyle(strongBest.bestStyle)}, +${strongBest.deltaVsOverallBest}% di laga vs kuat)`
      : (!alt
        ? 'Belum ada pembanding kedua.'
        : (b.verifiedFullSim && lvAlt
          ? `Alternatif #2 (${fmtStyle(lvAlt.style)}, Win ${Math.round(lvAlt.winPct)}%${lvAlt.avgEndEnergy != null ? ` · Energi ${Math.round(lvAlt.avgEndEnergy)}%` : ''})`
          : (verdict ? `${verdict.label}${mcSnap.comparison && mcSnap.comparison.delta !== undefined ? ` (${mcSnap.comparison.delta >= 0 ? '+' : ''}${mcSnap.comparison.delta} poin %)` : ''}`
            : 'Pembanding kedua dari simulasi lintas tipe lawan.')));

    const chosenStyle = b.bestStyle || b.playStyle || m.playStyle;
    const fullSimTag = b.verifiedFullSim
      ? ` · Teruji simulasi penuh${b.ordersApplied ? ` (${b.ordersApplied} order)` : ''}`
      : '';
    const whyLines = [
      b.verifiedFullSim
        ? `Strategi utama dipilih dari Simulasi Lintas Tipe Lawan & verifikasi penuh (${lv.runsPerCandidate}×/kandidat): ${fmtForm(b.formation)} · ${fmtStyle(chosenStyle)} (Win ${b.winPct}% · xPts ${b.xPts}${b.avgEndEnergy != null ? ` · Sisa Energi ${Math.round(b.avgEndEnergy)}%` : ''}).`
        : `Strategi utama dipilih dari Simulasi Lintas Tipe Lawan (${mcSnap.iterationsPerForm || 400}×/kandidat): ${fmtForm(b.formation)} · ${fmtStyle(chosenStyle)} (Win ${b.winPct}% · xPts ${b.xPts}).`,
      verdict ? `${verdict.label}: ${verdict.reason}` : 'Selisih terhadap kandidat kedua dihitung dengan sampel berpasangan.',
      `Performa lintasan skenario: Lawan Kuat ${b.vsStrongWin ?? '-'}% · Sepadan ${b.vsEqualWin ?? '-'}% · Lemah ${b.vsWeakWin ?? '-'}% · Kandang ${b.homeWinPct ?? '-'}% / Tandang ${b.awayWinPct ?? '-'}%.`,
      `Instruksi & Fit: StyleFit ${Math.round((b.bestStyleFit || 1) * 100)}%, Garis ${b.bestLineLabel || '-'}, Umpan ${b.bestPassLabel || '-'}, Fokus ${b.bestFocus || '-'}, Marking ${b.bestMarking || 'Heavy'}.`,
    ];
    return {
      mainForm: b.formation || m.activeFormation || '4-2-3-1',
      mainStyle: fmtStyle(chosenStyle),
      sourceLabel: `Sumber: Simulasi Lintas Tipe Lawan${fullSimTag} (${(mcSnap.totalMatches || 0).toLocaleString('id-ID')} laga)`,
      altForm,
      altNote,
      whyLines,
      mcData: {
        best: b,
        runnerUp: alt || null,
        verdict,
        comparison: mcSnap.comparison || null,
        scenarioBest: mcSnap.scenarioBest || null,
      },
    };
  }

  const nextFx = (D.upcoming || [])[0];
  if (nextFx && nextFx.matchup && nextFx.matchup.recommended) {
    const rec = nextFx.matchup.recommended;
    const alt = fc.find(r => r.formation !== rec.formation) || fc[1];
    const diffAvg = (alt && rec.avgScore !== undefined && alt.avgScore !== undefined) ? Math.abs(rec.avgScore - alt.avgScore) : null;
    return {
      mainForm: rec.formation || m.activeFormation || '4-2-3-1',
      mainStyle: fmtStyle(nextFx.matchup.playStyle || m.playStyle),
      sourceLabel: `Sumber: Rekomendasi War Room (vs ${nextFx.oppName || 'lawan berikutnya'})`,
      altForm: alt ? alt.formation : '-',
      altNote: alt
        ? (diffAvg !== null && diffAvg < 0.8 ? 'Belum ada perbedaan yang jelas dari skor XI.' : 'Pembanding skor XI tertinggi kedua (belum diuji lintas tipe lawan).')
        : 'Belum ada formasi alternatif.',
      whyLines: [
        `Menggunakan rekomendasi War Room aktif karena simulasi lintas tipe lawan belum dijalankan untuk save ini.`,
        `Skor XI rata-rata ${rec.avgScore ?? '-'} dengan gaya ${fmtStyle(nextFx.matchup.playStyle || m.playStyle)}.`,
        'Ketuk "⚡ Uji Lintas Lawan" untuk membandingkan semua formasi melawan rival kuat, sepadan, lemah, kandang, dan tandang.',
      ],
      mcData: null,
    };
  }

  const top1 = fc[0] || {};
  const top2 = fc[1] || {};
  const mainForm = top1.formation || m.activeFormation || '4-2-3-1';
  const diff = (top1.avgScore !== undefined && top2.avgScore !== undefined) ? Math.abs(top1.avgScore - top2.avgScore) : null;
  return {
    mainForm,
    mainStyle: fmtStyle(m.playStyle),
    sourceLabel: 'Sumber: Peringkat kekuatan skuad (formCompare saat ini)',
    altForm: top2.formation || '-',
    altNote: top2.formation
      ? (diff !== null && diff < 0.6 ? 'Belum ada perbedaan yang jelas pada skor XI dasar.' : `Selisih skor XI ${diff !== null ? diff.toFixed(1) : '-'} poin (belum diuji lintas tipe lawan).`)
      : 'Belum ada formasi alternatif.',
    whyLines: [
      `Menggunakan peringkat kekuatan XI dasar (formCompare) dari save ${m.currentDate || '-'}.`,
      `Formasi ${fmtForm(mainForm)} menghasilkan keseimbangan sektor & skor XI tertinggi (${top1.avgScore ?? '-'}) tanpa simulasi lawan spesifik.`,
      'Ketuk "⚡ Uji Lintas Lawan" untuk menjalankan simulasi lintas tipe lawan & venue.',
    ],
    mcData: null,
  };
}

function openPlanWhyModal() {
  const bg = document.getElementById('player-drawer-bg');
  const body = document.getElementById('player-drawer-body');
  if (!bg || !body) return;
  const st = resolvePlanHomeStrategy();
  const mc = st.mcData;
  const b = mc && mc.best;
  const ru = mc && mc.runnerUp;
  const sec = b && b.sectors ? b.sectors : null;
  const ruSec = ru && ru.sectors ? ru.sectors : null;
  body.innerHTML = `
    <div class="flex-between mb-8">
      <span class="badge b-good">${mc ? 'PENJELAS LINTAS TIPE LAWAN' : 'PENJELAS STRATEGI DASAR'}</span>
      <button type="button" class="btn drawer-close-btn" aria-label="Tutup" title="Tutup (ESC)" onclick="closePlayerDrawer()">✕</button>
    </div>
    <h2 style="font-size:18px;font-weight:800;margin-bottom:4px">${esc(fmtForm(st.mainForm))} · ${esc(st.mainStyle)}</h2>
    <div class="c-muted" style="font-size:12px;margin-bottom:12px">${esc(st.sourceLabel)}</div>
    <div class="drawer-sec">
      <h3>Kenapa strategi ini ditampilkan?</h3>
      ${st.whyLines.map(l => `<div style="font-size:12.5px;line-height:1.5;margin-bottom:6px">• ${esc(l)}</div>`).join('')}
    </div>
    ${b ? `
      <div class="drawer-sec">
        <h3>Ringkasan Sektor &amp; Instruksi</h3>
        ${sec ? `<div class="drawer-kv"><span>Sektor #1 (GK / DEF / MID / ATK)</span><b class="mono">${sec.GK} / ${sec.DEF} / ${sec.MID} / ${sec.ATK}</b></div>` : ''}
        ${ruSec ? `<div class="drawer-kv"><span>Pembanding (${esc(fmtForm(ru.formation))})</span><span class="mono c-muted">${ruSec.GK} / ${ruSec.DEF} / ${ruSec.MID} / ${ruSec.ATK}</span></div>` : ''}
        <div class="drawer-kv"><span>StyleFit &amp; Chemistry</span><span class="mono">${Math.round((b.bestStyleFit || 1) * 100)}% · Chem ${b.chemistry ?? 100}%</span></div>
        <div class="drawer-kv"><span>Instruksi</span><span class="mono">${esc(b.bestLineLabel || '-')} · ${esc(b.bestPassLabel || '-')} · ${esc(b.bestFocus || '-')} · Mark ${esc(b.bestMarking || 'Heavy')}</span></div>
      </div>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      ${mc ? '' : '<button type="button" class="btn btn-green" onclick="closePlayerDrawer();runPlanHomeCrossScenarioMc()">⚡ Uji Lintas Lawan</button>'}
      <button type="button" class="btn ${mc ? 'btn-green' : ''}" onclick="closePlayerDrawer();goToView('t3','t3-xi')">Buka Simulasi Formasi →</button>
      <button type="button" class="btn" onclick="closePlayerDrawer()">Mengerti</button>
    </div>`;
  bg.classList.add('open');
}

function pdMakeRowHtml({ title, sub, meta, metaCls, onClick }) {
  const tag = onClick ? 'button' : 'div';
  const attr = onClick ? `type="button" class="pd-item-row pd-item-link" onclick="${onClick}"` : 'class="pd-item-row"';
  return `<${tag} ${attr}>
    <div class="pd-item-main">
      <div class="pd-item-title">${esc(title)}</div>
      ${sub ? `<div class="pd-item-sub">${esc(sub)}</div>` : ''}
    </div>
    ${meta ? `<span class="pd-item-meta mono ${metaCls || 'c-green'}">${esc(meta)}</span>` : ''}
  </${tag}>`;
}

function renderBoardRoomPanelHtml(bp) {
  if (!bp) return '';
  const stCls = bp.status === 'open' ? 'is-open' : (bp.status === 'tight' ? 'is-tight' : 'is-blocked');
  const badgeCls = bp.status === 'open' ? 'b-good' : (bp.status === 'tight' ? 'b-warn' : 'b-crit');
  const badgeTxt = bp.status === 'open' ? 'Lega' : (bp.status === 'tight' ? 'Mepet' : 'Terkunci');
  const headroomTxt = `${bp.headroom >= 0 ? '+' : ''}${fmtM(bp.headroom)}/bln`;
  const headroomCls = bp.headroom >= bp.comfortableMin ? 'c-green' : (bp.headroom > 0 ? 'c-amber' : 'c-red');
  const tips = [];
  if (bp.wageCuts && bp.wageCuts.players.length && bp.wageCuts.totalMonthly > 0) {
    const names = bp.wageCuts.players.map(p => `${esc(p.name)} (${fmtM(p.salary)})`).join(' + ');
    tips.push(`<div class="board-tip-row">
      <div>✂️ <b>Pangkas gaji:</b> ${names} → buka <b class="c-green">+${fmtM(bp.wageCuts.totalMonthly)}/bln</b> (setara <b>+${fmtM(bp.wageCuts.boardRoomAdded)}</b> batas Board)</div>
      <button type="button" class="btn btn-sm" onclick="openSquadWithFilter('DEC_SELL')">Skuad →</button>
    </div>`);
  }
  if (bp.tickets && bp.tickets.needBoost) {
    tips.push(`<div class="board-tip-row">
      <div>🎟️ <b>Okupansi stadion ${bp.tickets.occPct.toFixed(1)}%</b> (&lt;70,5%) — optimasi harga tiket${bp.tickets.estGainMonthly > 0 ? ` (~<b class="c-green">+${fmtM(bp.tickets.estGainMonthly)}/bln</b>)` : ''} untuk perkecil defisit rutin</div>
      <button type="button" class="btn btn-sm" onclick="goToView('t5','t5-tkt')">Tiket →</button>
    </div>`);
  }
  if (bp.golden && bp.golden.count > 0 && bp.golden.monthlySave > 0) {
    tips.push(`<div class="board-tip-row">
      <div>📝 <b>Golden Window (−${bp.golden.discPct || 5}%):</b> ${bp.golden.count} pemain sisa 11–59h → hemat <b class="c-green">+${fmtM(bp.golden.monthlySave)}/bln</b> (+${fmtM(bp.golden.boardRoomAdded)} batas Board)</div>
      <button type="button" class="btn btn-sm" onclick="openSquadWithFilter('GOLDEN')">Cek →</button>
    </div>`);
  }
  return `<div class="board-room-box ${stCls}">
    <div class="flex-between" style="gap:8px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <b style="font-size:12.5px">🚦 Ruang Belanja Board (OTA 4.0.0)</b>
        <span class="badge ${badgeCls}">${badgeTxt}</span>
      </div>
      <button type="button" class="btn btn-sm btn-green" onclick="openScoutBoardSafe()">🔎 Cari Lolos Board</button>
    </div>
    <div class="board-kpis mono">
      <div class="board-kpi"><span>Kas vs Syarat ${bp.months}×</span><b>${fmtM(bp.budget)} / ${fmtM(bp.requiredReserve)}</b></div>
      <div class="board-kpi"><span>Ruang Gaji Aman</span><b class="${headroomCls}">${headroomTxt}</b></div>
      <div class="board-kpi"><span>Arus Kas Rutin</span><b class="${bp.monthlyNet >= 0 ? 'c-green' : 'c-amber'}">${bp.monthlyNet >= 0 ? '+' : ''}${fmtM(bp.monthlyNet)}/bln</b></div>
    </div>
    ${tips.length ? `<div class="board-tips">${tips.join('')}</div>` : ''}
  </div>`;
}

function getTopPlanScoutTargets(holes, budget, mode = 'ready') {
  const pool = Array.isArray(D.scoutPool) ? D.scoutPool : [];
  if (!pool.length) return [];
  const holeSet = new Set((holes || []).map(h => h.pos || h.position).filter(Boolean));
  const weakXiSet = new Set(
    (D.bestXi && Array.isArray(D.bestXi.xi) ? D.bestXi.xi : [])
      .slice()
      .sort((a, b) => Number(a.score ?? a.effForce ?? a.force ?? 999) - Number(b.score ?? b.effForce ?? b.force ?? 999))
      .slice(0, 3)
      .map(x => x.pos || (x.player && x.player.pos))
      .filter(Boolean)
  );
  const needPosSet = new Set([...holeSet, ...weakXiSet]);
  const cm = (typeof getCartMetrics === 'function') ? getCartMetrics() : { projBudget: budget, projForeign: 0 };
  const availCash = Math.max(0, Number(cm.projBudget ?? budget ?? 0));
  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  const frInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: Number((D.meta && D.meta.foreignCap) ?? 7), country: (D.meta && D.meta.country) || '' };
  const scSame = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.sameCountry;
  const isForeignRow = r => (typeof isTargetForeign === 'function')
    ? isTargetForeign(r)
    : Boolean(frInfo.country && r[4] && (scSame ? !scSame(r[4], frInfo.country) : r[4] !== frInfo.country));
  const foreignFull = frInfo.limitActive && Number(cm.projForeign || 0) >= frInfo.cap;

  // Ambang Force & PotCap DINAMIS mengikuti kekuatan klub sendiri (aman untuk klub murah maupun elite!)
  const rosterForces = (Array.isArray(D.roster) ? D.roster : []).map(p => Number(p.force || 0)).filter(v => v > 0).sort((a, b) => a - b);
  const medForce = rosterForces.length ? rosterForces[Math.floor(rosterForces.length / 2)] : 50;
  const xiAvg = Number((D.bestXi && D.bestXi.avgScore) || 0) || medForce;
  const tier1F = Math.max(15, Math.round(xiAvg - 8));
  const tier1P = Math.max(30, Math.round(xiAvg + 6));
  const tier2F = Math.max(10, Math.round(xiAvg - 16));
  const tier2P = Math.max(25, Math.round(xiAvg + 1));

  const preBonusFn = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.preContractBonus;
  const hardBlocked = r => {
    const fl = String(r[18] || '');
    if (typeof isBlockedTransfer === 'function' && isBlockedTransfer(r)) return true;
    return /TRAP|INJ|YSCOUT/.test(fl);
  };
  const isRowReady = r => {
    const fl = String(r[18] || '');
    const isFree = fl.includes('FREE');
    const isBos = (typeof isBosmanTarget === 'function')
      ? isBosmanTarget(r)
      : (fl.includes('BOSMAN') && !fl.includes('KEY_LOCK') && !fl.includes('SOLD_LOCK'));
    const salMul = fl.includes('CEIL_2X') ? 2.0 : 1.0;
    const sal3y = Math.round(Number(r[12] || 0) * salMul * 0.95);
    const bosmanBonus = isBos
      ? (preBonusFn ? (Number(preBonusFn(sal3y)) || 0) : Math.round(sal3y * 6))
      : 0;
    const effPrice = isFree ? 0 : (isBos ? bosmanBonus : Number(r[14] || 0));
    if (effPrice > availCash) return false;
    if (foreignFull && isForeignRow(r)) return false;
    if (bp) {
      const salForBoard = isBos ? Math.round(Number(r[12] || 0) * salMul) : sal3y;
      const chk = bp.checkSalary(salForBoard, isBos ? 1.2 : 1.0);
      if (!chk.allowed) return false;
      if (isBos) {
        if ((bp.budget - bosmanBonus) < chk.reqCash) return false;
      } else {
        const baseNet = (bp.effectiveMonthlyNet !== undefined ? bp.effectiveMonthlyNet : bp.monthlyNet);
        const postDeficit = Math.max(0, -(baseNet - sal3y));
        if ((availCash - effPrice) < Math.round(postDeficit * bp.months)) return false;
      }
    }
    return true;
  };
  const collect = (minForce, minPot, requireReady = false) => pool.filter(r => {
    if (hardBlocked(r)) return false;
    const maxAge = r[1] === 'G' ? 28 : 26;
    if (Number(r[5] || 0) < minForce || Number(r[7] || 0) < minPot || Number(r[2] || 99) > maxAge) return false;
    if (requireReady && !isRowReady(r)) return false;
    return true;
  });

  const requireReady = mode === 'ready';
  let candidates = collect(tier1F, tier1P, requireReady);
  if (candidates.length < 3) candidates = collect(tier2F, tier2P, requireReady);
  if (candidates.length < 3 && requireReady) candidates = pool.filter(r => !hardBlocked(r) && isRowReady(r));
  if (!candidates.length && !requireReady) candidates = pool.filter(r => !hardBlocked(r));

  const scoreReady = r => {
    const fl = String(r[18] || '');
    const isFree = fl.includes('FREE');
    const isBos = (typeof isBosmanTarget === 'function')
      ? isBosmanTarget(r)
      : (fl.includes('BOSMAN') && !fl.includes('KEY_LOCK') && !fl.includes('SOLD_LOCK'));
    const salMul = fl.includes('CEIL_2X') ? 2.0 : 1.0;
    const sal = Math.round(Number(r[12] || 0) * salMul * 0.95);
    const bosmanBonus = isBos
      ? (preBonusFn ? (Number(preBonusFn(sal)) || 0) : Math.round(sal * 6))
      : 0;
    const price = isFree ? 0 : (isBos ? bosmanBonus : Number(r[14] || 0));
    const costRef = Math.max(10000, bp && bp.budget > 0 ? bp.budget : 500000);
    const upg = (Number(r[5] || 0) - xiAvg) * 1.4 + (Number(r[7] || 0) - xiAvg) * 1.1;
    const needBonus = needPosSet.has(r[1]) ? 6 : 0;
    const stackBonus = r[11] ? -6 : Math.min(8, Number(r[10] || 0));
    const costPen = ((price + sal * 12) / costRef) * 10;
    return upg + needBonus + stackBonus - costPen;
  };

  const sortPotCapFirst = (a, b) => {
    if (mode === 'ready') {
      const ds = scoreReady(b) - scoreReady(a);
      if (ds !== 0) return ds;
    }
    const capDiff = Number(b[7] || 0) - Number(a[7] || 0);
    if (capDiff !== 0) return capDiff;
    const affA = Number(a[14] || 0) <= availCash ? 1 : 0;
    const affB = Number(b[14] || 0) <= availCash ? 1 : 0;
    if (affB !== affA) return affB - affA;
    const priceDiff = Number(a[14] || 0) - Number(b[14] || 0);
    if (priceDiff !== 0) return priceDiff;
    const stackDiff = (b[11] ? 0 : 1) - (a[11] ? 0 : 1);
    if (stackDiff !== 0) return stackDiff;
    const fDiff = Number(b[5] || 0) - Number(a[5] || 0);
    if (fDiff !== 0) return fDiff;
    return Number(a[2] || 99) - Number(b[2] || 99);
  };

  let picked = [];
  if (mode === 'need' && needPosSet.size) {
    const matched = candidates.filter(r => needPosSet.has(r[1])).sort(sortPotCapFirst);
    picked = matched.slice(0, 3);
    if (picked.length < 3) {
      const seenIds = new Set(picked.map(r => r[19]));
      const rest = candidates.filter(r => !seenIds.has(r[19])).sort(sortPotCapFirst);
      picked = picked.concat(rest.slice(0, 3 - picked.length));
    }
  } else {
    picked = candidates.slice().sort(sortPotCapFirst).slice(0, 3);
  }

  return picked.map(r => {
    const it = (typeof enrichScoutRow === 'function') ? enrichScoutRow(r, cm, bp) : null;
    const price = it && it.estBuy !== undefined ? it.estBuy : Number(r[14] || 0);
    const fl = String(r[18] || '');
    const isFree = fl.includes('FREE');
    const isBosman = it ? Boolean(it.isBosman) : (typeof isBosmanTarget === 'function' ? isBosmanTarget(r) : (fl.includes('BOSMAN') && !fl.includes('KEY_LOCK') && !fl.includes('SOLD_LOCK')));
    const bosmanBonus = it ? Number(it.bosmanBonus || 0) : 0;
    const isSale = fl.includes('SALE');
    const isUnh = fl.includes('UNH');
    const isLock = fl.includes('KEY_LOCK');
    const primaryTag = isFree ? 'FREE' : (isBosman ? (bosmanBonus > 0 ? `Bosman · Bonus ${fmtM(bosmanBonus)}` : 'Bosman') : (fl.includes('EXP6') ? '≤180h' : (isSale ? 'SALE' : (isUnh ? 'UNH' : ''))));
    const statusTag = primaryTag && isLock ? `${primaryTag} · Lock` : (primaryTag || (isLock ? 'KEY_LOCK' : ''));
    const s1 = typeof fmtSkill === 'function' ? fmtSkill(r[8]) : r[8];
    const s2 = typeof fmtSkill === 'function' ? fmtSkill(r[9]) : r[9];
    const skillBase = [s1, s2].filter(Boolean).join('/');
    const stackLabel = r[11] ? 'Non-Stack' : (Number(r[10] || 0) > 0 ? `+${r[10]}%` : '');
    const skillsTxt = skillBase ? `${skillBase}${stackLabel ? ' ' + stackLabel : ''}` : stackLabel;
    const bc = (it && it.boardCheck) ? it.boardCheck : (bp ? bp.checkSalary(Number(r[12] || 0), isBosman ? 1.2 : 1.0) : { allowed: true, extraNeedMonthly: 0 });
    return {
      id: r[19],
      name: r[0],
      pos: r[1],
      age: r[2],
      force: r[5],
      potCap: r[7],
      club: r[16],
      salary: Number(r[12] || 0),
      price: (isFree || isBosman) ? 0 : price,
      isBosman: isBosman || isFree,
      boardOk: it ? Boolean(it.boardCheck && it.boardCheck.allowed && it.postBuyBoardOk) : Boolean(bc.allowed),
      boardNeedMonthly: bc.extraNeedMonthly || 0,
      fillsNeed: needPosSet.has(r[1]),
      skillsTxt,
      statusTag,
    };
  });
}

let planProgressRef = 'prev';

function setPlanProgressRef(ref) {
  planProgressRef = ref === 'first' ? 'first' : 'prev';
  renderPlanHome();
}

function renderClubProgressCardHtml() {
  const m = (D && D.meta) || {};
  const dl = (D && D.deltas) || {};
  const tl = (D && D.progression && Array.isArray(D.progression.clubTimeline))
    ? D.progression.clubTimeline
    : [];
  const hasPrev = Boolean(tl.length >= 2 || dl.prevDate);
  if (!hasPrev) {
    return `<div class="prog-card">
      <div class="flex-between" style="gap:6px;flex-wrap:wrap">
        <b style="font-size:12px">📈 Baseline Progres Tersimpan (${esc(m.currentDate || '-')})</b>
        <span class="badge b-info mono">1 Save</span>
      </div>
      <div class="c-muted" style="font-size:11px;margin-top:4px;line-height:1.38">Perbandingan otomatis Best XI, kas, gaji bulanan, dan peringkat klub akan muncul di sini setiap kali kamu menarik save berikutnya.</div>
    </div>`;
  }

  const useFirst = planProgressRef === 'first' && tl.length >= 3;
  const curSnap = tl.length ? tl[tl.length - 1] : {
    date: m.currentDate || '-',
    bestXiAvg: D.bestXi && D.bestXi.avgScore,
    budget: m.budget || 0,
    payroll: m.payroll || 0,
    leaguePos: null,
    rep: m.reputation || null,
  };
  const refSnap = useFirst
    ? tl[0]
    : (tl.length >= 2 ? tl[tl.length - 2] : {
        date: dl.prevDate,
        bestXiAvg: curSnap.bestXiAvg != null && dl.bestXiDelta != null ? +(curSnap.bestXiAvg - dl.bestXiDelta).toFixed(2) : null,
        budget: Number(curSnap.budget || 0) - Number(dl.budgetDelta || 0),
        payroll: Number(curSnap.payroll || 0) - Number(dl.payrollDelta || 0),
        leaguePos: null,
        rep: curSnap.rep != null && dl.repDelta != null ? curSnap.rep - dl.repDelta : null,
      });

  const dXi = (curSnap.bestXiAvg != null && refSnap.bestXiAvg != null)
    ? +(Number(curSnap.bestXiAvg) - Number(refSnap.bestXiAvg)).toFixed(2)
    : (useFirst ? null : dl.bestXiDelta);
  const dBud = Number(curSnap.budget || 0) - Number(refSnap.budget || 0);
  const dPay = Number(curSnap.payroll || 0) - Number(refSnap.payroll || 0);
  const hasPos = Boolean(curSnap.leaguePos && refSnap.leaguePos);
  const dPos = hasPos ? (Number(refSnap.leaguePos) - Number(curSnap.leaguePos)) : (useFirst ? null : dl.leaguePosDelta);
  const dRep = (curSnap.rep != null && refSnap.rep != null)
    ? (Number(curSnap.rep) - Number(refSnap.rep))
    : (useFirst ? null : dl.repDelta);

  const fmtDelta = (val, fmtFn, invert = false) => {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return '<small class="c-muted">-</small>';
    const n = Number(val);
    if (n === 0) return '<small class="c-muted">tetap</small>';
    const good = invert ? n < 0 : n > 0;
    return `<small class="${good ? 'c-green' : 'c-amber'}">${n > 0 ? '+' : ''}${fmtFn(n)}</small>`;
  };
  const posHtml = hasPos
    ? `<b>#${curSnap.leaguePos}</b>${dPos ? `<small class="${dPos > 0 ? 'c-green' : 'c-amber'}">${dPos > 0 ? `↑ naik ${dPos}` : `↓ turun ${-dPos}`}</small>` : '<small class="c-muted">tetap</small>'}`
    : (curSnap.rep != null
      ? `<b>Rep ${curSnap.rep}</b>${fmtDelta(dRep, v => String(Math.round(v)))}`
      : `<b>Rep ${m.reputation ?? '-'}</b><small class="c-muted">-</small>`);

  const forceUps = (!useFirst && Array.isArray(dl.forceUpPlayers)) ? dl.forceUpPlayers.slice(0, 3) : [];
  const upLine = forceUps.length
    ? `<div class="c-muted" style="font-size:10.5px;margin-top:6px">🔥 <b class="c-green">Naik Force:</b> ${forceUps.map(p => esc(typeof p === 'string' ? p : `${p.name || ''} (+${p.delta ?? p.diff ?? ''})`)).join(' · ')}</div>`
    : '';
  const histRows = tl.slice(-6).reverse().map(s => `<tr>
      <td class="mono">${esc(s.date || '-')}</td>
      <td class="mono">${s.bestXiAvg != null ? s.bestXiAvg : '-'}</td>
      <td class="mono">${fmtM(s.budget || 0)}</td>
      <td class="mono">${fmtM(s.payroll || 0)}</td>
      <td class="mono">${s.leaguePos ? `#${s.leaguePos}` : (s.rep != null ? `R${s.rep}` : '-')}</td>
    </tr>`).join('');
  const toggleHtml = tl.length >= 3
    ? `<div class="v836-budget-modes">
        <button type="button" class="${!useFirst ? 'is-active' : ''}" onclick="setPlanProgressRef('prev')">vs Lalu</button>
        <button type="button" class="${useFirst ? 'is-active' : ''}" onclick="setPlanProgressRef('first')">vs Awal</button>
      </div>`
    : '';

  return `<div class="prog-card">
    <div class="flex-between" style="gap:6px;flex-wrap:wrap">
      <div>
        <b style="font-size:12px">📈 Progres Klub</b>
        <span class="c-muted mono" style="font-size:10px;margin-left:4px">${esc(refSnap.date || '-')} → ${esc(curSnap.date || '-')}</span>
      </div>
      ${toggleHtml}
    </div>
    <div class="prog-grid mono">
      <div class="prog-kpi"><span>Best XI</span><b>${curSnap.bestXiAvg != null ? curSnap.bestXiAvg : '-'}</b>${fmtDelta(dXi, v => v.toFixed(2))}</div>
      <div class="prog-kpi"><span>Kas Klub</span><b>${fmtM(curSnap.budget || 0)}</b>${fmtDelta(dBud, v => fmtM(v))}</div>
      <div class="prog-kpi"><span>Gaji / Bln</span><b>${fmtM(curSnap.payroll || 0)}</b>${fmtDelta(dPay, v => fmtM(v), true)}</div>
      <div class="prog-kpi"><span>${hasPos ? 'Peringkat' : 'Reputasi'}</span>${posHtml}</div>
    </div>
    ${upLine}
    ${tl.length >= 2 ? `<details style="margin-top:6px"><summary class="c-muted" style="font-size:10.5px;cursor:pointer">Riwayat ${tl.length} save terakhir ▾</summary><div class="prog-tbl-wrap"><table><thead><tr><th>Tanggal</th><th>XI</th><th>Kas</th><th>Gaji</th><th>Rank</th></tr></thead><tbody>${histRows}</tbody></table></div></details>` : ''}
  </div>`;
}

function renderPlanHome() {
  const wrap = document.getElementById('t1-plan-home');
  if (!wrap) return;
  const m = D.meta || {};
  const cf = D.cashflow || {};
  const dl = D.deltas || {};
  const st = resolvePlanHomeStrategy();
  const titleSt = computeTitleStatus();
  const bestXi = D.bestXi || {};
  const holes = Array.isArray(D.holes) ? D.holes : [];
  const roster = Array.isArray(D.roster) ? D.roster : [];

  const srcMap = { gdrive: 'Google Drive', local: 'File lokal', cache: 'Cache lokal' };
  const saveSrcLbl = srcMap[m.loadSource] || (m.fileName ? 'File lokal' : 'Cache lokal');
  const tw = m.transferWindow;
  const twOpen = (tw === true || tw === 1 || String(tw || '').toLowerCase() === 'open');
  const twTxt = (tw === undefined || tw === null) ? '' : (twOpen ? ' · Bursa Buka' : ' · Bursa Tutup');

  // KPI 1-4
  const estNet = cf.estCurrentNet !== undefined ? cf.estCurrentNet : (cf.monthlyNet || 0);
  const estIn = cf.estCurrentIncome !== undefined ? cf.estCurrentIncome : (cf.monthlyIncome || 0);
  const estOut = cf.estCurrentExpense !== undefined ? cf.estCurrentExpense : (cf.monthlyExpense || 0);
  const xiAvg = bestXi.avgScore || 0;
  const xiForeign = bestXi.foreignCount || 0;
  const xiCap = m.xiForeignCap ?? m.foreignCap ?? 7;
  const rankVal = titleSt ? `#${titleSt.userPos} Liga` : `Div ${m.division || 1}`;
  const rankSub = titleSt
    ? (titleSt.clinched ? 'Juara Liga!' : `Sisa ${titleSt.remUser} laga (${titleSt.lead >= 0 ? '+' : ''}${titleSt.lead} pts)`)
    : `${m.country || 'Kompetisi'} · Board ${m.boardConf ?? '-'}%`;
  const kasSub = dl.prevDate
    ? `${dl.budgetDelta >= 0 ? '+' : ''}${fmtM(dl.budgetDelta)} vs ${dl.prevDate.slice(5)}`
    : `Skuad ${fmtM(m.squadValue)} · Hutang ${fmtM(m.bankLoan)}`;

  // Sektor & 2 titik terlemah XI
  const sec = bestXi.sectors || {};
  const sectorList = [
    { key: 'GK', val: Number(sec.GK ?? 0) },
    { key: 'DEF', val: Number(sec.DEF ?? 0) },
    { key: 'MID', val: Number(sec.MID ?? 0) },
    { key: 'ATK', val: Number(sec.ATK ?? 0) },
  ];
  const validSectors = sectorList.filter(s => s.val > 0);
  const minSecVal = validSectors.length ? Math.min(...validSectors.map(s => s.val)) : null;
  const weakXi = Array.isArray(bestXi.xi)
    ? bestXi.xi
        .slice()
        .sort((a, b) => Number(a.score ?? a.effForce ?? a.force ?? 999) - Number(b.score ?? b.effForce ?? b.force ?? 999))
        .slice(0, 2)
    : [];

  // Card A: Latihan & Skill
  const skPlan = (typeof getCurrentSkillPlan === 'function') ? getCurrentSkillPlan() : null;
  const trainRows = [];
  ((skPlan && skPlan.startable && skPlan.startable.primary) || []).slice(0, 2).forEach(item => {
    const oldTxt = fmtSkill(item.oldSkill) || 'Kosong';
    const newTxt = fmtSkill(item.newSkill);
    const etaTxt = item.timing ? `~${item.timing.etaWeeks} mgg` : 'Siap';
    trainRows.push(pdMakeRowHtml({
      title: `${item.playerName} (Slot ${item.slotNum})`,
      sub: `${oldTxt} → ${newTxt}`,
      meta: etaTxt,
      metaCls: 'c-green',
      onClick: item.playerId ? `openPlayerDrawer('roster','${escJs(item.playerId)}')` : "goToView('t3','t3-train')",
    }));
  });
  ((D.skillAudit && D.skillAudit.active) || []).slice(0, Math.max(0, 3 - trainRows.length)).forEach(act => {
    trainRows.push(pdMakeRowHtml({
      title: `${act.name} (Sedang latihan)`,
      sub: `Target ${fmtSkill(act.targetSkill)}${act.pausedByInjury ? ' · Tertunda cedera' : ''}`,
      meta: `~${act.weeksLeft} mgg`,
      metaCls: act.pausedByInjury ? 'c-amber' : 'c-sky',
      onClick: act.id ? `openPlayerDrawer('roster','${escJs(act.id)}')` : "goToView('t3','t3-train')",
    }));
  });
  if (trainRows.length < 3 && typeof getTrainQueue === 'function') {
    const q0 = getTrainQueue()[0];
    if (q0) {
      trainRows.push(pdMakeRowHtml({
        title: `Antrean #1: ${q0.name}`,
        sub: `${fmtPos(q0.pos)} · lanjut saat slot kosong`,
        meta: 'Antre',
        metaCls: 'c-sky',
        onClick: "goToView('t3','t3-train')",
      }));
    }
  }
  if (trainRows.length < 3 && D.trainAudit && Array.isArray(D.trainAudit.ideal)) {
    D.trainAudit.ideal.slice(0, 3 - trainRows.length).forEach(tp => {
      const capShow = tp.effectiveGrowthCap ?? tp.potCap ?? '-';
      trainRows.push(pdMakeRowHtml({
        title: `${tp.name} (${fmtPos(tp.pos)} · ${tp.age}th)`,
        sub: `F${tp.force} → Cap ${capShow}${tp.stackGrade ? ` · Skill ${tp.stackGrade}` : ''}`,
        meta: `+${Math.max(0, Number(capShow) - Number(tp.force || 0))}F`,
        metaCls: 'c-green',
        onClick: tp.id ? `openPlayerDrawer('roster','${escJs(tp.id)}')` : "goToView('t3','t3-train')",
      }));
    });
  }

  // Card B: Audit Skuad, Kontrak & Regenerasi
  const squadRows = [];
  const loopPlayers = roster.filter(p => p.autoRenewLoophole).sort((a, b) => a.contractDays - b.contractDays);
  const goldPlayers = roster.filter(p => p.contractDays >= 11 && p.contractDays <= 59 && !p.loanedFrom).sort((a, b) => a.contractDays - b.contractDays);
  const eliteNames = (D.trainAudit && D.trainAudit.eliteCap97InSlotNames) || [];
  const promoYouth = (Array.isArray(D.youth) ? D.youth : []).filter(y => y.action && y.action.includes('PROMO'));

  if (loopPlayers.length) {
    const p0 = loopPlayers[0];
    squadRows.push(pdMakeRowHtml({
      title: `Loophole kontrak ≤10 hari (${loopPlayers.length})`,
      sub: `Prioritas: ${p0.name} (${p0.contractDays}h, ${fmtM(p0.salary)}/bln)`,
      meta: `${p0.contractDays}h`,
      metaCls: 'c-red',
      onClick: `openPlayerDrawer('roster','${escJs(p0.id)}')`,
    }));
  } else if (goldPlayers.length) {
    const g0 = goldPlayers[0];
    squadRows.push(pdMakeRowHtml({
      title: `Golden Window 11–59h (${goldPlayers.length})`,
      sub: `Terdekat: ${g0.name} (${g0.contractDays}h) — cocok perpanjang hemat`,
      meta: `${g0.contractDays}h`,
      metaCls: 'c-amber',
      onClick: `openPlayerDrawer('roster','${escJs(g0.id)}')`,
    }));
  }
  if (eliteNames.length) {
    squadRows.push(pdMakeRowHtml({
      title: `Slot latihan Force ≥ 97 (${eliteNames.length})`,
      sub: `${eliteNames.slice(0, 2).join(', ')} — terverifikasi #23317 OTA fac5fb1f; jalur latihan lain sedang diverifikasi`,
      meta: 'Cek',
      metaCls: 'c-amber',
      onClick: "goToView('t3','t3-train')",
    }));
  }
  const renewDecPlayers = (!loopPlayers.length && !goldPlayers.length)
    ? roster.filter(p => p.decision && p.decision.label === 'Perpanjang')
    : [];
  if (renewDecPlayers.length && squadRows.length < 3) {
    const r0 = renewDecPlayers[0];
    squadRows.push(pdMakeRowHtml({
      title: `Perpanjang sebelum jual (${renewDecPlayers.length})`,
      sub: `${r0.name} — ${r0.decision.reason}`,
      meta: `${r0.contractDays}h`,
      metaCls: 'c-amber',
      onClick: `openPlayerDrawer('roster','${escJs(r0.id)}')`,
    }));
  }
  const seasonCapUp = roster.filter(p => p.seasonPotCap && p.seasonPotCap.status === 'projected' && p.seasonPotCap.projected > p.potCap);
  if (seasonCapUp.length && squadRows.length < 3) {
    const s0 = seasonCapUp[0];
    squadRows.push(pdMakeRowHtml({
      title: `Radar PotCap akhir musim (${seasonCapUp.length})`,
      sub: `${s0.name}: ${s0.seasonPotCap.games} laga · rtg ${(s0.seasonPotCap.average || 0).toFixed(2)} → Cap ${s0.seasonPotCap.projected}`,
      meta: `→${s0.seasonPotCap.projected}`,
      metaCls: 'c-green',
      onClick: `openPlayerDrawer('roster','${escJs(s0.id)}')`,
    }));
  }
  if (promoYouth.length && squadRows.length < 3) {
    const y0 = promoYouth[0];
    squadRows.push(pdMakeRowHtml({
      title: `Promosi akademi (${promoYouth.length} siap)`,
      sub: `${y0.name} (${fmtPos(y0.pos)} · ${y0.age}th${y0.star ? ' · STAR' : ''})`,
      meta: `F${y0.promoForceMin ?? y0.force}`,
      metaCls: 'c-green',
      onClick: `openPlayerDrawer('youth','${escJs(y0.id)}')`,
    }));
  }
  if (holes.length && squadRows.length < 3) {
    const h0 = holes[0];
    const hPos = h0.pos || h0.position || '';
    squadRows.push(pdMakeRowHtml({
      title: `Lubang kedalaman: ${fmtPos(hPos)}`,
      sub: h0.desc || `Stok ${h0.count ?? '-'} / butuh ${h0.needed ?? '-'}`,
      meta: h0.severity || 'Prioritas',
      metaCls: 'c-amber',
      onClick: "goToView('t4','t4-exp')",
    }));
  }

  // Card C: Peta Belanja & Top 3 Target Pasar Global (Dinamis: Siap Beli / PotCap Murah / Butuh XI)
  const bpStatus = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  const topHole = holes[0];
  const topHolePos = topHole ? (topHole.pos || topHole.position || '') : '';
  const targets = getTopPlanScoutTargets(holes, m.budget, planMarketMode);
  const marketRows = targets.map(t => {
    const boardTag = t.boardOk ? 'Board ✓' : `Tahan (+${fmtM(t.boardNeedMonthly)}/b)`;
    return pdMakeRowHtml({
      title: `${t.name} (${fmtPos(t.pos)} · ${t.age}th)`,
      sub: `F${t.force} → Cap ${t.potCap}${t.skillsTxt ? ` · ${t.skillsTxt}` : ''} · ${boardTag}${t.statusTag ? ` · ${t.statusTag}` : ''}`,
      meta: `${t.isBosman && t.price === 0 ? 'Gratis' : fmtM(t.price)}`,
      metaCls: t.boardOk && t.price <= (m.budget || 0) ? 'c-green' : (t.boardOk ? 'c-amber' : 'c-red'),
      onClick: t.id ? `openPlayerDrawer('scout','${escJs(t.id)}')` : "goToView('t4','t4-exp')",
    });
  });
  const mcRunning = (typeof isTab3McRunning === 'function') ? isTab3McRunning() : false;
  const mcData = st.mcData || null;
  const mcBest = mcData && mcData.best;
  const mcVerdict = mcData && mcData.verdict;

  // Block 5: 3 Jadwal Terdekat (War Room)
  const upcoming = (Array.isArray(D.upcoming) ? D.upcoming : []).slice(0, 3);
  const schedHtml = upcoming.length
    ? `<div class="pd-prio-head"><span>Jadwal Terdekat (War Room)</span></div>
       <div class="pd-sched-grid">
         ${upcoming.map((fx, idx) => {
           const cd = (typeof formatMatchCountdown === 'function') ? formatMatchCountdown(fx) : '';
           const edgeTxt = `Edge ${fx.edge >= 0 ? '+' : ''}${fx.edge}`;
           return `
             <button type="button" class="pd-sched-card" onclick="openWarRoomOfficial(${idx})">
               <div class="pd-sched-top">
                 <span>${fx.isHome ? '🏠 Kandang' : '✈️ Tandang'} · ${esc(fx.compName || '-')}</span>
                 <span class="mono">${esc(cd || (fx.roundName || ''))}</span>
               </div>
               <div class="pd-sched-opp">vs ${esc(fx.oppName)}</div>
               <div class="pd-sched-sub mono">Avg ${fx.oppAvg} · ${edgeTxt} · ${fx.safeRotate ? 'Aman rotasi' : 'Full Best XI'}</div>
             </button>`;
         }).join('')}
       </div>`
    : `<div class="pd-info-card">
         <div class="pd-card-head">
           <span class="pd-card-title">🏁 Jeda Musim / Pramusim</span>
           <button type="button" class="pd-card-cta" onclick="goToView('t4','t4-exp');applyScoutPreset('BOSMAN')">Buru Bosman →</button>
         </div>
         <div class="pd-empty-note">Belum ada jadwal resmi — ideal untuk perpanjangan Golden Window, berburu Bosman, dan simulasi formasi musim depan.</div>
       </div>`;

  wrap.innerHTML = `
    <div class="pd-plan-wrap">
      <div class="pd-head-row">
        <div>
          <div class="pd-title">Rencana Tim</div>
          <div class="pd-save-meta">Data yang digunakan: Save <b>${esc(m.currentDate || '-')}</b> · ${esc(saveSrcLbl)}${m.teamName ? ` (${esc(m.teamName)})` : ''}${esc(twTxt)}</div>
        </div>
        <button type="button" class="btn btn-sm" onclick="if(window.LFApp)LFApp.openSavePicker()">📂 Perbarui</button>
      </div>
      <div class="pd-save-hint">
        Perbarui save bila ada transfer besar, cedera panjang, atau perubahan XI utama.
      </div>

      <div class="pd-kpi-grid">
        <button type="button" class="pd-kpi-box" onclick="goToView('t5','t5-ov')">
          <span class="pd-kpi-lbl">Kas Klub</span>
          <span class="pd-kpi-val mono ${(m.budget || 0) >= 0 ? 'c-green' : 'c-red'}">${fmtM(m.budget)}</span>
          <span class="pd-kpi-sub">${esc(kasSub)}</span>
        </button>
        <button type="button" class="pd-kpi-box" onclick="goToView('t5','t5-ov')">
          <span class="pd-kpi-lbl">Arus Kas / Bln</span>
          <span class="pd-kpi-val mono ${estNet >= 0 ? 'c-green' : 'c-amber'}">${estNet >= 0 ? '+' : ''}${fmtM(estNet)}</span>
          <span class="pd-kpi-sub">+${fmtM(estIn)} / -${fmtM(estOut)}</span>
        </button>
        <button type="button" class="pd-kpi-box" onclick="goToView('t3','t3-xi')">
          <span class="pd-kpi-lbl">Best XI</span>
          <span class="pd-kpi-val mono c-sky">${xiAvg}</span>
          <span class="pd-kpi-sub">${esc(fmtForm(bestXi.formation || st.mainForm))} · Asing ${xiForeign}/${xiCap}</span>
        </button>
        <button type="button" class="pd-kpi-box" onclick="goToView('t6','t6-lg')">
          <span class="pd-kpi-lbl">Klasemen</span>
          <span class="pd-kpi-val mono ${(titleSt && titleSt.userPos === 1) ? 'c-green' : 'c-purple'}">${esc(rankVal)}</span>
          <span class="pd-kpi-sub">${esc(rankSub)}</span>
        </button>
      </div>

      ${(() => {
        const cashNow = Number(m.budget || 0);
        const monthlyCost = Math.max(0, Number(cf.monthlyPayroll || cf.estCurrentExpense || estOut || 0));
        const resMonths = planBudgetMode === 'conservative' ? 6 : (planBudgetMode === 'aggressive' ? 1 : 3);
        const reserveAmt = Math.round(monthlyCost * resMonths);
        const spendEst = Math.max(0, Math.round(cashNow - reserveAmt));
        const modeDesc = planBudgetMode === 'conservative'
          ? `Cadangan ${resMonths} bln pengeluaran rutin (${fmtM(reserveAmt)})`
          : (planBudgetMode === 'aggressive'
            ? `Cadangan minimum ${resMonths} bln (${fmtM(reserveAmt)})`
            : `Cadangan aman ${resMonths} bln (${fmtM(reserveAmt)})`);
        return `<div class="v836-budget-box">
          <div class="flex-between" style="gap:8px;flex-wrap:wrap">
            <div>
              <div style="font-size:10.5px;color:var(--muted)">Perkiraan Anggaran Belanja</div>
              <div class="mono ${spendEst > 0 ? 'c-green' : 'c-amber'}" style="font-size:19px;font-weight:900;margin-top:2px">${fmtM(spendEst)}</div>
            </div>
            <div class="v836-budget-modes" role="tablist" aria-label="Mode cadangan kas">
              <button type="button" class="${planBudgetMode === 'conservative' ? 'is-active' : ''}" onclick="setPlanBudgetMode('conservative')">Konserv.</button>
              <button type="button" class="${planBudgetMode === 'normal' ? 'is-active' : ''}" onclick="setPlanBudgetMode('normal')">Normal</button>
              <button type="button" class="${planBudgetMode === 'aggressive' ? 'is-active' : ''}" onclick="setPlanBudgetMode('aggressive')">Agresif</button>
            </div>
          </div>
          <div style="font-size:10.5px;color:var(--muted);margin-top:4px">${modeDesc} · belum termasuk rencana transfer/kontrak baru.</div>
        </div>`;
      })()}

      ${renderBoardRoomPanelHtml(bpStatus)}

      ${(() => {
        const soonLoop = loopPlayers.length ? loopPlayers[0].contractDays : null;
        const soonGold = goldPlayers.length ? goldPlayers[0].contractDays : null;
        const contractNode = soonLoop !== null
          ? `<button type="button" class="v836-tl-node is-soon" onclick="openSquadWithFilter('LOOPHOLE')"><div class="w">${soonLoop} Hari</div><div class="d c-red">Loophole (${loopPlayers.length})</div></button>`
          : (soonGold !== null
            ? `<button type="button" class="v836-tl-node is-soon" onclick="openSquadWithFilter('GOLDEN')"><div class="w">${soonGold} Hari</div><div class="d c-amber">Golden (${goldPlayers.length})</div></button>`
            : `<button type="button" class="v836-tl-node" onclick="goToView('t3','t3-squad')"><div class="w">Kontrak</div><div class="d c-green">Aman</div></button>`);
        const activeSkill = (D.skillAudit && Array.isArray(D.skillAudit.active) && D.skillAudit.active[0]) || null;
        const trainNode = activeSkill
          ? `<button type="button" class="v836-tl-node" onclick="goToView('t3','t3-train')"><div class="w">~${activeSkill.weeksLeft ?? '?'} Minggu</div><div class="d">Slot Latihan</div></button>`
          : `<button type="button" class="v836-tl-node is-soon" onclick="goToView('t3','t3-train')"><div class="w">Sekarang</div><div class="d c-sky">Cek Latihan</div></button>`;
        const ps = m.preContractStatus || null;
        const bosNode = ps && ps.open
          ? `<button type="button" class="v836-tl-node is-soon" onclick="goToView('t4','t4-exp');applyScoutPreset('BOSMAN')"><div class="w">Terbuka</div><div class="d c-green">Bursa Bosman</div></button>`
          : `<button type="button" class="v836-tl-node" onclick="goToView('t4','t4-exp');applyScoutPreset('BOSMAN')"><div class="w">${ps && ps.daysLeft ? `${ps.daysLeft} Hari` : 'Pantau'}</div><div class="d">Bursa Bosman</div></button>`;
        const vetCnt = roster.filter(p => p.age >= 31 && !p.loanedFrom).length;
        const regNode = `<button type="button" class="v836-tl-node" onclick="openSquadWithFilter('DECLINE')"><div class="w">Akhir Musim</div><div class="d">Regresi (${vetCnt})</div></button>`;
        return `<div class="pd-prio-head"><span>Timeline 1 Musim</span></div><div class="v836-tl-bar">${contractNode}${trainNode}${bosNode}${regNode}</div>`;
      })()}

      ${renderClubProgressCardHtml()}

      ${(() => {
        const wlHits = (typeof getWatchlistTriggers === 'function') ? getWatchlistTriggers() : [];
        if (!wlHits.length) return '';
        return `<div class="wl-strip">
          <div class="flex-between" style="gap:6px"><b style="font-size:11.5px">👁 Pemicu Watchlist (${wlHits.length} berubah)</b><button type="button" class="pd-card-cta" onclick="goToView('t4','t4-short')">Lihat →</button></div>
          <div class="wl-pills">${wlHits.slice(0, 4).map(h => `<button type="button" class="btn btn-sm" style="padding:4px 8px;font-size:10.5px" onclick="openPlayerDrawer('scout','${escJs(h.id)}')"><b>${esc(h.name)}</b> <span class="badge ${h.cls}">${esc(h.msg)}</span></button>`).join('')}</div>
        </div>`;
      })()}

      <div class="pd-hero-card">
        <div style="min-width:0">
          <div class="pd-hero-kicker">Strategi Utama</div>
          <div class="pd-hero-form">${esc(fmtForm(st.mainForm))}</div>
          <span class="pd-style-pill">${esc(st.mainStyle)}</span>
          <div class="pd-source-line">${esc(st.sourceLabel)}</div>
          ${mcVerdict ? `<div class="pd-verdict-box">${esc(mcVerdict.label)} — ${esc(mcVerdict.reason)}</div>` : ''}
          <div class="pd-hero-actions">
            <button type="button" class="pd-why-btn" onclick="openPlanWhyModal()">Kenapa ini?</button>
            <button type="button" class="pd-why-btn" ${mcRunning ? 'disabled' : ''} onclick="runPlanHomeCrossScenarioMc()">
              ${mcRunning ? '⏳ Menguji lintas lawan...' : (mcData ? '↻ Uji Ulang Lintas Lawan' : '⚡ Uji Lintas Lawan')}
            </button>
          </div>
        </div>
        <div class="pd-pitch-box" title="Skema ${esc(fmtForm(st.mainForm))}">
          ${renderMiniPitchSvg(st.mainForm)}
        </div>
        ${(mcBest || validSectors.length || weakXi.length) ? `
          <div class="pd-hero-footer">
            ${mcBest ? `
              <div class="pd-scenario-strip">
                <div class="pd-scenario-chip"><span>Kuat</span><b class="mono c-amber">${mcBest.vsStrongWin ?? '-'}%</b></div>
                <div class="pd-scenario-chip"><span>Sepadan</span><b class="mono c-sky">${mcBest.vsEqualWin ?? '-'}%</b></div>
                <div class="pd-scenario-chip"><span>Lemah</span><b class="mono c-green">${mcBest.vsWeakWin ?? '-'}%</b></div>
                <div class="pd-scenario-chip"><span>Kdg / Tdg</span><b class="mono">${mcBest.homeWinPct ?? '-'}% / ${mcBest.awayWinPct ?? '-'}%</b></div>
              </div>` : ''}
            ${validSectors.length ? `
              <div class="pd-sector-row">
                ${sectorList.map(s => {
                  const isWeak = minSecVal !== null && s.val > 0 && s.val === minSecVal;
                  return `<div class="pd-sector-pill ${isWeak ? 'is-weak' : ''}">
                    <span class="pd-sector-lbl">${s.key}</span>
                    <span class="pd-sector-val mono">${s.val || '-'}</span>
                  </div>`;
                }).join('')}
              </div>` : ''}
            ${weakXi.length ? `
              <div class="pd-weak-row">
                <span class="pd-weak-label">Titik terlemah XI:</span>
                ${weakXi.map(p => `
                  <button type="button" class="pd-weak-chip" onclick="openPlayerDrawer('roster','${escJs(p.id)}')">
                    <span>${esc(fmtPos(p.slot || p.pos))} · ${esc(p.name)}</span>
                    <b class="mono">${p.effForce ?? p.force ?? '-'}</b>
                  </button>`).join('')}
              </div>` : ''}
          </div>` : ''}
      </div>

      <button type="button" class="pd-alt-card" onclick="${mcData ? `openMcWhyModal('${escJs(st.altForm)}')` : "goToView('t3','t3-xi')"}">
        <div class="pd-alt-left">
          <div class="pd-alt-ico">◫</div>
          <div style="min-width:0">
            <div class="pd-alt-lbl">Formasi Alternatif · ${esc(st.altNote)}</div>
            <div class="pd-alt-val">${esc(fmtForm(st.altForm))}</div>
          </div>
        </div>
        <span class="pd-chev">›</span>
      </button>

      <div class="pd-cards-grid">
        <div class="pd-info-card">
          <div class="pd-card-head">
            <span class="pd-card-title">🏋️ Latihan &amp; Skill</span>
            <button type="button" class="pd-card-cta" onclick="goToView('t3','t3-train')">Buka →</button>
          </div>
          <div class="pd-card-list">
            ${trainRows.length ? trainRows.join('') : '<div class="pd-empty-note">Tidak ada latihan skill mendesak — semua slot terpantau aman.</div>'}
          </div>
        </div>

        <div class="pd-info-card">
          <div class="pd-card-head">
            <span class="pd-card-title">🧾 Skuad &amp; Kontrak</span>
            <button type="button" class="pd-card-cta" onclick="goToView('t3','t3-squad')">Skuad →</button>
          </div>
          <div class="pd-card-list">
            ${squadRows.length ? squadRows.join('') : '<div class="pd-empty-note">Kontrak, promosi akademi, dan kedalaman posisi dalam kondisi aman.</div>'}
          </div>
        </div>

        <div class="pd-info-card">
          <div class="pd-card-head">
            <span class="pd-card-title">🔎 Target Pasar${planMarketMode === 'need' && topHolePos ? ` (${esc(fmtPos(topHolePos))})` : ''}</span>
            <button type="button" class="pd-card-cta" onclick="goToView('t4','t4-exp')">Pasar →</button>
          </div>
          <div class="pd-mode-switch" role="tablist" aria-label="Mode target pasar">
            <button type="button" class="pd-mode-btn ${planMarketMode === 'ready' ? 'is-active' : ''}" onclick="setPlanMarketMode('ready')">✅ Siap Beli</button>
            <button type="button" class="pd-mode-btn ${planMarketMode === 'potcap' ? 'is-active' : ''}" onclick="setPlanMarketMode('potcap')">PotCap Murah</button>
            <button type="button" class="pd-mode-btn ${planMarketMode === 'need' ? 'is-active' : ''}" onclick="setPlanMarketMode('need')">Butuh XI</button>
          </div>
          <div class="pd-card-list">
            ${marketRows.length ? marketRows.join('') : `<div class="pd-empty-note">Buka Pasar Global untuk memfilter target · Kas ${fmtM(m.budget)}.</div>`}
          </div>
        </div>
      </div>

      ${schedHtml}

      <div class="pd-quick-grid">
        <button type="button" class="pd-quick-btn is-primary" onclick="goToView('t3','t3-xi')">
          <span class="pd-quick-ico">◫</span>
          <span>Formasi</span>
        </button>
        <button type="button" class="pd-quick-btn" onclick="goToView('t4','t4-exp')">
          <span class="pd-quick-ico">🛒</span>
          <span>Pasar</span>
        </button>
        <button type="button" class="pd-quick-btn" onclick="goToView('t3','t3-squad')">
          <span class="pd-quick-ico">👥</span>
          <span>Skuad</span>
        </button>
      </div>
    </div>`;
}

function renderTab1() {
  renderPlanHome();
  const m = D.meta || {};
  const cf = D.cashflow || {};
  const dl = D.deltas || {};
  const titleSt = computeTitleStatus();

  // 1. HERO BANNER LAGA BERIKUTNYA (3 Lapis Bersih + Hitung Mundur + Reset warSimMode)
  const heroEl = document.getElementById('t1-hero');
  const nextFx = (D.upcoming || [])[0];
  if (nextFx) {
    const recForm = nextFx.matchup ? fmtForm(nextFx.matchup.recommended.formation) : fmtForm(m.activeFormation);
    const cdTxt = formatMatchCountdown(nextFx);
    const edgeCls = nextFx.edge >= 2 ? 'b-good' : (nextFx.edge <= -2 ? 'b-crit' : 'b-warn');
    const tkt = nextFx.ticketRec;
    const tktChip = tkt
      ? `<span class="badge ${tkt.diffs && tkt.diffs.length ? 'b-warn' : 'b-good'}">🎟️ ${tkt.diffs && tkt.diffs.length ? 'Ubah Tiket' : 'Tiket ✓'} (${tkt.prices.geral}·${tkt.prices.arquibancada}·${tkt.prices.cadeiras}·${tkt.prices.camarotes})</span>`
      : `<span class="badge b-muted">✈️ Laga Tandang</span>`;
    const yChip = (nextFx.yellowRisks && nextFx.yellowRisks.length)
      ? `<span class="badge b-crit">🟨 ${nextFx.yellowRisks.length} Kuning</span>` : '';

    heroEl.innerHTML = `
      <div class="hero-match-v2">
        <div class="hero-meta-row">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="badge b-good">🔥 LAGA BERIKUTNYA</span>
            <span class="c-muted">${esc(nextFx.compName)}${nextFx.roundName ? ' · ' + esc(nextFx.roundName) : ''}</span>
          </div>
          ${cdTxt ? `<span class="badge b-info mono">📅 ${esc(cdTxt)}</span>` : ''}
        </div>
        <div class="hero-main-row">
          <div class="hero-opp-title">${nextFx.isHome ? '🏠' : '✈️'} vs ${esc(nextFx.oppName)}</div>
          <span class="badge ${edgeCls} mono" style="font-size:11px;padding:3px 8px">Edge ${nextFx.edge >= 0 ? '+' : ''}${nextFx.edge} (Avg ${nextFx.oppAvg})</span>
        </div>
        <div class="hero-chips">
          <span class="badge b-info">⚽ ${esc(recForm)}</span>
          <span class="badge ${nextFx.safeRotate ? 'b-accent' : 'b-warn'}">${nextFx.safeRotate ? '🔄 Aman Rotasi' : '⚡ Full Best XI'}</span>
          ${tktChip}
          ${yChip}
        </div>
        <div class="hero-cta-row">
          <button type="button" class="btn btn-green" style="width:100%" onclick="openWarRoomOfficial(0)">⚔️ Buka Contekan War Room →</button>
        </div>
      </div>`;
  } else {
    heroEl.innerHTML = `
      <div class="hero-match-v2">
        <div class="hero-meta-row">
          <span class="badge b-accent">🏁 JEDA MUSIM / PRAMUSIM</span>
          <span class="c-muted mono">Musim ${m.season || '-'} • ${esc(m.currentDate || '-')}</span>
        </div>
        <div class="hero-opp-title" style="font-size:15px">Jadwal resmi selesai — waktu terbaik belanja Bosman &amp; renew kontrak!</div>
        <div class="hero-cta-row">
          <button type="button" class="btn btn-green" onclick="goToView('t4','t4-exp');applyScoutPreset('BOSMAN')">🔎 Buru Bosman</button>
          <button type="button" class="btn" onclick="openSquadWithFilter('GOLDEN')">🧾 Cek Kontrak</button>
          <button type="button" class="btn" onclick="openWarSimMode();goToView('t2')">🧪 Simulasi Taktik</button>
        </div>
      </div>`;
  }

  // 2. 4 KPI INTERAKTIF (DRILL-DOWN + SUBTEKS RINGKAS 2 BARIS)
  const estNet = cf.estCurrentNet !== undefined ? cf.estCurrentNet : (cf.monthlyNet || 0);
  const estIn = cf.estCurrentIncome !== undefined ? cf.estCurrentIncome : (cf.monthlyIncome || 0);
  const estOut = cf.estCurrentExpense !== undefined ? cf.estCurrentExpense : (cf.monthlyExpense || 0);
  const userPos = titleSt ? `#${titleSt.userPos} Liga` : `Div ${m.division || 1}`;
  const posSub = titleSt
    ? (titleSt.clinched ? '🏆 JUARA LIGA!' : `Sisa ${titleSt.remUser} laga • ${titleSt.lead >= 0 ? '+' + titleSt.lead : titleSt.lead} pts`)
    : `Divisi ${m.division || 1} (${m.country || '-'})`;

  const kpis = [
    {
      l: 'Kas Klub', v: fmtM(m.budget), cls: (m.budget || 0) >= 0 ? 'c-green' : 'c-red',
      s: dl.prevDate ? `${dl.budgetDelta >= 0 ? '+' : ''}${fmtM(dl.budgetDelta)} vs ${dl.prevDate.slice(5)}` : `Skuad ${fmtM(m.squadValue)} • Hutang ${fmtM(m.bankLoan)}`,
      act: "goToView('t5','t5-ov')",
    },
    {
      l: 'Arus Kas / Bln', v: (estNet >= 0 ? '+' : '') + fmtM(estNet), cls: estNet >= 0 ? 'c-green' : 'c-amber',
      s: `Masuk +${fmtM(estIn)} · Keluar -${fmtM(estOut)}`,
      act: "goToView('t5','t5-ov')",
    },
    {
      l: 'Best XI', v: (D.bestXi && D.bestXi.avgScore) || 0, cls: 'c-sky',
      s: `${fmtForm(m.activeFormation)} · Asing ${(D.bestXi && D.bestXi.foreignCount) || 0}/${m.xiForeignCap ?? m.foreignCap ?? 7}`,
      act: "goToView('t3','t3-xi')",
    },
    {
      l: 'Klasemen', v: userPos, cls: (titleSt && titleSt.userPos === 1) ? 'c-green' : 'c-purple',
      s: posSub,
      act: "goToView('t6','t6-lg')",
    },
  ];
  document.getElementById('t1-kpis').innerHTML = kpis.map(k => `
    <div class="card kpi-card-link" role="button" tabindex="0" onclick="${k.act}">
      <div class="kpi-card-head">
        <span class="kpi-lbl">${k.l}</span>
        <span class="kpi-chevron">›</span>
      </div>
      <div class="kpi-val mono ${k.cls}">${k.v}</div>
      <div class="kpi-sub">${k.s}</div>
    </div>`).join('');

  // 2B. STRIP STATUS KLUB MINI (Board · Fans · Rep · CT · Bursa Transfer)
  let stripEl = document.getElementById('t1-club-strip');
  if (!stripEl) {
    const kpiGrid = document.getElementById('t1-kpis');
    if (kpiGrid && kpiGrid.parentNode) {
      stripEl = document.createElement('div');
      stripEl.id = 't1-club-strip';
      kpiGrid.parentNode.insertBefore(stripEl, kpiGrid.nextSibling);
    }
  }
  if (stripEl) {
    const tw = m.transferWindow;
    const twOpen = (tw === true || tw === 1 || String(tw || '').toLowerCase() === 'open');
    const twBadge = tw === undefined || tw === null
      ? ''
      : `<span class="badge ${twOpen ? 'b-good' : 'b-muted'}">${twOpen ? '🟢 Bursa BUKA' : '🔒 Bursa TUTUP'}</span>`;
    stripEl.innerHTML = `
      <div class="club-status-strip">
        <div class="club-status-items mono">
          <span>Board <b>${m.boardConf ?? '-'}%</b></span>·
          <span>Fans <b>${m.fanConf ?? '-'}%</b></span>·
          <span>Rep <b>${m.reputation ?? '-'}</b></span>·
          <span>CT <b>Lv ${m.ctLevel ?? 1}</b></span>·
          <span>Unhappy <b class="${(m.unhappyCount || 0) >= 4 ? 'c-red' : 'c-green'}">${m.unhappyCount || 0}</b></span>
        </div>
        ${twBadge}
      </div>`;
  }

  // 2B2. RINGKASAN POTENSI CUAN / HEMAT BULANAN (Tiket Preset + Potong Gaji + Golden 2Th -5%/3Th -2% + Tim B)
  let profitEl = document.getElementById('t1-profit-strip');
  if (!profitEl && stripEl && stripEl.parentNode) {
    profitEl = document.createElement('div');
    profitEl.id = 't1-profit-strip';
    stripEl.parentNode.insertBefore(profitEl, stripEl.nextSibling);
  }
  if (profitEl) {
    const roster = D.roster || [];
    const pa = D.stadium && D.stadium.presetAudit;
    const activePreset = (pa && Array.isArray(pa.presets)) ? pa.presets.find(x => x.isActive) : null;
    const tktGainPerMatch = (activePreset && activePreset.ligaLoss >= 100000) ? activePreset.ligaLoss : 0;
    const cutSaveMo = roster
      .filter(p => !p.salaryCutLocked && p.contractDays >= 60 && p.salary > 0)
      .reduce((s, p) => s + Math.round(p.salary * Math.max(0, 1 - (p.salaryFloorFactor || 0.90))), 0);
    const goldDiscBest = Math.abs(Math.min(0, ...(window.LFEngine?.config?.RENEWAL_DISCOUNT || [-0.05])));
    const goldSaveMo = roster
      .filter(p => p.contractDays >= 11 && p.contractDays <= 59 && !p.loanedFrom && p.salary > 0)
      .reduce((s, p) => s + Math.round(p.salary * goldDiscBest), 0);
    const btLeakMo = (D.bTeamInfo && D.bTeamInfo.hasBTeam && D.bTeamInfo.seasonStarted && D.bTeamInfo.zeroMinPayrollLeak > 0)
      ? D.bTeamInfo.zeroMinPayrollLeak
      : 0;
    const estMonthlyOpp = (tktGainPerMatch * 2) + cutSaveMo + goldSaveMo + btLeakMo;
    if (estMonthlyOpp > 0) {
      const chips = [];
      if (tktGainPerMatch > 0) {
        chips.push(`<button type="button" class="badge b-warn mono" style="cursor:pointer" onclick="goToView('t5','t5-tkt')" title="Ganti preset tiket ke optimal Liga (${esc((pa && pa.bestLigaPresetName) || 'Liga')})">🎫 Tiket +${fmtM(tktGainPerMatch)}/laga</button>`);
      }
      if (cutSaveMo > 0) {
        chips.push(`<button type="button" class="badge b-good mono" style="cursor:pointer" onclick="goToView('t3','t3-squad')" title="Pemain kuota 0/1 siap Potong Gaji (termasuk yg reset pasca naik gaji)">✂️ Potong Gaji +${fmtM(cutSaveMo)}/bln</button>`);
      }
      if (goldSaveMo > 0) {
        chips.push(`<button type="button" class="badge b-good mono" style="cursor:pointer" onclick="openSquadWithFilter('GOLDEN')" title="Perpanjang di Golden Window (11-59h) hemat 2Th -5% / 3Th -2%">💎 Golden -5%/-2% +${fmtM(goldSaveMo)}/bln</button>`);
      }
      if (btLeakMo > 0) {
        chips.push(`<button type="button" class="badge b-crit mono" style="cursor:pointer" onclick="goToView('t3','t3-bteam')" title="Gaji pemain Tim B dengan 0 menit bermain">🅱️ Tim B 0-mnt +${fmtM(btLeakMo)}/bln</button>`);
      }
      profitEl.innerHTML = `
        <div class="club-status-strip" style="margin-top:6px;gap:6px;flex-wrap:wrap;border-color:rgba(16,185,129,.35)">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="badge b-good mono">💰 Potensi Cuan ~+${fmtM(estMonthlyOpp)}/bln</span>
            ${chips.join('')}
          </div>
        </div>`;
    } else {
      profitEl.innerHTML = '';
    }
  }

  // 2C. APA YANG BERUBAH SEJAK SAVE TERAKHIR? (Multi-Save Diff)
  renderWhatsNewCard();

  // 3. AUTO-GUARD RINGKAS (Benar-benar 1 baris bila 6/6 aman!)
  renderAutoGuard();

  // 3B. PLAYBOOK EKSEKUSI KONKRET DI GAME (Tinggal Ikuti 1-2-3!)
  renderActionPlaybook();

  // 4. ACTION QUEUE TERPADU (Urutan Mobile Rapi + Filter + Stable ID + Smart Deep-Link)
  renderActionQueue();

  // 5. KLASEMEN RINGKAS (Konteks Rival Sekitar + Anti-Scroll Horizontal 360px)
  const mt = document.getElementById('t1-mini-title');
  if (mt) {
    mt.innerHTML = titleSt
      ? `<div class="badge ${titleSt.clinched ? 'b-good' : 'b-info'}" style="white-space:normal;line-height:1.4;padding:5px 8px">${esc(titleSt.text)}</div>`
      : '';
  }
  const allSt = D.standings || [];
  const userRow = allSt.find(s => s.isUser);
  let miniRowsHtml = '';
  if (!allSt.length) {
    miniRowsHtml = '<tr><td colspan="5" class="c-muted">Klasemen tidak tersedia.</td></tr>';
  } else {
    const renderStRow = (s) => `<tr class="${s.isUser ? 'hl-user' : ''}">
      <td class="mono">${s.pos}</td>
      <td class="mini-club-cell" title="${esc(s.name)}">${esc(s.name)}</td>
      <td class="mono">${s.p}</td>
      <td class="mono ${s.gd >= 0 ? 'c-green' : 'c-red'}">${s.gd >= 0 ? '+' : ''}${s.gd}</td>
      <td class="mono"><b>${s.pts}</b></td>
    </tr>`;

    if (!userRow || userRow.pos <= 5) {
      miniRowsHtml = allSt.slice(0, 5).map(renderStRow).join('');
    } else {
      const top3 = allSt.slice(0, 3);
      const around = allSt.filter(s => s.pos >= userRow.pos - 1 && s.pos <= userRow.pos + 1 && s.pos > 3);
      miniRowsHtml = top3.map(renderStRow).join('')
        + `<tr class="mini-sep-row"><td colspan="5">⋯</td></tr>`
        + around.map(renderStRow).join('');
    }
  }
  document.getElementById('t1-mini-standings').innerHTML =
    `<thead><tr><th>#</th><th>Klub</th><th>Main</th><th>SG</th><th>Poin</th></tr></thead><tbody>${miniRowsHtml}</tbody>`;

  // 6. TARGET PRESIDEN (Dengan Badge Status ON TRACK) & DELTA TRACKER (Tanpa F+0 + Klik Drawer!)
  const pg = (D.presGoals && typeof D.presGoals === 'object' && !Array.isArray(D.presGoals)) ? D.presGoals : null;
  let pgHtml = '';
  if (pg) {
    const list = [];
    if (pg.league) {
      const tgt = Number(pg.league.target) || 4;
      let statusB = '';
      if (userRow) {
        const onTrack = userRow.pos <= tgt;
        const doneSeason = titleSt && titleSt.remUser === 0;
        statusB = onTrack
          ? ` <span class="badge b-good">${doneSeason ? '🏆 TERCAPAI' : '✓ ON TRACK'} (#${userRow.pos})</span>`
          : ` <span class="badge b-warn">⚠ KEJAR (#${userRow.pos})</span>`;
      }
      list.push(`• <b>${esc(pg.league.name || 'Liga')}:</b> ${formatPresTarget('league', tgt)}${statusB}`);
    }
    if (pg.cup) list.push(`• <b>${esc(pg.cup.name || 'Piala')}:</b> ${formatPresTarget('cup', pg.cup.target)}`);
    if (pg.cont) list.push(`• <b>${esc(pg.cont.name || 'Kontinental')}:</b> ${formatPresTarget('cont', pg.cont.target)}`);
    if (pg.last && pg.last.bonus) list.push(`<span class="c-green">🏆 Bonus Musim Lalu: <b class="mono">+${fmtM(pg.last.bonus)}</b></span>`);
    pgHtml = list.join('<br/>');
  }
  document.getElementById('t1-pres-goals').innerHTML = pgHtml || '<span class="c-muted">Tidak ada target presiden aktif.</span>';

  const dEl = document.getElementById('t1-deltas');
  const snapCnt = (D.progression && D.progression.snapshotCount) || 1;
  const wkTrackLink = `<button type="button" class="btn btn-sm" onclick="goToView('t3','t3-train')">📈 Grafik Wonderkid →</button>`;
  if (!dl.prevDate) {
    dEl.innerHTML = `<div class="flex-between" style="border-top:1px solid var(--border);padding-top:8px;gap:8px;flex-wrap:wrap">
      <div class="c-muted">Snapshot #${snapCnt} tersimpan (<b>${esc(m.currentDate || '-')}</b>). Delta otomatis tampil di save berikutnya.</div>
      ${wkTrackLink}
    </div>`;
  } else if (!whatsNewDismissed) {
    dEl.innerHTML = `<div class="flex-between" style="border-top:1px solid var(--border);padding-top:8px;gap:8px;flex-wrap:wrap">
      <div class="c-muted" style="font-size:11.5px"><b>Snapshot #${snapCnt} (${esc(dl.prevDate)}):</b> ringkasan lengkap tampil di kartu atas.</div>
      ${wkTrackLink}
    </div>`;
  } else {
    const chg = (dl.playerChanges || []).slice(0, 8).map(c => {
      const fd = Number(c.forceDelta) || 0;
      const mvd = Number(c.mvDelta) || 0;
      const gfd = Number(c.gfDelta) || 0;
      const parts = [];
      if (fd !== 0) parts.push(`F${fd > 0 ? '+' : ''}${fd}`);
      else if (Math.abs(gfd) >= 0.15) parts.push(`gf${gfd > 0 ? '+' : ''}${gfd.toFixed(2)}`);
      if (Math.abs(mvd) >= 50000) parts.push(`MV ${mvd > 0 ? '+' : ''}${fmtM(mvd)}`);
      const metricTxt = parts.join(' · ') || 'Update';
      const isUp = fd > 0 || (fd === 0 && (gfd > 0 || mvd > 0));
      const isDown = fd < 0 || (fd === 0 && (gfd < 0 || mvd < 0));
      const bCls = isUp ? 'b-good' : (isDown ? 'b-crit' : 'b-info');
      const pid = c.id || findRosterIdByName(c.name);
      const clickAttr = pid ? `onclick="openPlayerDrawer('roster','${escJs(pid)}')"` : '';
      return `<span class="badge ${bCls} delta-chip" ${clickAttr} title="Klik buka profil ${esc(c.name)}">${esc(c.name)} <b>${metricTxt}</b></span>`;
    }).join(' ');

    dEl.innerHTML = `<div style="border-top:1px solid var(--border);padding-top:8px">
      <div class="flex-between mb-8" style="gap:6px;flex-wrap:wrap">
        <div><b>Delta vs ${esc(dl.prevDate)} (${snapCnt} snapshot):</b> Kas <b class="mono">${dl.budgetDelta >= 0 ? '+' : ''}${fmtM(dl.budgetDelta)}</b> • Gaji <b class="mono">${dl.payrollDelta >= 0 ? '+' : ''}${fmtM(dl.payrollDelta)}</b> • Member <b class="mono">${dl.membersDelta >= 0 ? '+' : ''}${dl.membersDelta}</b></div>
        ${wkTrackLink}
      </div>
      <div class="pill-row" style="margin:0">${chg || '<span class="c-muted">Belum ada perubahan Force / MV signifikan.</span>'}</div>
    </div>`;
  }
}

function toggleGuardExpand() {
  guardExpanded = !guardExpanded;
  renderAutoGuard();
}

function renderAutoGuard() {
  const wrap = document.getElementById('t1-autoguard-wrap');
  const ag = D.autoGuard;
  if (!wrap || !ag) return;

  const hasIssue = (ag.issueCount || 0) > 0;
  const open = hasIssue || guardExpanded;
  const totalItems = (ag.items || []).length || 6;
  const okItems = totalItems - (ag.issueCount || 0);
  const stBadge = s => s === 'crit' ? 'b-crit' : (s === 'warn' ? 'b-warn' : 'b-good');

  const slumpHtml = (D.fineSlumpPlayers && D.fineSlumpPlayers.length)
    ? `<div class="alert-item CRITICAL mt-12" style="margin-bottom:0">
         <span class="badge b-crit">RADAR SLUMP</span>
         <div style="font-size:11px"><b>Penalti denda aktif:</b> ${D.fineSlumpPlayers.map(s => {
           const pid = s.id || findRosterIdByName(s.name);
           const nm = pid ? `<a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(pid)}')"><b>${esc(s.name)}</b></a>` : `<b>${esc(s.name)}</b>`;
           return `${nm} (-${s.slumpPct}%, ${s.days}d)`;
         }).join(' · ')}</div>
       </div>`
    : '';

  const detailsGrid = open ? `
    <div class="grid g3 mt-12" style="gap:8px">
      ${(ag.items || []).map(it => `
        <div style="background:var(--bg2);border:1px solid ${it.status === 'crit' ? 'rgba(239,68,68,.5)' : (it.status === 'warn' ? 'rgba(245,158,11,.45)' : 'var(--border)')};border-radius:10px;padding:8px 10px">
          <div class="flex-between">
            <strong style="font-size:12px">${esc(it.label)}</strong>
            <span class="badge ${stBadge(it.status)} mono">${esc(it.val)}</span>
          </div>
          <div class="c-muted" style="font-size:11px;margin-top:3px">${esc(it.advice)}</div>
        </div>`).join('')}
    </div>${slumpHtml}` : slumpHtml;

  wrap.innerHTML = `
    <div class="guard-strip ${hasIssue ? 'has-issue' : ''}">
      <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
        <span class="badge ${hasIssue ? 'b-crit' : 'b-good'}">${hasIssue ? `⚠️ ${ag.issueCount} SETELAN PERLU DIUBAH` : `🛡️ AUTO-GUARD ${okItems}/${totalItems} AMAN`}</span>
        ${hasIssue ? '<span class="c-muted" style="font-size:11px">Cek kotak merah/kuning di bawah</span>' : ''}
      </div>
      <button type="button" class="btn btn-sm" style="flex-shrink:0" onclick="toggleGuardExpand()">${open ? 'Ringkas ▲' : 'Rincian ▼'}</button>
    </div>
    ${detailsGrid}`;
}

function renderActionPlaybook() {
  const agWrap = document.getElementById('t1-autoguard-wrap');
  if (!agWrap || !agWrap.parentNode) return;
  let pbEl = document.getElementById('t1-playbook');
  if (!pbEl) {
    pbEl = document.createElement('div');
    pbEl.id = 't1-playbook';
    pbEl.className = 'card mb-8';
    agWrap.parentNode.insertBefore(pbEl, agWrap.nextSibling);
  }

  const roster = D.roster || [];
  const pLink = p => `<a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a>`;

  // 1. Ruang Ganti (#22494 / #21831): pemain #12+ yang unhappy/rawan & belum reserve (dan bukan raiseSore)
  const needReserve = roster.filter(p =>
    (p.squadRank || 99) > 11 && !p.injured && !p.raiseSore && String(p.squadRole || 'auto').toLowerCase() !== 'reserve' && (p.mood === 'unhappy' || p.nearQuota || p.mood === 'warn')
  );
  const starterUnhappy = roster.filter(p =>
    !p.injured && (((p.squadRank || 99) <= 11 && (p.mood === 'unhappy' || p.nearQuota || p.mood === 'warn')) || p.raiseSore)
  );
  const lockerHit = Number((D.meta && D.meta.lockerHitPct) || 0);

  // 2. Special Training (#21430)
  const ta = D.trainAudit || {};
  const tSlots = ta.slots || 3;
  const idealTop = (ta.ideal || []).slice(0, tSlots);
  const curIdSet = new Set(ta.currentIds || []);
  const needSwapTrain = idealTop.filter(x => !curIdSet.has(x.id));
  const wastedTrain = ta.wastedNames || [];

  // 3. Kontrak (Golden 11-59d & Loophole <=10d) + Rotasi / Kartu Kuning
  const goldList = roster.filter(p => p.contractDays >= 11 && p.contractDays <= 59 && !p.loanedFrom);
  const loopList = roster.filter(p => p.autoRenewLoophole);
  const nextFx = (D.upcoming && D.upcoming[0]) || null;
  const yRisks = (nextFx && nextFx.yellowRisks) || [];
  const needMins = roster.filter(p => !p.injured && p.moodTier === 1 && Number(p.minPct ?? 100) < 12.0);

  const step1Html = needReserve.length
    ? `Set <code>squadRole = reserve</code> untuk: ${needReserve.slice(0, 6).map(p => `${pLink(p)} <span class="c-muted">(#${p.squadRank})</span>`).join(', ')}${needReserve.length > 6 ? ` (+${needReserve.length - 6} lainnya)` : ''}.${starterUnhappy.length ? ` <span class="c-amber">Inti kurang menit: ${starterUnhappy.map(pLink).join(', ')}.</span>` : ''}`
    : (starterUnhappy.length
      ? `<span class="c-amber">Mainkan inti kurang menit: ${starterUnhappy.map(pLink).join(', ')}.</span>`
      : '<span class="c-green">✓ Ruang ganti aman — tidak ada cadangan yang perlu diubah role.</span>');

  const step2Html = idealTop.length
    ? `${idealTop.map(x => `<a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(x.id)}')"><b>${esc(x.name)}</b></a> <span class="mono c-green">(+${x.gap})</span>`).join(', ')}${wastedTrain.length ? ` · <span class="c-red">Keluarkan mentok: ${esc(wastedTrain.join(', '))}</span>` : (needSwapTrain.length ? ` · <span class="c-amber">${needSwapTrain.length} slot belum terisi ideal</span>` : ' <span class="c-green">✓ Sudah optimal</span>')}`
    : '<span class="c-muted">Belum ada pemain di bawah potCap.</span>';

  const step3Parts = [];
  if (goldList.length) step3Parts.push(`<b>Renew Golden (-5%/-2%):</b> ${goldList.slice(0, 4).map(p => `${pLink(p)} (${p.contractDays}d)`).join(', ')}`);
  if (loopList.length) step3Parts.push(`<b>Loophole 0% (≤10d):</b> ${loopList.slice(0, 4).map(pLink).join(', ')}`);
  if (yRisks.length) step3Parts.push(`<span class="c-amber"><b>Waspada 2 Kuning:</b> ${yRisks.map(x => esc(x.name)).join(', ')}</span>`);
  if (needMins.length) step3Parts.push(`<b>Butuh Menit (8%):</b> ${needMins.slice(0, 3).map(pLink).join(', ')}`);
  const step3Html = step3Parts.length ? step3Parts.join(' · ') : '<span class="c-green">✓ Kontrak &amp; rotasi laga berikutnya aman.</span>';

  const actionBadges = (needReserve.length ? 1 : 0) + (wastedTrain.length || needSwapTrain.length ? 1 : 0) + (goldList.length || loopList.length || yRisks.length ? 1 : 0);
  const pbOpen = (lockerHit > 0) || (actionBadges > 0 && typeof window !== 'undefined' && window.innerWidth > 768);

  pbEl.innerHTML = `
    <details class="glossary-inline" ${pbOpen ? 'open' : ''} style="border:none;padding:0;background:transparent">
      <summary style="list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer">
        <span style="font-size:14px;font-weight:800">📋 Playbook Eksekusi di Game <span class="badge ${lockerHit > 0 ? 'b-crit' : (actionBadges > 0 ? 'b-warn' : 'b-good')}">${lockerHit > 0 ? `Penalti -${lockerHit}% Aktif` : (actionBadges > 0 ? `${actionBadges} Langkah` : '✓ Beres')}</span></span>
        <span class="c-muted" style="font-size:11px">${pbOpen ? 'Klik nama → Profil' : 'Ketuk buka 3 langkah ▼'}</span>
      </summary>
      <div class="grid g3 mt-12" style="gap:8px;font-size:11.5px">
        <div style="background:var(--bg2);border:1px solid ${needReserve.length ? 'rgba(239,68,68,.45)' : 'var(--border)'};border-radius:10px;padding:9px 10px">
          <div class="flex-between mb-8"><b>1. Ruang Ganti (Reserve)</b><button type="button" class="btn btn-sm" onclick="goToView('t3','t3-train')">Tab Mood →</button></div>
          <div>${step1Html}</div>
        </div>
        <div style="background:var(--bg2);border:1px solid ${wastedTrain.length || needSwapTrain.length ? 'rgba(245,158,11,.45)' : 'var(--border)'};border-radius:10px;padding:9px 10px">
          <div class="flex-between mb-8"><b>2. Special Training (${tSlots} Slot)</b><button type="button" class="btn btn-sm" onclick="goToView('t3','t3-train')">Atur →</button></div>
          <div>${step2Html}</div>
        </div>
        <div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:9px 10px">
          <div class="flex-between mb-8"><b>3. Kontrak &amp; Rotasi</b><button type="button" class="btn btn-sm" onclick="goToView('t3','t3-squad')">Skuad →</button></div>
          <div>${step3Html}</div>
        </div>
      </div>
    </details>`;
}

function renderActionQueue() {
  const chk = loadChk();
  const raw = D.alerts || [];
  const allItems = raw.map(a => {
    const id = stableAlertId(a);
    const spec = getAlertActionSpec(a);
    return { ...a, id, done: !!chk[id], btnLbl: spec.lbl, btnAct: spec.act };
  });

  const totalN = allItems.length;
  const doneN = allItems.filter(x => x.done).length;
  const remCnt = totalN - doneN;
  const critN = allItems.filter(x => x.sev === 'CRITICAL' || x.sev === 'HIGH').length;

  const cntBadge = document.getElementById('t1-alert-cnt');
  if (cntBadge) {
    cntBadge.textContent = remCnt ? `${remCnt} Aksi Tersisa` : '✓ Semua Beres';
    cntBadge.className = 'badge ' + (remCnt ? (allItems.some(x => !x.done && x.sev === 'CRITICAL') ? 'b-crit' : 'b-warn') : 'b-good');
  }

  const el = document.getElementById('t1-action-queue');
  if (!totalN) {
    el.innerHTML = '<div class="c-green" style="font-size:12px">🎉 Tidak ada alarm atau aksi mendesak hari ini! Langsung lanjut ke War Room &amp; bertanding.</div>';
    return;
  }

  const visible = (aqFilter === 'CRIT')
    ? allItems.filter(x => x.sev === 'CRITICAL' || x.sev === 'HIGH')
    : allItems;
  visible.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));

  const toolbarHtml = totalN >= 3 ? `
    <div class="aq-toolbar">
      <div class="aq-filter-pills">
        <button type="button" class="btn btn-sm ${aqFilter === 'ALL' ? 'btn-green' : ''}" onclick="setAqFilter('ALL')">Semua (${totalN})</button>
        <button type="button" class="btn btn-sm ${aqFilter === 'CRIT' ? 'btn-amber' : ''}" onclick="setAqFilter('CRIT')">Penting (${critN})</button>
      </div>
      <span class="mono c-muted" style="font-size:11px">${doneN}/${totalN} selesai</span>
    </div>` : '';

  const shownItems = (aqShowAll || visible.length <= 3) ? visible : visible.slice(0, 3);
  const hiddenCount = Math.max(0, visible.length - shownItems.length);

  const listHtml = shownItems.length ? shownItems.map(it => {
    const sevCls = it.sev === 'CRITICAL' ? 'b-crit' : (it.sev === 'HIGH' ? 'b-warn' : 'b-info');
    return `<div class="aq-item-v2 ${it.sev} ${it.done ? 'done' : ''}">
      <input type="checkbox" style="margin-top:2px;cursor:pointer;accent-color:#10b981;width:18px;height:18px;flex-shrink:0" ${it.done ? 'checked' : ''} onchange="toggleChk('${escJs(it.id)}')" />
      <div class="aq-body">
        <div class="aq-head">
          <span class="badge ${sevCls}">${esc(it.cat)}</span>
          <span class="aq-title">${esc(it.title)}</span>
        </div>
        <div class="aq-desc">${esc(it.action)}</div>
        <div class="aq-footer">
          <button type="button" class="btn btn-sm" onclick="${it.btnAct}">${esc(it.btnLbl)}</button>
        </div>
      </div>
    </div>`;
  }).join('') : '<div class="c-green" style="font-size:12px">Tidak ada alarm kategori Penting (CRITICAL/HIGH).</div>';

  const moreBtnHtml = (visible.length > 3)
    ? `<button type="button" id="t1-aq-more" class="btn btn-sm" style="width:100%;margin-top:4px" onclick="toggleAqShowAll()">${aqShowAll ? '▲ Ringkas ke Top 3 Aksi' : `▼ Lihat ${hiddenCount} aksi lainnya (${visible.length} total)`}</button>`
    : '';

  el.innerHTML = toolbarHtml + listHtml + moreBtnHtml;
}

function toggleChk(id) {
  const c = loadChk();
  c[id] = !c[id];
  saveChk(c);
  renderActionQueue();
}
function resetChecklist() {
  saveChk({});
  renderActionQueue();
  showToast('Centang Action Queue direset');
}
