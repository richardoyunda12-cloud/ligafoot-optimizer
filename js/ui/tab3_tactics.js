let tab3McCache = {};
let tab3McIter = 400;
let tab3McRunId = 0;
let tab3SimXi = null;
let tab3McActiveKey = null;
let tab3LatestMcSnapshot = null;
let tab3McScenario = 'all';
let tab3McRunning = false;

function getLatestMcSnapshot() {
  return tab3LatestMcSnapshot;
}

function isTab3McRunning() {
  return tab3McRunning;
}

function setTab3McScenario(sc) {
  tab3McScenario = ['all', 'strong', 'equal', 'weak', 'home', 'away'].includes(sc) ? sc : 'all';
  const curRes = tab3McActiveKey && tab3McCache[tab3McActiveKey];
  if (curRes) renderTab3UniversalMcResult(curRes);
}

function setTab3SimXi(formation, mode, xi) {
  tab3SimXi = xi ? { formation, mode, xi, dataRef: D } : null;
}

function resetTab3McCache() {
  tab3McCache = {};
  tab3SimXi = null;
  tab3McActiveKey = null;
  tab3LatestMcSnapshot = null;
  tab3McScenario = 'all';
  tab3McRunning = false;
  tab3McRunId++;
}

function fitBadgeHtml(fitTier, fitLabel, fitPct) {
  if (!fitTier && !fitLabel) return '';
  const cls = fitTier === 'great' ? 'b-good' : (fitTier === 'good' ? 'b-sky' : 'b-muted');
  const tip = (typeof tipFor === 'function' ? tipFor('FORMFIT') : '') + (fitPct ? ` (${fitPct}% vs XI max)` : '');
  return `<span class="badge ${cls}" style="margin-left:3px" title="${esc(tip)}">${esc(fitLabel || fitTier)}</span>`;
}

function slimRosterForMc() {
  return (D.roster || []).map(p => ({
    id: p.id, name: p.name, pos: p.pos, force: p.force, effForce: p.effForce,
    age: p.age, foot: p.foot, nationality: p.nationality, clubId: p.clubId, clubRep: p.clubRep, s1: p.s1, s2: p.s2,
    energy: p.energy, injured: Boolean(p.injured), suspended: Boolean(p.suspended), natDuty: Boolean(p.natDuty),
    star: Boolean(p.star), top: Boolean(p.top), starAwarded: Boolean(p.starAwarded),
    mood: p.mood, moodTier: p.moodTier, minPct: p.minPct, nearQuota: p.nearQuota, yellowRisk: p.yellowRisk, fineSlump: p.fineSlump,
    coachBond: p.coachBond, cb: p.cb, ent: p.ent, integration: p.integration, rx: p.rx,
    potCap: p.potCap, ap: p.ap || null, apv: p.apv || 0, mp: p.mp || null, swappedMain: Boolean(p.swappedMain),
    adaptedPos: p.adaptedPos || null, adaptingPos: p.adaptingPos || null, adaptStage: p.adaptStage || null,
  }));
}

function getMcVerdictBadgeClass(verdict) {
  const code = verdict && verdict.code;
  return code === 'clear' ? 'b-good' : (code === 'small' ? 'b-info' : 'b-warn');
}

function openMcWhyModal(formationKey) {
  const bg = document.getElementById('player-drawer-bg');
  const body = document.getElementById('player-drawer-body');
  if (!bg || !body) return;
  const res = (tab3McActiveKey && tab3McCache[tab3McActiveKey]) || null;
  const rows = (res && Array.isArray(res.rows) && res.rows.length)
    ? res.rows
    : (tab3LatestMcSnapshot && Array.isArray(tab3LatestMcSnapshot.rows) ? tab3LatestMcSnapshot.rows : []);
  if (!rows.length) return;
  const target = rows.find(r => r.formation === formationKey) || rows[0];
  const ref = rows.find(r => r.formation !== target.formation) || null;
  const verdict = (res && res.comparisonVerdict) || (tab3LatestMcSnapshot && tab3LatestMcSnapshot.comparisonVerdict) || null;
  const comp = (res && res.comparison) || (tab3LatestMcSnapshot && tab3LatestMcSnapshot.comparison) || null;
  const vCls = getMcVerdictBadgeClass(verdict);
  const sec = target.sectors || { GK: '-', DEF: '-', MID: '-', ATK: '-' };
  const refSec = ref && ref.sectors ? ref.sectors : null;
  const scPairs = [
    ['Rival Kuat', target.vsStrongWin, target.vsStrongXPts, ref ? ref.vsStrongWin : null],
    ['Lawan Sepadan', target.vsEqualWin, target.vsEqualXPts, ref ? ref.vsEqualWin : null],
    ['Lawan Lemah', target.vsWeakWin, target.vsWeakXPts, ref ? ref.vsWeakWin : null],
    ['Kandang', target.homeWinPct, target.homeXPts, ref ? ref.homeWinPct : null],
    ['Tandang', target.awayWinPct, target.awayXPts, ref ? ref.awayWinPct : null],
  ];

  body.innerHTML = `
    <div class="flex-between mb-8">
      <span class="badge ${vCls}">${esc(verdict ? verdict.label : 'Ringkasan Simulasi MC')}</span>
      <button type="button" class="btn btn-sm" onclick="closePlayerDrawer()">Tutup (ESC)</button>
    </div>
    <h2 style="font-size:18px;font-weight:800;margin-bottom:4px">${esc(fmtForm(target.formation))} · ${esc(target.bestStyle)}</h2>
    <div class="c-muted" style="font-size:12px;margin-bottom:10px">
      Win <b class="c-green">${target.winPct}%</b> · xPts <b>${target.xPts}</b> · Fit <b>${target.fitPct ?? 100}%</b> · StyleFit <b>${Math.round((target.bestStyleFit || 1) * 100)}%</b> · Chemistry <b>${target.chemistry ?? 100}%</b>
    </div>

    ${verdict ? `
      <div class="drawer-sec">
        <h3>Keputusan Pembanding (#1 vs #2)</h3>
        <div style="font-size:12.5px;line-height:1.45">${esc(verdict.reason)}</div>
        ${comp && comp.low != null ? `<div class="c-muted mono" style="font-size:12px;margin-top:4px">${esc(fmtForm(comp.first))} vs ${esc(fmtForm(comp.second))}: ${comp.delta} poin (95% CI ${comp.low} s.d. ${comp.high} poin)</div>` : ''}
      </div>` : ''}

    <div class="drawer-sec">
      <h3>Performa Lintas Tipe Lawan &amp; Venue</h3>
      ${scPairs.map(([lbl, w, xp, rw]) => {
        const diff = (rw !== null && rw !== undefined && w !== undefined) ? (w - rw) : null;
        const diffTxt = diff !== null ? ` (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}% vs ${fmtForm(ref.formation)})` : '';
        return `<div class="drawer-kv"><span>${esc(lbl)}</span><span class="mono"><b>${w ?? '-'}%</b> Menang · ${xp ?? '-'} xPts<span class="c-muted">${esc(diffTxt)}</span></span></div>`;
      }).join('')}
    </div>

    <div class="drawer-sec">
      <h3>Sektor XI &amp; Instruksi Taktik</h3>
      <div class="drawer-kv"><span>Sektor (GK / DEF / MID / ATK)</span><b class="mono">${sec.GK} / ${sec.DEF} / ${sec.MID} / ${sec.ATK}</b></div>
      ${refSec ? `<div class="drawer-kv"><span>Pembanding (${esc(fmtForm(ref.formation))})</span><span class="mono c-muted">${refSec.GK} / ${refSec.DEF} / ${refSec.MID} / ${refSec.ATK}</span></div>` : ''}
      <div class="drawer-kv"><span>Garis &amp; Umpan</span><span class="mono">${esc(target.bestLineLabel || '-')} · ${esc(target.bestPassLabel || '-')} · ${esc(target.bestFocus || '-')}</span></div>
      <div class="drawer-kv"><span>Marking &amp; False 9</span><span class="mono">${esc(target.bestMarking || 'Heavy')} · ${target.bestFalseNine ? esc(target.bestFalseNine.name) : 'OFF'}</span></div>
    </div>

    <div class="c-muted" style="font-size:12px;line-height:1.45;margin-top:8px">
      Catatan model: memakai lawan sintetis lemah, sepadan, dan kuat secara kandang/tandang; pergantian pemain, stamina berjalan, dan variasi taktik lawan nyata belum ditiru penuh.
    </div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button type="button" class="btn btn-green" onclick="closePlayerDrawer();selectUniversalMcCandidate('${escJs(target.formation)}')">⚽ Pasang ke Pitch</button>
      <button type="button" class="btn" onclick="closePlayerDrawer()">Tutup</button>
    </div>`;
  bg.classList.add('open');
}

