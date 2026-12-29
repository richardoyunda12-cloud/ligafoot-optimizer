// ==================== RENDER TAB 3B & 3C: AUDIT SKUAD, KONTRAK & TRAINING (v8.9.3) ====================
function isRosterForeign(p) {
  if (p && typeof p.isForeign === 'boolean') return p.isForeign;
  const uc = String((D && D.meta && D.meta.country) || '').toUpperCase();
  const nat = String((p && p.nationality) || '').toUpperCase();
  if (!uc || !nat) return false;
  const scFn = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.sameCountry;
  return scFn ? !scFn(nat, uc) : (nat !== uc);
}

function originNoteHtml(p) {
  const nat = String((p && p.nationality) || '').toUpperCase();
  const uc = String((D && D.meta && D.meta.country) || '').toUpperCase();
  if (isRosterForeign(p)) {
    return `<span class="badge b-warn origin-note" title="Pemain Asing (${esc(nat || '-')}) — memakan kuota pemain asing tim utama">🌐 ASING${nat ? ' · ' + esc(nat) : ''}</span>`;
  }
  return `<span class="badge b-info origin-note" title="Pemain Lokal (${esc(nat || uc || '-')}) — bebas kuota asing &amp; adaptasi 2x lebih cepat">🏠 LOKAL${nat ? ' · ' + esc(nat) : ''}</span>`;
}

function defaultSortDir(col) {
  return ['name', 'pos', 'contractDays', 'age', 'action', 'bAction'].includes(col) ? 1 : -1;
}

const tableAllColsState = {};
function syncTableAllColsClass(tblId) {
  const tbl = document.getElementById(tblId);
  if (tbl) tbl.classList.toggle('tbl-show-all-cols', Boolean(tableAllColsState[tblId]));
}
function toggleTableAllCols(tblId, btn) {
  const next = !tableAllColsState[tblId];
  tableAllColsState[tblId] = next;
  syncTableAllColsClass(tblId);
  if (btn) {
    btn.classList.toggle('btn-accent', next);
    btn.textContent = next ? '📋 Ringkas' : '📋 Semua Kolom';
  }
}

function skillStackCellHtml(p) {
  const pct = Number(p && p.stackPct) || 0;
  const nonSt = Boolean(p && p.nonStack);
  const grade = (p && p.stackGrade) || (nonSt ? 'NON-STACK' : (pct >= 5 ? 'GOD' : (pct >= 3 ? 'GOOD' : 'STD')));
  let cls = 'b-muted';
  let lbl = pct > 0 ? `STD +${pct}%` : '0%';
  if (nonSt) { cls = 'b-crit'; lbl = 'NON-STACK'; }
  else if (grade === 'GOD') { cls = 'b-good'; lbl = `GOD +${pct}%`; }
  else if (grade === 'GOOD') { cls = 'b-info'; lbl = `GOOD +${pct}%`; }
  const tip = (p && p.stackNote) || (nonSt ? tipFor('NONSTACK') : (grade === 'GOD' ? tipFor('GOD') : (pct === 0 && p && (p.s1 || p.s2) ? '0% bonus sektor dasar (skill tetap berguna situasional seperti CRU crossing/korner, VEL sprint, PAS assist)' : '')));
  return `<div class="stack-cell" title="${esc(tip)}"><span class="badge ${cls}">${lbl}</span><span class="stack-sk">${fmtSkills(p && p.s1, p && p.s2)}</span></div>`;
}

function compareAuditRows(a, b, sortObj) {
  const col = (sortObj && sortObj.col) || 'force';
  const dir = (sortObj && sortObj.dir) || -1;
  const fTie = () => ((b.force || 0) - (a.force || 0))
    || ((b.potCap || 0) - (a.potCap || 0))
    || ((b.effForce || 0) - (a.effForce || 0))
    || String(a.name || '').localeCompare(String(b.name || ''));

  if (col === 'stackPct') {
    const sa = a.nonStack ? -1 : (Number(a.stackPct) || 0);
    const sb = b.nonStack ? -1 : (Number(b.stackPct) || 0);
    if (sa !== sb) return (sa - sb) * dir;
    return fTie();
  }

  if (col === 'pos') {
    const ca = (typeof EXACT_CAT !== 'undefined' && EXACT_CAT[a.pos] !== undefined) ? EXACT_CAT[a.pos] : 9;
    const cb = (typeof EXACT_CAT !== 'undefined' && EXACT_CAT[b.pos] !== undefined) ? EXACT_CAT[b.pos] : 9;
    if (ca !== cb) return (ca - cb) * dir;
    const pa = fmtPos(a.pos).localeCompare(fmtPos(b.pos));
    if (pa !== 0) return pa * dir;
    return fTie();
  }
  if (col === 'isForeign') {
    const fa = isRosterForeign(a) ? 1 : 0;
    const fb = isRosterForeign(b) ? 1 : 0;
    if (fa !== fb) return (fa - fb) * dir;
    return fTie();
  }
  if (col === 'potCap') {
    const pa = Number(a.potCap ?? a.force) || 0;
    const pb = Number(b.potCap ?? b.force) || 0;
    if (pa !== pb) return (pa - pb) * dir;
    return ((b.force || 0) - (a.force || 0))
      || ((b.effForce || 0) - (a.effForce || 0))
      || String(a.name || '').localeCompare(String(b.name || ''));
  }
  if (col === 'force') {
    const fa = Number(a.force) || 0;
    const fb = Number(b.force) || 0;
    if (fa !== fb) return (fa - fb) * dir;
    return ((b.potCap || 0) - (a.potCap || 0))
      || ((b.effForce || 0) - (a.effForce || 0))
      || String(a.name || '').localeCompare(String(b.name || ''));
  }

  if (col === 'action') {
    const da = (a.decision && a.decision.label) ? a.decision.label : (a.action || '');
    const db = (b.decision && b.decision.label) ? b.decision.label : (b.action || '');
    const sc = String(da).localeCompare(String(db));
    if (sc !== 0) return sc * dir;
    return fTie();
  }

  const va = a[col], vb = b[col];
  if (typeof va === 'string' || typeof vb === 'string') {
    const sc = String(va || '').localeCompare(String(vb || ''));
    if (sc !== 0) return sc * dir;
    return fTie();
  }
  const na = Number(va) || 0, nb = Number(vb) || 0;
  if (na !== nb) return (na - nb) * dir;
  return fTie();
}

function sortArrowHtml(sortObj, col) {
  if (!sortObj || sortObj.col !== col) return '<span class="sort-ico">⇅</span>';
  return `<span class="sort-ico">${sortObj.dir === -1 ? '▼' : '▲'}</span>`;
}

function sortRoster(col) {
  if (rosterSort.col === col) rosterSort.dir *= -1;
  else { rosterSort.col = col; rosterSort.dir = defaultSortDir(col); }
  renderRosterTable();
}

function setRosterQuickFilter(val) {
  const sel = document.getElementById('t4-filter');
  if (sel) sel.value = val;
  renderRosterTable();
}

function matchRosterFilter(p, flt) {
  if (flt === 'DEC_KEEP') return (p.decision && p.decision.label) === 'Pertahankan';
  if (flt === 'DEC_RENEW') return (p.decision && p.decision.label) === 'Perpanjang';
  if (flt === 'DEC_SELL') return (p.decision && p.decision.label) === 'Jual';
  if (flt === 'DEC_WATCH') return (p.decision && p.decision.label) === 'Pantau';
  if (flt === 'FOREIGN') return isRosterForeign(p);
  if (flt === 'LOCAL') return !isRosterForeign(p);
  if (flt === 'GOLDEN') return p.contractDays >= 11 && p.contractDays <= 59;
  if (flt === 'DECLINE') return p.isDeclining || p.age >= p.sellWarnAge;
  if (flt === 'GOD') return !p.nonStack && p.stackGrade === 'GOD';
  if (flt === 'NONSTACK') return p.nonStack;
  if (flt === 'TRAP') return p.isTrap;
  if (flt === 'SGEM') return Boolean(p.isSuperGem);
  if (flt === 'GEM') return p.isGem;
  if (flt === 'INJURED') return Boolean(p.injured);
  if (flt === 'UNHAPPY') return p.mood === 'unhappy' || p.roleSore || p.raiseSore;
  if (flt === 'SLUMP') return (p.fineSlump || 0) > 0;
  if (flt === 'LOOPHOLE') return !!p.autoRenewLoophole;
  return true;
}

function getFilteredRoster() {
  const q = ((document.getElementById('t4-search') || {}).value || '').trim().toLowerCase();
  const flt = ((document.getElementById('t4-filter') || {}).value) || 'ALL';
  return (D.roster || []).filter(p => {
    if (q) {
      const originTxt = isRosterForeign(p) ? 'asing foreign' : 'lokal local domestik';
      const natTxt = String(p.nationality || '').toLowerCase();
      const hit = p.name.toLowerCase().includes(q)
        || p.pos.toLowerCase().includes(q)
        || fmtPos(p.pos).toLowerCase().includes(q)
        || natTxt.includes(q)
        || originTxt.includes(q);
      if (!hit) return false;
    }
    return matchRosterFilter(p, flt);
  }).sort((a, b) => compareAuditRows(a, b, rosterSort));
}

function renderContractTimeline() {
  const el = document.getElementById('t4-contract-timeline');
  if (!el) return;
  const roster = D.roster || [];
  const earlyDays = (window.LFEngine && LFEngine.CFG && LFEngine.CFG.CONTRACT_EARLY_DAYS) || 210;
  const bTrap = roster.filter(p => p.contractDays <= 10).sort((a, b) => a.contractDays - b.contractDays);
  const bGold = roster.filter(p => p.contractDays >= 11 && p.contractDays <= 59).sort((a, b) => a.contractDays - b.contractDays);
  const bWait = roster.filter(p => p.contractDays >= 60 && p.contractDays <= 90).sort((a, b) => a.contractDays - b.contractDays);
  const bMid  = roster.filter(p => p.contractDays >= 91 && p.contractDays <= earlyDays).sort((a, b) => a.contractDays - b.contractDays);

  const pills = (arr, extraFn) => arr.length
    ? arr.map(p => `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b> <span class="mono c-muted">${p.contractDays}d${extraFn ? extraFn(p) : ''}</span></span>`).join('')
    : '<span class="c-muted" style="font-size:11px">Tidak ada</span>';

  const roleHtml = (() => {
    const u = window.LFEngine && LFEngine.utils;
    if (!u || typeof u.renewalWithBonus !== 'function') return '';
    const refP = bGold[0] || bTrap[0] || bWait[0] || bMid[0] || roster[0];
    if (!refP || !(refP.salary > 0)) return '';
    const rStart = u.renewalWithBonus(refP.salary, refP.contractDays, 3, 0, { role: 'starter' });
    const rRot   = u.renewalWithBonus(refP.salary, refP.contractDays, 3, 0, { role: 'rotation' });
    const rRes   = u.renewalWithBonus(refP.salary, refP.contractDays, 3, 0, { role: 'reserve' });
    const tiers  = typeof u.renewalTierSalaries === 'function' ? u.renewalTierSalaries(rStart.baseMin, refP.salary) : [];
    const tierStr = tiers.length ? tiers.map(v => fmtM(v)).join(' · ') : '-';
    return `
      <div class="c-muted" style="font-size:10.5px;margin-top:8px;padding-top:7px;border-top:1px solid var(--border);line-height:1.45">
        <b>RENEWAL_ROLE &amp; 5 Tier (OTA 4.0.0 · contoh 3Th <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(refP.id)}')">${esc(refP.name)}</a> ${refP.contractDays}h):</b>
        Starter (−6%) <b class="c-green mono">${fmtM(rStart.baseMin)}</b> · Rotasi (0%) <b class="mono">${fmtM(rRot.baseMin)}</b> · Cadangan (+4%) <b class="c-amber mono">${fmtM(rRes.baseMin)}</b><br/>
        <span class="mono">5 Tier (starter): ${tierStr}</span> · Jendela perpanjangan dini: <b>≤${earlyDays}h</b> (OTA fac5fb1f).
      </div>`;
  })();

  // Auto-collapse di layar HP (<=768px) agar tabel skuad langsung terlihat di layar pertama!
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
  const openAttr = (!isMobile && (bTrap.length || bGold.length || bWait.length)) ? 'open' : '';

  el.innerHTML = `
    <details class="glossary-inline" ${openAttr} style="padding:8px 11px;margin-bottom:6px">
      <summary>📅 Kontrak ≤${earlyDays}h: 🚨 ${bTrap.length} Jebakan · ✅ ${bGold.length} Golden (2Th −5%/3Th −2% @11–59h) · ⏳ ${bWait.length} Tunggu 60–90h</summary>
      <div class="timeline-grid mt-12">
        <div class="tl-bucket ${bTrap.length ? 'crit' : ''}">
          <div style="font-size:11px;font-weight:800" class="${bTrap.length ? 'c-red' : 'c-muted'}">🚨 Zona Jebakan ≤10d (${bTrap.length})</div>
          <div class="c-muted" style="font-size:10px;margin-bottom:4px">Manual +25–48%! Pakai Auto-Renew 0% / Lepas Gratis</div>
          <div>${pills(bTrap)}</div>
        </div>
        <div class="tl-bucket ${bGold.length ? 'good' : ''}">
          <div style="font-size:11px;font-weight:800" class="${bGold.length ? 'c-green' : 'c-muted'}">✅ Golden Window 11–59d (${bGold.length})</div>
          <div class="c-muted" style="font-size:10px;margin-bottom:4px">Renew 2Th −5% / 3Th −2% Gaji (OTA 4.0.0)</div>
          <div>${pills(bGold, p => ` (${p.contractDays - 10}d lg)`)}</div>
        </div>
        <div class="tl-bucket ${bWait.length ? 'warn' : ''}">
          <div style="font-size:11px;font-weight:800" class="${bWait.length ? 'c-amber' : 'c-muted'}">⏳ Zona Tunggu 60–90d (${bWait.length})</div>
          <div class="c-muted" style="font-size:10px;margin-bottom:4px">Renew skrg minta +10–28% — tunggu turun ke 11–59d</div>
          <div>${pills(bWait, p => ` (-${p.contractDays - 59}d)`)}</div>
        </div>
        <div class="tl-bucket">
          <div style="font-size:11px;font-weight:800" class="c-sky">📆 Pantau Dini 91–${earlyDays}d (${bMid.length})</div>
          <div class="c-muted" style="font-size:10px;margin-bottom:4px">Jendela awal 210h · ≤180h potong SellDialog (-40%)</div>
          <div>${pills(bMid)}</div>
        </div>
      </div>
      ${roleHtml}
    </details>`;
}

function renderRosterQuickChips() {
  const el = document.getElementById('t4-quick-chips');
  if (!el) return;
  const roster = D.roster || [];
  const curFlt = ((document.getElementById('t4-filter') || {}).value) || 'ALL';
  const defs = [
    ['ALL', 'Semua'],
    ['DEC_RENEW', '📝 Perpanjang'],
    ['DEC_KEEP', '✅ Pertahankan'],
    ['DEC_SELL', '💰 Jual'],
    ['DEC_WATCH', '👁 Pantau'],
    ['FOREIGN', '🌐 Asing'],
    ['LOCAL', '🏠 Lokal'],
    ['GOLDEN', '✅ Golden'],
    ['DECLINE', '📉 Regresi'],
    ['SGEM', '⭐ Super Gem'],
    ['GEM', '💎 Gem'],
    ['GOD', '🔥 GOD'],
    ['INJURED', '🏥 Cedera'],
    ['NONSTACK', '⚠ Non-Stack'],
    ['TRAP', '🚨 Trap'],
    ['UNHAPPY', '😠 Unhappy'],
    ['SLUMP', '🟥 Slump'],
    ['LOOPHOLE', '🔄 Loop 0%'],
  ];
  el.innerHTML = defs.map(([val, lbl]) => {
    const cnt = val === 'ALL' ? roster.length : roster.filter(p => matchRosterFilter(p, val)).length;
    if (val !== 'ALL' && val !== curFlt && cnt === 0 && ['SLUMP', 'LOOPHOLE', 'UNHAPPY'].includes(val)) return '';
    return `<button type="button" class="qchip ${curFlt === val ? 'active' : ''} ${cnt === 0 ? 'is-empty' : ''}" onclick="setRosterQuickFilter('${val}')">${lbl} <span class="mono">(${cnt})</span></button>`;
  }).join('');
}

function sortArrow(col) {
  return sortArrowHtml(rosterSort, col);
}

function thSort(col, label, extraCls = '') {
  const act = rosterSort.col === col ? 'sort-active' : '';
  return `<th class="th-sort ${act} ${extraCls}" data-sort-col="${col}" title="Klik untuk urutkan berdasarkan ${esc(label)}" onclick="sortRoster('${col}')">${label}${sortArrow(col)}</th>`;
}