function renderTab3UniversalMcResult(res) {
  const el = document.getElementById('t3-mc-body');
  if (!el || !res || !Array.isArray(res.rows) || !res.rows.length) return;
  const best = res.bestOverall || res.rows[0];
  const great = res.bestGreatFit || best;
  const verdict = res.comparisonVerdict || null;
  const scBest = res.scenarioBest || null;
  const scKey = tab3McScenario || 'all';

  const sortMap = {
    strong: ['vsStrongWin', 'vsStrongXPts'],
    equal: ['vsEqualWin', 'vsEqualXPts'],
    weak: ['vsWeakWin', 'vsWeakXPts'],
    home: ['homeWinPct', 'homeXPts'],
    away: ['awayWinPct', 'awayXPts'],
  };
  const rows = scKey !== 'all' && sortMap[scKey]
    ? res.rows.slice().sort((a, b) => ((b[sortMap[scKey][0]] || 0) - (a[sortMap[scKey][0]] || 0)) || ((b[sortMap[scKey][1]] || 0) - (a[sortMap[scKey][1]] || 0)) || (b.xPts - a.xPts))
    : res.rows;
  const topRows = rows.slice(0, 12);
  const restRows = rows.slice(12);

  const rowHtml = (r, idx) => {
    const isB = idx === 0;
    const lpStr = `${r.bestLineLabel}/${r.bestPassLabel}·${r.bestFocus === 'Wings' ? 'W' : 'C'}`;
    const mkShort = r.bestMarking === 'Very Heavy' ? 'V.Heavy' : (r.bestMarking || 'Heavy');
    const f9Str = r.bestFalseNine ? ` · ⚡F9 ${esc(r.bestFalseNine.name)}` : '';
    const venueStr = (r.homeWinPct !== undefined && r.awayWinPct !== undefined)
      ? ` · Kdg ${r.homeWinPct}% / Tdg ${r.awayWinPct}%` : '';
    return `<tr class="${isB ? 'hl-user' : ''}" style="cursor:pointer" onclick="selectUniversalMcCandidate('${escJs(r.formation)}')">
      <td>
        <b>#${idx + 1} ${esc(fmtForm(r.formation))}</b>${fitBadgeHtml(r.fitTier, r.fitLabel, r.fitPct)}
        <div class="c-muted mono" style="font-size:10px">Avg ${r.avgScore} · Chem ${r.chemistry}%${r.wrongFootCount ? ` · ⚠${r.wrongFootCount}FB` : ''}</div>
      </td>
      <td>
        <b>${esc(r.bestStyle === 'Counter-Attack' ? 'Counter' : r.bestStyle)}</b> <span class="c-muted mono" style="font-size:10px">${lpStr} · ${esc(mkShort)}${f9Str}</span>
        <div class="c-muted mono" style="font-size:10px">StyleFit ${Math.round((r.bestStyleFit || 1) * 100)}%${venueStr}</div>
      </td>
      <td class="mono c-green"><b>${r.winPct}%</b><div class="c-muted" style="font-size:10px">${r.drawPct}D/${r.lossPct}L</div></td>
      <td class="mono"><b>${r.xPts}</b></td>
      <td class="mono col-hide-mob">${r.vsWeakWin}%</td>
      <td class="mono">${r.vsEqualWin}%</td>
      <td class="mono col-hide-mob">${r.vsStrongWin}%</td>
      <td class="mono col-hide-mob">${r.xGF}–${r.xGA}</td>
    </tr>`;
  };

  const greatNote = (great && best && great.formation !== best.formation)
    ? `<div style="margin-top:4px;font-size:12px">✨ <b>Best Great Fit (UI Game):</b> <span class="mono c-sky">${esc(fmtForm(great.formation))}</span> (${great.bestStyle}, Win <b>${great.winPct}%</b> · xPts ${great.xPts})</div>`
    : `<div style="margin-top:4px;font-size:12px" class="c-green">✓ Formasi #1 Monte Carlo juga berstatus <b>Great Fit (${best.fitPct}%)</b> di skuadmu.</div>`;

  const row352 = rows.find(r => r.formation === '3-5-2');
  const row433 = rows.find(r => r.formation === '4-3-3');
  const sectorNote = (row352 && row433)
    ? `<div style="margin-top:4px;font-size:12px;color:var(--txt2)">🧭 <b>Perbandingan 3-5-2 vs 4-3-3:</b> 3-5-2 ${row352.winPct}% · 4-3-3 ${row433.winPct}% Win (masing-masing XI &amp; setelan terbaiknya).</div>`
    : '';

  const scBarHtml = (() => {
    const chips = [
      { id: 'all', lbl: 'Semua', sub: best ? `${fmtForm(best.formation)} ${best.winPct}%` : '-' },
      { id: 'strong', lbl: 'Rival Kuat', sub: scBest && scBest.strong ? `${fmtForm(scBest.strong.formation)} ${scBest.strong.winPct}%` : `${best.vsStrongWin}%` },
      { id: 'equal', lbl: 'Sepadan', sub: scBest && scBest.equal ? `${fmtForm(scBest.equal.formation)} ${scBest.equal.winPct}%` : `${best.vsEqualWin}%` },
      { id: 'weak', lbl: 'Lemah', sub: scBest && scBest.weak ? `${fmtForm(scBest.weak.formation)} ${scBest.weak.winPct}%` : `${best.vsWeakWin}%` },
      { id: 'home', lbl: 'Kandang', sub: scBest && scBest.home ? `${fmtForm(scBest.home.formation)} ${scBest.home.winPct}%` : `${best.homeWinPct ?? '-'}%` },
      { id: 'away', lbl: 'Tandang', sub: scBest && scBest.away ? `${fmtForm(scBest.away.formation)} ${scBest.away.winPct}%` : `${best.awayWinPct ?? '-'}%` },
    ];
    return `<div class="t3-sc-bar">${chips.map(c => `
      <button type="button" class="t3-sc-btn ${scKey === c.id ? 'is-active' : ''}" onclick="setTab3McScenario('${c.id}')">
        <span class="t3-sc-lbl">${esc(c.lbl)}</span>
        <span class="t3-sc-val mono">${esc(c.sub)}</span>
      </button>`).join('')}</div>`;
  })();

  const mkRows = Array.isArray(res.markingCompare) ? res.markingCompare : [];
  const stRows = Array.isArray(res.styleRankTop) ? res.styleRankTop : [];
  const lv = res.lancesVerification || null;
  const lvTop = (lv && Array.isArray(lv.top5) && lv.top5.length) ? lv.top5 : [];
  const hasFullSim = lvTop.length > 0 && scKey === 'all';

  // Pada tampilan "Semua", promosikan #1 simulasi penuh agar hanya ada 1 rekomendasi utama.
  const winLv = hasFullSim ? lvTop[0] : null;
  const winBase = (winLv && res.rows.find(r => r.formation === winLv.formation)) || best;
  const hero = {
    formation: winLv ? winLv.formation : best.formation,
    style: winLv ? winLv.style : best.bestStyle,
    marking: winLv ? winLv.marking : (best.bestMarking || 'Heavy'),
    lineLabel: winLv ? winLv.lineLabel : best.bestLineLabel,
    passLabel: winLv ? winLv.passLabel : best.bestPassLabel,
    focus: winLv ? winLv.focus : best.bestFocus,
    winPct: winLv ? winLv.winPct : best.winPct,
    drawPct: winLv ? winLv.drawPct : best.drawPct,
    lossPct: winLv ? winLv.lossPct : best.lossPct,
    xPts: winLv ? winLv.xPts : best.xPts,
    redPct: winLv ? winLv.redPct : best.redPct,
    avgEndEnergy: winLv ? winLv.avgEndEnergy : null,
    fitTier: winBase.fitTier,
    fitLabel: winBase.fitLabel,
    fitPct: winBase.fitPct,
    falseNine: winBase.bestFalseNine || null,
  };

  let alt2 = null;
  if (hasFullSim && lvTop.length >= 2) {
    const a = lvTop[1];
    alt2 = {
      formation: a.formation,
      style: a.style,
      winPct: a.winPct,
      avgEndEnergy: a.avgEndEnergy,
      moreEnergy: hero.avgEndEnergy != null && a.avgEndEnergy != null && a.avgEndEnergy >= hero.avgEndEnergy + 1.5,
    };
  } else if (rows.length >= 2) {
    alt2 = { formation: rows[1].formation, style: rows[1].bestStyle, winPct: rows[1].winPct, avgEndEnergy: null, moreEnergy: false };
  }

  const ordersCnt = lv ? (lv.ordersApplied || 0) : 0;
  const focusLbl = hero.focus === 'Wings' ? 'Fokus Sayap' : 'Fokus Tengah';
  const whyText = hasFullSim
    ? (ordersCnt > 0
      ? `Paling stabil setelah menghitung stamina, kartu merah, dan ${ordersCnt} order otomatis Anda.`
      : 'Paling stabil setelah menghitung stamina dan risiko kartu merah.')
    : (scKey !== 'all'
      ? `Pilihan teratas untuk skenario ${esc(scKey === 'strong' ? 'Rival Kuat' : (scKey === 'equal' ? 'Lawan Sepadan' : (scKey === 'weak' ? 'Lawan Lemah' : (scKey === 'home' ? 'Kandang' : 'Tandang'))))}.`
      : 'Paling stabil dari perbandingan formasi &amp; gaya saat ini.');

  const kpi3Val = hero.avgEndEnergy != null ? `${Math.round(hero.avgEndEnergy)}%` : `${hero.redPct ?? '-'}%`;
  const kpi3Lbl = hero.avgEndEnergy != null ? 'Sisa Energi' : 'Risiko Merah';
  const kpi3Cls = hero.avgEndEnergy != null ? 'c-sky' : 'c-amber';

  const altHtml = alt2 ? `
    <button type="button" class="rec-alt-card" onclick="selectUniversalMcCandidate('${escJs(alt2.formation)}')">
      <div>
        <div class="rec-alt-meta">Alternatif #2${alt2.moreEnergy ? ' (lebih hemat energi)' : ''}</div>
        <div class="rec-alt-title mono">${esc(fmtForm(alt2.formation))} <span class="c-muted" style="font-weight:500">· ${esc(alt2.style === 'Counter-Attack' ? 'Counter' : alt2.style)}</span></div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <b class="mono c-green">${Math.round(alt2.winPct)}%</b>
        <div class="rec-alt-meta">${alt2.avgEndEnergy != null ? `Energi ${Math.round(alt2.avgEndEnergy)}%` : 'Pasang ›'}</div>
      </div>
    </button>` : '';

  const lvTableHtml = lvTop.length ? `
    <div style="margin-top:8px">
      <div class="c-muted" style="font-size:10.5px;margin-bottom:4px"><b>Perbandingan Top 5 (Simulasi Penuh · ${lv.runsPerCandidate}×/kandidat)</b>${lv.rankChanged ? ' · urutan disesuaikan dari penyaringan awal' : ''}</div>
      <div class="tbl-wrap"><table style="font-size:10.5px"><thead><tr><th>#</th><th>Formasi &amp; Gaya</th><th>Win%</th><th>xPts</th><th>🟥</th><th>Energi</th></tr></thead><tbody>${lvTop.map((r, i) => `<tr class="${i === 0 ? 'hl-user' : ''}" style="cursor:pointer" onclick="selectUniversalMcCandidate('${escJs(r.formation)}')"><td><b>#${i + 1}</b></td><td><b>${esc(fmtForm(r.formation))}</b> · ${esc(r.style)} <span class="c-muted">${esc(r.marking)}</span></td><td class="mono"><b class="c-green">${r.winPct}%</b> <span class="c-muted">(${r.dpWinPct}%)</span></td><td class="mono"><b>${r.xPts}</b></td><td class="mono">${r.redPct}%</td><td class="mono">${r.avgEndEnergy != null ? r.avgEndEnergy + '%' : '-'}</td></tr>`).join('')}</tbody></table></div>
    </div>` : '';
  const extraCompareHtml = (mkRows.length || stRows.length) ? `
    <div class="grid g2" style="gap:8px;margin-top:8px">
      ${mkRows.length ? `<div class="tbl-wrap"><table style="font-size:10.5px"><thead><tr><th>Marking</th><th>Win%</th><th>xPts</th><th>xG</th><th>🟥</th></tr></thead><tbody>${mkRows.map(m => `<tr class="${m.marking === hero.marking ? 'hl-user' : ''}"><td><b>${esc(m.marking)}</b>${m.marking === hero.marking ? ' ✓' : ''}</td><td class="mono c-green"><b>${m.winPct}%</b></td><td class="mono"><b>${m.xPts}</b></td><td class="mono">${m.xGF}–${m.xGA}</td><td class="mono">${m.redPct}%</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${stRows.length ? `<div class="tbl-wrap"><table style="font-size:10.5px"><thead><tr><th>Play Style</th><th>Line/Pass</th><th>Win%</th><th>xPts</th><th>🟥</th></tr></thead><tbody>${stRows.map((s, i) => `<tr class="${i === 0 ? 'hl-user' : ''}"><td><b>${esc(s.style)}</b> <span class="c-muted mono">${Math.round((s.styleFit || 1) * 100)}%</span></td><td class="mono c-muted">${esc(s.lineLabel)}/${esc(s.passLabel)}·${s.focus === 'Wings' ? 'W' : 'C'}</td><td class="mono c-green"><b>${s.winPct}%</b></td><td class="mono"><b>${s.xPts}</b></td><td class="mono">${s.redPct}%</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div>` : '';

  const hdr = `<thead><tr>
    <th># · Formasi &amp; Fit</th><th>Setting Terpilih</th><th>Win%</th><th>xPts</th>
    <th class="col-hide-mob">Lemah</th><th>Sepadan</th><th class="col-hide-mob">Kuat</th><th class="col-hide-mob">xG</th>
  </tr></thead>`;

  el.innerHTML = `
    ${D.meta?.xiForeignRule ? '' : '<div class="alert-item mb-8"><span class="badge b-warn">KUOTA ASING PERLU DICEK</span><div>Perbandingan memakai perkiraan karena aturan edisi atau divisi belum terverifikasi.</div></div>'}
    <div class="rec-hero">
      <div class="rec-hero-kicker">
        <span class="badge b-good">✓ REKOMENDASI UTAMA</span>
        <span>${hasFullSim ? 'Teruji simulasi penuh' : 'Simulasi lintas lawan'}</span>
      </div>
      <div class="rec-hero-top">
        <div>
          <div class="rec-hero-form mono">${esc(fmtForm(hero.formation))}</div>
          <div class="rec-hero-sub">${esc(hero.style)} · Marking ${esc(hero.marking)}${hero.falseNine ? ` · F9 ${esc(hero.falseNine.name)}` : ''}</div>
        </div>
        ${fitBadgeHtml(hero.fitTier, hero.fitLabel, hero.fitPct)}
      </div>
      <div class="rec-hero-tags">
        <span class="badge b-muted">Garis ${esc(hero.lineLabel)}</span>
        <span class="badge b-muted">Umpan ${esc(hero.passLabel)}</span>
        <span class="badge b-muted">${focusLbl}</span>
        ${ordersCnt > 0 && hasFullSim ? `<span class="badge b-good">${ordersCnt} Order Aktif</span>` : ''}
        ${verdict && !hasFullSim ? `<span class="badge ${getMcVerdictBadgeClass(verdict)}">${esc(verdict.label)}</span>` : ''}
      </div>
      <div class="rec-kpi-row mono">
        <div class="rec-kpi"><b class="c-green">${Math.round(hero.winPct)}%</b><span>Peluang Menang</span></div>
        <div class="rec-kpi"><b>${Number(hero.xPts || 0).toFixed(2)}</b><span>Rata-rata Poin</span></div>
        <div class="rec-kpi"><b class="${kpi3Cls}">${kpi3Val}</b><span>${kpi3Lbl}</span></div>
      </div>
      <div class="rec-why">💡 ${whyText}</div>
      <div class="rec-cta-row">
        <button type="button" class="btn btn-green" onclick="selectUniversalMcCandidate('${escJs(hero.formation)}')">⚽ Pasang Formasi Ini</button>
        <button type="button" class="btn" onclick="openMcWhyModal('${escJs(hero.formation)}')">Kenapa?</button>
      </div>
    </div>
    ${altHtml}
    <details class="rec-det-clean" ${scKey !== 'all' ? 'open' : ''}>
      <summary><span>Lihat rincian &amp; perbandingan Top 5</span></summary>
      <div class="rec-det-body">
        <div class="c-muted" style="font-size:11px;margin-bottom:6px">Perbandingan memakai lawan sintetis lemah, sepadan, dan kuat secara kandang &amp; tandang (${res.totalMatches.toLocaleString('id-ID')} laga · ${res.elapsedMs}ms). Untuk laga spesifik gunakan War Room.</div>
        ${scBarHtml}
        ${lvTableHtml}
        ${extraCompareHtml}
        ${verdict ? `<div class="pd-verdict-box" style="margin-top:8px">${esc(verdict.reason)}</div>` : ''}
        ${best.winInterval95 ? `<div class="c-muted" style="font-size:11px;margin-top:4px">Rentang sampling kira-kira 95%: ${best.winInterval95.low}–${best.winInterval95.high}% (${best.winInterval95.n} validasi). Belum mencakup kesalahan model atau bias seleksi.</div>` : ''}
        ${res.comparison ? `<div class="c-muted" style="font-size:11px">Selisih Win ${esc(fmtForm(res.comparison.first))} vs ${esc(fmtForm(res.comparison.second))}: ${res.comparison.delta} poin. ${res.comparison.low == null ? 'Rentang belum stabil.' : `Rentang 95%: ${res.comparison.low} s.d. ${res.comparison.high} poin.`}</div>` : ''}
        ${greatNote}
        ${sectorNote}
        <div class="tbl-wrap" style="margin-top:8px"><table style="font-size:11px">${hdr}<tbody>${topRows.map(rowHtml).join('')}</tbody></table></div>
        ${restRows.length ? `<details class="glossary-inline" style="margin-top:6px"><summary>Lihat peringkat #13–#${rows.length} (termasuk 4-2-4 &amp; formasi sisanya) ▼</summary><div class="tbl-wrap" style="margin-top:6px"><table style="font-size:11px">${hdr}<tbody>${restRows.map((r, i) => rowHtml(r, i + 12)).join('')}</tbody></table></div></details>` : ''}
      </div>
    </details>`;
}

function selectUniversalMcCandidate(fk) {
  const result = tab3McCache[tab3McActiveKey];
  const row = result && result.rows && result.rows.find(r => r.formation === fk);
  selectFormationFromTable(fk, row && row.simulatedXi);
}

function runTab3UniversalMC(iterOverride) {
  if (iterOverride) tab3McIter = Number(iterOverride) || 400;
  const n = tab3McIter;
  ['400', '1000', '2000'].forEach(k => {
    const b = document.getElementById('t3-mc-n' + k);
    if (b) b.className = Number(k) === n ? 'btn btn-sm btn-green' : 'btn btn-sm';
  });
  const el = document.getElementById('t3-mc-body');
  if (!el || !D || !Array.isArray(D.roster) || !D.roster.length) return;
  const roster = slimRosterForMc();
  const rawAct = (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw) ? D.meta.activeFormationRaw : null;
  const options = {
    iterationsPerForm: n,
    foreignCap: D.meta?.foreignCap ?? 7,
    foreignRule: D.meta?.xiForeignRule || null,
    userCountry: (D.meta && D.meta.country) || '',
    repLevel: (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3,
    rotationMode: xiMode === 'rot',
    activeFormationRaw: rawAct,
    captainId: D.lastLineup?.captainId || null,
    marking: 'Very Heavy',
    realScale: Boolean(D.meta && D.meta.realScale),
    fieldCurve: (D.meta && D.meta.fieldCurve) || 1,
    matchOrders: Array.isArray(D.matchOrders) ? D.matchOrders : [],
  };
  const cacheKey = JSON.stringify([roster, options]);
  const dataRef = D;
  const myId = ++tab3McRunId;
  tab3McActiveKey = cacheKey;
  const publishMcSnap = (resObj) => {
    const bestRow = resObj && (resObj.bestOverall || resObj.best);
    if (!bestRow) return;
    const lv = resObj && resObj.lancesVerification;
    const lvTop = (lv && Array.isArray(lv.top5) && lv.top5.length) ? lv.top5 : [];
    const winLv = lvTop[0] || null;
    const allRows = Array.isArray(resObj.rows) ? resObj.rows : [];
    const winBase = (winLv && allRows.find(r => r.formation === winLv.formation)) || bestRow;
    const syncedBest = winLv ? Object.assign({}, winBase, {
      formation: winLv.formation,
      bestStyle: winLv.style,
      bestMarking: winLv.marking,
      bestLineLabel: winLv.lineLabel,
      bestPassLabel: winLv.passLabel,
      bestFocus: winLv.focus,
      winPct: winLv.winPct,
      drawPct: winLv.drawPct,
      lossPct: winLv.lossPct,
      xPts: winLv.xPts,
      redPct: winLv.redPct,
      avgEndEnergy: winLv.avgEndEnergy,
      dpWinPct: winLv.dpWinPct,
      dpRank: winLv.dpRank,
      verifiedFullSim: true,
      ordersApplied: lv.ordersApplied || 0,
    }) : bestRow;
    const tac = window.LFEngine && LFEngine.tactics;
    tab3LatestMcSnapshot = {
      signature: tac && tac.buildSkillContextSignature ? tac.buildSkillContextSignature(dataRef) : '',
      cacheKey,
      rotationMode: Boolean(options.rotationMode),
      best: syncedBest,
      dpBest: bestRow,
      lancesVerification: lv || null,
      rows: allRows.slice(0, 8),
      comparison: resObj.comparison || null,
      comparisonVerdict: resObj.comparisonVerdict || null,
      scenarioBest: resObj.scenarioBest || null,
      iterationsPerForm: resObj.iterationsPerForm || n,
      totalMatches: resObj.totalMatches || 0,
      elapsedMs: resObj.elapsedMs || 0,
    };
    if (window.LFStorage && typeof window.LFStorage.saveMcCache === 'function' && dataRef && dataRef.meta) {
      const pKey = `${dataRef.meta.userId || 'u'}_${dataRef.meta.currentDate || 'd'}_${options.rotationMode ? 'rot' : 'best'}`;
      window.LFStorage.saveMcCache('univ', pKey, {
        cacheKey,
        signature: tab3LatestMcSnapshot.signature,
        snapshot: tab3LatestMcSnapshot,
        result: resObj,
      }).catch(() => {});
    }
    const trEl = document.getElementById('t4-training');
    if (trEl && trEl.innerHTML.trim() && typeof renderTrainingAudit === 'function') {
      try { renderTrainingAudit(); } catch (_) {}
    }
    if (typeof renderPlanHome === 'function') {
      try { renderPlanHome(); } catch (_) {}
    }
  };
  if (tab3McCache[cacheKey]) {
    tab3McRunning = false;
    publishMcSnap(tab3McCache[cacheKey]);
    renderTab3UniversalMcResult(tab3McCache[cacheKey]);
    return;
  }
  const runner = window.LFQuantRunner;
  if (!runner) {
    tab3McRunning = false;
    el.innerHTML = '<div class="c-muted">Modul Quant Monte Carlo belum dimuat.</div>';
    if (typeof renderPlanHome === 'function') { try { renderPlanHome(); } catch (_) {} }
    return;
  }
  tab3McRunning = true;
  if (typeof renderPlanHome === 'function') {
    try { renderPlanHome(); } catch (_) {}
  }
  el.innerHTML = `<div class="c-muted mono" style="padding:8px 0">⏳ Menjalankan simulasi Monte Carlo Universal (${n}×/formasi di Web Worker)...</div>`;
  runner.run('runUniversalFormationMonteCarlo', roster, options).then(res => {
    if (myId !== tab3McRunId || D !== dataRef) return;
    tab3McRunning = false;
    tab3McCache[cacheKey] = res;
    publishMcSnap(res);
    renderTab3UniversalMcResult(res);
  }).catch(err => {
    if (myId === tab3McRunId && D === dataRef) {
      tab3McRunning = false;
      if (el) el.innerHTML = `<div class="c-amber">Gagal menjalankan Monte Carlo Universal: ${esc((err && err.message) || err)}</div>`;
      if (typeof renderPlanHome === 'function') { try { renderPlanHome(); } catch (_) {} }
    }
  });
}

function hydrateTab3McCache() {
  if (!D || !D.meta || !window.LFStorage || typeof window.LFStorage.getMcCache !== 'function') return;
  const dataRef = D;
  const rotTag = xiMode === 'rot' ? 'rot' : 'best';
  const pKey = `${D.meta.userId || 'u'}_${D.meta.currentDate || 'd'}_${rotTag}`;
  const tac = window.LFEngine && LFEngine.tactics;
  const curSig = (tac && typeof tac.buildSkillContextSignature === 'function') ? tac.buildSkillContextSignature(D) : '';
  window.LFStorage.getMcCache('univ', pKey).then(rec => {
    if (D !== dataRef || tab3McRunning || tab3LatestMcSnapshot) return;
    const pl = rec && rec.payload;
    if (!pl || !pl.result || !pl.snapshot) return;
    if (curSig && pl.signature && pl.signature !== curSig) return;
    tab3McActiveKey = pl.cacheKey || 'hydrated';
    tab3McCache[tab3McActiveKey] = pl.result;
    tab3LatestMcSnapshot = pl.snapshot;
    renderTab3UniversalMcResult(pl.result);
    if (typeof renderPlanHome === 'function') {
      try { renderPlanHome(); } catch (_) {}
    }
    const trEl = document.getElementById('t4-training');
    if (trEl && trEl.innerHTML.trim() && typeof renderTrainingAudit === 'function') {
      try { renderTrainingAudit(); } catch (_) {}
    }
  }).catch(() => {});
}

// ==================== RENDER TAB 3: LAPANGAN, DUAL XI & RUANG GANTI (v8.2.2) ====================
function initTab3() {
  const sel = document.getElementById('t3-form-select');
  const rawAct = (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw) ? D.meta.activeFormationRaw : null;
  const initFk = rawAct || (D.meta && D.meta.activeFormation) || '4-3-3';
  if (sel) {
    const keys = [...Object.keys(D.formations || {})];
    if (rawAct && !keys.includes(rawAct)) keys.unshift(rawAct);
    sel.innerHTML = keys.map(f => {
      const sp = (window.LFEngine && LFEngine.tactics && LFEngine.tactics.resolveFormationSpec)
        ? LFEngine.tactics.resolveFormationSpec(f)
        : null;
      const md = sp ? { atkMod: sp.atkMod, defMod: sp.defMod } : FORMATION_MODS[f];
      const mStr = md ? ` (A${fmtMod(md.atkMod)}/D${fmtMod(md.defMod)})` : '';
      return `<option value="${esc(f)}" ${f === initFk ? 'selected' : ''}>${esc(fmtForm(f))}${mStr}</option>`;
    }).join('');
  }
  renderTab3Pitch();
  renderFormCompareTable();
  renderMoodTable();
  const mcBody = document.getElementById('t3-mc-body');
  if (mcBody) mcBody.innerHTML = '';
  hydrateTab3McCache();

  const recEl = document.getElementById('t3-recent-tbl');
  if (recEl) {
    recEl.innerHTML = `<thead><tr><th>Tgl</th><th>Lawan &amp; Kompetisi</th><th>Skor</th><th>Venue</th></tr></thead><tbody>` +
      (D.recentMatches && D.recentMatches.length ? D.recentMatches.map(m => {
        const hasScore = (m.gf !== null && m.gf !== undefined && m.ga !== null && m.ga !== undefined);
        const cls = !hasScore ? 'b-muted' : (m.gf > m.ga ? 'b-good' : (m.gf < m.ga ? 'b-crit' : 'b-warn'));
        const scTxt = hasScore ? `${m.gf} - ${m.ga}` : (m.rev > 0 ? fmtM(m.rev) : (m.att ? m.att.toLocaleString('id-ID') + ' org' : '-'));
        return `<tr><td class="mono">${esc(m.date)}</td><td><b>${esc(m.opp)}</b> <span class="c-muted" style="font-size:10px">(${esc(m.comp)})</span></td><td><span class="badge ${cls} mono">${scTxt}</span></td><td>${m.home ? '🏠 Kandang' : '✈️ Tandang'}</td></tr>`;
      }).join('') : '<tr><td colspan="4" class="c-muted">Belum ada catatan laga.</td></tr>') + `</tbody>`;
  }
}

function ensureFormSelectOption(fk) {
  const sel = document.getElementById('t3-form-select');
  const key = String(fk || '').trim();
  if (!sel || !key) return;
  if (!Array.from(sel.options).some(o => o.value === key)) {
    const sp = (window.LFEngine && LFEngine.tactics && LFEngine.tactics.resolveFormationSpec)
      ? LFEngine.tactics.resolveFormationSpec(key)
      : null;
    const mStr = sp ? ` (A${fmtMod(sp.atkMod)}/D${fmtMod(sp.defMod)})` : '';
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = `${fmtForm(key)}${mStr}`;
    sel.insertBefore(opt, sel.firstChild);
  }
}

function setXiMode(m) {
  xiMode = m;
  const bBest = document.getElementById('xi-mode-best');
  const bRot = document.getElementById('xi-mode-rot');
  if (bBest) bBest.className = m === 'best' ? 'btn btn-green' : 'btn';
  if (bRot) bRot.className = m === 'rot' ? 'btn btn-green' : 'btn';
  renderTab3Pitch();
  renderFormCompareTable();
  runTab3UniversalMC();
}

function onFormationChange() {
  setTab3SimXi(null, null, null);
  renderTab3Pitch();
  renderFormCompareTable();
}

function selectFormationFromTable(fk, simulatedXi = null) {
  setTab3SimXi(fk, xiMode, simulatedXi);
  ensureFormSelectOption(fk);
  const sel = document.getElementById('t3-form-select');
  if (sel) sel.value = fk;
  renderTab3Pitch();
  renderFormCompareTable();
  const pitch = document.getElementById('t3-pitch');
  if (pitch && pitch.scrollIntoView) {
    pitch.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showToast(`Lapangan diperbarui ke formasi ${fmtForm(fk)}`);
}

function computeLiveFormCompare(rotMode) {
  const keys = [...Object.keys(D.formations || {})];
  const rawAct = (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw) ? D.meta.activeFormationRaw : null;
  if (rawAct && !keys.includes(rawAct)) keys.push(rawAct);
  const sel = document.getElementById('t3-form-select');
  const curSel = sel ? sel.value : '';
  if (curSel && curSel.includes('~') && !keys.includes(curSel)) keys.push(curSel);
  const rows = keys.map(fk => {
    const res = solveBestXiJS(fk, rotMode);
    const md = (res.atkMod !== undefined) ? { atkMod: res.atkMod, defMod: res.defMod } : (FORMATION_MODS[res.baseFormation || fk] || { atkMod: 0, defMod: 0 });
    return {
      formation: fk,
      baseFormation: res.baseFormation || fk.split('~')[0],
      isCustom: Boolean(res.isCustom || String(fk).includes('~')),
      avgScore: res.avg,
      totalScore: res.tot,
      sectors: res.sectors || { GK: 0, DEF: 0, MID: 0, ATK: 0 },
      engineSectors: res.engineSectors || res.sectors || { GK: 0, DEF: 0, MID: 0, ATK: 0 },
      chemistry: res.chemistry !== undefined ? res.chemistry : 100,
      foreignCount: res.fCnt,
      wrongFootCount: res.wfCnt,
      atkMod: md.atkMod,
      defMod: md.defMod,
      falseNine: res.falseNine,
      hasFormationBug: Boolean(res.hasFormationBug),
      formationBugInfo: res.formationBugInfo || null,
    };
  });
  rows.sort((a, b) => {
    if (a.hasFormationBug !== b.hasFormationBug) return a.hasFormationBug ? 1 : -1;
    return b.totalScore - a.totalScore;
  });
  if (window.LFEngine && LFEngine.tactics && typeof LFEngine.tactics.attachFormationFitTiers === 'function') {
    LFEngine.tactics.attachFormationFitTiers(rows);
  }
  return rows;
}

function renderFormCompareTable() {
  const tbl = document.getElementById('t3-form-tbl');
  if (!tbl) return;
  const isRot = xiMode === 'rot';
  const sel = document.getElementById('t3-form-select');
  const clubActiveFk = (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw) ? D.meta.activeFormationRaw : D.meta.activeFormation;
  const curFk = sel ? sel.value : clubActiveFk;
  const rows = isRot ? computeLiveFormCompare(true) : ((D.formCompare && D.formCompare.length && (!curFk.includes('~') || D.formCompare.some(x => x.formation === curFk))) ? D.formCompare : computeLiveFormCompare(false));

  // Tombol 1-ketuk "✨ Pakai #1" jika formasi aktif bukan yang terkuat
  const bestSlot = document.getElementById('t3-best-form-slot');
  if (bestSlot && rows.length) {
    const topF = rows[0];
    if (topF.formation !== curFk) {
      bestSlot.innerHTML = `<button type="button" class="btn btn-sm btn-amber" onclick="selectFormationFromTable('${escJs(topF.formation)}')">✨ Skor XI tertinggi: ${esc(fmtForm(topF.formation))} · ${topF.avgScore}</button>`;
    } else {
      bestSlot.innerHTML = `<span class="badge b-good">🏆 Skor XI tertinggi aktif</span>`;
    }
  }

  const modeLbl = isRot ? 'Rotation XI' : 'Best XI';
  const hdrEl = document.getElementById('t3-form-title');
  if (hdrEl) hdrEl.textContent = `📊 ${rows.length} Formasi (Game Fit & Sektor • Mode ${modeLbl})`;

  tbl.innerHTML = `<thead><tr>
    <th>Formasi (Klik → Pitch)</th><th>Avg</th><th class="col-hide-mob">Chem</th><th>DEF</th><th>MID</th><th>ATK</th><th class="col-hide-mob">Asing</th><th class="col-hide-mob">FB-WF</th>
  </tr></thead><tbody>` +
    rows.map((f, idx) => {
      const isCur = f.formation === curFk;
      const isClub = f.formation === clubActiveFk;
      const isCust = Boolean(f.isCustom || String(f.formation).includes('~'));
      const bugTag = f.hasFormationBug
        ? `<span class="badge b-crit" style="margin-left:3px" title="${esc(tipFor('BUG343'))}">⚠ BUG -33% ATK</span>`
        : '';
      return `<tr class="${isCur ? 'hl-user' : ''}" style="cursor:pointer" onclick="selectFormationFromTable('${escJs(f.formation)}')">
        <td>
          <b>${idx === 0 ? '🏆 ' : ''}${esc(fmtForm(f.formation))}</b>
          ${fitBadgeHtml(f.fitTier, f.fitLabel, f.fitPct)}
          ${isCust ? '<span class="badge b-accent" style="margin-left:3px">CUSTOM</span>' : ''}
          ${isClub ? '<span class="badge b-info" style="margin-left:3px">Klub</span>' : ''}
          ${f.falseNine ? '<span class="badge b-accent" style="margin-left:3px">F9</span>' : ''}
          ${bugTag}
        </td>
        <td class="mono ${f.hasFormationBug ? 'c-red' : 'c-green'}"><b>${f.avgScore}</b></td>
        <td class="mono c-sky col-hide-mob">${f.chemistry ?? 100}%</td>
        <td class="mono">${f.sectors.DEF}</td>
        <td class="mono">${f.sectors.MID}</td>
        <td class="mono ${f.hasFormationBug ? 'c-red' : ''}">${f.sectors.ATK}${f.hasFormationBug ? ' (-33%)' : ''}</td>
        <td class="mono col-hide-mob">${f.foreignCount}/${f.starterForeignCap ?? D.meta.foreignCap}</td>
        <td class="mono col-hide-mob ${f.wrongFootCount ? 'c-amber' : 'c-green'}">${f.wrongFootCount}</td>
      </tr>`;
    }).join('') + `</tbody>`;
}

function getMoodActionAdvice(p) {
  if (p.raiseSore) return { txt: '⚠ raiseSore: Kecewa tolak naik gaji (UNHAPPY)', cls: 'b-crit' };
  if (p.injured) return { txt: '🏥 Istirahat Cedera (Kebal)', cls: 'b-muted' };
  if (p.roleSore) return { txt: '⚠ roleSore: Beri menit / tunggu reda', cls: 'b-crit' };
  if (p.mood === 'unhappy') {
    if (p.squadRank >= 12) return { txt: 'Set squadRole = Reserve (100% kebal!)', cls: 'b-warn' };
    return { txt: 'Mainkan starter / Rotation XI segera', cls: 'b-crit' };
  }
  if (p.moodImmune || p.moodTier === 0) return { txt: '✓ Kebal Unhappy', cls: 'b-good' };
  if (p.minPct < (p.reqPct + 5)) {
    return p.moodTier === 1
      ? { txt: 'Rawan: beri 1 laga di Rotation XI', cls: 'b-warn' }
      : { txt: 'Rawan: jaga jatah menit ≥25%', cls: 'b-warn' };
  }
  return { txt: '✓ Aman', cls: 'b-info' };
}

function renderMoodTable() {
  const roster = D.roster || [];
  const unhCnt = roster.filter(p => p.mood === 'unhappy').length;
  const riskCnt = roster.filter(p => !p.injured && p.mood !== 'unhappy' && p.moodTier > 0 && p.minPct < (p.reqPct + 5)).length;
  const immuneCnt = roster.filter(p => p.moodImmune || p.moodTier === 0).length;

  const mc = (D.cfg && D.cfg.MOOD_CFG) || (window.LFEngine && LFEngine.config && LFEngine.config.MOOD_CFG) || {};
  const natPct = Math.round((mc.starterQuota ?? 0.25) * 100);
  const expPct = Math.round((mc.explicitStarterQuota ?? 0.40) * 100);
  const subPct = Math.round((mc.youngQuota ?? 0.08) * 100);
  const hapTop = Math.round((mc.happyTop ?? 0.60) * 100);
  const hapSub = Math.round((mc.happySub ?? 0.35) * 100);
  const hapRes = Math.round((mc.happyRes ?? 0.15) * 100);
  const sumEl = document.getElementById('t3-mood-summary');
  if (sumEl) {
    sumEl.innerHTML = `
      <div class="t3-mini-strip" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:8px">
        <div class="t3-mini-card">
          <div class="kpi-lbl">Unhappy (≥${(D.cfg && D.cfg.LOCKER_UNHAPPY_MIN) || 4} = Penalti)</div>
          <div class="kpi-val mono ${unhCnt >= 4 ? 'c-red' : (unhCnt > 0 ? 'c-amber' : 'c-green')}">${unhCnt}</div>
          <div class="kpi-sub">${unhCnt >= 4 ? `Penalti -${D.meta.lockerHitPct}%!` : 'Aman (<4 org)'}</div>
        </div>
        <div class="t3-mini-card">
          <div class="kpi-lbl">Rawan Menit</div>
          <div class="kpi-val mono ${riskCnt > 0 ? 'c-amber' : 'c-green'}">${riskCnt}</div>
          <div class="kpi-sub">Dekat batas ${subPct}%/${natPct}%/${expPct}%</div>
        </div>
        <div class="t3-mini-card">
          <div class="kpi-lbl">Kebal (Reserve)</div>
          <div class="kpi-val mono c-sky">${immuneCnt}</div>
          <div class="kpi-sub">0% risiko unhappy</div>
        </div>
      </div>
      <div class="c-muted" style="font-size:11px">Kuota bytecode #22134 (aktif setelah ≥${mc.minGames || 6} laga): <b>${natPct}%</b> Natural Top-11 <code>auto</code> (1 GK + 10 Outfield, &gt;19th) · <b>${expPct}%</b> hanya bila <code>role=starter</code> / <code>roleSore</code> · <b>${subPct}%</b> <code>rotation</code> / Cadangan #12–#18 (&gt;19th). Status <b class="c-green">HAPPY</b> bila ≥${hapTop}% (Top-11) / ≥${hapSub}% (Sub) / ≥${hapRes}% (Res). Usia ≤19th (auto) &amp; <code>reserve</code> kebal 0%!</div>`;
  }

  const sumHdr = document.getElementById('t3-mood-sum-hdr');
  const moodDet = document.getElementById('t3-mood-details');
  const lockerHitPct = Number((D.meta && D.meta.lockerHitPct) || 0);
  if (sumHdr) {
    const mBCls = (lockerHitPct > 0 || unhCnt >= 4) ? 'b-crit' : (unhCnt > 0 || riskCnt > 0 ? 'b-warn' : 'b-good');
    const mBTxt = lockerHitPct > 0 ? `Penalti -${lockerHitPct}%!` : (unhCnt > 0 ? `${unhCnt} Unhappy` : '✓ Ruang Ganti Aman');
    sumHdr.innerHTML = `
      <span style="font-size:15px;font-weight:800">😠 Radar Ruang Ganti v1.2.0 <span class="badge ${mBCls}">${mBTxt}</span></span>
      <span class="c-muted mono" style="font-size:11px">Rawan ${riskCnt} · Kebal ${immuneCnt} ▼</span>`;
  }
  if (moodDet && !moodDet.dataset.userToggled) {
    if (unhCnt >= 3 || lockerHitPct > 0) moodDet.setAttribute('open', '');
    else moodDet.removeAttribute('open');
  }

  const mRows = [...roster].sort(
    (a, b) => (a.mood === 'unhappy' ? -1 : 1) - (b.mood === 'unhappy' ? -1 : 1) || (b.minsDeficit || 0) - (a.minsDeficit || 0) || b.moodTier - a.moodTier || a.minPct - b.minPct
  );
  const tbl = document.getElementById('t3-mood-tbl');
  if (tbl) {
    tbl.innerHTML = `<thead><tr><th>Pemain &amp; Mood</th><th>Saran Aksi v9</th><th>Kuota Menit</th><th class="col-hide-mob">Target &amp; Defisit</th><th class="col-hide-mob">Role v9</th><th class="col-hide-mob">Pos</th></tr></thead><tbody>` +
      mRows.map(p => {
        const mCls = p.mood === 'unhappy' ? 'b-crit' : (p.mood === 'happy' ? 'b-good' : ((p.nearQuota || p.mood === 'warn') ? 'b-warn' : 'b-info'));
        const adv = getMoodActionAdvice(p);
        const defTxt = (!p.moodImmune && p.minsDeficit > 0)
          ? `<div class="c-amber" style="font-size:10px">-${p.minsDeficit}m (~${p.gamesDeficit} lg)</div>`
          : `<div class="c-muted" style="font-size:10px">${p.minsNow || 0}/${p.minsReq || 0}m</div>`;
        return `<tr>
          <td>
            <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a>
            <div class="inline-sticky-meta">
              <span class="badge ${mCls}">${p.mood.toUpperCase()}</span>
              ${p.roleSore ? '<span class="badge b-crit">roleSore!</span>' : ''}
              ${p.raiseSore ? '<span class="badge b-crit">raiseSore!</span>' : ''}
            </div>
          </td>
          <td><span class="badge ${adv.cls}">${esc(adv.txt)}</span></td>
          <td>${minutesQuotaBarHtml(p.minPct, p.reqPct, p.mood)}</td>
          <td class="mono col-hide-mob"><b>${p.reqPct}%</b>${defTxt}</td>
          <td class="col-hide-mob"><span class="badge ${(p.roleSore || p.raiseSore) ? 'b-crit' : 'b-muted'}">${esc(p.moodReason)}</span></td>
          <td class="col-hide-mob"><b>${fmtPos(p.pos)}</b></td>
        </tr>`;
      }).join('') + `</tbody>`;
  }
}

function computeOfficialPitchLayout(fkStr, xi) {
  const fk = String(fkStr || '').split('~')[0];
  const ATK_WING_FORMS = new Set([
    '4-3-3', '4-3-3 def.', '4-3-3 ofe.', '4-2-4',
    '4-3-3 Tiki', '4-3-3 Total', '4-2-1-3 Gegen',
    '4-2-4 Joga', '4-3-3 Tridente', '3-2-2-3 WM',
    '3-3-4', '5-2-3',
  ]);
  const MA_SA_Y_MAP = { '3-4-2-1': 165, '3-2-4-1': 170 };
  const norm = s => (s === 'V' ? 'VOL' : (s === 'MO' ? 'MA' : (s === 'A' ? 'ATA' : ((s === 'Z' || s === 'ZAG') ? 'ZD' : s))));

  const list = Array.isArray(xi) ? xi : [];
  let defCnt = 0, cbCnt = 0, volCnt = 0, mcCnt = 0, maCnt = 0, saCnt = 0, ataCnt = 0;
  for (const a of list) {
    const p = norm(a.slot);
    if (p === 'ZD' || p === 'ZE' || p === 'LD' || p === 'LE' || p === 'LAT') defCnt++;
    if (p === 'ZD' || p === 'ZE') cbCnt++;
    if (p === 'VOL') volCnt++;
    if (p === 'MC') mcCnt++;
    if (p === 'MA') maCnt++;
    if (p === 'SA') saCnt++;
    if (p === 'ATA') ataCnt++;
  }
  const maSaY = (maCnt === 1 && saCnt === 1 && MA_SA_Y_MAP[fk]) ? MA_SA_Y_MAP[fk] : null;
  const seen = {};
  let cbIdx = 0;

  const placed = list.map(a => {
    const pos = norm(a.slot);
    seen[pos] = (seen[pos] || 0) + 1;
    const k = seen[pos];
    let side = null;
    if (pos === 'ZD' || pos === 'ZE') {
      cbIdx++;
      if (a.ruleId === 4) side = null;
      else if (a.ruleId === 3) side = 'E';
      else if (a.ruleId === 2) side = 'D';
      else if (pos === 'ZE') side = 'E';
      else if (pos === 'ZD') side = 'D';
      else side = null;
    }

    let x = 150, y = 250;
    if (pos === 'G') {
      x = 150; y = 415;
    } else if (pos === 'LE') {
      x = 25; y = defCnt >= 5 ? 295 : 350;
    } else if (pos === 'LD') {
      x = 275; y = defCnt >= 5 ? 295 : 350;
    } else if (pos === 'ZD' || pos === 'ZE') {
      if (cbCnt <= 2) {
        y = 355;
        if (side === 'E') x = 105;
        else if (side === 'D') x = 195;
        else x = cbIdx === 1 ? 105 : 195;
      } else if (side === 'D') {
        x = fk === '3-6-1' ? 234 : (defCnt >= 5 ? 230 : 215);
        y = defCnt >= 5 ? 360 : 345;
      } else if (side === 'E') {
        x = fk === '3-6-1' ? 66 : (defCnt >= 5 ? 70 : 85);
        y = defCnt >= 5 ? 360 : 345;
      } else {
        x = 150;
        y = defCnt >= 5 ? 360 : 355;
      }
    } else if (pos === 'VOL') {
      if (volCnt === 1) {
        x = (fk === '3-4-2-1' && mcCnt === 1) ? 110 : 150;
        y = fk === '4-3-1-2' ? 278 : 280;
      } else if (volCnt === 2) {
        x = k === 1 ? 110 : 190;
        y = fk.startsWith('3-2-') ? 262 : (fk === '3-6-1' ? 272 : 285);
      } else {
        x = k === 1 ? 75 : (k === 2 ? 150 : 225);
        y = 280;
      }
    } else if (pos === 'MC') {
      if (mcCnt === 1) {
        x = fk === '3-4-2-1' ? 190 : 150;
        y = fk === '3-4-2-1' ? 270 : 220;
      } else if (mcCnt === 2) {
        x = k === 1 ? 105 : 195;
        y = fk === '4-3-1-2' ? 205 : 225;
      } else {
        x = k === 1 ? 75 : (k === 2 ? 150 : 225);
        y = 225;
      }
    } else if (pos === 'MA') {
      if (maSaY) {
        x = 100; y = maSaY;
      } else if (maCnt === 1) {
        x = 150; y = 185;
      } else if (maCnt === 2) {
        x = k === 1 ? 100 : 200;
        y = fk === '3-6-1' ? 122 : 190;
      } else {
        x = k === 1 ? 75 : (k === 2 ? 150 : 225);
        y = 185;
      }
    } else if (pos === 'PE' || pos === 'PD') {
      x = pos === 'PE' ? (fk === '3-6-1' ? 62 : 30) : (fk === '3-6-1' ? 240 : 270);
      const isAtkWing = (a.sectorCode === 'A') || ATK_WING_FORMS.has(fk);
      if (isAtkWing) y = 135;
      else if (fk === '3-2-4-1') y = 200;
      else if (fk === '3-6-1') y = 196;
      else if (defCnt <= 3) y = 255;
      else y = 205;
    } else if (pos === 'ME' || pos === 'MD') {
      x = pos === 'ME' ? 30 : 270;
      y = 215;
    } else if (pos === 'SA') {
      if (maSaY) {
        x = 200; y = maSaY;
      } else {
        x = saCnt >= 2 ? (k === 1 ? 110 : 190) : (ataCnt === 1 ? 120 : 150);
        y = (saCnt === 1 && ataCnt === 1) ? 126 : (fk === '4-3-1-2' ? 128 : 130);
      }
    } else if (pos === 'ATA') {
      if (ataCnt === 1) {
        x = (saCnt === 1 && !maSaY) ? 180 : 150;
        y = saCnt === 1 ? 80 : (fk === '3-6-1' ? 50 : 85);
      } else if (ataCnt === 2) {
        if (fk === '4-3-1-2') { x = k === 1 ? 100 : 200; y = 55; }
        else { x = k === 1 ? 110 : 190; y = 90; }
      } else {
        x = k === 1 ? 75 : (k === 2 ? 150 : 225);
        y = 85;
      }
    }

    const isWildcard = Boolean(a.wildcard || ((a.ruleId === 10 || a.ruleId === 17) && a.sectorCode === 'M'));
    let slotLabel;
    if (pos === 'PE' || pos === 'PD') {
      slotLabel = y >= 245 ? (pos === 'PE' ? 'LWB' : 'RWB') : (y >= 180 ? (pos === 'PE' ? 'LM' : 'RM') : (pos === 'PE' ? 'LW' : 'RW'));
    } else if (pos === 'LE' || pos === 'LD') {
      slotLabel = defCnt >= 5 ? (pos === 'LE' ? 'LWB' : 'RWB') : (pos === 'LE' ? 'LB' : 'RB');
    } else if (pos === 'ZD' || pos === 'ZE') {
      if (cbCnt >= 3 && side === null) slotLabel = 'CB';
      else if (side === 'E') slotLabel = 'LCB';
      else if (side === 'D') slotLabel = 'RCB';
      else slotLabel = (typeof fmtPos === 'function') ? fmtPos(a.slot) : a.slot;
    } else {
      slotLabel = (typeof fmtPos === 'function') ? fmtPos(a.slot) : a.slot;
    }

    const xPct = Math.max(12, Math.min(88, +((x / 300) * 100).toFixed(1)));
    const yPct = Math.max(8.5, Math.min(92, +((y / 450) * 100).toFixed(1)));
    return { a, pos, xPct, yPct, slotLabel, isWildcard };
  });

  // Gentle anti-overlap pass so no cards collide on narrow mobile screens
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const p1 = placed[i], p2 = placed[j];
        const dx = Math.abs(p1.xPct - p2.xPct);
        const dy = Math.abs(p1.yPct - p2.yPct);
        if (dx < 16 && dy < 10.5) {
          const shift = (10.5 - dy) / 2;
          const top = p1.yPct <= p2.yPct ? p1 : p2;
          const bot = p1.yPct <= p2.yPct ? p2 : p1;
          top.yPct = Math.max(8.5, +(top.yPct - shift).toFixed(1));
          bot.yPct = Math.min(92, +(bot.yPct + shift).toFixed(1));
          if (top.pos === 'G') top.yPct = Math.max(90, top.yPct);
          if (bot.pos === 'G') bot.yPct = Math.max(90, bot.yPct);
        }
      }
    }
  }
  return placed;
}

function renderTab3Pitch() {
  const sel = document.getElementById('t3-form-select');
  const clubActiveFk = (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw) ? D.meta.activeFormationRaw : D.meta.activeFormation;
  const fk = sel ? sel.value : clubActiveFk;
  const isRot = (xiMode === 'rot');
  const simXi = tab3SimXi && tab3SimXi.formation === fk && tab3SimXi.mode === xiMode
    && tab3SimXi.dataRef === D ? tab3SimXi.xi : null;
  const res = solveBestXiJS(fk, isRot, simXi);
  const bestRef = isRot ? solveBestXiJS(fk, false) : res;
  const md = (res.atkMod !== undefined) ? { atkMod: res.atkMod, defMod: res.defMod } : (FORMATION_MODS[res.baseFormation || fk] || { atkMod: 0, defMod: 0 });

  const bestIds = new Set(bestRef.xi.map(a => a.p.id));
  const rotIds = new Set(res.xi.map(a => a.p.id));
  const rotInPlayers = isRot ? res.xi.filter(a => !bestIds.has(a.p.id)).map(a => a.p) : [];
  const rotOutPlayers = isRot ? bestRef.xi.filter(a => !rotIds.has(a.p.id)).map(a => a.p) : [];
  const rotInSet = new Set(rotInPlayers.map(p => p.id));

  const diffEl = document.getElementById('t3-rot-diff');
  if (diffEl) {
    const fNote = (CFG && CFG.FORMATION_NOTES && CFG.FORMATION_NOTES[res.baseFormation || fk]) || '';
    const foreignBanner = res.foreignRuleScope === 'nationality-cap-approximation'
      ? '<div class="alert-item mb-8"><span class="badge b-warn">ATURAN ASING PERLU DICEK</span><div>Kuota memakai pendekatan nasionalitas. Pengecualian kompetisi dan kewarganegaraan kedua belum dipastikan.</div></div>' : '';
    const validityBanner = res.valid === false
      ? `<div class="alert-item CRITICAL mb-8"><span class="badge b-crit">XI BELUM LENGKAP</span><div>Slot kosong: ${esc((res.missingSlots || []).map(x => fmtPos(x.slot)).join(', '))}. Periksa kiper, ketersediaan dan kuota.</div></div>`
      : '';
    const bugBanner = res.hasFormationBug && res.formationBugInfo
      ? `<div class="alert-item CRITICAL mb-8"><span class="badge b-crit">BUG 3-4-3 (#34992)</span><div style="font-size:11px"><b>${esc(res.formationBugInfo.title)}:</b> ${esc(res.formationBugInfo.desc)}</div></div>`
      : (fNote ? `<div class="alert-item mb-8" style="border-color:rgba(56,189,248,.45)"><span class="badge b-info">CATATAN 4-2-4</span><div style="font-size:11px">${esc(fNote)}</div></div>` : '');
    if (isRot) {
      if (rotInPlayers.length) {
        const pairs = rotInPlayers.map((pin, idx) => {
          const pout = rotOutPlayers[idx];
          const inHtml = `<a class="clickable-name c-purple" onclick="openPlayerDrawer('roster','${escJs(pin.id)}')"><b>${esc(pin.name)} ↑</b></a> (${pin.energy}%)`;
          const outHtml = pout ? ` ⇄ <a class="clickable-name c-muted" onclick="openPlayerDrawer('roster','${escJs(pout.id)}')">${esc(pout.name)} ↓</a> (${pout.energy}%)` : '';
          return inHtml + outHtml;
        }).join(' &nbsp;·&nbsp; ');
        diffEl.innerHTML = validityBanner + foreignBanner + bugBanner + `<div class="rot-diff-banner">
          <b>🔄 Diff Rotation XI (${rotInPlayers.length} dirotasi • Skor ${bestRef.avg} → ${res.avg}):</b><br/>
          <div style="margin-top:3px">${pairs}</div>
        </div>`;
      } else {
        diffEl.innerHTML = validityBanner + foreignBanner + bugBanner + `<div class="rot-diff-banner">🔄 Seluruh starter Best XI dalam kondisi bugar &amp; aman kartu — belum ada rotasi wajib untuk formasi ini.</div>`;
      }
    } else {
      diffEl.innerHTML = validityBanner + foreignBanner + bugBanner;
    }
  }

  const sumEl = document.getElementById('t3-xi-summary');
  if (sumEl) {
    const chemVal = res.chemistry !== undefined ? res.chemistry : 100;
    sumEl.innerHTML =
      (res.fromSimulation ? '<span class="badge b-info">XI dari simulasi terpilih</span> ' : '') +
      `Avg XI: <b class="c-green">${res.avg}</b> · ` +
      `Chem <b class="c-sky">${chemVal}%</b> · ` +
      `Asing <b>${res.fCnt}/${res.starterForeignCap ?? D.meta.foreignCap}</b> · FB-WF <b class="${res.wfCnt ? 'c-amber' : 'c-green'}">${res.wfCnt}</b>` +
      (res.isCustom ? ` <span class="badge b-accent">★ CUSTOM</span>` : '') +
      (res.falseNine ? ` <span class="badge b-accent">⚡ F9</span>` : '') +
      (res.hasFormationBug ? ` <span class="badge b-crit">⚠ BUG -33% ATK</span>` : '');
  }

  const pitch = document.getElementById('t3-pitch');
  pitch.querySelectorAll('.p-node').forEach(n => n.remove());

  // v8.38.9 Official Game #61615 (slotCoords 300x450) — paritas 1:1 untuk seluruh 31 formasi + custom
  const fkStr = String(res.baseFormation || fk || '').split('~')[0];
  const placed = computeOfficialPitchLayout(fkStr, res.xi);
  placed.forEach(({ a, xPct, yPct, slotLabel, isWildcard }) => {
    const isRotIn = rotInSet.has(a.p.id);
    const d = document.createElement('div');
    d.className = 'p-node' + (a.wf ? ' wf' : '') + (isRotIn ? ' rot-in' : '');
    d.style.left = xPct + '%'; d.style.top = yPct + '%';
    d.onclick = () => openPlayerDrawer('roster', a.p.id);

    const en = a.p.energy ?? 100;
    const enCol = en >= 90 ? '#10b981' : (en >= 80 ? '#38bdf8' : (en >= 65 ? '#f59e0b' : '#ef4444'));
    const ico = isRotIn ? '🔄 ' : (a.p.top ? '👑 ' : (a.p.star ? '⭐ ' : ''));
    const apTag = (a.p.adaptedPos && a.p.adaptedPos === a.slot && a.p.pos !== a.slot)
      ? ' +AP'
      : ((a.p.adaptingPos && a.p.adaptStage === 'mid' && a.p.adaptingPos === a.slot) ? ' ~AP' : '');
    const penTag = a.p.fineSlump > 0 ? ` -${a.p.fineSlumpPct}%` : (a.wf ? ' ⚠' : apTag);
    const nameParts = String(a.p.name || '').trim().split(/\s+/);
    const shortPitchName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : nameParts[0];
    d.title = `${a.p.name} (${fmtPos(a.p.pos)} • F${a.p.force}${isWildcard ? ' · Wildcard 0% OOP' : ''})`;
    d.innerHTML = `
      <div class="pn">${ico}${esc(shortPitchName)}</div>
      <div class="ps mono">${slotLabel} <b>${a.p.force}</b>${penTag} ${en}%</div>
      <div class="p-en-bar"><div class="p-en-fill" style="width:${Math.min(100, en)}%;background:${enCol}"></div></div>`;
    pitch.appendChild(d);
  });

  // Set Pieces 2x2 Kompak — Semua Eksekutor Bisa Diklik -> Player Drawer!
  const xiPls = res.xi.map(a => a.p);
  const outPls = xiPls.filter(p => p.pos !== 'G');
  const poolSp = outPls.length ? outPls : xiPls;
  const pickMax = (arr, scoreFn) => arr.reduce((b, x) => (!b || scoreFn(x) > scoreFn(b)) ? x : b, null);
  const pen = pickMax(poolSp, p => (p.s1 === 'FIN' ? 2000 : (p.s2 === 'FIN' ? 1000 : 0)) + p.force);
  const cor = pickMax(poolSp, p => (p.s1 === 'CRU' ? 2000 : (p.s2 === 'CRU' ? 1000 : 0)) + p.force);
  const fkT = pickMax(poolSp, p => ((p.s1 === 'FIN' || p.s2 === 'FIN') ? 1000 : 0) + p.force);
  const autoPkPick = pickMax(poolSp, p => (p.s1 === 'FIN' ? 1000 : 0) + p.force);
  const cap = pickMax(xiPls, p => (p.age || 0) * 10000 + p.force);

  const spWarns = [];
  if (pen && pen.s2 === 'FIN' && pen.s1 !== 'FIN') {
    spWarns.push(`Penalti: ${pen.name} punya FIN di slot 2 (+4%) — tombol Auto game akan melewatinya, wajib pilih manual!`);
  }
  if (fkT && autoPkPick && fkT.id !== autoPkPick.id && fkT.s2 === 'FIN' && fkT.s1 !== 'FIN') {
    spWarns.push(`Free Kick: ${fkT.name} punya FIN di slot 2 (+2% FK) — Auto game fallback ke algo Penalti (buta s2 FIN), set manual!`);
  }
  const cS1 = poolSp.filter(p => p.s1 === 'CRU'), cS2 = poolSp.filter(p => p.s2 === 'CRU' && p.s1 !== 'CRU');
  if (cS1.length && cS2.length) {
    const b1 = pickMax(cS1, p => p.force), b2 = pickMax(cS2, p => p.force);
    if (b2.force > b1.force) {
      spWarns.push(`Corner: Pilih manual ${b1.name} (CRS s1 +3%) daripada ${b2.name} (CRS s2 +1.5% pilihan Auto game).`);
    }
  }

  const spLink = (p, extra, cls) => p
    ? `<a class="clickable-name ${cls}" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}${extra}</b></a>`
    : '-';

  document.getElementById('t3-setpieces').innerHTML = pen ? `
    <div class="sp-2grid">
      <div class="sp-box"><span class="c-muted" style="font-size:10px">Penalti:</span>${spLink(pen, pen.s1 === 'FIN' ? ' (FIN +8%)' : (pen.s2 === 'FIN' ? ' (FIN s2 +4%)' : ''), 'c-green')}</div>
      <div class="sp-box"><span class="c-muted" style="font-size:10px">Corner:</span>${spLink(cor, cor.s1 === 'CRU' ? ' [CRS s1 +3%]' : (cor.s2 === 'CRU' ? ' [CRS s2]' : ''), 'c-sky')}</div>
      <div class="sp-box"><span class="c-muted" style="font-size:10px">Free Kick:</span>${spLink(fkT, (fkT.s1 === 'FIN' || fkT.s2 === 'FIN') ? ' (FIN)' : '', 'c-purple')}</div>
      <div class="sp-box"><span class="c-muted" style="font-size:10px">Kapten:</span>${spLink(cap, ` (${cap.age}th ${cap.age >= 28 ? '✓ -10%' : '+3% cb'})`, 'c-amber')}</div>
    </div>
    ${spWarns.length ? `<div class="alert-item HIGH" style="padding:7px 10px;margin-top:4px"><span class="badge b-warn">AUTO BLIND SPOT</span><div style="font-size:11px">${spWarns.map(w => esc(w)).join('<br/>')}</div></div>` : ''}` : '';

  // Bangku Cadangan PENUH (tanpa slice(0, 10)!)
  const bTitle = document.getElementById('t3-bench-title');
  if (bTitle) bTitle.textContent = `🪑 Bangku Cadangan (${res.bench.length} pemain sehat)`;

  document.getElementById('t3-bench-tbl').innerHTML = `<thead><tr><th>Cadangan</th><th>Pos</th><th>F</th><th>Energi</th><th>Menit%</th><th>Skill</th></tr></thead><tbody>` +
    (res.bench.length ? res.bench.map(p => `<tr>
      <td><a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a></td>
      <td><b>${fmtPos(p.pos)}</b></td><td class="mono">${p.force}</td>
      <td>${energyPillHtml(p.energy)}</td><td class="mono">${p.minPct}%</td><td class="mono">${fmtSkills(p.s1, p.s2)}</td>
    </tr>`).join('') : '<tr><td colspan="6" class="c-muted">Tidak ada pemain cadangan sehat.</td></tr>') + `</tbody>`;

  // Blok Baru: 🏥 Absen (Cedera / Skorsing) agar pemain bintang yang hilang terlihat jelas!
  const absBox = document.getElementById('t3-absent-box');
  if (absBox) {
    const absents = (D.roster || []).filter(p => p.injured || p.suspended);
    if (!absents.length) {
      absBox.innerHTML = '';
    } else {
      absBox.innerHTML = `<div class="t3-absent-box">
        <div style="font-weight:800" class="c-red">🏥 Absen Tidak Masuk Lapangan (${absents.length} pemain — Klik → Profil)</div>
        <div class="t3-absent-list">${absents.map(p => {
          const reason = p.injured ? `🏥 Cedera ${p.injuryDays}d` : '🟥 Skorsing';
          return `<div class="t3-absent-pill" onclick="openPlayerDrawer('roster','${escJs(p.id)}')">
            <b>${esc(p.name)}</b>
            <span class="mono c-muted">${fmtPos(p.pos)} F${p.force}</span>
            <span class="badge b-crit">${reason}</span>
          </div>`;
        }).join('')}</div>
      </div>`;
    }
  }

  // Blok Baru v8.5.0: Top-3 Pengganti Langsung di Titik Lemah XI (dari Pasar Global)
  let weakBox = document.getElementById('t3-weak-upgrades');
  if (!weakBox && absBox && absBox.parentNode) {
    weakBox = document.createElement('div');
    weakBox.id = 't3-weak-upgrades';
    absBox.parentNode.appendChild(weakBox);
  }
  if (weakBox && Array.isArray(D.scoutPool) && D.scoutPool.length && res.xi && res.xi.length) {
    const sortedWeak = [...res.xi].sort((a, b) => a.score - b.score);
    const weakest = sortedWeak[0];
    if (weakest) {
      const wSlot = weakest.slot;
      const wForce = weakest.p ? weakest.p.force : Math.round(weakest.score);
      const budgetNow = (D.meta && D.meta.budget) || 0;
      const cm = (typeof getCartMetrics === 'function') ? getCartMetrics() : { projBudget: budgetNow, projForeign: 0 };
      const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
      const instCap = Math.max(500000, Math.round(((D.meta && D.meta.payroll) || 0) * 0.30));
      const cands = [];
      for (const r of D.scoutPool) {
        if (r[1] !== wSlot && !(wSlot === 'A' && r[1] === 'ATA')) continue;
        const fl = String(r[18] || '');
        if ((typeof isBlockedTransfer === 'function' ? isBlockedTransfer(r) : /REFUSE|PERSUADE|KEY_LOCK|LAST_POS|SOLD_LOCK|ON_LOAN/.test(fl)) || fl.includes('TRAP') || fl.includes('INJ')) continue;
        if (r[5] <= wForce) continue;
        if (typeof enrichScoutRow === 'function') {
          const it = enrichScoutRow(r, cm, bp);
          if (it.affordCode === 'EXP') continue;
          if (it.boardCheck && (!it.boardCheck.allowed || !it.postBuyBoardOk)) continue;
          const isFree = fl.includes('FREE');
          cands.push({
            r,
            isBos: Boolean(it.isBosman),
            isFree,
            cost: (it.isBosman || isFree) ? 0 : it.estBuy,
            bosmanBonus: it.bosmanBonus || 0,
            dp25: it.dp25,
            inst24: it.inst24,
            canInst: it.affordCode === 'INST',
            dF: r[5] - wForce,
          });
        } else {
          const isFree = fl.includes('FREE');
          const isBos = fl.includes('BOSMAN') && !fl.includes('KEY_LOCK') && !fl.includes('SOLD_LOCK');
          const cost = (isBos || isFree) ? 0 : (r[14] || 0);
          const dp25 = Math.round(cost * 0.25);
          const inst24 = Math.round((cost - dp25) / 24);
          const canCash = cost <= budgetNow;
          const canInst = !canCash && dp25 <= budgetNow && inst24 <= instCap;
          if (!isBos && !isFree && !canCash && !canInst) continue;
          cands.push({ r, isBos, isFree, cost, bosmanBonus: 0, dp25, inst24, canInst, dF: r[5] - wForce });
        }
      }
      cands.sort((a, b) => (b.dF - a.dF) || (a.cost - b.cost));
      const top3 = cands.slice(0, 3);
      if (top3.length) {
        weakBox.innerHTML = `<div style="margin-top:10px;padding:10px 12px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;font-size:11.5px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px">
            <div><b>🎯 Rekomendasi Pengganti Titik Lemah XI:</b> <span class="badge b-warn">${esc(fmtPos(wSlot))} ${esc(weakest.p.name)} (F${wForce})</span></div>
            <span class="c-muted" style="font-size:10.5px">Target Pasar Global yang mau pindah, lolos Board &amp; masuk kas / DP 25%</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">
            ${top3.map(c => {
              const r = c.r;
              const pidJs = escJs(r[19]);
              const tag = c.isFree
                ? '<span class="badge b-good">🆓 Free 0€</span>'
                : (c.isBos
                  ? `<span class="badge b-good">🆓 Bosman${c.bosmanBonus > 0 ? ` (Bonus ${fmtM(c.bosmanBonus)})` : ' 0€'}</span>`
                  : (c.canInst ? `<span class="badge b-info">💳 DP ${fmtM(c.dp25)}</span>` : `<span class="badge b-good">${fmtM(c.cost)}</span>`));
              return `<div style="padding:7px 9px;background:var(--bg1);border:1px solid var(--border);border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:6px">
                <div style="min-width:0">
                  <div><a class="clickable-name" onclick="openPlayerDrawer('scout','${pidJs}')"><b>${esc(r[0])}</b></a> <span class="c-green mono">+${c.dF}F</span></div>
                  <div class="c-muted mono" style="font-size:10px">F${r[5]}→${r[7]} · ${r[2]}th · ${tag}</div>
                </div>
                <button type="button" class="btn btn-sm btn-green" onclick="toggleCartIn('${pidJs}', ${c.isBos ? 'true' : 'false'})">+Beli</button>
              </div>`;
            }).join('')}
          </div>
        </div>`;
      } else {
        weakBox.innerHTML = '';
      }
    }
  }

  // Indikator ringkas peluang latihan skill untuk starter XI formasi aktif/terpilih (SSOT)
  let skBox = document.getElementById('t3-xi-skill-notes');
  if (!skBox && absBox && absBox.parentNode) {
    skBox = document.createElement('div');
    skBox.id = 't3-xi-skill-notes';
    absBox.parentNode.appendChild(skBox);
  }
  if (skBox && typeof getCurrentSkillPlan === 'function') {
    const skPlan = getCurrentSkillPlan({ formation: fk });
    if (skPlan && skPlan.context) {
      const c = skPlan.context;
      const stBefore = c.styleStatusBefore || {};
      const allStarters = [
        ...((skPlan.startable && skPlan.startable.starters) || []),
        ...((skPlan.planned && skPlan.planned.starters) || []),
      ];
      const pills = allStarters.slice(0, 4).map(ev => {
        const stTag = ev.planGroup === 'startable' ? 'Bisa mulai' : 'Terjadwal';
        const secTag = ev.sector.deltaPct > 0 ? `Sektor ${ev.sector.sectorCode} +${ev.sector.deltaPct}%` : (ev.playStyle.deltaFit > 0 ? `Fit +${ev.playStyle.deltaFit.toFixed(2)}` : (ev.special.gained[0] || 'Efek khusus'));
        const nsNote = (ev.sector.afterNonStack && ev.sector.nonStackPair) ? ` · ${ev.sector.nonStackPair} tak tumpuk di sektor, tetap bantu gaya/peran` : '';
        return `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(ev.playerId)}')" title="${esc(stTag + ' · ' + secTag + nsNote)}"><b>${esc(ev.playerName)}</b> <span class="mono c-sky">${fmtPos(ev.role.slotPos)} S${ev.slotNum}:${esc(fmtSkill(ev.oldSkill) || '-')}→${esc(fmtSkill(ev.newSkill))}</span> <span class="c-muted">(${esc(secTag)})</span></span>`;
      }).join('');
      const styleInfo = stBefore.skills && stBefore.skills.length
        ? `${esc(stBefore.label)} (${stBefore.matchCount}/${stBefore.outCount} · Fit ${Number(stBefore.fit || 1).toFixed(2)}x)`
        : esc(c.playStyleLabel);
      skBox.innerHTML = `<div style="margin-top:8px;padding:9px 11px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;font-size:11.5px">
        <div class="flex-between" style="gap:6px;flex-wrap:wrap;margin-bottom:5px">
          <div><b>🧬 Evaluasi Skill Starter (${esc(fmtForm(fk))})</b> · <span class="c-muted mono">${styleInfo}</span></div>
          <button type="button" class="btn btn-sm" onclick="goToView('t3','t3-train')">Detail &amp; Rencana Skill →</button>
        </div>
        ${pills ? `<div style="display:flex;flex-wrap:wrap;gap:5px">${pills}</div>` : '<div class="c-muted" style="font-size:11px">Skill starter XI saat ini sudah selaras atau belum ada opsi latihan yang memberi kenaikan bersih pada formasi &amp; gaya main ini.</div>'}
      </div>`;
    } else {
      skBox.innerHTML = '';
    }
  }
}