function renderRosterActionRadar() {
  const tl = document.getElementById('t4-contract-timeline');
  if (!tl || !tl.parentNode) return;
  let box = document.getElementById('t4-action-radar');
  if (!box) {
    box = document.createElement('div');
    box.id = 't4-action-radar';
    tl.parentNode.insertBefore(box, tl.nextSibling);
  }
  const roster = D.roster || [];
  // 1. Radar Panen / Jual Puncak Harga
  const harvest = roster
    .map(p => {
      let tag = '';
      let prio = 0;
      const decLbl = p.decision ? p.decision.label : '';
      if (p.isTop5Arab) { tag = '💎 ARAB 2.5–3x'; prio = 4; }
      else if (p.squadRank <= 5 && p.age === 25 && p.force >= 42) { tag = '⏳ TAHAN @26TH ARAB'; prio = 3; }
      else if (decLbl !== 'Pertahankan' && (p.isDeclining || p.age >= p.sellWarnAge)) { tag = '📉 FASE REGRESI'; prio = 2; }
      else if (decLbl !== 'Pertahankan' && p.force >= p.potCap && p.age >= 23 && p.squadRank >= 12) {
        const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? p.seasonPotCap.projected : null;
        if (spProj !== null && spProj > p.potCap) { tag = `⏳ PROYEKSI POTCAP → ${spProj}`; prio = 1; }
        else { tag = '🔒 MENTOK POTCAP'; prio = 1; }
      }
      return prio > 0 ? { p, tag, prio } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (b.prio - a.prio) || (b.p.estCounter40 - a.p.estCounter40))
    .slice(0, 5);

  // 2. Prioritas Potong Gaji (salaryCuts < 1 & kontrak >= 60d)
  const cutList = roster
    .filter(p => !p.salaryCutLocked && p.contractDays >= 60 && p.salary > 0)
    .map(p => {
      const saveMo = Math.round(p.salary * Math.max(0, 1 - (p.salaryFloorFactor || 0.90)));
      return { p, saveMo, floorPct: Math.round((p.salaryFloorFactor || 0.90) * 100) };
    })
    .filter(x => x.saveMo > 0)
    .sort((a, b) => b.saveMo - a.saveMo)
    .slice(0, 5);

  const bt = D.bTeamInfo || null;
  const btCands = (bt && Array.isArray(bt.candidates)) ? bt.candidates : [];
  const ra = D.raiseAsksAudit || null;
  const openRaises = (ra && Array.isArray(ra.openAsks)) ? ra.openAsks : [];

  if (!harvest.length && !cutList.length && !btCands.length && !openRaises.length) {
    box.innerHTML = '';
    return;
  }

  const raiseHtml = openRaises.length ? `
    <div style="margin-top:8px;background:var(--bg2);border:1px solid rgba(245,158,11,.45);border-radius:8px;padding:8px 10px;font-size:11px">
      <div class="flex-between" style="gap:6px;flex-wrap:wrap;margin-bottom:4px">
        <b class="c-amber">💼 Antrean Minta Naik Gaji (OPEN ${ra.openCount}/${ra.maxOpen})</b>
        <span class="badge ${ra.slotsFull ? 'b-good' : 'b-warn'} mono">${ra.slotsFull ? '3/3 PENUH — Tahan Pemain Lain!' : `Sisa ${ra.maxOpen - ra.openCount} Slot`}</span>
      </div>
      <div class="c-muted" style="font-size:10.5px;margin-bottom:4px">
        Status <b>open</b> aman (0 UNHAPPY). Klik <b>Tolak</b> memicu <code>raiseSore</code> (UNHAPPY &amp; growth 0.5x s.d. akhir musim — aman hanya jika total UNHAPPY &lt;4); klik <b>Terima</b> me-reset <code>salaryCuts = 0</code> (bisa langsung Potong Gaji ulang).
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${openRaises.map(a =>
        `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(a.id)}')"><b>${esc(a.name)}</b> <span class="mono">${fmtPos(a.pos)} F${a.force} · ${fmtM(a.oldSalary)}→${fmtM(a.askSalary)} (<b class="c-amber">+${a.increasePct}%</b>)</span></span>`
      ).join('')}</div>
    </div>` : '';

  const btHtml = btCands.length ? `
    <div style="margin-top:8px;background:var(--bg2);border:1px solid rgba(168,85,247,.35);border-radius:8px;padding:8px 10px;font-size:11px">
      <div class="flex-between" style="gap:6px;flex-wrap:wrap;margin-bottom:4px">
        <b class="c-purple">🅱️ Routing Tim B: Jam Terbang Muda &amp; Legakan Kuota Asing</b>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="badge ${bt.excessForeign > 0 ? 'b-warn' : 'b-info'} mono">
            ${bt.hasBTeam ? `${esc(bt.bTeamName || 'Tim B')} Aktif ✓${bt.bTeamSquadCount ? ` (${bt.bTeamSquadCount} pemain)` : ''}` : `Buat Tim B: ${fmtM(bt.creationCost)}`} · Asing ${bt.curForeign}/${bt.foreignCap}
          </span>
          ${bt.hasBTeam ? `<button type="button" class="btn btn-sm btn-accent" onclick="goToView('t3','t3-bteam')">Buka Audit Tim B →</button>` : ''}
        </div>
      </div>
      <div class="c-muted" style="font-size:10.5px;margin-bottom:4px">
        ${bt.excessForeign > 0
          ? `Kuota asing berlebih <b>+${bt.excessForeign}</b>! Memindahkan pemain asing muda (gap ≥10) ke Tim B <b>gratis</b> &amp; keluar dari kuota aktif Tim Utama.`
          : 'Pindah Tim Utama ↔ Tim B gratis tanpa biaya transfer; cocok untuk pemain muda pot tinggi yang belum masuk starter.'}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${btCands.map(c =>
        `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(c.id)}')"><b>${esc(c.name)}</b> <span class="mono">${fmtPos(c.pos)} ${c.age}th · F${c.force}→${c.potCap}</span>${c.isForeign ? ' <b class="c-amber">ASING</b>' : ''}</span>`
      ).join('')}</div>
    </div>` : '';

  const radarOpen = typeof window === 'undefined' || window.innerWidth > 768;
  box.innerHTML = `<details class="glossary-inline" style="margin:6px 0 8px" ${radarOpen ? 'open' : ''}>
    <summary>🎯 <b>Radar Keputusan Cepat:</b> Panen Jual (${harvest.length}) · Potong Gaji (${cutList.length}) · Routing Tim B (${btCands.length})${openRaises.length ? ` · Naik Gaji (${openRaises.length}/3)` : ''}</summary>
    <div class="grid g2" style="gap:8px;margin-top:6px">
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:11px">
        <div style="font-weight:800;margin-bottom:5px" class="c-gold">🌾 Radar Panen / Jual di Puncak Harga</div>
        ${harvest.length ? harvest.map(x => {
          const p = x.p;
          const inS = typeof cartOut !== 'undefined' && cartOut[p.id];
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04)">
            <div style="min-width:0">
              <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a>
              <span class="c-muted mono">(${p.age}th · F${p.force}/${p.potCap})</span>
              <div><span class="badge b-warn">${esc(x.tag)}</span> ${typeof buyerDemandBadgeHtml === 'function' ? buyerDemandBadgeHtml(p, true) : ''} <span class="mono c-green">Ctr +40%: ${fmtM(p.estCounter40)}</span></div>
            </div>
            <button type="button" class="btn btn-sm ${inS ? 'btn-amber' : ''}" onclick="toggleCartOut('${escJs(p.id)}');renderRosterActionRadar()">${inS ? '✓ Cart' : '+Jual'}</button>
          </div>`;
        }).join('') : '<div class="c-muted">Belum ada pemain di fase panen/regresi.</div>'}
      </div>
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:11px">
        <div style="font-weight:800;margin-bottom:5px" class="c-sky">✂️ Prioritas Potong Gaji (Kuota 0/1 · Sebelum Renew Golden)</div>
        ${cutList.length ? cutList.map(x => {
          const p = x.p;
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04)">
            <div style="min-width:0">
              <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a>
              <span class="c-muted mono">(${p.contractDays}d · ${p.isRawReserve ? 'Cadangan #12+ Daftar' : 'Inti #1-#11 Daftar'})</span>
              <div class="mono c-muted">Gaji ${fmtM(p.salary)} → Lantai ${x.floorPct}%</div>
            </div>
            <span class="badge b-good mono">Hemat -${fmtM(x.saveMo)}/b</span>
          </div>`;
        }).join('') : '<div class="c-muted">Semua pemain bergaji besar sudah dipakai kuota potong gajinya.</div>'}
      </div>
    </div>
    ${raiseHtml}
    ${btHtml}
  </details>`;
}

function renderCompactSquadView(rows) {
  const wrap = document.getElementById('t4-compact-wrap');
  if (!wrap) return;
  const full = D.roster || [];
  const curFlt = ((document.getElementById('t4-filter') || {}).value) || 'ALL';
  const contractCnt = full.filter(p => p.contractDays <= 59 && !p.loanedFrom).length;
  const qArr = (typeof getTrainQueue === 'function') ? getTrainQueue() : [];
  const acadCnt = (D.youth || []).length;
  const btCnt = (D.bTeamRoster || []).length;
  const skPlan = (typeof getCurrentSkillPlan === 'function') ? getCurrentSkillPlan() : null;
  const activeSk = (D.skillAudit && Array.isArray(D.skillAudit.active)) ? D.skillAudit.active : [];
  const recSk = ((skPlan && skPlan.startable && skPlan.startable.primary) || [])[0] || null;

  const trainRows = [];
  if (activeSk[0]) {
    trainRows.push(`<div class="mk-train-row"><div><b>1. ${esc(activeSk[0].name)}</b> <span class="c-muted">${fmtPos(activeSk[0].pos)}</span></div><span class="badge b-sky">Target ${esc(fmtSkill(activeSk[0].targetSkill))} · ~${activeSk[0].weeksLeft ?? '?'} mgg</span></div>`);
  } else if (recSk) {
    trainRows.push(`<div class="mk-train-row"><div><b>1. ${esc(recSk.playerName)}</b> <span class="c-muted">Slot ${recSk.slotNum}</span></div><span class="badge b-sky">${esc(fmtSkill(recSk.oldSkill) || 'Kosong')} → ${esc(fmtSkill(recSk.newSkill))}</span></div>`);
  }
  qArr.slice(0, 2).forEach((q, idx) => {
    trainRows.push(`<div class="mk-train-row" style="color:var(--muted)"><div><b style="color:var(--text)">${trainRows.length + 1}. ${esc(q.name)}</b> <span class="c-muted">(antrean ${idx + 1})</span></div><span>${esc(fmtPos(q.pos || '-'))}</span></div>`);
  });

  const posTone = (p) => {
    const dec = (p.decision && p.decision.label) || p.action || '';
    if (/jual|evaluasi/i.test(dec) || p.contractDays <= 10) return 'var(--red)';
    if (/perpanjang|golden/i.test(dec) || p.contractDays <= 59) return 'var(--amber)';
    if (/inti|simpan|pertahankan/i.test(dec)) return 'var(--green)';
    return 'var(--sky)';
  };
  const compactBadge = (p) => {
    const dec = (p.decision && p.decision.label) || p.action || 'Pantau';
    if (p.contractDays <= 59 && !p.loanedFrom) return { txt: 'Perpanjang', cls: 'b-amber' };
    if (/jual/i.test(dec)) return { txt: 'Evaluasi Jual', cls: 'b-crit' };
    if (/perpanjang/i.test(dec)) return { txt: 'Perpanjang', cls: 'b-amber' };
    if (p.top || p.star) return { txt: 'Inti', cls: 'b-info' };
    return { txt: dec.split(' ')[0].slice(0, 12) || 'Simpan', cls: (p.decision && p.decision.cls) || 'b-good' };
  };

  const listHtml = rows.slice(0, 25).map(p => {
    const b = compactBadge(p);
    const sk = [fmtSkill(p.s1), fmtSkill(p.s2)].filter(Boolean).join('/');
    return `<button type="button" class="mk-list-item" onclick="openPlayerDrawer('roster','${escJs(p.id)}')">
      <div class="mk-li-left">
        <div class="mk-li-ico pos-ico mono" style="color:${posTone(p)}">${esc(fmtPos(p.pos))}</div>
        <div style="min-width:0">
          <div class="mk-li-t">${esc(p.name)}</div>
          <div class="mk-li-s">${p.age}th · F${p.force} → Cap ${p.potCap}${sk ? ` · ${esc(sk)}` : ''}${p.contractDays <= 59 ? ` · ${p.contractDays}h` : ''}</div>
        </div>
      </div>
      <div class="mk-li-r"><span class="badge ${b.cls}">${esc(b.txt)}</span></div>
    </button>`;
  }).join('');

  wrap.innerHTML = `<div class="mk-screen">
    <div class="mk-chips">
      <button type="button" class="mk-chip ${curFlt === 'ALL' ? 'active' : ''}" onclick="setRosterQuickFilter('ALL')">Semua (${full.length})</button>
      <button type="button" class="mk-chip ${curFlt === 'GOLDEN' ? 'active' : ''}" onclick="setRosterQuickFilter('GOLDEN')">Kontrak (${contractCnt})</button>
      <button type="button" class="mk-chip" onclick="goToView('t3','t3-train')">Latihan (${activeSk.length + qArr.length})</button>
      <button type="button" class="mk-chip" onclick="goToView('t3','t3-acad')">Akademi (${acadCnt})</button>
      <button type="button" class="mk-chip" onclick="goToView('t3','t3-bteam')">Tim B (${btCnt})</button>
    </div>

    <div class="mk-sec-lbl"><span>Antrean Latihan Otomatis</span><button type="button" class="pd-card-cta" onclick="goToView('t3','t3-train')">Atur →</button></div>
    <div class="mk-train-box">${trainRows.length ? trainRows.join('') : '<div class="c-muted" style="font-size:11.5px">Belum ada pemain di antrean — buka menu Latihan untuk menambah.</div>'}</div>

    <div class="mk-sec-lbl"><span>Audit Skuad (Ringkas)</span><span>${rows.length} pemain</span></div>
    <div class="mk-list">${listHtml || '<div class="c-muted" style="font-size:12px">Tidak ada pemain yang cocok dengan filter ini.</div>'}</div>
  </div>`;
}

function renderRosterTable() {
  renderContractTimeline();
  renderRosterActionRadar();
  renderRosterQuickChips();
  const rows = getFilteredRoster();
  renderCompactSquadView(rows);

  const fBadge = document.getElementById('t4-foreign-badge');
  if (fBadge) {
    const full = D.roster || [];
    const fCnt = full.filter(isRosterForeign).length;
    const fCap = (D.meta && D.meta.foreignCap) || 7;
    const fMax = (D.meta && D.meta.foreignMax) || 9;
    const curFlt = ((document.getElementById('t4-filter') || {}).value) || 'ALL';
    const bCls = fCnt > fMax ? 'b-crit' : (fCnt > fCap ? 'b-warn' : 'b-good');
    fBadge.innerHTML = `<button type="button" class="badge ${bCls} mono" style="cursor:pointer" title="Klik untuk filter pemain asing skuad" onclick="setRosterQuickFilter('${curFlt === 'FOREIGN' ? 'ALL' : 'FOREIGN'}')">🌐 Asing ${fCnt}/${fCap} (Maks ${fMax}) · Lokal ${full.length - fCnt}</button>`;
  }

  document.getElementById('t4-tbl').innerHTML = `<thead><tr>
    ${thSort('name', 'Pemain')}
    ${thSort('pos', 'Pos')}
    ${thSort('force', 'Force')}
    ${thSort('potCap', 'PotCap')}
    ${thSort('stackPct', 'Skill Stack')}
    ${thSort('contractDays', 'Kontrak')}
    ${thSort('salary', 'Gaji/Bln')}
    ${thSort('energy', 'Energi', 'col-hide-mob')}
    ${thSort('age', 'Usia', 'col-hide-mob')}
    ${thSort('growthFrac', 'Growth', 'col-hide-mob')}
    ${thSort('marketValue', 'Nilai (Jual)', 'col-hide-mob')}
    ${thSort('estBuyersCount', 'Peminat', 'col-hide-mob')}
    ${thSort('action', 'Rekomendasi Aksi', 'col-desk-only')}
  </tr></thead><tbody>` + (rows.length ? rows.map(p => {
    const cB = p.contractDays <= 10 ? 'b-crit' : (p.contractDays < 60 ? 'b-good' : (p.contractDays <= 90 ? 'b-warn' : 'b-muted'));
    const dec = p.decision || null;
    const decLbl = dec ? dec.label : p.action;
    const decB = dec ? dec.cls : ({ crit: 'b-crit', warn: 'b-warn', good: 'b-good', accent: 'b-accent', info: 'b-info', muted: 'b-muted' }[p.actionCls] || 'b-muted');
    const decTip = dec ? `${dec.reason}${dec.alternative ? ' | ' + dec.alternative : ''}` : p.action;
    const bondBadge = p.coachBond === 'idol'
      ? ' <span class="badge b-good" title="Coach Bond IDOL (#21358): gaji kontrak -15%">💚 IDOL</span>'
      : (p.coachBond === 'foe'
        ? ' <span class="badge b-crit" title="Coach Bond FOE (#21358): gaji kontrak +30%">💔 FOE</span>'
        : ((p.nearIdolGamesLeft || 0) > 0 && p.gamesPlayed >= 10 ? ` <span class="badge b-sky" title="Main ${p.nearIdolGamesLeft} laga lagi tahun ke-2 → Idol (-15% gaji)">💚 ${p.gamesPlayed}/15</span>` : ''));
    const slumpBadge = (p.fineSlump > 0) ? ` <span class="badge b-crit" title="${esc(tipFor('SLUMP'))}">SLUMP -${p.fineSlumpPct}%</span>` : '';
    const soreBadge = p.raiseSore ? ' <span class="badge b-crit" title="Kecewa permintaan naik gaji ditolak (UNHAPPY)">raiseSore</span>' : (p.openRaiseAsk ? ` <span class="badge b-warn" title="Minta naik gaji +${p.openRaiseAsk.increasePct}% (status open — 0 unhappy)">💼 +${p.openRaiseAsk.increasePct}%</span>` : '');
    const narTag = p.noAutoRenew ? '<div class="c-muted" style="font-size:10px">noAutoRenew ✓</div>' : '';
    const loopTag = p.autoRenewLoophole ? `<div class="c-sky" style="font-size:10px" title="${esc(tipFor('LOOPHOLE'))}">💎 Auto-Renew 0%</div>` : '';
    const endSaleTag = (p.endingSaleMul && p.endingSaleMul < 1.0 && !p.loanedFrom)
      ? `<div class="c-amber" style="font-size:10px" title="Potongan ENDING_SALE saat jual cepat di SellDialog (#22262) — perpanjang >365h dulu jika mau dijual">Sell -${Math.round((1 - p.endingSaleMul) * 100)}% (${fmtM(p.effSellDialogMV)})</div>`
      : '';
    const isF = isRosterForeign(p);
    const gap = Math.max(0, (p.potCap || p.force) - p.force);
    const demCompact = typeof buyerDemandBadgeHtml === 'function' ? buyerDemandBadgeHtml(p, true) : '';
    const demFull = typeof buyerDemandBadgeHtml === 'function' ? buyerDemandBadgeHtml(p, false) : '-';
    const mobMetaParts = [];
    if (p.nationality) mobMetaParts.push(esc(p.nationality));
    if (p.coachBond === 'idol') mobMetaParts.push('<span class="c-green">♥ Idol</span>');
    else if (p.coachBond === 'foe') mobMetaParts.push('<span class="c-red">💔 Foe</span>');
    if (p.isTrap) mobMetaParts.push('<span class="c-red">TRAP</span>');
    else if (p.isSuperGem) mobMetaParts.push('<span class="c-purple">⭐ SGem</span>');
    else if (p.isGem) mobMetaParts.push('<span class="c-green">Gem</span>');
    if (p.estBuyersCount > 0) mobMetaParts.push(`${p.estBuyersCount} klb`);
    const mobMetaLine = mobMetaParts.length ? `<div class="roster-mob-meta c-muted">${mobMetaParts.join(' · ')}</div>` : '';
    return `<tr data-force="${p.force}" data-potcap="${p.potCap}" data-foreign="${isF ? '1' : '0'}">
      <td>
        <div><a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a> ${p.top ? '👑' : (p.star ? '⭐' : '')}<span class="roster-desk-badges">${bondBadge}</span> ${p.injured ? `<span class="badge b-crit">🏥${p.injuryDays}d</span>` : ''}${slumpBadge}${soreBadge}</div>
        ${mobMetaLine}
        <div class="origin-meta roster-desk-badges">
          ${originNoteHtml(p)}
          ${p.isTrap ? `<span class="badge b-crit origin-note" title="${esc(tipFor('TRAP'))}">TRAP</span>` : (p.isSuperGem ? `<span class="badge b-accent origin-note" title="${esc(tipFor('SGEM'))}">⭐ SUPER GEM</span>` : (p.isGem ? `<span class="badge b-good origin-note" title="${esc(tipFor('GEM'))}">GEM</span>` : ''))}
        </div>
        <div class="inline-sticky-meta">
          <span class="badge ${decB}" title="${esc(decTip)}">${esc(decLbl)}</span>
          <span class="roster-desk-badges">${demCompact}</span>
        </div>
      </td>
      <td>
        <div><b>${fmtPos(p.pos)}</b> <span class="${p.foot === 'A' ? 'c-green' : 'c-muted'}" style="font-size:10px;${p.foot === 'A' ? 'font-weight:800' : ''}" ${p.foot === 'A' ? `title="${esc(tipFor('FOOTA'))}"` : ''}>${fmtFoot(p.foot)}</span></div>
        ${p.adaptedPos ? `<span class="badge b-good" style="font-size:9px" title="${esc(tipFor('ADAPT'))}">${p.swappedMain ? '⇄' : '+'}${fmtPos(p.adaptedPos)}</span>` : (p.adaptingPos ? `<span class="badge b-sky" style="font-size:9px" title="${esc(tipFor('ADAPT'))}">→${fmtPos(p.adaptingPos)} ${Math.round(p.apv || 0)}%</span>` : '')}
      </td>
      <td class="mono"><b>${p.force}</b></td>
      <td class="mono"><b class="c-green">${p.potCap}</b>${(p.seasonPotCap && p.seasonPotCap.status === 'projected' && p.seasonPotCap.projected !== p.potCap) ? ` <span class="c-sky" style="font-size:10px">(→${p.seasonPotCap.projected})</span>` : ''}<div class="c-muted" style="font-size:10px">UI ${p.potential}${gap > 0 ? ` · +${gap}` : ' · max'}${(p.seasonPotCap && p.seasonPotCap.status === 'insufficient_data') ? ' · <span title="Syarat evaluasi kenaikan: min. 15 laga & 15 rating">data &lt;15</span>' : ''}</div></td>
      <td>${skillStackCellHtml(p)}</td>
      <td><span class="badge ${cB} mono">${p.contractDays}d</span>${loopTag}${p.benchCutSave ? `<div class="c-sky" style="font-size:10px">Bangku -${fmtM(p.benchCutSave)}</div>` : ''}${narTag}</td>
      <td class="mono">${fmtM(p.salary)}</td>
      <td class="col-hide-mob">${energyPillHtml(p.energy)}</td>
      <td class="mono col-hide-mob ${p.age >= p.sellWarnAge ? 'c-amber' : ''}">${p.age} <span class="c-muted">(@${p.declineAge})</span></td>
      <td class="col-hide-mob">${growthBarHtml(p.growthFrac, p.nearDrop, p.nextStepGf, p.aheadOfAge)}</td>
      <td class="mono col-hide-mob">${fmtM(p.marketValue)} <div class="c-muted" style="font-size:10px">Real ~${fmtM(p.estRealSale)}</div>${endSaleTag}</td>
      <td class="col-hide-mob">${demFull}</td>
      <td class="col-desk-only"><span class="badge ${decB}" title="${esc(decTip)}">${esc(decLbl)}</span>${dec && dec.alternative ? '<div class="c-muted" style="font-size:10px;margin-top:2px">Ada alternatif di detail</div>' : ''}</td>
    </tr>`;
  }).join('') : '<tr><td colspan="13" class="c-muted">Tidak ada pemain yang cocok dengan filter ini.</td></tr>') + `</tbody>`;
  syncTableAllColsClass('t4-tbl');
}

function getTrainQueueKey() {
  const uid = (D && D.meta && D.meta.userId) ? D.meta.userId : 'default';
  return 'lf_train_queue_v1_' + uid;
}
function getTrainQueue() {
  try {
    const raw = JSON.parse(localStorage.getItem(getTrainQueueKey()) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}
function saveTrainQueue(arr) {
  try { localStorage.setItem(getTrainQueueKey(), JSON.stringify((arr || []).slice(0, 6))); } catch {}
}
function addToTrainQueue(pid, name, pos) {
  if (!pid) return;
  const q = getTrainQueue();
  if (q.some(x => x.id === pid)) { showToast('Sudah ada di Antrean Latihan.'); return; }
  if (q.length >= 6) { showToast('Antrean maksimal 6 pemain.'); return; }
  q.push({ id: pid, name: name || 'Pemain', pos: pos || '' });
  saveTrainQueue(q);
  renderTrainingAudit();
  if (typeof renderPlanHome === 'function') { try { renderPlanHome(); } catch (_) {} }
  showToast(`📋 Masuk antrean #${q.length}: ${name || 'Pemain'}`);
}
function removeFromTrainQueue(pid) {
  saveTrainQueue(getTrainQueue().filter(x => x.id !== pid));
  renderTrainingAudit();
  if (typeof renderPlanHome === 'function') { try { renderPlanHome(); } catch (_) {} }
}
function moveTrainQueue(idx, dir) {
  const q = getTrainQueue();
  const nxt = idx + dir;
  if (idx < 0 || nxt < 0 || nxt >= q.length) return;
  const tmp = q[idx]; q[idx] = q[nxt]; q[nxt] = tmp;
  saveTrainQueue(q);
  renderTrainingAudit();
  if (typeof renderPlanHome === 'function') { try { renderPlanHome(); } catch (_) {} }
}

function renderTrainingAudit() {
  const tr = D.trainAudit;
  const el = document.getElementById('t4-training');
  if (!el || !tr) return;

  const byId = Object.fromEntries((D.roster || []).map(p => [p.id, p]));
  const wastedSet = new Set(tr.wastedNames || []);
  const vetSlowSet = new Set(tr.veteranSlowNames || []);
  const elite97Set = new Set(tr.eliteCap97InSlotNames || []);
  const curIds = tr.currentIds || [];
  const totalSlots = Math.max(Number(tr.slots) || 2, curIds.length);

  const curCards = curIds.length
    ? curIds.map((id, idx) => {
        const p = byId[id];
        if (!p) return '';
        const spProj = (p.seasonPotCap && p.seasonPotCap.status === 'projected') ? p.seasonPotCap.projected : null;
        const projUp = spProj !== null && spProj > p.potCap && p.age <= 28 && p.age < p.declineAge;
        const isVetSlow = vetSlowSet.has(p.name) || p.age >= p.declineAge;
        const isElite97 = !isVetSlow && (elite97Set.has(p.name) || p.atEliteCap100);
        const isW = !isVetSlow && (wastedSet.has(p.name) || (p.force >= p.potCap));
        const gap = Math.max(0, p.potCap - p.force);
        const slotBadgeCls = isVetSlow ? 'b-info' : (isElite97 ? 'b-warn' : (isW ? (projUp ? 'b-warn' : 'b-crit') : 'b-good'));
        const slotBadgeTxt = isVetSlow ? 'TAHAN REGRESI' : (isElite97 ? 'PLAFON 97' : (isW ? (projUp ? 'MENTOK S.D. AKHIR' : 'MENTOK!') : 'SLOT #' + (idx + 1)));
        const slotSubTxt = isVetSlow
          ? `Usia regresi (≥${p.declineAge}th): Special Training memperlambat penurunan (#23317 TRAIN_VETERAN_MUL).`
          : (isElite97
            ? `Plafon pertumbuhan skala 100 di <b>97</b> (PotCap save ${p.potCap}) — <i>status bukti: terverifikasi pada #23317 weeklyEvolve (skala 100, OTA fac5fb1f); jalur Special Training lain sedang diverifikasi</i>.`
            : (isW
              ? (projUp
                ? `Mentok kini, proyeksi akhir musim → <b>${spProj}</b>; sementara slot dapat dipakai kandidat ber-gap.`
                : 'Slot terbuang — ganti dengan kandidat Prioritas di kanan!')
              : `Growth ${p.growthFrac >= 0 ? '+' : ''}${p.growthFrac} · ${fmtSkills(p.s1, p.s2)} (${p.stackGrade})${projUp ? ` · Akhir musim → <b>${spProj}</b>` : ''}`));
        return `<div class="alert-item ${isW && !projUp && !isElite97 ? 'CRITICAL' : ''}" style="cursor:pointer;margin-bottom:6px" onclick="openPlayerDrawer('roster','${escJs(p.id)}')">
          <span class="badge ${slotBadgeCls}">${slotBadgeTxt}</span>
          <div style="flex:1;min-width:0">
            <b>${esc(p.name)}</b> <span class="c-muted">(${fmtPos(p.pos)} ${p.age}th)</span> · <span class="mono c-green">${p.force}→${p.potCap} (+${gap})</span>
            <div class="c-muted" style="font-size:11px;margin-top:2px">${slotSubTxt}</div>
          </div>
        </div>`;
      }).join('')
    : '<div class="c-muted">Belum ada slot manual terbaca (mode otomatis).</div>';

  // Gunakan x.id langsung (100% bebas bug nama kembar!) + tampilkan Top slots + Alternatif
  const idealCards = (tr.ideal || []).map((x, idx) => {
    const pid = x.id || '';
    const pObj = pid ? byId[pid] : (D.roster || []).find(r => r.name === x.name && r.pos === x.pos);
    const resolvedId = pObj ? pObj.id : pid;
    const isAct = Boolean(resolvedId && curIds.includes(resolvedId));
    const isTopSlot = idx < totalSlots;
    const badgeCls = isAct ? 'b-good' : (isTopSlot ? 'b-info' : 'b-muted');
    const badgeTxt = isAct ? '✓ SUDAH MASUK' : (isTopSlot ? `PRIORITAS #${idx + 1}` : `ALT #${idx + 1}`);
    const gf = (x.growthFrac !== undefined) ? x.growthFrac : (pObj ? pObj.growthFrac : 0);
    const stGrade = x.stackGrade || (pObj ? pObj.stackGrade : '');
    const isNonSt = x.nonStack !== undefined ? x.nonStack : (pObj ? pObj.nonStack : false);
    const stTag = isNonSt ? '<span class="badge b-crit">NON-STACK</span>' : (stGrade === 'GOD' ? '<span class="badge b-good">GOD</span>' : '');

    const reqGf = (pObj && pObj.nextStepGf) || 1;
    const isNearUp = gf >= reqGf * 0.75;
    const spProjLine = (x.seasonPotCap && x.seasonPotCap.status === 'projected' && x.seasonPotCap.projected !== x.potCap)
      ? ` · Akhir musim → <b>${x.seasonPotCap.projected}</b>`
      : (x.seasonPotCap && x.seasonPotCap.status === 'insufficient_data'
        ? ` · Rating ${x.seasonPotCap.games}/15 laga, ${x.seasonPotCap.ratingCount}/15 rtg`
        : (x.seasonPotCap && x.seasonPotCap.status === 'missing_data' ? ' · Data rating belum cukup' : ''));
    const tqHas = Boolean(resolvedId && getTrainQueue().some(q => q.id === resolvedId));
    return `<div class="alert-item" style="cursor:pointer;margin-bottom:6px;border-color:${isAct ? 'rgba(16,185,129,.45)' : (isTopSlot ? 'rgba(56,189,248,.45)' : 'var(--border)')}" ${resolvedId ? `onclick="openPlayerDrawer('roster','${escJs(resolvedId)}')"` : ''}>
      <span class="badge ${badgeCls}">${badgeTxt}</span>
      <div style="flex:1;min-width:0">
        <b>${esc(x.name)}</b> <span class="c-muted">(${fmtPos(x.pos)} ${x.age}th)</span> · <span class="mono c-green"><b>${x.force}→${x.potCap} (+${x.gap})</b></span> ${stTag}
        <div class="c-muted" style="font-size:11px;margin-top:2px">Growth <b class="mono">${gf >= 0 ? '+' : ''}${Number(gf).toFixed(2)}</b>${reqGf > 1 ? `/${reqGf.toFixed(2)}` : ''}${isNearUp ? ' 🔥 sebentar lagi +1F!' : ''}${spProjLine}</div>
      </div>
      ${(!isAct && resolvedId) ? `<button type="button" class="btn btn-sm ${tqHas ? 'btn-sky' : ''}" onclick="event.stopPropagation();${tqHas ? `removeFromTrainQueue('${escJs(resolvedId)}')` : `addToTrainQueue('${escJs(resolvedId)}','${escJs(x.name)}','${escJs(x.pos)}')`}">${tqHas ? '✓ Antre' : '+ Antre'}</button>` : ''}
    </div>`;
  }).join('');

  const autoWarn = tr.mode === 'auto'
    ? `<div class="alert-item CRITICAL mb-8"><span class="badge b-crit">AUTO AKTIF</span><div><b>Mode AUTO Special Training aktif!</b> Di bytecode #22099, <code>trainAutoPicks</code> Pass 1 hanya memilih usia termuda (&lt;32 thn) tanpa cek potCap, lalu Pass 2 mengisi sisa slot over-cap usia ≤30 (bukan prioritas Wonderkid &amp; Skill Stack terbaikmu). Sebaiknya ubah ke <b>MANUAL</b>!</div></div>`
    : '';
  const ad = D.adaptAudit || null;
  const sk = D.skillAudit || null;
  const adaptHtml = ad ? (() => {
    const actCards = (ad.active || []).length
      ? ad.active.map(a => {
          const drwKind = a.teamTag === 'Tim B' ? 'bteam' : 'roster';
          const injBadge = a.pausedByInjury ? ` · <b class="c-red">⏸ Dijeda Cedera (${a.injuryDays}h)</b>` : '';
          const teamPill = a.teamTag === 'Tim B' ? '<span class="badge b-accent">Tim B</span> ' : '';
          const swapNote = a.swapMain ? ' · 🔄 Swap posisi utama @100%' : '';
          return `<div class="alert-item" style="cursor:pointer;margin-bottom:6px;border-color:${a.partialReady ? 'rgba(56,189,248,.45)' : 'var(--border)'}" onclick="openPlayerDrawer('${drwKind}','${escJs(a.id)}')">
          <span class="badge ${a.partialReady ? 'b-sky' : 'b-info'} mono">${a.pct}%</span>
          <div style="flex:1;min-width:0">
            ${teamPill}<b>${esc(a.name)}</b> <span class="mono">${fmtPos(a.pos)} → <b class="c-green">${fmtPos(a.targetPos)}</b></span>
            <div class="c-muted" style="font-size:11px;margin-top:2px">+${a.weeklyGain}%/mgg · ETA ~<b>${a.weeksLeft} mgg</b>${a.partialReady ? ' · <b class="c-sky">≥34% aktif 0.85x OOP!</b>' : ' (butuh ≥34% untuk 0.85x)'}${swapNote}${injBadge}</div>
          </div>
        </div>`;
        }).join('')
      : `<div class="c-muted" style="font-size:11.5px;margin-bottom:6px">Belum ada pemain Senior/Tim B yang sedang menjalani adaptasi posisi (${ad.usedSlots}/${ad.slots} slot CT terpakai).</div>`;
    const queueList = Array.isArray(ad.queue) ? ad.queue : [];
    const queueHtml = queueList.length
      ? `<div style="margin-bottom:8px;padding:7px 9px;background:var(--bg3);border:1px solid var(--border);border-radius:8px;font-size:11px">
          <b>📋 Antrean Adaptasi (save.adaptQueue: ${queueList.length}/${ad.queueMax || 10}, Senior + Tim B):</b>
          <div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:5px">${queueList.map((q, idx) => {
            const drwKind = q.teamTag === 'Tim B' ? 'bteam' : 'roster';
            const sub = q.ineligibleReason ? `⚠ ${esc(q.ineligibleReason)}` : `~${q.weeksLeft} mgg${q.pausedByInjury ? ' · dijeda cedera' : ''}`;
            return `<span class="tl-pill" onclick="openPlayerDrawer('${drwKind}','${escJs(q.id)}')" title="${esc(sub)}">#${idx + 1} <b>${esc(q.name)}</b> ${q.teamTag === 'Tim B' ? '(B) ' : ''}<span class="mono c-sky">${fmtPos(q.pos)}→${fmtPos(q.targetPos)}</span></span>`;
          }).join('')}</div>
        </div>`
      : '';
    const donePills = (ad.completed || []).length
      ? `<details class="glossary-inline" style="margin-bottom:8px;padding:6px 9px"><summary style="font-size:11px">✅ Selesai Adaptasi 100% (${ad.completed.length} pemain) ▼</summary><div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">${ad.completed.map(c => `<span class="tl-pill" onclick="openPlayerDrawer('${c.teamTag === 'Tim B' ? 'bteam' : 'roster'}','${escJs(c.id)}')"><b>${esc(c.name)}</b>${c.teamTag === 'Tim B' ? ' (B)' : ''} <span class="mono c-green">${fmtPos(c.pos)}+${fmtPos(c.adaptedPos)}</span></span>`).join('')}</div></details>`
      : '';
    const recCards = (ad.recommendations || []).length
      ? ad.recommendations.slice(0, 4).map(r => `<div class="alert-item" style="cursor:pointer;margin-bottom:6px" onclick="openPlayerDrawer('roster','${escJs(r.id)}')">
          <span class="badge ${r.fillsHole ? 'b-good' : 'b-accent'}">${fmtPos(r.pos)}→${fmtPos(r.targetPos)}</span>
          <div style="flex:1;min-width:0">
            <b>${esc(r.name)}</b> <span class="c-muted mono">(F${r.force}→${r.potCap} · ${r.age}th)</span> · <b class="c-sky mono">~${r.weeksEst} mgg</b>
            <div class="c-muted" style="font-size:11px;margin-top:2px">${esc(r.reason)} (+${r.weeklyGain}%/mgg)</div>
          </div>
        </div>`).join('')
      : '<div class="c-muted" style="font-size:11.5px">Kedalaman tiap posisi sudah merata.</div>';
    const skillHtml = sk ? renderSkillPlanSectionHtml(sk) : '';
    const isMobTrain = typeof window !== 'undefined' && window.innerWidth <= 768;
    const adaptOpen = isMobTrain ? ((ad.active || []).length > 0 ? '' : '') : 'open';
    return `<details class="glossary-inline" ${adaptOpen} style="margin-top:10px;padding:8px 10px">
      <summary style="font-size:12px;font-weight:800" title="${esc(tipFor('ADAPT'))}">🎯 Adaptasi Posisi <span class="c-muted mono">(${ad.usedSlots}/${ad.slots} Slot · CT Lv ${ad.ctLevel})</span></summary>
      <div style="margin-top:8px">
        <div class="mb-8"><span class="badge b-info">≥34% → 0.85x · 100% → 1.00x · Antrean maks ${ad.queueMax || 10}</span></div>
        ${donePills}${queueHtml}
        <div class="grid g2">
          <div><h3>📌 Sedang Adaptasi (${(ad.active || []).length}/${ad.slots})</h3>${actCards}</div>
          <div><h3>✨ Kandidat Adaptasi Terbaik</h3>${recCards}</div>
        </div>
      </div>
    </details>${skillHtml ? `<details class="glossary-inline" ${isMobTrain ? '' : 'open'} style="margin-top:8px;padding:8px 10px"><summary style="font-size:12px;font-weight:800">⚡ Rekomendasi Latihan Skill <span class="c-muted mono">(Formasi &amp; Playstyle)</span></summary><div style="margin-top:8px">${skillHtml}</div></details>` : ''}`;
  })() : '';

  const gkStaffBadge = (D.staffAudit && D.staffAudit.hasSaveStaff)
    ? (() => {
        const g = Number(tr.gkStaffBoost || 0);
        const cls = g > 0 ? 'b-good' : (g < 0 ? 'b-crit' : 'b-info');
        return ` | <span class="badge ${cls} mono">🧤 GK Coach: ${g >= 0 ? '+' : ''}${(g * 100).toFixed(2)}%/mgg</span>`;
      })()
    : '';

  const eliteExcludedNote = (tr.eliteCap97Names && tr.eliteCap97Names.length)
    ? `<div class="c-muted" style="font-size:11.5px;margin-top:6px">ℹ️ Plafon pertumbuhan <b>Force 97</b> (status bukti: terverifikasi pada #23317 weeklyEvolve skala 100, OTA fac5fb1f; jalur Special Training lain sedang diverifikasi): <b>${esc(tr.eliteCap97Names.join(', '))}</b> (PotCap save tetap ditampilkan di profil).</div>`
    : '';
    const seasonCapRadarHtml = renderSeasonCapRadarHtml();
  const tqList = getTrainQueue();
  const tqHtml = tqList.length ? `<div class="tq-box">
      <div class="flex-between mb-8" style="gap:6px"><b style="font-size:12.5px">📋 Antrean Latihan Berikutnya (${tqList.length}/6)</b><span class="c-muted" style="font-size:10.5px">Tersimpan otomatis di HP</span></div>
      ${tqList.map((it, idx) => `<div class="tq-row">
        <div style="min-width:0;cursor:pointer" onclick="openPlayerDrawer('roster','${escJs(it.id)}')"><b>${idx + 1}. ${esc(it.name)}</b> <span class="c-muted">(${esc(fmtPos(it.pos))})</span></div>
        <div style="display:flex;gap:4px;flex-shrink:0">
          ${idx > 0 ? `<button type="button" class="btn btn-sm" onclick="moveTrainQueue(${idx},-1)">↑</button>` : ''}
          ${idx < tqList.length - 1 ? `<button type="button" class="btn btn-sm" onclick="moveTrainQueue(${idx},1)">↓</button>` : ''}
          <button type="button" class="btn btn-sm" onclick="removeFromTrainQueue('${escJs(it.id)}')">✕</button>
        </div>
      </div>`).join('')}
    </div>` : '';

  el.innerHTML = `
    <div class="mb-8">Mode: <b class="${tr.mode === 'auto' ? 'c-red' : 'c-green'}">${tr.mode.toUpperCase()}</b> | Kapasitas CT Lv ${D.meta.ctLevel}: <b class="c-sky">${totalSlots} slot</b>${gkStaffBadge}</div>
    ${autoWarn}
    <div class="grid g2">
      <div><h3>📌 Slot Aktif Saat Ini (${curIds.length}/${totalSlots})</h3>${curCards}</div>
      <div><h3>✨ Rekomendasi Terbaik (Top ${totalSlots} + Alternatif)</h3>${idealCards || '<div class="c-muted">Tidak ada kandidat muda dengan gap > 0.</div>'}</div>
    </div>
    ${tqHtml}
    ${eliteExcludedNote}
    ${seasonCapRadarHtml}
    ${renderFootRetrainCardHtml()}
    ${renderMentorPairsCardHtml()}
    ${adaptHtml}`;
}

function renderFootRetrainCardHtml() {
  const R = window.LFEngine && LFEngine.roster;
  if (!R || typeof R.evaluateFootRetrain !== 'function') return '';
  const roster = D.roster || [];
  const ctLv = (D.meta && D.meta.ctLevel) || 1;
  const active = roster.filter(p => typeof p.fp === 'number' && String(p.foot || '').toUpperCase() !== 'A');
  const maxSlots = ctLv >= 5 ? 2 : 1;
  const cands = roster
    .filter(p => !active.some(a => a.id === p.id))
    .map(p => ({ p, ev: R.evaluateFootRetrain(p, ctLv, active.length) }))
    .filter(x => x.ev.canStart)
    .sort((a, b) => (a.ev.baseWeeks - b.ev.baseWeeks) || (Number(b.p.potGap || 0) - Number(a.p.potGap || 0)) || (Number(b.p.potCap || 0) - Number(a.p.potCap || 0)))
    .slice(0, 6);
  if (!active.length && !cands.length) return '';
  const pill = (p, txt, cls) => `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b> <span class="mono ${cls}">${esc(txt)}</span></span>`;
  return `<details class="glossary-inline" style="margin-top:8px;padding:8px 10px">
    <summary>🦶 Latihan Kaki Lemah (<code>OTA 4.0.0</code>): ${active.length}/${maxSlots} slot aktif · ${cands.length} kandidat ideal ${ctLv >= 5 ? '<span class="badge b-good" style="margin-left:4px">CT≥5: 2 Slot</span>' : '<span class="badge b-muted" style="margin-left:4px">CT&lt;5: 1 Slot</span>'} ▼</summary>
    <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;font-size:11.5px">
      ${active.length ? `<div><b class="c-sky">⏳ Sedang Berjalan:</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${active.map(p => {
        const ev = R.evaluateFootRetrain(p, ctLv, active.length);
        return pill(p, `${Math.round(ev.progress)}% · ~${ev.weeksLeft} mgg${ev.pausedByInjury ? ' (Jeda Cedera)' : ''}`, ev.pausedByInjury ? 'c-amber' : 'c-sky');
      }).join('')}</div></div>` : ''}
      ${cands.length ? `<div><b class="c-green">✨ Prioritas Utama (kaki satu → Both 'A'):</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${cands.map(x => pill(x.p, `${fmtPos(x.p.pos)} · ${x.p.age}th · ${x.p.foot}→A (~${x.ev.weeksLeft} mgg)`, 'c-green')).join('')}</div></div>` : ''}
      <div class="c-muted" style="font-size:11px">Aturan terverifikasi <code>e3de7030</code>: outfield usia ≤34 th (bukan GK), durasi dasar 10/14/20 mgg (≤23 / 24–29 / 30–34 th), dipercepat −4%/lv CT (maks 2×), berhenti sementara saat cedera.</div>
    </div>
  </details>`;
}

function renderMentorPairsCardHtml() {
  const R = window.LFEngine && LFEngine.roster;
  if (!R || typeof R.findMentorPairs !== 'function') return '';
  const pairs = R.findMentorPairs(D.roster || []);
  if (!pairs.length) return '';
  const totalLinks = pairs.reduce((s, x) => s + x.mentees.length, 0);
  const pill = (p, txt, cls) => `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b> <span class="mono ${cls}">${esc(txt)}</span></span>`;
  return `<details class="glossary-inline" style="margin-top:8px;padding:8px 10px">
    <summary>🎓 Pasangan Mentoring (<code>OTA 4.0.0</code>): ${pairs.length} veteran · ${totalLinks} pasangan satu sektor ▼</summary>
    <div style="margin-top:8px;display:flex;flex-direction:column;gap:7px;font-size:11.5px">
      ${pairs.slice(0, 6).map(pair => `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:6px 9px">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="badge b-info mono">${esc(pair.sector)}</span>
          ${pill(pair.mentor, `${fmtPos(pair.mentor.pos)} · ${pair.mentor.age}th`, 'c-amber')}
          <span class="c-muted">→</span>
          ${pair.mentees.map(m => pill(m, `${fmtPos(m.pos)} · ${m.age}th · F${m.force}→${m.potCap}`, 'c-green')).join('')}
        </div>
      </div>`).join('')}
      <div class="c-muted" style="font-size:11px">Syarat <code>e3de7030</code>: mentor ≥30 th, mentee ≤21 th, sektor sama (G/D/M/A), maks 2 mentee per veteran. Jangan buru-buru jual veteran inti jika ada wonderkid di sektornya.</div>
    </div>
  </details>`;
}

function renderSeasonCapRadarHtml() {
  const roster = D.roster || [];
  const upCands = [];
  const nearCands = [];
  const downCands = [];
  for (const p of roster) {
    const sp = p && p.seasonPotCap;
    if (!sp) continue;
    if (sp.status === 'projected' && sp.projected > p.potCap) upCands.push(p);
    else if (sp.status === 'projected' && (sp.deltaInternal || 0) < 0) downCands.push(p);
    else if (sp.status === 'insufficient_data' && Number(sp.games || 0) >= 10 && Number(sp.average || 0) >= 6.5) nearCands.push(p);
  }
  const totalHit = upCands.length + nearCands.length + downCands.length;
  if (!totalHit) return '';
  const pill = (p, txt, cls) => `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b> <span class="mono ${cls}">${esc(txt)}</span></span>`;
  return `<details class="glossary-inline" style="margin-top:8px;padding:8px 10px">
    <summary>🎯 Radar Akhir Musim (<code>applyFormCap</code> · OTA e3de7030 Terverifikasi): ⬆ ${upCands.length} Peluang Naik · ⏳ ${nearCands.length} Dekati Syarat 15 Laga · ⚠ ${downCands.length} Risiko Turun ▼</summary>
    <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;font-size:11.5px">
      ${upCands.length ? `<div><b class="c-green">⬆ Proyeksi PotCap Naik Saat Evaluasi Musim:</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${upCands.map(p => pill(p, `F${p.force}/Cap${p.potCap}→${p.seasonPotCap.projected} (${p.seasonPotCap.games}lg · ${(p.seasonPotCap.average || 0).toFixed(2)})`, 'c-green')).join('')}</div></div>` : ''}
      ${nearCands.length ? `<div><b class="c-sky">⏳ Mendekati Syarat Minimal 15 Laga &amp; 15 Rating:</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${nearCands.map(p => pill(p, `${p.seasonPotCap.games}/15 lg · ${(p.seasonPotCap.average || 0).toFixed(2)} rtg`, 'c-sky')).join('')}</div></div>` : ''}
      ${downCands.length ? `<div><b class="c-amber">⚠ Risiko Penurunan Internal (−1):</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${downCands.map(p => pill(p, `${p.seasonPotCap.games}lg · rtg ${(p.seasonPotCap.average || 0).toFixed(2)}`, 'c-amber')).join('')}</div></div>` : ''}
      <div class="c-muted" style="font-size:11px">Berdasarkan cabang <code>projectSeasonPotCap</code> yang terverifikasi (usia ≤28, ≥15 laga &amp; ≥15 rating, atau usia 23–28 dengan &lt;5 laga). Nilai dapat berubah hingga pergantian musim.</div>
    </div>
  </details>`;
}

function setSkillPlanGoal(goal) {
  if (typeof skillPlanPrefs === 'undefined') return;
  skillPlanPrefs.goal = goal || 'season_xi';
  if (typeof _skillPlanUiCache !== 'undefined') _skillPlanUiCache = null;
  renderTrainingAudit();
}

function setSkillPlanFormation(fk) {
  if (typeof skillPlanPrefs === 'undefined') return;
  skillPlanPrefs.formation = fk || 'auto';
  if (typeof _skillPlanUiCache !== 'undefined') _skillPlanUiCache = null;
  renderTrainingAudit();
}

function setSkillPlanPlayStyle(st) {
  if (typeof skillPlanPrefs === 'undefined') return;
  skillPlanPrefs.playStyle = st || 'auto';
  if (typeof _skillPlanUiCache !== 'undefined') _skillPlanUiCache = null;
  renderTrainingAudit();
}

function setSkillPlanMatchIdx(idx) {
  if (typeof skillPlanPrefs === 'undefined') return;
  skillPlanPrefs.matchIdx = Number(idx) || 0;
  if (typeof _skillPlanUiCache !== 'undefined') _skillPlanUiCache = null;
  renderTrainingAudit();
}

function renderSkillRecCard(ev, rankIdx, isPrimary) {
  if (!ev) return '';
  const role = ev.role || {};
  const st = ev.status || {};
  const tm = ev.timing || {};
  const isStart = ev.planGroup === 'startable';
  const roleTxt = role.isStarter
    ? `Starter · Slot ${fmtPos(role.slotPos)} (Sektor ${role.sectorCode}${role.isWildcard ? ' · Wildcard' : ''})`
    : `Cadangan / Prospek (Sektor ${role.sectorCode})`;
  let statusBadge = isStart
    ? `<span class="badge b-good">Bisa dimulai</span>`
    : `<span class="badge b-warn">Menunggu · ${esc(st.reason || 'terjadwal')}</span>`;
  if (tm.afterMatchDeadline) {
    statusBadge = `<span class="badge b-crit">Selesai setelah laga</span> ${statusBadge}`;
  }
  const altsHtml = (ev.alternatives && ev.alternatives.length)
    ? `<div class="c-muted" style="font-size:10.5px;margin-top:4px">Alternatif relevan: ${ev.alternatives.map(a => `<span class="mono">Slot ${a.slotNum}: ${esc(fmtSkill(a.oldSkill) || '-')}→<b>${esc(fmtSkill(a.newSkill))}</b> (Sektor ${a.sector.deltaPct >= 0 ? '+' : ''}${a.sector.deltaPct}%)</span>`).join(' · ')}</div>`
    : '';
  return `<div class="alert-item" style="cursor:pointer;margin-bottom:6px;border-color:${tm.afterMatchDeadline ? 'rgba(239,68,68,.45)' : (isStart && isPrimary ? 'rgba(16,185,129,.42)' : 'var(--border)')}" onclick="openPlayerDrawer('roster','${escJs(ev.playerId)}')">
    <span class="badge ${tm.afterMatchDeadline ? 'b-crit' : (isStart ? 'b-info' : 'b-muted')} mono">#${rankIdx + 1}</span>
    <div style="flex:1;min-width:0">
      <div class="flex-between" style="gap:6px;flex-wrap:wrap">
        <div><b>${esc(ev.playerName)}</b> <span class="c-muted">(${fmtPos(ev.pos)} · ${ev.age}th · F${ev.force}→${ev.potCap})</span></div>
        <div>${statusBadge}</div>
      </div>
      <div class="c-muted" style="font-size:11px;margin-top:2px">${esc(roleTxt)}</div>
      <div class="mono" style="font-size:11.5px;margin-top:3px">Skill ${ev.slotNum}: <span class="c-muted">${esc(fmtSkill(ev.oldSkill) || 'Kosong')}</span> → <b class="c-green">${esc(fmtSkill(ev.newSkill))}</b> · estimasi <b>~${tm.etaWeeks} mgg</b> <span class="c-muted">(+${tm.weeklyGain}%/mgg)</span></div>
      ${typeof formatSkillChangeSummaryHtml === 'function' ? formatSkillChangeSummaryHtml(ev) : ''}
      ${altsHtml}
    </div>
  </div>`;
}

function renderSkillPlanSectionHtml(sk) {
  if (!sk) return '';
  const plan = typeof getCurrentSkillPlan === 'function' ? getCurrentSkillPlan() : null;
  const ctx = plan && plan.context ? plan.context : null;
  const prefs = typeof skillPlanPrefs !== 'undefined' ? skillPlanPrefs : { goal: 'season_xi', formation: 'auto', playStyle: 'auto', matchIdx: 0 };

  const skAct = (sk.active || []).length
    ? sk.active.map(s => {
        const drwKind = s.teamTag === 'Tim B' ? 'bteam' : 'roster';
        const injTxt = s.pausedByInjury ? ` · <b class="c-red">⏸ Dijeda Cedera (${s.injuryDays}h)</b>` : '';
        return `<div class="alert-item" style="cursor:pointer;margin-bottom:6px" onclick="openPlayerDrawer('${drwKind}','${escJs(s.id)}')">
          <span class="badge b-sky mono">${s.pct}%</span>
          <div style="flex:1;min-width:0">
            ${s.teamTag === 'Tim B' ? '<span class="badge b-accent">Tim B</span> ' : ''}<b>${esc(s.name)}</b> <span class="mono">Slot ${s.slot} → <b class="c-green">${esc(fmtSkill(s.targetSkill))}</b></span>
            <div class="c-muted" style="font-size:11px;margin-top:2px">+${s.weeklyGain}%/mgg · ETA ~<b>${s.weeksLeft} mgg</b>${injTxt}</div>
          </div>
        </div>`;
      }).join('')
    : `<div class="c-muted" style="font-size:11.5px;margin-bottom:6px">Belum ada pemain aktif melatih skill (${sk.usedSlots}/${sk.slots} slot Senior · maks 1 perubahan/musim, usia ≤33, tanpa antrean skill).</div>`;
  const skBlocked = (sk.ineligible || []).length
    ? `<div style="margin-top:4px;margin-bottom:8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center"><span class="c-muted" style="font-size:11px">⛔ Terkunci Skill:</span>${sk.ineligible.map(b => `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(b.id)}')" title="${esc(b.reason)}"><b>${esc(b.name)}</b> <span class="c-amber">(${esc(b.reason)})</span></span>`).join('')}</div>`
    : '';

  if (!plan || !ctx) {
    return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
      <div class="flex-between mb-8" style="gap:6px;flex-wrap:wrap">
        <b>🧬 Latihan Skill Mingguan <span class="c-muted mono">(${sk.usedSlots}/${sk.slots} Slot · M${sk.season})</span></b>
        <span class="badge b-info">≤23th 8mgg · 24–29th 10mgg · &gt;29th 14mgg (CT −4%/lv, cap 0.5×)</span>
      </div>
      ${skAct}${skBlocked}
    </div>`;
  }

  const goals = [
    ['season_xi', 'Tim utama sepanjang musim'],
    ['match_strategy', 'Strategi laga'],
    ['youth_invest', 'Investasi pemain muda'],
  ];
  const goalPills = goals.map(([k, lbl]) =>
    `<button type="button" class="qchip ${ctx.goal === k ? 'active' : ''}" onclick="setSkillPlanGoal('${k}')">${lbl}</button>`
  ).join('');

  const formKeys = [...Object.keys(D.formations || {})];
  if (D.meta && D.meta.isCustomFormation && D.meta.activeFormationRaw && !formKeys.includes(D.meta.activeFormationRaw)) {
    formKeys.unshift(D.meta.activeFormationRaw);
  }
  const formOpts = `<option value="auto" ${prefs.formation === 'auto' ? 'selected' : ''}>Formasi: Otomatis</option>` +
    formKeys.map(fk => `<option value="${esc(fk)}" ${prefs.formation === fk ? 'selected' : ''}>${esc(fmtForm(fk))}</option>`).join('');

  const stylesAll = (CFG && Array.isArray(CFG.PLAY_STYLES_ALL)) ? CFG.PLAY_STYLES_ALL : ['balanced', 'offensive', 'counter', 'defensive', 'possession', 'vertical', 'direct', 'highPress', 'counterPress', 'lowBlock'];
  const stLabels = (CFG && CFG.PLAY_STYLE_LABELS) || {};
  const styleOpts = `<option value="auto" ${prefs.playStyle === 'auto' ? 'selected' : ''}>Gaya: Otomatis</option>` +
    stylesAll.map(k => `<option value="${esc(k)}" ${prefs.playStyle === k ? 'selected' : ''}>${esc(stLabels[k] || k)}</option>`).join('');

  const upcomingList = Array.isArray(D.upcoming) ? D.upcoming : [];
  const matchSel = (ctx.goal === 'match_strategy' && upcomingList.length)
    ? `<select onchange="setSkillPlanMatchIdx(this.value)" style="max-width:240px">${upcomingList.map((fx, i) => `<option value="${i}" ${i === (ctx.matchMeta ? ctx.matchMeta.index : 0) ? 'selected' : ''}>vs ${esc(fx.oppName)} (${esc(fx.dateStr || '-')})</option>`).join('')}</select>`
    : '';

  const stBefore = ctx.styleStatusBefore || {};
  const stBeforeTxt = stBefore.skills && stBefore.skills.length
    ? `${stBefore.matchCount}/${stBefore.outCount} outfield · Fit ${Number(stBefore.fit || 1).toFixed(2)}x${stBefore.saturated ? ' (Maks 1.20x)' : ''}`
    : `${esc(ctx.playStyleLabel)}`;

  const warns = [];
  if (ctx.mcStale) {
    warns.push(`<div class="alert-item mb-8"><span class="badge b-warn">MC USANG</span><div>Hasil Universal Monte Carlo sebelumnya tidak lagi cocok dengan skuad/formasi/save saat ini; konteks turun ke <b>${esc(ctx.sourceLabel)}</b>. <a class="clickable-name" onclick="goToView('t3','t3-xi')"><b>Perbarui MC di Tab Taktik →</b></a></div></div>`);
  }
  if (!ctx.xiValid) {
    warns.push(`<div class="alert-item CRITICAL mb-8"><span class="badge b-crit">XI BELUM LENGKAP</span><div>XI legal konteks gagal terbentuk penuh (kosong: ${esc((ctx.missingSlots || []).map(x => fmtPos(x.slot)).join(', ') || '-')}). Hasil dibatasi sampai skuad memenuhi kiper/kuota.</div></div>`);
  }
  if (ctx.goal === 'match_strategy' && !ctx.matchMeta) {
    warns.push(`<div class="alert-item mb-8"><span class="badge b-warn">JADWAL KOSONG</span><div>Tidak ada laga mendatang di save untuk mode Strategi laga.</div></div>`);
  }
  if (ctx.goal === 'youth_invest') {
    warns.push(`<div class="c-muted mb-8" style="font-size:11px">Catatan: Penilaian investasi pemain muda bersifat proyeksi peran masa depan, bukan kepastian pemain menjadi starter.</div>`);
  }

  const startPrimary = (plan.startable && plan.startable.primary) || [];
  const startSecondary = (plan.startable && plan.startable.secondary) || [];
  const planPrimary = (plan.planned && plan.planned.primary) || [];
  const planSecondary = (plan.planned && plan.planned.secondary) || [];

  const renderGroup = (title, list, emptyMsg, isPrimary, maxCount = 6) => {
    const shown = list.slice(0, maxCount);
    const body = shown.length
      ? shown.map((ev, i) => renderSkillRecCard(ev, i, isPrimary)).join('')
      : `<div class="c-muted" style="font-size:11px;margin-bottom:6px">${esc(emptyMsg)}</div>`;
    const rest = list.length > maxCount
      ? `<details class="glossary-inline" style="margin-bottom:6px"><summary>Lihat ${list.length - maxCount} kandidat lainnya (${list.length} total) ▼</summary><div style="margin-top:6px">${list.slice(maxCount).map((ev, i) => renderSkillRecCard(ev, maxCount + i, isPrimary)).join('')}</div></details>`
      : '';
    return `<div style="margin-top:6px"><div style="font-weight:700;font-size:12px;margin-bottom:4px">${esc(title)} <span class="c-muted mono">(${list.length})</span></div>${body}${rest}</div>`;
  };

  const secTag = ctx.formationManual ? 'Formasi Manual' : ctx.sourceLabel;
  const styleTag = ctx.playStyleManual ? `${ctx.playStyleLabel} (Manual)` : ctx.playStyleLabel;
  const ctxMatchLine = (ctx.goal === 'match_strategy' && ctx.matchMeta)
    ? ` · Laga: <b>vs ${esc(ctx.matchMeta.oppName)}</b> (${esc(ctx.matchMeta.dateStr || '-')}${ctx.matchMeta.daysUntil != null ? `, ${ctx.matchMeta.daysUntil}h lagi` : ''})`
    : '';

  const sourceExtraHtml = ctx.sourceType === 'mc'
    ? ' <span class="badge b-good">Simulasi Lintas Tipe Lawan (Tahap 2)</span>'
    : (!ctx.formationManual ? ` <button type="button" class="btn btn-sm" style="margin-left:4px" onclick="if(typeof runPlanHomeCrossScenarioMc==='function')runPlanHomeCrossScenarioMc();else goToView('t3','t3-xi')">⚡ Uji Lintas Lawan</button>` : '');

  return `<div id="t4-skill-plan-wrap" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
    <div class="flex-between mb-8" style="gap:6px;flex-wrap:wrap">
      <b>🧬 Rekomendasi Latihan Skill <span class="c-muted mono">(${sk.usedSlots}/${sk.slots} Slot · M${sk.season})</span></b>
      <span class="badge b-info">≤23th 8mgg · 24–29th 10mgg · &gt;29th 14mgg (CT −4%/lv, cap 0.5×)</span>
    </div>
    <div class="pill-row mb-8" style="gap:5px;align-items:center;flex-wrap:wrap">
      <span class="c-muted" style="font-size:11px;font-weight:700">Tujuan:</span>${goalPills}
    </div>
    <div class="pill-row mb-8" style="gap:6px;align-items:center;flex-wrap:wrap">
      <select onchange="setSkillPlanFormation(this.value)" style="max-width:210px">${formOpts}</select>
      <select onchange="setSkillPlanPlayStyle(this.value)" style="max-width:190px">${styleOpts}</select>
      ${matchSel}
    </div>
    <div style="margin-bottom:8px;padding:7px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:8px;font-size:11px;line-height:1.45">
      <div><b>Konteks:</b> <span class="mono c-green">${esc(fmtForm(ctx.formation))}</span>${ctx.isCustom ? ' <span class="badge b-accent">CUSTOM</span>' : ''} · <b>${esc(styleTag)}</b> (<span class="mono">${stBeforeTxt}</span>)${ctxMatchLine}</div>
      <div class="c-muted">Sumber: <b>${esc(secTag)}</b> · Save: <span class="mono">${esc(ctx.currentDate || '-')}</span>${sourceExtraHtml}</div>
    </div>
    ${warns.join('')}
    <div style="margin-bottom:10px">
      <h3>📌 1. Sedang Berjalan (${(sk.active || []).length}/${sk.slots} Slot)</h3>
      ${skAct}${skBlocked}
    </div>
    <div style="margin-bottom:10px">
      <h3>✨ 2. Bisa Dimulai (${startPrimary.length + startSecondary.length})</h3>
      ${plan.slots.available <= 0 ? '<div class="c-muted" style="font-size:11px;margin-bottom:4px">Seluruh slot CT Skill sedang penuh — kandidat legal dialihkan ke daftar <b>Direncanakan</b> di bawah.</div>' : ''}
      ${renderGroup(plan.startable.primaryTitle, startPrimary, 'Tidak ada kandidat siap dimulai pada daftar utama saat ini.', true, 5)}
      ${renderGroup(plan.startable.secondaryTitle, startSecondary, 'Tidak ada kandidat siap dimulai pada daftar ini.', false, 3)}
    </div>
    <details class="glossary-inline" ${startPrimary.length === 0 && (planPrimary.length + planSecondary.length > 0) ? 'open' : ''}>
      <summary style="font-weight:700">📋 3. Direncanakan (${planPrimary.length + planSecondary.length} — menunggu slot CT / musim berikutnya / latihan aktif selesai) ▼</summary>
      <div style="margin-top:6px">
        ${renderGroup(plan.planned.primaryTitle, planPrimary, 'Belum ada rencana tertunda pada daftar utama.', true, 5)}
        ${renderGroup(plan.planned.secondaryTitle, planSecondary, 'Belum ada rencana tertunda pada daftar ini.', false, 3)}
      </div>
    </details>
  </div>`;
}

// ==================== PELACAK PROGRESI WONDERKID & MULTI-SAVE (TIER 3) ====================
let t3TrainScope = 'ALL'; // ALL | CT | WK | MOOD
let wkTrackerFilter = 'ALL'; // ALL | TRAIN | SENIOR | BTEAM | YOUTH
let wkTrackerSelectedId = null;

function setT3TrainScope(sc) {
  t3TrainScope = sc || 'ALL';
  const showAll = t3TrainScope === 'ALL';
  const ctCard = document.getElementById('t3-ct-card');
  const wkCard = document.getElementById('t3-growth-card');
  const moodCard = document.getElementById('t3-mood-card');
  if (ctCard) ctCard.style.display = (showAll || t3TrainScope === 'CT') ? '' : 'none';
  if (wkCard) wkCard.style.display = (showAll || t3TrainScope === 'WK') ? '' : 'none';
  if (moodCard) moodCard.style.display = (showAll || t3TrainScope === 'MOOD') ? '' : 'none';
  if (t3TrainScope === 'MOOD') {
    const md = document.getElementById('t3-mood-details');
    if (md) md.setAttribute('open', '');
  }
  document.querySelectorAll('#t3-train-tabs [data-t3scope]').forEach(b => {
    b.classList.toggle('active', b.dataset.t3scope === t3TrainScope);
  });
}

function setWkTrackerFilter(f) {
  wkTrackerFilter = f || 'ALL';
  renderWonderkidTracker();
}

function selectWkTracker(id) {
  wkTrackerSelectedId = id || null;
  renderWonderkidTracker();
}

function renderWonderkidTracker() {
  const el = document.getElementById('t3-growth-tracker');
  if (!el) return;
  const progData = D.progression || {};
  const allWk = Array.isArray(progData.wonderkids) ? progData.wonderkids : [];
  const snapCount = progData.snapshotCount || 1;
  const timeline = Array.isArray(progData.clubTimeline) ? progData.clubTimeline : [];

  const filterMatch = (w) => {
    if (wkTrackerFilter === 'TRAIN') return Boolean(w.inTrain);
    if (wkTrackerFilter === 'SENIOR') return w.src === 'roster';
    if (wkTrackerFilter === 'BTEAM') return w.src === 'bteam';
    if (wkTrackerFilter === 'YOUTH') return w.src === 'youth';
    return true;
  };
  const filtered = allWk.filter(filterMatch);
  const poolForSel = filtered.length ? filtered : allWk;
  let sel = poolForSel.find(w => w.id === wkTrackerSelectedId) || poolForSel[0] || null;
  if (sel) wkTrackerSelectedId = sel.id;

  const snapBadgeTxt = snapCount >= 2
    ? `📸 ${snapCount} Snapshot (${progData.oldestDate} → ${progData.latestDate})`
    : `📸 Snapshot #1 (Baseline + Proyeksi)`;

  const chips = [
    ['ALL', 'Semua', allWk.length],
    ['TRAIN', '🏋️ Slot CT', allWk.filter(w => w.inTrain).length],
    ['SENIOR', 'Senior', allWk.filter(w => w.src === 'roster').length],
    ['BTEAM', '🅱️ Tim B', allWk.filter(w => w.src === 'bteam').length],
    ['YOUTH', '🌱 Akademi', allWk.filter(w => w.src === 'youth').length],
  ];
  const chipBarHtml = `<div class="quick-chips-bar" style="margin-bottom:8px">${chips.map(([k, lbl, cnt]) =>
    `<button type="button" class="qchip ${wkTrackerFilter === k ? 'active' : ''} ${cnt === 0 ? 'is-empty' : ''}" onclick="setWkTrackerFilter('${k}')">${lbl} <span class="mono">(${cnt})</span></button>`
  ).join('')}</div>`;

  let chartHtml = '<div class="c-muted">Belum ada prospek muda yang memenuhi kriteria tracker.</div>';
  if (sel) {
    const obsPts = Array.isArray(sel.obsPoints) && sel.obsPoints.length
      ? sel.obsPoints
      : [{ date: (D.meta && D.meta.currentDate) || '-', force: sel.force, effForce: sel.effForce, gf: sel.growthFrac }];
    const projPts = Array.isArray(sel.projectedCurve) ? sel.projectedCurve : [];
    const lastObs = obsPts[obsPts.length - 1];
    const allPts = [
      ...obsPts.map((pt, i) => ({
        kind: 'obs',
        lbl: i === 0 && obsPts.length >= 2 ? String(pt.date || '').slice(5) : (i === obsPts.length - 1 ? 'Kini' : String(pt.date || '').slice(5)),
        val: Number(pt.effForce ?? pt.force) || 0,
      })),
      ...projPts.slice(1).map(pt => ({
        kind: 'proj',
        lbl: pt.label.replace(' Bln', 'B'),
        val: Number(pt.eff) || 0,
      })),
    ];

    const hasAltCap = Boolean(sel.projSeasonPotCap && sel.projSeasonPotCap !== sel.potCap && sel.projSeasonPotCap <= 98);
    const altPts = (hasAltCap && Array.isArray(sel.projSeasonCurve)) ? sel.projSeasonCurve.slice(1) : [];
    const W = 620, H = 195, padL = 42, padR = 26, padT = 24, padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const vals = allPts.map(x => x.val).concat([sel.potCap], hasAltCap ? [sel.projSeasonPotCap] : [], altPts.map(x => Number(x.eff) || 0));
    const yMin = Math.max(0, Math.floor(Math.min(...vals) - 2));
    const yMax = Math.max(yMin + 5, Math.ceil(Math.max(...vals) + 2));
    const xOf = (idx) => allPts.length <= 1 ? padL + plotW / 2 : (padL + (idx / (allPts.length - 1)) * plotW);
    const yOf = (v) => padT + plotH - ((v - yMin) / Math.max(1, yMax - yMin)) * plotH;

    const obsCount = obsPts.length;
    const obsCoords = allPts.slice(0, obsCount).map((p, i) => [xOf(i), yOf(p.val), p]);
    const projCoords = obsCount >= 1
      ? [[xOf(obsCount - 1), yOf(allPts[obsCount - 1].val), allPts[obsCount - 1]], ...allPts.slice(obsCount).map((p, i) => [xOf(obsCount + i), yOf(p.val), p])]
      : [];
    const altProjCoords = (obsCount >= 1 && altPts.length)
      ? [[xOf(obsCount - 1), yOf(allPts[obsCount - 1].val)], ...altPts.map((pt, i) => [xOf(obsCount + i), yOf(Number(pt.eff) || 0)])]
      : [];

    const capY = yOf(sel.potCap);
    const altCapY = hasAltCap ? yOf(sel.projSeasonPotCap) : null;
    const obsLine = obsCoords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    const projLine = projCoords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    const altProjLine = altProjCoords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    const showXIdx = new Set([0, Math.max(0, obsCount - 1), allPts.length - 1]);

    const svgStr = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:100%;height:auto;display:block;background:var(--bg2);border-radius:10px;border:1px solid var(--border)">
        <line x1="${padL}" y1="${capY.toFixed(1)}" x2="${W - padR}" y2="${capY.toFixed(1)}" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="5,4" />
        <text x="${W - padR}" y="${Math.max(12, capY - 5).toFixed(1)}" text-anchor="end" fill="#fcd34d" font-size="10.5" font-weight="700">PotCap ${sel.potCap}</text>
        ${altCapY !== null ? `<line x1="${padL}" y1="${altCapY.toFixed(1)}" x2="${W - padR}" y2="${altCapY.toFixed(1)}" stroke="#c084fc" stroke-width="1.2" stroke-dasharray="3,4" /><text x="${padL + 4}" y="${Math.max(12, altCapY - 4).toFixed(1)}" fill="#d8b4fe" font-size="10" font-weight="700">Skenario ${sel.projSeasonPotCap}</text>` : ''}
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#243449" stroke-width="1" />
        <text x="6" y="${padT + 9}" fill="#8ea3bc" font-size="10.5">${yMax}</text>
        <text x="6" y="${padT + plotH}" fill="#8ea3bc" font-size="10.5">${yMin}</text>
        ${altProjCoords.length >= 2 ? `<polyline fill="none" stroke="#c084fc" stroke-width="1.8" stroke-dasharray="3,4" points="${altProjLine}" />` : ''}
        ${projCoords.length >= 2 ? `<polyline fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="5,4" points="${projLine}" />` : ''}
        ${obsCoords.length >= 2 ? `<polyline fill="none" stroke="#10b981" stroke-width="2.8" points="${obsLine}" />` : ''}
        ${projCoords.slice(1).map(c => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3.6" fill="#38bdf8" /><text x="${c[0].toFixed(1)}" y="${Math.max(14, c[1] - 7).toFixed(1)}" text-anchor="middle" fill="#7dd3fc" font-size="9.5">${c[2].val}</text>`).join('')}
        ${obsCoords.map(c => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="4.2" fill="#10b981" stroke="#07131c" stroke-width="1.2" /><text x="${c[0].toFixed(1)}" y="${Math.max(14, c[1] - 8).toFixed(1)}" text-anchor="middle" fill="#6ee7b7" font-size="10" font-weight="700">${c[2].val}</text>`).join('')}
        ${allPts.map((pt, idx) => (showXIdx.has(idx) || allPts.length <= 6)
          ? `<text x="${xOf(idx).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="${pt.kind === 'obs' ? '#a7f3d0' : '#8ea3bc'}" font-size="10">${esc(pt.lbl)}</text>`
          : '').join('')}
      </svg>`;

    const paceMap = {
      AHEAD: { cls: 'b-good', lbl: '🚀 Unggul' },
      ON_TRACK: { cls: 'b-info', lbl: '✓ On Track' },
      BEHIND: { cls: 'b-warn', lbl: '⚠ Lambat' },
      BASELINE: { cls: 'b-muted', lbl: '📌 Baseline' },
    };
    const pBadge = paceMap[sel.paceStatus] || paceMap.BASELINE;
    const rateMob = `+${(sel.estWeeklyRate * 4.33).toFixed(2)}/bln`;
    const actualTxt = sel.obsWeeklyRate !== null ? `+${sel.obsWeeklyRate.toFixed(3)}/pkn` : 'Belum cukup data';
    const ctTip = (!sel.inTrain && sel.src === 'roster')
      ? `<span class="c-sky">Jika masuk Slot CT: +${sel.rateIfTrained.toFixed(3)}/pkn</span>`
      : (sel.inTrain ? '<span class="c-green">🏋️ Sedang di Slot CT Aktif</span>' : `<span class="c-muted">${sel.src === 'youth' ? `Akademi Dev ${sel.dev || 0}%` : 'Skuat Tim B'}</span>`);

    chartHtml = `
      <div id="t3-wk-chart">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
          <select id="t3-wk-select" style="flex:1 1 200px;min-width:0;max-width:100%" onchange="selectWkTracker(this.value)">
            ${poolForSel.map(w => {
              const sLbl = w.src === 'bteam' ? '[Tim B] ' : (w.src === 'youth' ? '[Akademi] ' : (w.inTrain ? '[CT] ' : ''));
              return `<option value="${esc(w.id)}" ${w.id === sel.id ? 'selected' : ''}>${esc(sLbl + w.name)} (${fmtPos(w.pos)} ${w.age}th · F${w.effForce}→${w.potCap})</option>`;
            }).join('')}
          </select>
          <button type="button" class="btn btn-sm" onclick="openPlayerDrawer('${escJs(sel.src)}','${escJs(sel.id)}')">👤 Profil</button>
        </div>
        <div style="min-width:0;overflow:hidden;margin-bottom:8px">${svgStr}</div>
        <div class="t3-mini-strip">
          <div class="t3-mini-card">
            <div class="kpi-lbl">Force → PotCap</div>
            <div class="kpi-val mono c-green">${sel.effForce} → ${sel.potCap}${(sel.projSeasonPotCap && sel.projSeasonPotCap !== sel.potCap) ? ` <span class="c-sky">(→${sel.projSeasonPotCap})</span>` : ''}</div>
            <div class="kpi-sub">Sisa gap +${sel.gap} (${sel.age}th)${(sel.seasonPotCap && (sel.seasonPotCap.status === 'missing_data' || sel.seasonPotCap.status === 'insufficient_data')) ? ' · data &lt;15' : ''}</div>
          </div>
          <div class="t3-mini-card">
            <div class="kpi-lbl">Laju Target Engine</div>
            <div class="kpi-val mono c-sky">+${sel.estWeeklyRate.toFixed(3)}</div>
            <div class="kpi-sub">F/pekan (${rateMob})</div>
          </div>
          <div class="t3-mini-card">
            <div class="kpi-lbl">Laju Aktual (${obsCount} ttk)</div>
            <div class="kpi-val mono" style="font-size:15px">${sel.obsWeeklyRate !== null ? '+' + sel.obsWeeklyRate.toFixed(3) : 'Baseline'}</div>
            <div class="kpi-sub"><span class="badge ${pBadge.cls}">${pBadge.lbl}</span></div>
          </div>
          <div class="t3-mini-card">
            <div class="kpi-lbl">ETA +1F &amp; PotCap</div>
            <div class="kpi-val mono c-amber">~${sel.weeksToNext} pkn</div>
            <div class="kpi-sub">Cap ~${sel.etaMonthsToCap} bln${sel.projSeasonEtaMonths ? ` · Skenario ${sel.projSeasonPotCap}: ~${sel.projSeasonEtaMonths} bln` : ''} · ${ctTip}</div>
          </div>
        </div>
        <div class="c-muted" style="font-size:11px;margin-bottom:10px">${esc(sel.paceNote)} <span class="mono">(Hijau = Aktual, Biru Putus = Proyeksi +12 Bln, Kuning = PotCap)</span></div>
      </div>`;
  }

  const tblRowsHtml = filtered.length ? filtered.map(w => {
    const isSel = sel && w.id === sel.id;
    const srcTag = w.inTrain ? '<span class="badge b-good">CT</span>' : (w.src === 'bteam' ? '<span class="badge b-accent">TIM B</span>' : (w.src === 'youth' ? '<span class="badge b-info">AKAD</span>' : ''));
    const pBar = Math.min(100, Math.max(8, Math.round((w.effForce / Math.max(1, w.potCap)) * 100)));
    const obsCol = w.obsWeeklyRate !== null ? `<b class="mono ${w.paceStatus === 'BEHIND' ? 'c-amber' : 'c-green'}">+${w.obsWeeklyRate.toFixed(3)}</b>` : '<span class="c-muted">-</span>';
    return `<tr style="cursor:pointer;${isSel ? 'background:rgba(16,185,129,.12)' : ''}" onclick="selectWkTracker('${escJs(w.id)}')">
      <td><b>${esc(w.name)}</b> ${srcTag} <span class="c-muted" style="font-size:10.5px">(${fmtPos(w.pos)} ${w.age}th)</span></td>
      <td class="mono"><b>${w.effForce}</b>→<b class="c-green">${w.potCap}</b>${(w.projSeasonPotCap && w.projSeasonPotCap !== w.potCap) ? ` <span class="c-sky" style="font-size:10px">(→${w.projSeasonPotCap})</span>` : ''}</td>
      <td class="mono c-sky">+${w.estWeeklyRate.toFixed(3)}</td>
      <td>${obsCol}</td>
      <td class="mono col-hide-mob">~${w.etaMonthsToCap} bln${w.projSeasonEtaMonths ? ` <span class="c-sky" style="font-size:10px">(→${w.projSeasonEtaMonths}b)</span>` : ''}</td>
      <td class="col-hide-mob"><div class="mini-bar-wrap"><div class="mini-bar-bg"><div class="mini-bar-fill" style="width:${pBar}%;background:var(--green)"></div></div><span class="mono" style="font-size:10.5px">${pBar}%</span></div></td>
    </tr>`;
  }).join('') : '<tr><td colspan="6" class="c-muted">Tidak ada prospek di kategori ini.</td></tr>';

  const timelineHtml = timeline.length >= 2 ? `
    <details class="glossary-inline mt-12">
      <summary style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span>📅 Linimasa Klub Antar-Save (${timeline.length} Snapshot)</span>
        <button type="button" class="btn btn-sm" onclick="event.preventDefault();goToView('t6','t6-ext')">💾 Backup / Import →</button>
      </summary>
      <div class="tbl-wrap mt-8" style="max-height:220px;overflow-y:auto">
        <table>
          <thead><tr><th>Tanggal</th><th>Kas</th><th>Best XI</th><th>Klasemen</th><th>Member</th></tr></thead>
          <tbody>${timeline.slice().reverse().map(t => `<tr>
            <td class="mono"><b>${esc(t.date)}</b></td>
            <td class="mono c-green">${fmtM(t.budget)}</td>
            <td class="mono">${t.bestXiAvg ?? '-'}</td>
            <td class="mono">${t.leaguePos ? '#' + t.leaguePos : '-'}</td>
            <td class="mono">${(t.members || 0).toLocaleString('id-ID')}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </details>` : `<div class="flex-between mt-8" style="gap:8px;flex-wrap:wrap;font-size:11px">
      <span class="c-muted">💡 Muat save berikutnya atau impor backup riwayat lama untuk membandingkan kurva aktual vs target engine.</span>
      <button type="button" class="btn btn-sm" onclick="goToView('t6','t6-ext')">💾 Backup / Import History →</button>
    </div>`;

  el.innerHTML = `
    <div class="flex-between mb-8" style="gap:8px;flex-wrap:wrap">
      <h2 style="margin:0">📈 Pelacak Progresi Wonderkid &amp; Multi-Save</h2>
      <span class="badge ${snapCount >= 2 ? 'b-good' : 'b-info'} mono">${esc(snapBadgeTxt)}</span>
    </div>
    ${chipBarHtml}
    ${chartHtml}
    <div class="tbl-wrap tbl-sticky" style="max-height:250px;overflow-y:auto">
      <table>
        <thead><tr><th>Prospek</th><th>F → Cap</th><th>Target/pkn</th><th>Aktual/pkn</th><th class="col-hide-mob">ETA Cap</th><th class="col-hide-mob">Progres</th></tr></thead>
        <tbody>${tblRowsHtml}</tbody>
      </table>
    </div>
    ${timelineHtml}`;
}

function exportRosterCsv() {
  const rows = getFilteredRoster();
  const hdr = ['Name','Pos','Nationality','Origin','Age','DeclineAge','Foot','Energy','Force','Pot','PotCap','S1','S2','StackPct','ContractDays','FineSlumpPct','Salary','MarketValue','EstRealSale','Action'];
  const lines = [hdr.join(',')].concat(rows.map(p => [
    `"${p.name.replace(/"/g,'""')}"`, fmtPos(p.pos), p.nationality || '', isRosterForeign(p) ? 'ASING' : 'LOKAL',
    p.age, p.declineAge, fmtFoot(p.foot), p.energy, p.force, p.potential, p.potCap,
    fmtSkill(p.s1), fmtSkill(p.s2), p.stackPct, p.contractDays, p.fineSlumpPct || 0, p.salary, p.marketValue, p.estRealSale, `"${p.action}"`
  ].join(',')));
  downloadCsv('ligafoot_skuad.csv', lines.join('\n'));
}

// ==================== SUB-TAB 3E: DEEP AUDIT & PIPELINE TIM B ====================
let bTeamFilter = 'ALL';
let bTeamSort = { col: 'force', dir: -1 };

function setBTeamFilter(f) {
  bTeamFilter = f || 'ALL';
  renderBTeamPanel();
}

function sortBTeam(col) {
  if (bTeamSort.col === col) bTeamSort.dir *= -1;
  else { bTeamSort.col = col; bTeamSort.dir = defaultSortDir(col); }
  renderBTeamPanel();
}

function thSortB(col, label, extraCls = '') {
  const act = bTeamSort.col === col ? 'sort-active' : '';
  return `<th class="th-sort ${act} ${extraCls}" data-sort-col="${col}" title="Klik untuk urutkan berdasarkan ${esc(label)}" onclick="sortBTeam('${col}')">${label}${sortArrowHtml(bTeamSort, col)}</th>`;
}

function getFilteredBTeamRoster() {
  const bt = D.bTeamInfo || {};
  const list = Array.isArray(bt.roster) ? bt.roster : [];
  let res = list;
  if (bTeamFilter === 'PROMOTE') res = list.filter(p => p.bAction === 'SIAP PROMOSI');
  else if (bTeamFilter === 'SGEM') res = list.filter(p => p.isSuperGem);
  else if (bTeamFilter === 'GOD') res = list.filter(p => !p.nonStack && p.stackGrade === 'GOD');
  else if (bTeamFilter === 'NONSTACK') res = list.filter(p => p.nonStack);
  else if (bTeamFilter === 'LEAK') res = list.filter(p => p.zeroMin);
  else if (bTeamFilter === 'CONTRACT') res = list.filter(p => (p.contractDays <= 30 || (p.contractDays >= 60 && p.contractDays <= 120)) && !p.loanedFrom);
  else if (bTeamFilter === 'FOREIGN') res = list.filter(p => isRosterForeign(p));
  else if (bTeamFilter === 'LOCAL') res = list.filter(p => !isRosterForeign(p));
  else if (bTeamFilter === 'HIGHPOT') res = list.filter(p => (p.gap || 0) >= 12);
  return [...res].sort((a, b) => compareAuditRows(a, b, bTeamSort));
}

function renderBTeamPanel() {
  const bt = D.bTeamInfo || null;
  const titleEl = document.getElementById('t3b-title');
  const kpiEl = document.getElementById('t3b-kpis');
  const routeEl = document.getElementById('t3b-routing');
  const barEl = document.getElementById('t3b-filter-bar');
  const tblEl = document.getElementById('t3b-tbl');
  if (!kpiEl || !routeEl || !barEl || !tblEl) return;

  if (!bt || !bt.hasBTeam) {
    if (titleEl) titleEl.textContent = '🅱️ Pipeline & Pembuatan Tim B';
    kpiEl.innerHTML = `<div class="alert-item INFO mb-8">
      <span class="badge b-info">BELUM PUNYA TIM B</span>
      <div>
        Klub belum memiliki Tim B aktif. Biaya pembuatan Tim B (#22346): <b class="mono">${fmtM((bt && bt.creationCost) || Math.round((2000000 + 600000 * Math.max(1, (D.meta && D.meta.userTeamLevel) || 1)) / 100000) * 100000)}</b>.
        Kuota pemain asing Tim Utama saat ini: <b class="mono">${(bt && bt.curForeign) || 0}/${(bt && bt.foreignCap) || 7}</b>.
      </div>
    </div>`;
    const cands = (bt && Array.isArray(bt.candidates)) ? bt.candidates : [];
    routeEl.innerHTML = cands.length ? `
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:9px 11px;font-size:11.5px">
        <div style="font-weight:800;margin-bottom:5px" class="c-purple">📤 Kandidat Terbaik Tim Utama → Tim B (${cands.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">${cands.map(c =>
          `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(c.id)}')"><b>${esc(c.name)}</b> <span class="mono">${fmtPos(c.pos)} ${c.age}th · F${c.force}→${c.potCap}</span>${c.isForeign ? ' <b class="c-amber">ASING</b>' : ''}</span>`
        ).join('')}</div>
      </div>` : '';
    barEl.innerHTML = '';
    tblEl.innerHTML = '<tbody><tr><td class="c-muted">Buat Tim B di menu Klub dalam game untuk membuka audit 19+ pemain cadangan secara penuh.</td></tr></tbody>';
    return;
  }

  const list = Array.isArray(bt.roster) ? bt.roster : [];
  const filtered = getFilteredBTeamRoster();
  if (titleEl) {
    const setupMeta = (bt.bSetup && bt.bSetup.formation) ? ` · Formasi ${esc(bt.bSetup.formation)}` : '';
    titleEl.innerHTML = `🅱️ Audit Skuad ${esc(bt.bTeamName || 'Tim B')} <span class="c-muted mono" style="font-size:11px;font-weight:500">(${list.length} pemain${bt.bTeamLeague ? ' · ' + esc(bt.bTeamLeague) : ''}${setupMeta})</span>`;
  }

  kpiEl.innerHTML = `
    <div class="grid g4 mb-8">
      <div class="kpi">
        <span class="kpi-lbl">Skuad &amp; Rata2 Tim B</span>
        <span class="kpi-val c-sky mono">${list.length} pem</span>
        <span class="kpi-sub mono">Avg F${bt.avgForce || 0} · Usia ${bt.avgAge || 0}th · Asing ${bt.foreignCount || 0}</span>
      </div>
      <div class="kpi">
        <span class="kpi-lbl">Kas &amp; Payroll Tim B</span>
        <span class="kpi-val c-green mono">${fmtM(bt.budget || 0)}</span>
        <span class="kpi-sub mono">Gaji ${fmtM(bt.totalPayroll || 0)}/bln · Rep ${bt.reputation || 0}</span>
      </div>
      <div class="kpi">
        <span class="kpi-lbl">Gaji Bocor (0 Menit)</span>
        <span class="kpi-val ${(bt.zeroMinLeakCount || 0) > 0 ? 'c-red' : 'c-green'} mono">${bt.seasonStarted === false ? '0 (Awal)' : `${bt.zeroMinLeakCount || 0} pem`}</span>
        <span class="kpi-sub mono">${bt.seasonStarted === false ? 'Liga Tim B belum mulai laga' : `${fmtM(bt.zeroMinPayrollLeak || 0)}/bln belum main`}</span>
      </div>
      <div class="kpi">
        <span class="kpi-lbl">Promosi &amp; Kontrak</span>
        <span class="kpi-val ${(bt.readyPromoteCount || 0) > 0 ? 'c-green' : 'c-amber'} mono">${bt.readyPromoteCount || 0} promosi</span>
        <span class="kpi-sub mono">${bt.contractAlertCount || 0} alert kontrak · Asing Utama ${bt.curForeign}/${bt.foreignCap}</span>
      </div>
    </div>`;

  const topPromoteCands = list.filter(p => p.bAction === 'SIAP PROMOSI' || (p.gap >= 15 && p.force >= 30)).slice(0, 6);
  const candsOut = Array.isArray(bt.candidates) ? bt.candidates : [];
  routeEl.innerHTML = `
    <div class="grid g2" style="gap:8px">
      <div style="background:var(--bg2);border:1px solid rgba(16,185,129,.35);border-radius:8px;padding:8px 10px;font-size:11px">
        <div style="font-weight:800;margin-bottom:4px" class="c-green">📥 Pipeline Tim B → Tim Utama (Gratis)</div>
        ${topPromoteCands.length ? `<div style="display:flex;flex-wrap:wrap;gap:5px">${topPromoteCands.map(p =>
          `<span class="tl-pill" onclick="openPlayerDrawer('bteam','${escJs(p.id)}')"><b>${esc(p.name)}</b> <span class="mono">${fmtPos(p.pos)} ${p.age}th · F${p.force}→${p.potCap}</span>${p.isSuperGem ? ' <b class="c-purple">⭐SGEM</b>' : ''}${p.stackGrade === 'GOD' ? ' <b class="c-green">GOD</b>' : ''}${p.fillsHole ? ' <b class="c-green">LUBANG</b>' : ''}</span>`
        ).join('')}</div>` : '<div class="c-muted">Belum ada pemain Tim B mencapai ambang starter Tim Utama.</div>'}
      </div>
      <div style="background:var(--bg2);border:1px solid rgba(168,85,247,.35);border-radius:8px;padding:8px 10px;font-size:11px">
        <div style="font-weight:800;margin-bottom:4px" class="c-purple">📤 Kirim Jam Terbang: Tim Utama → Tim B (Gratis)</div>
        ${candsOut.length ? `<div style="display:flex;flex-wrap:wrap;gap:5px">${candsOut.map(c =>
          `<span class="tl-pill" onclick="openPlayerDrawer('roster','${escJs(c.id)}')"><b>${esc(c.name)}</b> <span class="mono">${fmtPos(c.pos)} ${c.age}th · F${c.force}→${c.potCap}</span>${c.isForeign ? ' <b class="c-amber">ASING</b>' : ''}</span>`
        ).join('')}</div>` : '<div class="c-muted">Semua prospek U-22 Tim Utama sudah masuk rotasi inti.</div>'}
      </div>
    </div>`;

  const counts = {
    ALL: list.length,
    PROMOTE: list.filter(p => p.bAction === 'SIAP PROMOSI').length,
    SGEM: list.filter(p => p.isSuperGem).length,
    GOD: list.filter(p => !p.nonStack && p.stackGrade === 'GOD').length,
    NONSTACK: list.filter(p => p.nonStack).length,
    LEAK: list.filter(p => p.zeroMin).length,
    CONTRACT: list.filter(p => (p.contractDays <= 30 || (p.contractDays >= 60 && p.contractDays <= 120)) && !p.loanedFrom).length,
    FOREIGN: list.filter(p => isRosterForeign(p)).length,
    LOCAL: list.filter(p => !isRosterForeign(p)).length,
    HIGHPOT: list.filter(p => (p.gap || 0) >= 12).length,
  };
  const chipDefs = [
    ['ALL', `Semua (${counts.ALL})`],
    ['PROMOTE', `⬆ Siap Promosi (${counts.PROMOTE})`],
    ...(counts.SGEM > 0 ? [['SGEM', `⭐ Super Gem (${counts.SGEM})`]] : []),
    ['GOD', `🔥 GOD (${counts.GOD})`],
    ...(counts.NONSTACK > 0 ? [['NONSTACK', `⚠ Non-Stack (${counts.NONSTACK})`]] : []),
    ['LEAK', `💸 0 Menit (${counts.LEAK})`],
    ['CONTRACT', `⏳ Kontrak (${counts.CONTRACT})`],
    ['HIGHPOT', `🚀 Gap ≥12 (${counts.HIGHPOT})`],
    ['FOREIGN', `🌐 Asing (${counts.FOREIGN})`],
    ['LOCAL', `🏠 Lokal (${counts.LOCAL})`],
  ];
  barEl.innerHTML = chipDefs.map(([k, lbl]) =>
    `<button type="button" class="qchip ${bTeamFilter === k ? 'active' : ''}" onclick="setBTeamFilter('${k}')">${esc(lbl)}</button>`
  ).join('');

  tblEl.innerHTML = `<thead><tr>
    ${thSortB('name', 'Pemain Tim B')}
    ${thSortB('pos', 'Pos')}
    ${thSortB('force', 'Force')}
    ${thSortB('potCap', 'PotCap')}
    ${thSortB('stackPct', 'Skill Stack')}
    ${thSortB('age', 'Usia', 'col-hide-mob')}
    ${thSortB('seasonMinutes', 'Laga/Mnt', 'col-hide-mob')}
    ${thSortB('salary', 'Gaji')}
    ${thSortB('contractDays', 'Kontrak', 'col-hide-mob')}
    ${thSortB('bAction', 'Status &amp; Aksi')}
  </tr></thead><tbody>` + (filtered.length ? filtered.map(p => {
    const gap = Math.max(0, (p.potCap || p.force) - p.force);
    const cB = p.contractDays <= 10 ? 'b-crit' : (p.contractDays < 60 ? 'b-warn' : (p.contractDays <= 120 ? 'b-good' : 'b-muted'));
    const inBCart = Boolean(typeof cartBIn !== 'undefined' && cartBIn[p.id]);
    const isF = isRosterForeign(p);
    return `<tr data-force="${p.force}" data-potcap="${p.potCap}" data-foreign="${isF ? '1' : '0'}">
      <td>
        <div><a class="clickable-name" onclick="openPlayerDrawer('bteam','${escJs(p.id)}')"><b>${esc(p.name)}</b></a> ${p.injured ? `<span class="badge b-crit" style="font-size:9px">🏥${p.injuryDays}d</span>` : ''}</div>
        <div class="origin-meta">${originNoteHtml(p)}${p.bLineupRole === 'XI' ? '<span class="badge b-good origin-note" title="Starter XI di formasi Tim B saat ini">⚡ XI B</span>' : (p.bLineupRole === 'BENCH' ? '<span class="badge b-muted origin-note" title="Cadangan di bangku Tim B">🪑 Bench B</span>' : '')}${p.fillsHole ? '<span class="badge b-good origin-note">LUBANG</span>' : ''}${p.isTrap ? `<span class="badge b-crit" style="font-size:9px" title="${esc(tipFor('TRAP'))}">TRAP</span>` : (p.isSuperGem ? `<span class="badge b-accent" style="font-size:9px" title="${esc(tipFor('SGEM'))}">⭐ SUPER GEM</span>` : (p.isGem ? `<span class="badge b-good" style="font-size:9px" title="${esc(tipFor('GEM'))}">GEM</span>` : ''))}</div>
      </td>
      <td><b>${fmtPos(p.pos)}</b></td>
      <td class="mono"><b>${p.force}</b></td>
      <td class="mono"><b class="c-green">${p.potCap}</b> <span class="c-muted">(+${gap})</span></td>
      <td>${skillStackCellHtml(p)}</td>
      <td class="mono col-hide-mob">${p.age}th</td>
      <td class="mono col-hide-mob">${p.gamesPlayed || 0}g <span class="c-muted">(${p.seasonMinutes || 0}m · ${p.avgRating || '-'})</span></td>
      <td class="mono">${fmtM(p.salary)}</td>
      <td class="col-hide-mob"><span class="badge ${cB} mono">${p.contractDays}d</span></td>
      <td>
        <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
          <span class="badge ${esc(p.bCls || 'b-info')}">${esc(p.bAction || 'TAHAN')}</span>
          <button type="button" class="btn btn-sm ${inBCart ? 'btn-amber' : ''}" onclick="if(typeof toggleCartBIn==='function'){toggleCartBIn('${escJs(p.id)}');}" title="Uji promosi 0€ ke Simulasi Cart Tab 4D">${inBCart ? '✓Cart' : '+Cart'}</button>
        </div>
      </td>
    </tr>`;
  }).join('') : '<tr><td colspan="10" class="c-muted">Tidak ada pemain Tim B pada filter ini.</td></tr>') + `</tbody>`;
  syncTableAllColsClass('t3b-tbl');
}

function exportBTeamCsv() {
  const rows = getFilteredBTeamRoster();
  const hdr = ['Name','Pos','Age','Force','PotCap','Gap','S1','S2','StackPct','StackGrade','Games','Minutes','AvgRating','Salary','ContractDays','Foreign','Action'];
  const lines = [hdr.join(',')].concat(rows.map(p => [
    `"${String(p.name || '').replace(/"/g,'""')}"`, fmtPos(p.pos), p.age, p.force, p.potCap, p.gap || 0,
    fmtSkill(p.s1), fmtSkill(p.s2), p.stackPct || 0, p.nonStack ? 'NON-STACK' : (p.stackGrade || 'STD'),
    p.gamesPlayed || 0, p.seasonMinutes || 0, p.avgRating || 0, p.salary || 0, p.contractDays || 0,
    p.isForeign ? 'YES' : 'NO', `"${p.bAction || ''}"`
  ].join(',')));
  downloadCsv('ligafoot_tim_b.csv', lines.join('\n'));
}
