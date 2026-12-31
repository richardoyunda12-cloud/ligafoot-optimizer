// ==================== TAB 4 BLUEPRINT, SHORTLIST, WATCHLIST & COBA XI (R4 split from tab7_scout.js) ====================
let bundleMode = 'WIN';
let bundleInst = false;
let bundleCache = {};
let bundleRunId = 0;
let lastBundleList = [];

function resetBundleUiState() {
  bundleMode = 'WIN';
  bundleInst = false;
  bundleCache = {};
  bundleRunId++;
  lastBundleList = [];
}

function setBundleMode(m) {
  bundleMode = m === 'FLIP' ? 'FLIP' : 'WIN';
  renderScoutBlueprint();
}

function toggleBundleInst(v) {
  bundleInst = Boolean(v);
  renderScoutBlueprint();
}

function applyBundleToCart(idx) {
  const b = lastBundleList[idx];
  if (!b) return;
  cartOut = {};
  cartIn = {};
  cartInBosman = {};
  (b.sellPlayers || []).forEach(s => { cartOut[s.id] = { arab: false }; });
  (b.buyPlayers || []).forEach(bp => {
    const found = (D.scoutPool || []).find(r => r[19] === bp.id);
    if (found) {
      cartIn[bp.id] = found;
      if (bp.isBosman || isBosmanTarget(found)) cartInBosman[bp.id] = true;
    }
  });
  renderTab7All(true);
  goToView('t4', 't4-cart');
  showToast(`📦 Paket diterapkan ke Cart (${(b.sellPlayers || []).length} Jual · ${(b.buyPlayers || []).length} Beli)!`);
}

function setBlueprintTab(tab) {
  scoutBlueprintTab = tab;
  ['UPGRADE', 'ROI', 'BARGAIN', 'SELL', 'BUNDLE', 'LOAN'].forEach(t => {
    const btn = document.getElementById('bp-tab-' + t);
    if (btn) btn.className = (scoutBlueprintTab === t) ? 'btn btn-sm btn-green' : 'btn btn-sm';
  });
  renderScoutBlueprint();
}

function renderDealCard(it, badgeTitle, badgeCls) {
  const r = it.r;
  const sw = it.swap;
  const pid = r[19];
  const inC = !!cartIn[pid];
  const isBosFree = Boolean(inC && cartInBosman[pid]);
  const pinned = isShortlisted(pid);

  let affordBadge = '<span class="badge b-crit">✗ BUTUH JUAL</span>';
  if (inC) affordBadge = `<span class="badge b-good">${isBosFree ? '✓ BOSMAN · TRANSFER 0€' : '✓ DI CART BELI'}</span>`;
  else if (it.affordCode === 'BOSMAN') affordBadge = '<span class="badge b-good">PRA-KONTRAK · TRANSFER 0€</span>';
  else if (it.affordCode === 'CASH') affordBadge = '<span class="badge b-good">✓ KAS CUKUP</span>';
  else if (it.affordCode === 'SWAP') affordBadge = '<span class="badge b-info">⇄ CUKUP + SWAP</span>';

  const swHtml = sw ? `
    <div class="deal-swap-box">
      <div class="flex-between">
        <span>⇄ <b>Gantikan:</b> <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(sw.p.id)}')">${esc(sw.p.name)}</a> <span class="c-muted">(${fmtPos(sw.p.pos)} ${sw.p.age}th • F${sw.p.force})</span></span>
        <span class="mono ${sw.deltaEff >= 0 ? 'c-green' : 'c-amber'}"><b>${sw.deltaEff >= 0 ? '+' : ''}${sw.deltaEff} Eff</b></span>
      </div>
      <div class="c-muted" style="margin-top:2px">${esc(sw.reason)} • Jual: <b class="mono">${sw.repSale ? fmtM(sw.repSale) : '0 (Cedera)'}</b> • ΔGaji: <b class="mono ${sw.deltaSal <= 0 ? 'c-green' : 'c-amber'}">${sw.deltaSal >= 0 ? '+' : ''}${fmtM(sw.deltaSal)}</b></div>
    </div>` : `<div class="deal-swap-box c-muted">Tambahan kedalaman skuad (belum ada pemain seposisi untuk diganti).</div>`;

  const pidJs = escJs(pid);
  const repIdJs = sw ? escJs(sw.p.id) : '';
  const buyDisplay = it.isBosman
    ? `<span class="c-green">0€*</span> <span class="c-muted" style="font-size:10px">(tebus ${fmtM(it.estBuy)})</span>`
    : `<span class="c-amber">${fmtM(it.estBuy)}</span>`;

  return `<div class="deal-card ${it.affordCode !== 'EXP' ? 'afford' : ''} ${inC ? 'in-cart' : ''}">
    <div>
      <div class="flex-between mb-8">
        <span class="badge ${badgeCls}">${esc(badgeTitle)}</span>
        <div style="display:flex;gap:5px;align-items:center">
          ${affordBadge}
          <button type="button" class="star-btn ${pinned ? 'pinned' : ''}" title="${pinned ? 'Hapus dari Shortlist' : 'Simpan ke Shortlist'}" onclick="toggleShortlist('${pidJs}')">${pinned ? '★' : '☆'}</button>
        </div>
      </div>
      <div style="font-size:14px;font-weight:800"><a class="clickable-name" onclick="openPlayerDrawer('scout','${pidJs}')">${esc(r[0])}</a> ${r[20] === 2 ? '👑' : (r[20] === 1 ? '⭐' : '')} <span class="c-muted" style="font-size:11px">(${r[4]} • ${esc(r[16])})</span></div>
      <div class="mono" style="font-size:11px;margin:4px 0">
        <b>${fmtPos(r[1])}</b> • ${r[2]}th • Kaki <b>${fmtFoot(r[3])}</b> • Force <b>${r[5]}→<span class="c-green">${r[7]}</span></b> • Skill <span class="${r[11] ? 'c-red' : 'c-sky'}">${fmtSkills(r[8], r[9])} (+${r[10]}%)</span>
      </div>
      <div class="pill-row" style="margin-bottom:6px">${renderCompactScoutBadges(it.flags, it.fillsHole)}</div>
      ${swHtml}
    </div>
    <div>
      <div class="deal-metrics">
        <div><div class="c-muted" style="font-size:10px">${it.isBosman ? 'Bosman / Tebus' : 'Est. Beli'}</div><div class="mono"><b>${buyDisplay}</b></div></div>
        <div><div class="c-muted" style="font-size:10px">Net Kas (Swap)</div><div class="mono ${it.netCostIfSwap <= 0 ? 'c-green' : 'c-sky'}"><b>${it.netCostIfSwap <= 0 ? '+' + fmtM(-it.netCostIfSwap) : '-' + fmtM(it.netCostIfSwap)}</b></div></div>
        <div><div class="c-muted" style="font-size:10px">Flip ROI (1–2M)</div><div class="mono ${it.estProfit > 0 ? 'c-green' : 'c-muted'}"><b>${it.estProfit >= 0 ? '+' : ''}${fmtM(it.estProfit)} (${it.roiPct}%)</b></div></div>
      </div>
      <div class="flex-between" style="margin-top:8px">
        ${it.isBosman
          ? `<button type="button" class="btn btn-sm ${isBosFree ? 'btn-amber' : 'btn-green'}" style="flex:1" onclick="toggleCartIn('${pidJs}', true)">${isBosFree ? '✓ Bosman (Batal)' : '+ Pra-kontrak'}</button>`
          : `<button type="button" class="btn btn-sm ${inC ? 'btn-amber' : 'btn-green'}" style="flex:1" onclick="toggleCartIn('${pidJs}', false)">${inC ? '✓ Di Cart (Batal)' : '+ Beli Saja'}</button>`}
        ${sw ? `<button type="button" class="btn btn-sm" style="flex:1;border-color:rgba(56,189,248,.6)" onclick="swapToCart('${pidJs}','${repIdJs}', ${it.isBosman ? 'true' : 'false'})">⇄ Pasang Swap</button>` : ''}
      </div>
    </div>
  </div>`;
}

let bargainOriginFilter = 'ALL'; // 'ALL' | 'LOCAL' | 'FOREIGN'
let bpFootFilter = ''; // '' | 'D' | 'E' | 'A'
let bpSkillSet = new Set();

const SKILL_FILTER_CHIPS = [
  ['', 'Semua Skill'],
  ['FIN', 'FIN'], ['PAS', 'PAS'], ['PLY', 'PLY'], ['DRI', 'DRI'], ['CRS', 'CRS'],
  ['PAC', 'PAC'], ['STA', 'STA'], ['HDG', 'HDG'], ['TCK', 'TCK'], ['MRK', 'MRK'],
  ['REF', 'REF'], ['POS', 'POS'], ['RUS', 'RUS'], ['PEN', 'PEN'],
];

function toggleSkillInSet(setObj, code) {
  if (!code) {
    setObj.clear();
  } else if (setObj.has(code)) {
    setObj.delete(code);
  } else {
    if (setObj.size >= 2) {
      const oldest = setObj.values().next().value;
      if (oldest !== undefined) setObj.delete(oldest);
    }
    setObj.add(code);
  }
}

function matchesSkillSet(s1, s2, skillSet) {
  if (!skillSet || skillSet.size === 0) return true;
  const k1 = fmtSkill(s1);
  const k2 = fmtSkill(s2);
  for (const want of skillSet) {
    if (k1 !== want && k2 !== want) return false;
  }
  return true;
}

function matchesFootFilter(val, want) {
  if (!want) return true;
  const f = String(val || 'D').toUpperCase();
  return want === 'A' ? (f === 'A' || f === 'B') : (f === want);
}

function setBpFoot(foot) {
  bpFootFilter = (foot === 'D' || foot === 'E' || foot === 'A') ? foot : '';
  bpShowAll = false;
  renderScoutBlueprint();
}

function toggleBpSkill(code) {
  toggleSkillInSet(bpSkillSet, code);
  bpShowAll = false;
  renderScoutBlueprint();
}

function renderBpFootBar() {
  const el = document.getElementById('t7-bp-foot-bar');
  const skEl = document.getElementById('t7-bp-skill-bar');
  const detEl = document.getElementById('t7-bp-filters-details');
  const sumEl = document.getElementById('t7-bp-filters-summary');
  if (detEl) {
    detEl.style.display = scoutBlueprintTab === 'SELL' ? 'none' : '';
    const hasActive = Boolean(bpFootFilter) || bpSkillSet.size > 0;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 768;
    if (hasActive || (isDesktop && !detEl.dataset.userToggled)) detEl.open = true;
    if (sumEl) {
      const parts = [];
      if (bpFootFilter) parts.push(`Kaki ${bpFootFilter === 'D' ? 'R' : (bpFootFilter === 'E' ? 'L' : 'Both')}`);
      if (bpSkillSet.size > 0) parts.push(`Skill ${Array.from(bpSkillSet).join('+')}`);
      sumEl.textContent = parts.length
        ? `🎛️ Filter Kaki & Skill (Aktif: ${parts.join(' · ')})`
        : '🎛️ Filter Kaki & Skill (Semua)';
    }
  }
  if (el) {
    if (scoutBlueprintTab === 'SELL') {
      el.style.display = 'none';
      el.innerHTML = '';
    } else {
      el.style.display = 'flex';
      const opts = [['', 'Semua'], ['D', 'Right (R)'], ['E', 'Left (L)'], ['A', 'Both']];
      el.innerHTML = '<span class="c-muted" style="font-size:11px;font-weight:700">🦶 Filter Kaki:</span>' +
        opts.map(([k, lbl]) =>
          `<button type="button" class="qchip ${bpFootFilter === k ? 'active' : ''}" onclick="setBpFoot('${k}')">${lbl}</button>`
        ).join('');
    }
  }
  if (skEl) {
    if (scoutBlueprintTab === 'SELL') {
      skEl.style.display = 'none';
      skEl.innerHTML = '';
    } else {
      skEl.style.display = 'flex';
      skEl.innerHTML = '<span class="c-muted" style="font-size:11px;font-weight:700">⚡ Skill (maks 2):</span>' +
        SKILL_FILTER_CHIPS.map(([k, lbl]) => {
          const act = k === '' ? bpSkillSet.size === 0 : bpSkillSet.has(k);
          return `<button type="button" class="qchip ${act ? 'active' : ''}" onclick="toggleBpSkill('${k}')">${lbl}</button>`;
        }).join('');
    }
  }
}

function setBargainOrigin(mode) {
  bargainOriginFilter = (mode === 'LOCAL' || mode === 'FOREIGN') ? mode : 'ALL';
  renderScoutBlueprint();
}

function renderScoutBlueprint() {
  const runId = ++bundleRunId, dataRef = D;
  renderBpFootBar();
  const cm = getCartMetrics();
  const frInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: (D.meta && D.meta.foreignCap) || 7, foreignLabel: 'Asing', freeLabel: 'Lokal' };
  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  const sellable = D.roster.filter(isRecommendedSell);
  const potentialSellCash = sellable.reduce((s, p) => s + p.estRealSale, 0);

  const cf = D.cashflow || {};
  const ecoRoomFn = window.LFEngine && window.LFEngine.economy && window.LFEngine.economy.computeTransferDebtRoom;
  const fallbackRoom = ecoRoomFn
    ? ecoRoomFn((D.meta && D.meta.payroll) || 0, cf.transferDebtTotal || 0)
    : { cap: Math.max(500000, Math.round(((D.meta && D.meta.payroll) || 0) * 12 * 0.30)), used: cf.transferDebtTotal || 0, room: Math.max(0, Math.max(500000, Math.round(((D.meta && D.meta.payroll) || 0) * 12 * 0.30)) - (cf.transferDebtTotal || 0)), maxBuy24: 0 };
  const debtCap = cf.transferDebtCap ?? fallbackRoom.cap;
  const debtUsed = cf.transferDebtTotal ?? fallbackRoom.used;
  const debtRoom = cf.transferDebtRoom ?? fallbackRoom.room;
  const debtMaxBuy24 = cf.transferDebtMaxBuy24 ?? fallbackRoom.maxBuy24;
  const debtBanned = Boolean(cf.transferBanned || (D.meta && D.meta.transferBanned));
  const debtCls = debtBanned ? 'c-red' : (debtRoom <= 0 ? 'c-red' : (debtRoom < debtCap * 0.3 ? 'c-amber' : 'c-green'));

  const cartBadge = document.getElementById('t4-cart-cnt');
  if (cartBadge) cartBadge.textContent = String(cm.outCount + cm.inCount);

  document.getElementById('t7-budget-strip').innerHTML = `
    <div class="bstrip-desk">
      <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;font-size:12px">
        <div><span class="kpi-lbl">Kas Awal</span><div class="mono" style="font-size:16px;font-weight:800">${fmtM(D.meta.budget)}</div></div>
        <div><span class="kpi-lbl">Cart Jual</span><div class="mono c-green" style="font-size:16px;font-weight:800">+${fmtM(cm.cashIn)}</div></div>
        <div><span class="kpi-lbl">Cart Beli</span><div class="mono c-amber" style="font-size:16px;font-weight:800">-${fmtM(cm.cashOut)}</div></div>
        <div><span class="kpi-lbl">Sisa Daya Beli</span><div class="mono ${cm.projBudget >= 0 ? 'c-green' : 'c-red'}" style="font-size:18px;font-weight:900">${fmtM(cm.projBudget)}</div></div>
        <div><span class="kpi-lbl">Kuota ${esc(frInfo.foreignLabel)}</span><div class="mono ${frInfo.limitActive && cm.projForeign > frInfo.cap ? 'c-amber' : 'c-sky'}" style="font-size:16px;font-weight:800">${frInfo.limitActive ? `${cm.projForeign}/${frInfo.cap}` : 'Bebas'}</div></div>
        <div id="t7-debt-room-badge" title="Plafon Utang Cicilan OTA (#21652/#21653): max(500K, 30% gaji tahunan). Terpakai ${fmtM(debtUsed)} dari ${fmtM(debtCap)}. Maks harga beli cicil 24b: ${fmtM(debtMaxBuy24)}.">
          <span class="kpi-lbl">Sisa Plafon Cicilan</span>
          <div class="mono ${debtCls}" style="font-size:16px;font-weight:800">${debtBanned ? '⛔ BAN' : fmtM(debtRoom)} <span class="c-muted" style="font-size:11px;font-weight:600">/ ${fmtM(debtCap)}</span></div>
        </div>
      </div>
      <div class="pill-row" style="margin:0">
        <button type="button" class="btn btn-sm btn-amber" onclick="selectAllRecommendedSells()">⚡ Pilih ${sellable.length} Layak Jual (+${fmtM(potentialSellCash)})</button>
        <button type="button" class="btn btn-sm" onclick="clearCart()">🔄 Reset</button>
      </div>
    </div>
    <div class="bstrip-mob">
      <div class="mono" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
        💰 <b class="${cm.projBudget >= 0 ? 'c-green' : 'c-red'}" style="font-size:13px">${fmtM(cm.projBudget)}</b>
        <span class="c-muted"> · ${frInfo.limitActive ? `${esc(frInfo.foreignLabel)} <b class="${cm.projForeign > frInfo.cap ? 'c-amber' : 'c-sky'}">${cm.projForeign}/${frInfo.cap}</b>` : 'Bebas Kuota'}</span>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0">
        <button type="button" class="btn btn-sm btn-amber" onclick="selectAllRecommendedSells()">⚡ Jual (${sellable.length})</button>
        <button type="button" class="btn btn-sm" onclick="clearCart()" title="Reset Keranjang">🔄</button>
      </div>
    </div>`;

  const box = document.getElementById('t7-blueprint');
  if (scoutBlueprintTab === 'SELL') {
    const rows = sellable.sort((a, b) => b.estRealSale - a.estRealSale);
    const injuredSale = D.roster.filter(p => p.injured && p.forSale);
    box.innerHTML = `
      ${injuredSale.length ? `<div class="alert-item CRITICAL mb-8"><span class="badge b-crit">INJURED_SALE</span><div><b>Tarik dari bursa jual:</b> ${injuredSale.map(p => esc(p.name)).join(', ')} — sedang cedera, jual sekarang kena potongan valuasi!</div></div>` : ''}
      <div class="kpi-sub mb-8">Pemain sehat yang direkomendasikan dijual. Lihat kolom <b>Peminat</b> (estimasi klub AI mampu beli) atau klik nama untuk kalkulator Counter +40%!</div>
      <div class="tbl-wrap tbl-sticky"><table><thead><tr><th>Pemain &amp; Alasan</th><th>Peminat</th><th>Jual</th><th>Arab 2.5x</th><th>Est. Cair (1.25x)</th><th>Pos/Usia</th><th>F/Cap</th><th>Gaji/Bln</th></tr></thead><tbody>` +
      (rows.length ? rows.map(p => {
        const sel = cartOut[p.id];
        const pidJs = escJs(p.id);
        const demBadge = typeof buyerDemandBadgeHtml === 'function' ? buyerDemandBadgeHtml(p, true) : '';
        return `<tr>
          <td>
            <div><a class="clickable-name" onclick="openPlayerDrawer('roster','${pidJs}')"><b>${esc(p.name)}</b></a></div>
            <div class="inline-sticky-meta">
              <span class="badge b-warn">${esc(p.action)}</span>
              ${demBadge}
              <span class="mono c-green" style="font-size:10px"><b>+${fmtM(sel && sel.arab ? p.estArabLow : p.estRealSale)}</b></span>
            </div>
          </td>
          <td>${typeof buyerDemandBadgeHtml === 'function' ? buyerDemandBadgeHtml(p, false) : '-'}</td>
          <td><input type="checkbox" style="width:18px;height:18px;accent-color:#10b981;cursor:pointer" ${sel ? 'checked' : ''} onchange="toggleCartOut('${pidJs}')" /></td>
          <td>${p.isTop5Arab ? `<button type="button" class="btn btn-sm ${sel && sel.arab ? 'btn-amber' : ''}" onclick="toggleCartArab('${pidJs}')">${fmtM(p.estArabLow)}</button>` : '<span class="c-muted">-</span>'}</td>
          <td class="mono c-green"><b>+${fmtM(p.estRealSale)}</b> <span class="c-muted" style="font-size:10px">(Ctr ${fmtM(p.estCounter40)})</span></td>
          <td class="mono">${fmtPos(p.pos)} • ${p.age}th (@${p.declineAge})</td>
          <td class="mono">${p.force}/${p.potCap}</td>
          <td class="mono">${fmtM(p.salary)}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="8" class="c-green">Skuad sangat ramping — tidak ada deadwood mendesak untuk dijual!</td></tr>') + `</tbody></table></div>`;
    return;
  }

  if (scoutBlueprintTab === 'BUNDLE') {
    const runner = window.LFQuantRunner;
    if (!runner) {
      box.innerHTML = '<div class="c-muted">Quant Engine belum dimuat.</div>';
      return;
    }
    const ctrlBar = `
      <div class="c-muted mb-8" style="font-size:11px">Paket untuk skuad saat ini tidak memasukkan prakontrak Bosman karena pemain bergabung kemudian dan biaya penandatanganan belum dihitung.</div>
      <div class="flex-between mb-8" style="gap:8px;flex-wrap:wrap">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn btn-sm ${bundleMode === 'WIN' ? 'btn-green' : ''}" onclick="setBundleMode('WIN')">🏆 Max Upgrade Best XI</button>
          <button type="button" class="btn btn-sm ${bundleMode === 'FLIP' ? 'btn-green' : ''}" onclick="setBundleMode('FLIP')">💸 Max Flip-ROI U-22</button>
        </div>
        <label style="font-size:11.5px;display:flex;align-items:center;gap:5px;cursor:pointer">
          <input type="checkbox" ${bundleInst ? 'checked' : ''} onchange="toggleBundleInst(this.checked)" /> 💳 Gunakan Cicilan DP 25% (Plafon ${fmtM(D.meta.transferDebtRoom || 0)})
        </label>
      </div>`;
    const bpSkKey = Array.from(bpSkillSet).sort().join(',') || 'ALL';
    const trimmedScout = (D.scoutPool || []).filter(r => {
      const fl = String(r[18] || '');
      return matchesFootFilter(r[3], bpFootFilter)
        && matchesSkillSet(r[8], r[9], bpSkillSet)
        && !isBlockedTransfer(r)
        && !fl.includes('TRAP')
        && !fl.includes('INJ');
    }).slice(0, 600);
    const workerMeta = {
      ...(D.meta || {}),
      boardMonthlyNet: bp ? bp.effectiveMonthlyNet : undefined,
      boardMonths: bp ? bp.months : 12,
    };
    const cKey = JSON.stringify([bundleMode, bundleInst, bpFootFilter, bpSkKey, bp ? bp.effectiveMonthlyNet : null, D.roster, trimmedScout, D.meta, D.holePositions]);
    const drawBundles = (list) => {
      lastBundleList = Array.isArray(list) ? list : [];
      if (!lastBundleList.length) {
        const quotaTxt = frInfo.limitActive ? ` &amp; kuota ${esc(frInfo.foreignLabel)} (${frInfo.cap})` : '';
        box.innerHTML = ctrlBar + `<div class="alert-item"><span class="badge b-warn">SOLVER</span><div>Tidak ada paket kombinasi Jual+Beli yang memenuhi batas kas (${fmtM(D.meta.budget || 0)})${quotaTxt} &amp; plafon Board. Coba aktifkan opsi Cicilan DP 25% atau mode <b>Flip-ROI</b>.</div></div>`;
        return;
      }
      box.innerHTML = ctrlBar + `<div class="deal-grid">${lastBundleList.map((b, idx) => {
        const sTxt = (b.sellPlayers || []).length
          ? b.sellPlayers.map(s => `<a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(s.id)}')"><b>${esc(s.name)}</b></a> <span class="mono c-green">(+${fmtM(s.estRealSale)})</span>`).join(', ')
          : '<span class="c-muted">Tanpa jual (pakai kas)</span>';
        const bTxt = (b.buyPlayers || []).map(bpItem =>
          `<div style="margin-top:3px"><a class="clickable-name" onclick="openPlayerDrawer('scout','${escJs(bpItem.id)}')"><b>${esc(bpItem.name)}</b></a> <span class="mono">(${fmtPos(bpItem.pos)} ${bpItem.age}th·F${bpItem.force}→${bpItem.potCap})</span> · <b class="c-amber">${bpItem.isBosman ? '0€ Bosman' : fmtM(bpItem.dpCost)}</b></div>`
        ).join('');
        const qBadge = frInfo.limitActive ? `${esc(frInfo.foreignLabel)} ${b.projForeign}/${frInfo.cap}` : 'Bebas Kuota';
        return `<div class="deal-card">
          <div class="flex-between mb-8">
            <span class="badge ${b.deltaXi > 0 ? 'b-good' : 'b-accent'} mono">PAKET #${idx + 1} · ΔBest XI ${b.deltaXi >= 0 ? '+' : ''}${b.deltaXi}</span>
            <span class="badge b-info mono">${qBadge}</span>
          </div>
          <div style="font-size:11.5px;margin-bottom:6px"><b>📤 Jual:</b> ${sTxt}</div>
          <div style="font-size:11.5px;margin-bottom:8px"><b>📥 Beli:</b>${bTxt}</div>
          <div class="mono c-muted" style="font-size:10.5px;margin-bottom:8px">
            Sisa Kas: <b class="c-green">${fmtM(b.projBudget)}</b> · ΔGaji ${b.salDelta >= 0 ? '+' : ''}${fmtM(b.salDelta)} · Est. Flip <b class="c-green">+${fmtM(b.estFlipProfit)}</b>
          </div>
          <button type="button" class="btn btn-sm btn-green" style="width:100%" onclick="applyBundleToCart(${idx})">🛒 Terapkan Paket ke Cart</button>
        </div>`;
      }).join('')}</div>`;
    };
    if (bundleCache[cKey]) {
      drawBundles(bundleCache[cKey]);
      return;
    }
    box.innerHTML = ctrlBar + '<div class="c-muted">⏳ Mencari kombinasi paket Jual+Beli terbaik di Web Worker...</div>';
    // Trim ke kandidat reachable non-trap teratas agar postMessage ke Worker instan
    runner.run('runTransferPortfolioOpt', { roster: D.roster || [], scoutPool: trimmedScout, meta: workerMeta, holePositions: D.holePositions || [] }, { mode: bundleMode, maxBuys: 2, maxSells: 2, includeInstallments: bundleInst })
      .then(res => {
        if (runId !== bundleRunId || D !== dataRef) return;
        bundleCache[cKey] = res || [];
        if (scoutBlueprintTab === 'BUNDLE') drawBundles(bundleCache[cKey]);
      })
      .catch(err => { if (runId === bundleRunId && D === dataRef) box.innerHTML = ctrlBar + `<div class="c-red">Gagal menjalankan solver: ${esc(err && err.message ? err.message : String(err))}</div>`; });
    return;
  }

  if (scoutBlueprintTab === 'LOAN') {
    const lm = D.loanMarket || { loanedOut: [], loanIn: [] };
    const outList = Array.isArray(lm.loanedOut) ? lm.loanedOut : [];
    const inList = (Array.isArray(lm.loanIn) ? lm.loanIn : []).filter(x => matchesFootFilter(x.foot, bpFootFilter) && matchesSkillSet(x.s1, x.s2, bpSkillSet));
    const outHtml = outList.length
      ? `<div class="tbl-wrap mb-12"><table><thead><tr><th>Pemain Dipinjamkan</th><th>Klub Tujuan</th><th>Main</th><th>Opsi Tebus</th><th>Peluang Ditebus</th></tr></thead><tbody>` +
        outList.map(x => `<tr>
          <td><b>${esc(x.name)}</b> <span class="c-muted mono">(${fmtPos(x.pos)} ${x.age}th · F${x.force}→${x.potCap})</span></td>
          <td>${esc(x.toTeamName)} <span class="c-muted">(${esc(x.toTeamCountry)})</span></td>
          <td class="mono">${x.gamesPlayed}g (${x.seasonMinutes}m · Avg ${x.avgRating || '-'})</td>
          <td class="mono">${x.loanBuyFee > 0 ? fmtM(x.loanBuyFee) : '<span class="c-muted">Tanpa opsi</span>'}</td>
          <td class="mono"><span class="badge ${x.loanBuyChance >= 0.5 ? 'b-good' : 'b-info'}">${Math.round((x.loanBuyChance || 0) * 100)}%</span> · sisa ${x.loanDays}d</td>
        </tr>`).join('') + `</tbody></table></div>`
      : '<div class="c-muted mb-12">Saat ini belum ada pemain Anda yang sedang dipinjamkan ke klub lain (`loanedFrom`).</div>';
    const inHtml = inList.length
      ? `<div class="tbl-wrap"><table><thead><tr><th>Target Loanable AI</th><th>Klub</th><th>F→Cap</th><th>Opsi Beli vs MV</th><th>Gaji</th></tr></thead><tbody>` +
        inList.map(x => `<tr>
          <td><a class="clickable-name" onclick="openPlayerDrawer('scout','${escJs(x.id)}')"><b>${esc(x.name)}</b></a> ${x.fillsHole ? '<span class="badge b-warn">LUBANG</span>' : ''} ${x.isLocal ? '<span class="badge b-good">LOKAL</span>' : ''}</td>
          <td>${esc(x.clubName)} <span class="c-muted">(${esc(x.clubCountry)})</span></td>
          <td class="mono"><b>${x.force}</b>→<b class="c-green">${x.potCap}</b> <span class="c-muted">(${x.age}th)</span></td>
          <td class="mono">${x.loanBuyFee > 0 ? `${fmtM(x.loanBuyFee)} ${x.bargainPct > 0 ? `<span class="badge b-good">-${x.bargainPct}% MV</span>` : `<span class="c-muted">(MV ${fmtM(x.marketValue)})</span>`}` : `MV ${fmtM(x.marketValue)}`}</td>
          <td class="mono">${fmtM(x.salary)}</td>
        </tr>`).join('') + `</tbody></table></div>`
      : '<div class="c-muted">Belum ada pemain berstatus <code>loanable</code> di klub AI pada tanggal save ini.</div>';
    box.innerHTML = `
      <h3 style="margin:0 0 6px">📤 Pemain Anda Dipinjamkan Keluar (${outList.length})</h3>
      ${outHtml}
      <h3 style="margin:8px 0 6px">🤝 Radar Pinjaman Masuk (Loanable AI Terpilih: ${inList.length})</h3>
      <div class="kpi-sub mb-8">Memprioritaskan pemain beropsi beli di bawah Market Value &amp; penambal lubang posisi skuad.</div>
      ${inHtml}`;
    return;
  }

  // v8.38.13: Pre-filter O(1) & shortlist per sub-tab agar enrichScoutRow hanya dipanggil ratusan kali (bukan 53k+)
  const availCash = Math.max(0, Number(cm.projBudget ?? (D.meta && D.meta.budget) ?? 0));
  const preBonusFn = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.preContractBonus;
  const bpBaseNet = bp ? (bp.effectiveMonthlyNet !== undefined ? bp.effectiveMonthlyNet : bp.monthlyNet) : 0;
  const bpMonths = bp ? Math.max(1, Number(bp.months || 12)) : 12;
  const quickBoardAffordOk = r => {
    const fl = String(r[18] || '');
    const isFree = fl.includes('FREE');
    const isBos = isBosmanTarget(r);
    const salMul = fl.includes('CEIL_2X') ? 2.0 : 1.0;
    const sal3y = Math.round(Number(r[12] || 0) * salMul * 0.95);
    const bosBonus = isBos ? (preBonusFn ? (Number(preBonusFn(sal3y)) || 0) : Math.round(sal3y * 6)) : 0;
    const estBuy = Number(r[14] || 0);
    if (isBos) {
      if (bosBonus > availCash) return false;
      if (bp) {
        const chk = bp.checkSalary(Math.round(Number(r[12] || 0) * salMul), 1.2);
        if (!chk.allowed || (bp.budget - bosBonus) < chk.reqCash) return false;
      }
      return true;
    }
    const dp25 = isFree ? 0 : Math.round(estBuy * 0.25);
    if (!isFree && dp25 > availCash) return false;
    if (bp) {
      const chk = bp.checkSalary(sal3y, 1.0);
      if (!chk.allowed) return false;
    }
    return true;
  };
  const isBoardOk = x => !x.boardCheck || (x.boardCheck.allowed && x.postBuyBoardOk);
  const cleanRows = (D.scoutPool || []).filter(r => {
    const fl = String(r[18] || '');
    return matchesFootFilter(r[3], bpFootFilter)
      && matchesSkillSet(r[8], r[9], bpSkillSet)
      && !fl.includes('TRAP')
      && !fl.includes('INJ')
      && !isBlockedTransfer(r);
  });
  const holeSet = new Set(Array.isArray(D.holePositions) ? D.holePositions : []);
  const quickUpgradeRank = r => (Number(r[5] || 0) * 2.2) + (Number(r[7] || 0) * 1.0) + (Number(r[10] || 0) * 1.2) - (r[11] ? 8 : 0) + (holeSet.has(r[1]) ? 12 : 0);

  let cleanPool = [];
  let ctxUpgrade = null;
  let weakPosSetUpgrade = null;
  let sellHighUpgrade = null;
  let nsListUpgrade = null;
  let bargainLocCnt = 0;
  let bargainForCnt = 0;
  const pickShortlist = new Map();
  const addRow = r => { if (r && r[19] && !pickShortlist.has(r[19])) pickShortlist.set(r[19], r); };

  if (scoutBlueprintTab === 'ROI') {
    const roiRaw = cleanRows
      .filter(r => {
        if (cartIn[r[19]]) return true;
        if (r[2] > 21 || r[11] !== 0) return false;
        const estBuy = isBosmanTarget(r) ? 0 : Number(r[14] || 0);
        const estResale = Number(r[21] || Math.round(Number(r[13] || 0) * 1.25));
        return estResale > estBuy && quickBoardAffordOk(r);
      })
      .sort((a, b) => {
        const profit = r => Number(r[21] || Math.round(Number(r[13] || 0) * 1.25)) - (isBosmanTarget(r) ? 0 : Number(r[14] || 0));
        const roi = r => {
          const buy = isBosmanTarget(r) ? Math.max(120000, Number(r[12] || 0) * 12) : Math.max(120000, Number(r[14] || 0));
          return (profit(r) / buy) * 60 + (profit(r) / 100000) * 1.8;
        };
        return roi(b) - roi(a);
      });
    roiRaw.slice(0, 180).forEach(addRow);
    cleanRows.forEach(r => { if (cartIn[r[19]]) addRow(r); });
    cleanPool = Array.from(pickShortlist.values()).map(r => enrichScoutRow(r, cm, bp));
  } else if (scoutBlueprintTab === 'BARGAIN') {
    const bRawAll = cleanRows.filter(r => {
      const fl = String(r[18] || '');
      const isB = fl.includes('FREE') || isBosmanTarget(r) || fl.includes('UNH');
      return isB && (cartIn[r[19]] || quickBoardAffordOk(r));
    });
    const bLoc = [];
    const bFor = [];
    for (let i = 0; i < bRawAll.length; i++) {
      const r = bRawAll[i];
      if (frInfo.limitActive && isTargetForeign(r)) bFor.push(r);
      else bLoc.push(r);
    }
    bargainLocCnt = bLoc.length;
    bargainForCnt = bFor.length;
    const bSrc = bargainOriginFilter === 'LOCAL' ? bLoc : (bargainOriginFilter === 'FOREIGN' ? bFor : bRawAll);
    const bScore = r => (Number(r[5] || 0) * 2) + (Number(r[7] || 0) * 1.5) - (Number(r[2] || 22) * 2);
    bSrc.slice().sort((a, b) => bScore(b) - bScore(a)).slice(0, 140).forEach(addRow);
    bSrc.forEach(r => { if (cartIn[r[19]]) addRow(r); });
    cleanPool = Array.from(pickShortlist.values()).map(r => enrichScoutRow(r, cm, bp));
  } else {
    ctxUpgrade = getBenchmarkMatchContext();
    if (ctxUpgrade && ctxUpgrade.base) {
      const bPow = ctxUpgrade.base.uPow;
      const oPow = ctxUpgrade.oppPow;
      const secMargins = [
        { sec: 'ATK', label: 'Serang (ATK)', diff: +(bPow.ATK - oPow.ATK).toFixed(1), poses: new Set(['ATA', 'A', 'SA', 'PD', 'PE']) },
        { sec: 'MID', label: 'Tengah (MID)', diff: +(bPow.MID - oPow.MID).toFixed(1), poses: new Set(['VOL', 'V', 'MC', 'MD', 'ME', 'MA', 'MO', 'MEI']) },
        { sec: 'DEF', label: 'Belakang (DEF)', diff: +(bPow.DEF - oPow.DEF).toFixed(1), poses: new Set(['LD', 'LE', 'LAT', 'ZD', 'ZE', 'ZAG', 'Z']) },
        { sec: 'GK',  label: 'Kiper (GK)',   diff: +(bPow.GK - oPow.GK).toFixed(1),   poses: new Set(['G']) },
      ].sort((a, b) => a.diff - b.diff);
      weakPosSetUpgrade = new Set([
        ...secMargins[0].poses,
        ...(secMargins[1].diff < 2 ? secMargins[1].poses : []),
      ]);
      ctxUpgrade._weakest = secMargins[0];
    }
    sellHighUpgrade = (D.roster || [])
      .filter(p => !p.injured && !cartOut[p.id] && p.age >= 25 && (p.estCounter40 || 0) >= 3000000)
      .sort((a, b) => (b.estCounter40 || 0) - (a.estCounter40 || 0))
      .slice(0, 6);
    nsListUpgrade = (D.roster || []).filter(p => p.nonStack && !p.injured && !cartOut[p.id]);
    const targetPosSet = new Set([
      ...holeSet,
      ...(weakPosSetUpgrade || []),
      ...sellHighUpgrade.map(p => p.pos),
      ...nsListUpgrade.map(p => p.pos),
    ]);

    const readyRows = cleanRows.filter(r => cartIn[r[19]] || quickBoardAffordOk(r));
    readyRows.slice().sort((a, b) => quickUpgradeRank(b) - quickUpgradeRank(a)).slice(0, 150).forEach(addRow);

    const byPos = {};
    for (let i = 0; i < readyRows.length; i++) {
      const r = readyRows[i];
      if (!targetPosSet.has(r[1])) continue;
      (byPos[r[1]] = byPos[r[1]] || []).push(r);
    }
    Object.values(byPos).forEach(arr => {
      arr.sort((a, b) => quickUpgradeRank(b) - quickUpgradeRank(a)).slice(0, 25).forEach(addRow);
    });

    readyRows
      .filter(r => r[2] <= 23 && r[7] >= 60)
      .sort((a, b) => (b[20] === 1 ? 1 : 0) - (a[20] === 1 ? 1 : 0) || (b[7] - a[7]) || (a[14] - b[14]))
      .slice(0, 60)
      .forEach(addRow);

    readyRows.forEach(r => { if (cartIn[r[19]]) addRow(r); });
    cleanPool = Array.from(pickShortlist.values()).map(r => enrichScoutRow(r, cm, bp));
  }

  let picks = [];
  let moneyballHtml = '';
  if (scoutBlueprintTab === 'UPGRADE') {
    // Moneyball Upgrade Finder (#21822 + #48031): cari sektor terlemah & ukur Win% gain per Euro!
    const ctx = ctxUpgrade;
    if (ctx && ctx.base) {
      const weakest = ctx._weakest;
      const weakPosSet = weakPosSetUpgrade;
      const foreignFull = frInfo.limitActive && cm.projForeign >= frInfo.cap;
      const mbPool = cleanPool
        .filter(x => {
          if (x.affordCode === 'EXP' && !cartIn[x.r[19]]) return false;
          if (!isBoardOk(x) && !cartIn[x.r[19]]) return false;
          if (!weakPosSet.has(x.r[1])) return false;
          if (frInfo.limitActive && x.isForeign && foreignFull && !(x.swap && isTargetForeign(x.swap.p))) return false;
          return x.fillsHole || (x.swap && x.swap.deltaEff >= 0.5);
        })
        .sort((a, b) => b.upgradeScore - a.upgradeScore)
        .slice(0, 15);

      const fastForms = Array.from(new Set([ctx.base.formation, '3-5-2', '4-2-3-1', '4-3-3', '4-4-2']))
        .filter(fk => D.formations && (fk in D.formations));
      const mbResults = [];
      const Eng = window.LFEngine;
      for (const cand of mbPool) {
        const dropId = cand.swap ? cand.swap.p.id : null;
        const simR = (D.roster || []).filter(p => !cartOut[p.id] && p.id !== dropId);
        simR.push(scoutRowToSimPlayer(cand.r));
        const aft = Eng.tactics.evaluateSquadImpact(simR, ctx.oppPow, { ...ctx.opts, formations: fastForms });
        if (!aft) continue;
        const dWin = +(aft.winPct - ctx.base.winPct).toFixed(1);
        const dXPts = +(aft.xPts - ctx.base.xPts).toFixed(3);
        const effCost = cand.isBosman ? 0 : Math.max(0, cand.netCostIfSwap);
        const winPerM = effCost > 0 ? +(dWin / (effCost / 1e6)).toFixed(2) : (dWin > 0 ? 999 : 0);
        if (dXPts > 0.002) {
          mbResults.push({ cand, aft, dWin, dXPts, effCost, winPerM });
        }
      }
      mbResults.sort((a, b) => (b.dXPts - a.dXPts) || (b.winPerM - a.winPerM));
      const top3Mb = mbResults.slice(0, 3);
      if (top3Mb.length) {
        const mbCards = top3Mb.map(m => {
          const effTag = m.effCost === 0 ? '0€ BOSMAN' : (m.winPerM > 0 ? `+${m.winPerM}%/M` : fmtM(m.effCost));
          return renderDealCard(m.cand, `💎 +${m.dWin}% WIN (${effTag})`, 'b-accent');
        }).join('');
        moneyballHtml = `
          <div style="margin-bottom:14px;padding:10px 11px;background:var(--bg2);border:1px solid rgba(168,85,247,.4);border-radius:11px">
            <div class="flex-between mb-8" style="gap:8px;flex-wrap:wrap">
              <div>
                <span class="badge b-accent">💎 MONEYBALL UPGRADE FINDER</span>
                <b style="margin-left:6px">Sektor Terlemah vs ${esc(ctx.oppName)}: <span class="c-amber">${esc(weakest.label)} (${weakest.diff >= 0 ? '+' : ''}${weakest.diff})</span></b>
              </div>
              <span class="c-muted mono" style="font-size:10.5px">Baseline ${fmtForm(ctx.base.formation)} · ${ctx.base.winPct}% Win · xPts ${ctx.base.xPts}</span>
            </div>
            <div class="deal-grid">${mbCards}</div>
          </div>`;
      }
    }

    const ranked = cleanPool
      .filter(x => (x.affordCode !== 'EXP' || cartIn[x.r[19]]) && (isBoardOk(x) || cartIn[x.r[19]]) && (x.fillsHole || (x.swap && x.swap.deltaEff >= 1.0)))
      .sort((a, b) => b.upgradeScore - a.upgradeScore);
    const posCnt = {};
    for (const x of ranked) {
      if ((posCnt[x.r[1]] || 0) >= 2) continue;
      posCnt[x.r[1]] = (posCnt[x.r[1]] || 0) + 1;
      picks.push({ it: x, lbl: x.fillsHole ? `TAMBAL LUBANG ${fmtPos(x.r[1])}` : `UPGRADE ${fmtPos(x.r[1])}`, cls: x.fillsHole ? 'b-warn' : 'b-good' });
      if (picks.length >= 6) break;
    }
  } else if (scoutBlueprintTab === 'ROI') {
    const ranked = cleanPool
      .filter(x => (x.affordCode !== 'EXP' || cartIn[x.r[19]]) && (isBoardOk(x) || cartIn[x.r[19]]) && x.r[2] <= 21 && x.r[11] === 0 && x.estProfit > 0)
      .sort((a, b) => (b.roiPct * 0.6 + (b.estProfit / 100000) * 1.8) - (a.roiPct * 0.6 + (a.estProfit / 100000) * 1.8));
    for (const x of ranked.slice(0, 6)) {
      picks.push({ it: x, lbl: `FLIP ROI +${x.roiPct}%`, cls: 'b-accent' });
    }
  } else if (scoutBlueprintTab === 'BARGAIN') {
    const bargainAll = cleanPool
      .filter(x => (x.affordCode !== 'EXP' || cartIn[x.r[19]]) && (isBoardOk(x) || cartIn[x.r[19]]) && (x.flags.includes('FREE') || x.isBosman || x.flags.includes('UNH')))
      .sort((a, b) => b.smartScore - a.smartScore);
    const locCnt = bargainLocCnt;
    const forCnt = bargainForCnt;
    const bosNote = renderBosmanWindowNotice(D.meta && D.meta.preContractStatus, false);
    moneyballHtml = `
      ${bosNote}
      <div id="t7-bargain-origin-bar" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
        <button type="button" class="btn btn-sm ${bargainOriginFilter === 'ALL' ? 'btn-green' : ''}" onclick="setBargainOrigin('ALL')">Semua (${locCnt + forCnt})</button>
        <button type="button" class="btn btn-sm ${bargainOriginFilter === 'LOCAL' ? 'btn-green' : ''}" onclick="setBargainOrigin('LOCAL')">🏠 ${esc(frInfo.freeLabel)} (${locCnt})</button>
        <button type="button" class="btn btn-sm ${bargainOriginFilter === 'FOREIGN' ? 'btn-amber' : ''}" onclick="setBargainOrigin('FOREIGN')">🌐 ${esc(frInfo.foreignLabel)} (${forCnt})</button>
        <span class="c-muted" style="font-size:11px">Target menolak pindah / gagal Board otomatis disembunyikan.</span>
      </div>`;
    const ranked = bargainAll.filter(x =>
      bargainOriginFilter === 'LOCAL' ? !(frInfo.limitActive && x.isForeign) : (bargainOriginFilter === 'FOREIGN' ? (frInfo.limitActive && x.isForeign) : true)
    );
    for (const x of ranked.slice(0, 8)) {
      const tag = x.flags.includes('FREE') ? 'FREE AGENT (0€)' : (x.isBosman ? (x.r[15] <= 180 ? 'BOSMAN · TRANSFER 0€ ≤180H' : 'BOSMAN · TRANSFER 0€ (HABIS MUSIM)') : 'UNHAPPY (-15%)');
      picks.push({ it: x, lbl: tag, cls: 'b-info' });
    }
  }

  // 1) Downgrade Cerdas / Cetak Kas Tanpa Turun Win% + 2) Swap Pemain Non-Stack (0% -> Stack)
  let extraSmartHtml = '';
  if (scoutBlueprintTab === 'UPGRADE') {
    const ctx = ctxUpgrade;
    const Eng = window.LFEngine;
    const cashPairs = [];
    const sellHigh = sellHighUpgrade || [];
    for (const sp of sellHigh) {
      const sellNet = sp.estCounter40 || sp.marketValue || 0;
      const cands = cleanPool
        .filter(x => x.r[1] === sp.pos && x.r[11] === 0 && x.r[5] >= sp.force - 3 && (isBoardOk(x) || cartIn[x.r[19]]) && (x.isBosman ? 0 : x.estBuy) <= sellNet * 0.6)
        .sort((a, b) => (b.r[5] - a.r[5]) || (a.estBuy - b.estBuy))
        .slice(0, 3);
      for (const c of cands) {
        const buyCost = c.isBosman ? 0 : c.estBuy;
        const netCash = sellNet - buyCost;
        if (netCash < 2000000) continue;
        let dWin = 0;
        if (ctx && ctx.base && Eng && Eng.tactics) {
          const simR = (D.roster || []).filter(x => !cartOut[x.id] && x.id !== sp.id).concat([scoutRowToSimPlayer(c.r)]);
          if (simR.length >= 11) {
            const aft = Eng.tactics.evaluateSquadImpact(simR, ctx.oppPow, ctx.opts);
            if (aft) dWin = +(aft.winPct - ctx.base.winPct).toFixed(1);
          }
        }
        if (dWin < -1.0) continue;
        cashPairs.push({ sp, c, netCash, dWin });
      }
    }
    cashPairs.sort((a, b) => (b.dWin - a.dWin) || (b.netCash - a.netCash));
    const topCash = [];
    const usedSell = new Set();
    for (const cp of cashPairs) {
      if (usedSell.has(cp.sp.id)) continue;
      usedSell.add(cp.sp.id);
      topCash.push(cp);
      if (topCash.length >= 3) break;
    }

    const nsPairs = [];
    const nsList = nsListUpgrade || [];
    for (const np of nsList) {
      const bestRep = cleanPool
        .filter(x => x.r[1] === np.pos && x.r[11] === 0 && x.r[10] >= 5 && x.r[5] >= np.force - 1 && x.affordCode !== 'EXP' && (isBoardOk(x) || cartIn[x.r[19]]))
        .sort((a, b) => (b.r[10] - a.r[10]) || (b.r[5] - a.r[5]) || (a.estBuy - b.estBuy))[0];
      if (bestRep) {
        const net = (np.estDirectSaleNet || np.marketValue || 0) - (bestRep.isBosman ? 0 : bestRep.estBuy);
        nsPairs.push({ np, c: bestRep, net });
      }
    }

    if (topCash.length) {
      const dgOpen = typeof window === 'undefined' || window.innerWidth > 768;
      extraSmartHtml += `<details class="glossary-inline mt-12" ${dgOpen ? 'open' : ''} style="border-color:rgba(16,185,129,.35)">
        <summary style="font-weight:800" class="c-green">💸 Downgrade Cerdas (${topCash.length}): Cetak Kas Besar Tanpa Turun Win%</summary>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px;margin-top:8px;font-size:11.5px">
          ${topCash.map(cp => {
            const r = cp.c.r;
            return `<div style="padding:8px 10px;background:var(--bg1);border:1px solid var(--border);border-radius:8px">
              <div class="flex-between" style="gap:6px">
                <div>Jual <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(cp.sp.id)}')"><b>${esc(cp.sp.name)}</b></a> <span class="mono c-muted">(${cp.sp.age}th·F${cp.sp.force})</span></div>
                <span class="badge b-good mono">Net +${fmtM(cp.netCash)}</span>
              </div>
              <div style="margin:4px 0">Beli <a class="clickable-name" onclick="openPlayerDrawer('scout','${escJs(r[19])}')"><b>${esc(r[0])}</b></a> <span class="mono">(${r[2]}th·F${r[5]}→${r[7]}·+${r[10]}%)</span></div>
              <div class="flex-between" style="gap:6px">
                <span class="badge ${cp.dWin >= 0 ? 'b-good' : 'b-warn'} mono">Win ${cp.dWin >= 0 ? '+' : ''}${cp.dWin}%</span>
                <button type="button" class="btn btn-sm btn-green" onclick="swapToCart('${escJs(r[19])}','${escJs(cp.sp.id)}',${cp.c.isBosman ? 'true' : 'false'})">⇄ Eksekusi ke Cart</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </details>`;
    }

    if (nsPairs.length) {
      extraSmartHtml += `<div style="margin-top:10px;padding:10px 11px;background:var(--bg2);border:1px solid rgba(245,158,11,.35);border-radius:11px;font-size:11.5px">
        <div style="font-weight:800;margin-bottom:6px" class="c-amber">⚡ Perbaiki Pemain Non-Stack (0% Bonus → Stack Optimal)</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px">
          ${nsPairs.slice(0, 4).map(x => {
            const r = x.c.r;
            return `<div style="padding:8px 10px;background:var(--bg1);border:1px solid var(--border);border-radius:8px">
              <div class="flex-between" style="gap:6px">
                <div>Buang <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(x.np.id)}')"><b>${esc(x.np.name)}</b></a> <span class="badge b-crit">0%</span></div>
                <span class="badge b-good mono">+${r[10]}% Stack</span>
              </div>
              <div style="margin:4px 0">Ganti <a class="clickable-name" onclick="openPlayerDrawer('scout','${escJs(r[19])}')"><b>${esc(r[0])}</b></a> <span class="mono">(F${r[5]}→${r[7]}·${fmtSkills(r[8], r[9])})</span></div>
              <div class="flex-between" style="gap:6px">
                <span class="mono c-muted">Net: <b>${x.net >= 0 ? '+' + fmtM(x.net) : '-' + fmtM(-x.net)}</b></span>
                <button type="button" class="btn btn-sm btn-green" onclick="swapToCart('${escJs(r[19])}','${escJs(x.np.id)}',${x.c.isBosman ? 'true' : 'false'})">⇄ Swap ke Cart</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }

    // 3) Swap & Sell Strategy Planner (Jual mentok/asing kalah pot -> Ganti ke Pot >=60 !REFUSE_DIST)
    const gkCount = (D.roster || []).filter(p => p.pos === 'G').length;
    const fExcess = frInfo.limitActive ? Math.max(0, (cm.curForeign || 0) - frInfo.cap) : 0;
    const sellPlanCands = (D.roster || [])
      .filter(p => !p.injured && !p.loanedFrom && !cartOut[p.id])
      .map(p => {
        const isF = frInfo.limitActive && isTargetForeign(p);
        const gap = (p.potCap || p.force) - (p.force || 0);
        let prio = 0;
        if (fExcess > 0 && isF && p.potCap < 58) prio += 30 + (58 - p.potCap);
        if (gap <= 3 && (p.marketValue >= 3000000 || p.age >= (p.sellWarnAge || 27))) prio += 20 + (p.marketValue / 2000000);
        if (p.age >= (p.sellWarnAge || 28)) prio += 10;
        if (gap >= 12) prio -= 25;
        return { p, isF, gap, prio };
      })
      .filter(x => x.prio > 12)
      .sort((a, b) => b.prio - a.prio)
      .slice(0, 4);

    const highPotReplacements = cleanPool
      .filter(x => x.r[2] <= 23 && x.r[7] >= 60 && (isBoardOk(x) || cartIn[x.r[19]]) && (x.affordCode !== 'EXP' || x.isBosman || fExcess > 0))
      .sort((a, b) => (b.r[20] === 1 ? 1 : 0) - (a.r[20] === 1 ? 1 : 0) || (b.r[7] - a.r[7]) || (a.estBuy - b.estBuy));

    const usedRepIds = new Set();
    const swapPlanRows = [];
    for (const spItem of sellPlanCands) {
      const p = spItem.p;
      const samePos = highPotReplacements.filter(x => !usedRepIds.has(x.r[19]) && x.r[1] === p.pos).slice(0, 2);
      const reps = samePos.length
        ? samePos
        : highPotReplacements.filter(x => !usedRepIds.has(x.r[19])).slice(0, 2);
      if (!reps.length) continue;
      usedRepIds.add(reps[0].r[19]);
      const mv = Number(p.marketValue) || 0;
      const lockedFree = Boolean(p.freeSigned);
      const lockedGk = p.pos === 'G' && gkCount <= 1;
      const feePct = Math.round((p.termFeeRate ?? 0) * 100);
      const aucLo = p.estAuctionLowNet ?? Math.round(mv * 0.85 * (1 - (p.termFeeRate ?? 0)));
      const aucHi = p.estAuctionHighNet ?? Math.round(mv * 1.20 * (1 - (p.termFeeRate ?? 0)));
      const fixHi = p.estFixedMaxNet ?? Math.round(mv * 1.10 * (1 - (p.termFeeRate ?? 0)));
      let sellAdvice = `Lelang Net <b>${fmtM(aucLo)}–${fmtM(aucHi)}</b> (85–120% − ${feePct}% fee) · Fixed maks <b>${fmtM(fixHi)}</b> <span class="c-muted">(Hindari Sell Now −10/15%)</span>`;
      if (lockedFree) sellAdvice = '<span class="c-amber">⚠ Terkunci freeNoSale (baru rekrut gratis — tunggu 365 hari)</span>';
      else if (lockedGk) sellAdvice = '<span class="c-amber">⚠ Terkunci squadMinGk (beli kiper cadangan dulu sebelum jual)</span>';
      swapPlanRows.push({ spItem, reps, sellAdvice, locked: lockedFree || lockedGk });
    }

    if (swapPlanRows.length) {
      extraSmartHtml += `<div style="margin-top:10px;padding:10px 11px;background:var(--bg2);border:1px solid rgba(56,189,248,.35);border-radius:11px;font-size:11.5px">
        <div style="font-weight:800;margin-bottom:4px" class="c-sky">🔄 Swap &amp; Sell Strategy Planner (Jual Mentok/Asing → Rekrut Pot ≥60)</div>
        <div class="c-muted" style="font-size:10.5px;margin-bottom:8px">Jual pemain mentok/kelebihan asing via Lelang (bid 85–120% MV) atau Fixed (maks 110% MV) — dipotong fee kontrak, lalu tukar 1-klik ke wonderkid bebas Refuse.</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:8px">
          ${swapPlanRows.map(({ spItem, reps, sellAdvice, locked }) => {
            const p = spItem.p;
            const topR = reps[0];
            return `<div style="padding:8px 10px;background:var(--bg1);border:1px solid var(--border);border-radius:8px">
              <div class="flex-between" style="gap:6px">
                <div>Jual <a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a> <span class="mono c-muted">(${fmtPos(p.pos)}·${p.age}th·F${p.force}/${p.potCap})</span>${spItem.isF ? ` <span class="badge b-warn">${esc(frInfo.foreignLabel.toUpperCase())}</span>` : ''}</div>
                <span class="mono c-amber">MV ${fmtM(p.marketValue)}</span>
              </div>
              <div style="font-size:10.5px;margin:3px 0 6px">${sellAdvice}</div>
              ${reps.map(cr => {
                const r = cr.r;
                return `<div class="flex-between" style="gap:5px;padding-top:4px;border-top:1px dashed rgba(255,255,255,.07);margin-top:4px">
                  <div style="min-width:0">
                    <a class="clickable-name" onclick="openPlayerDrawer('scout','${escJs(r[19])}')"><b>${esc(r[0])}</b></a> ${r[20] === 1 ? '⭐' : ''}
                    <span class="mono c-green">(${fmtPos(r[1])}·${r[2]}th·F${r[5]}→<b>Pot ${r[7]}</b>)</span>
                    <div class="c-muted mono" style="font-size:10px">${cr.isBosman ? 'Bosman · transfer 0€' : fmtM(cr.estBuy)} · ${esc(r[16])}</div>
                  </div>
                  <button type="button" class="btn btn-sm ${locked ? '' : 'btn-green'}" onclick="swapToCart('${escJs(r[19])}','${escJs(p.id)}',${cr.isBosman ? 'true' : 'false'})">${topR === cr ? '⇄ Swap' : '+Pilih'}</button>
                </div>`;
              }).join('')}
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }
  }

  if (!picks.length && !moneyballHtml && !extraSmartHtml) {
    box.innerHTML = `<div class="alert-item"><span class="badge b-warn">KAS KETAT</span><div>Belum ada rekomendasi yang muat di <b>Sisa Daya Beli (${fmtM(cm.projBudget)})</b>. Klik tombol <b>⚡ Jual</b> di atas untuk menambah modal, atau cek tab <b>🆓 Gratis/Diskon</b>!</div></div>`;
    return;
  }
  const shownPicks = (picks.length > 4 && !bpShowAll) ? picks.slice(0, 4) : picks;
  const picksMoreBtn = picks.length > 4
    ? `<div style="margin:8px 0"><button type="button" class="btn btn-sm" style="width:100%" onclick="toggleBpShowAll()">${bpShowAll ? '⬆️ Ringkas ke Top 4 Rekomendasi' : `⬇️ Tampilkan ${picks.length - 4} Rekomendasi Lainnya (${picks.length} total)`}</button></div>`
    : '';
  box.innerHTML = moneyballHtml + (shownPicks.length ? `<div class="deal-grid">${shownPicks.map(p => renderDealCard(p.it, p.lbl, p.cls)).join('')}</div>${picksMoreBtn}` : '') + extraSmartHtml;
}

function addAllShortlistToCart() {
  const ids = Object.keys(shortlistMap || {});
  const poolById = new Map((D.scoutPool || []).map(r => [r[19], r]));
  let added = 0;
  ids.forEach(pid => {
    const r = poolById.get(pid);
    if (r && !cartIn[pid]) {
      cartIn[pid] = r;
      if (isBosmanTarget(r)) cartInBosman[pid] = true;
      added++;
    }
  });
  renderTab7All();
  showToast(added ? `${added} target Shortlist masuk ke Cart!` : 'Semua target Shortlist sudah ada di Cart');
}

function getWatchlistTriggers() {
  const ids = Object.keys(shortlistMap || {});
  if (!ids.length || !D || !Array.isArray(D.scoutPool)) return [];
  const cm = getCartMetrics();
  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  const poolById = new Map(D.scoutPool.map(r => [r[19], r]));
  const rosterById = new Map((D.roster || []).map(p => [p.id, p]));
  const out = [];
  for (const pid of ids) {
    if (rosterById.has(pid)) continue;
    const r = poolById.get(pid);
    const saved = shortlistMap[pid];
    if (!r || !saved) continue;
    const it = enrichScoutRow(r, cm, bp);
    const diffP = saved.savedPrice ? (it.estBuy - saved.savedPrice) : 0;
    const diffF = saved.savedForce ? (r[5] - saved.savedForce) : 0;
    if (saved.wasBosman === false && it.isBosman) {
      out.push({ id: pid, name: r[0], pos: r[1], msg: 'Jadi Bosman 0€!', cls: 'b-good' });
    } else if (saved.wasUnh === false && (it.flags || '').includes('UNH')) {
      out.push({ id: pid, name: r[0], pos: r[1], msg: 'Baru Unhappy (−15%)', cls: 'b-good' });
    } else if (diffP < -20000) {
      out.push({ id: pid, name: r[0], pos: r[1], msg: `Turun ${fmtM(-diffP)}`, cls: 'b-good' });
    } else if (diffF > 0) {
      out.push({ id: pid, name: r[0], pos: r[1], msg: `Force +${diffF}`, cls: 'b-info' });
    }
  }
  return out;
}

function openTryInXiSheet(pid) {
  const bg = document.getElementById('coba-xi-bg');
  const body = document.getElementById('coba-xi-body');
  if (!bg || !body || !D || !Array.isArray(D.scoutPool)) return;
  const r = D.scoutPool.find(x => x && x[19] === pid);
  if (!r) return;
  const cm = getCartMetrics();
  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  const it = enrichScoutRow(r, cm, bp);
  const ctx = getBenchmarkMatchContext();
  const fastForms = (ctx && ctx.base)
    ? Array.from(new Set([ctx.base.formation, '3-5-2', '4-2-3-1', '4-3-3'])).filter(fk => D.formations && (fk in D.formations))
    : [];
  const wi = (ctx && ctx.base) ? getScoutWinImpact(it, ctx, fastForms) : null;
  const sw = it.swap;
  const flStr = String(it.flags || '');
  const isFree = flStr.includes('FREE');
  const blocked = (typeof isBlockedTransfer === 'function') ? isBlockedTransfer(r) : false;
  const boardOk = !it.boardCheck || (it.boardCheck.allowed && it.postBuyBoardOk);
  const boardNeed = (it.boardCheck && it.boardCheck.extraNeedMonthly) || 0;
  const frInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: (D.meta && (D.meta.xiForeignCap ?? D.meta.foreignCap)) ?? 7, foreignLabel: 'Asing', freeLabel: 'Lokal' };
  const isForeign = frInfo.limitActive && (typeof isTargetForeign === 'function' ? isTargetForeign(r) : false);
  const swIsForeign = Boolean(sw && frInfo.limitActive && typeof isTargetForeign === 'function' && isTargetForeign(sw.p));
  const canSwapQuota = Boolean(frInfo.limitActive && isForeign && swIsForeign);
  const curFr = (cm.projForeign !== undefined ? cm.projForeign : ((D.bestXi && D.bestXi.foreignCount) || 0));
  const nextFr = curFr + (isForeign && !cartIn[pid] ? 1 : 0);
  const frCap = frInfo.cap;
  const frCls = frInfo.limitActive ? (nextFr > frCap && !canSwapQuota ? 'c-red' : (nextFr >= frCap ? 'c-amber' : 'c-green')) : 'c-muted';
  const frSub = !frInfo.limitActive
    ? 'Bebas kuota'
    : (canSwapQuota
      ? `Swap 1-for-1 aman!`
      : (isForeign ? (nextFr > frCap ? `Melebihi batas ${frInfo.foreignLabel}!` : `Pemain ${frInfo.foreignLabel}`) : `${frInfo.freeLabel} (bebas)`));

  const costVal = isFree ? 0 : (it.isBosman ? (it.bosmanBonus || 0) : (it.affordCode === 'INST' ? it.dp25 : it.estBuy));
  const cashAfter = Math.round(Number((cm.projBudget ?? (D.meta && D.meta.budget) ?? 0)) - (cartIn[pid] ? 0 : costVal));
  const salForBoardEst = it.isBosman
    ? Math.round(Number(r[12] || 0) * (flStr.includes('CEIL_2X') ? 2 : 1) * 1.2)
    : it.sal3y;
  const postBoardHeadroom = bp
    ? Math.floor(cashAfter / Math.max(1, bp.months || 12)) + ((bp.effectiveMonthlyNet !== undefined ? bp.effectiveMonthlyNet : bp.monthlyNet) - salForBoardEst)
    : null;
  const etaTxt = it.peakInfo
    ? (it.peakInfo.years <= 0 ? 'Sudah Cap' : (it.peakInfo.reached ? `Cap ~${it.peakInfo.years}th` : `Maks F${it.peakInfo.endForce} (${it.peakInfo.years}th)`))
    : '-';

  // 1-baris Verdict Cepat
  let verdictCls = 'is-ok';
  let verdictTxt = '';
  if (blocked) {
    verdictCls = 'is-bad';
    verdictTxt = `⛔ Tidak bisa langsung direkrut (${flStr})`;
  } else if (!boardOk) {
    verdictCls = 'is-bad';
    verdictTxt = `⛔ Tertahan Board — butuh ruang +${fmtM(boardNeed)}/bln atau pangkas gaji dulu`;
  } else if (frInfo.limitActive && nextFr > frCap && !canSwapQuota) {
    verdictCls = 'is-warn';
    verdictTxt = `⚠ Kuota ${frInfo.foreignLabel} penuh (${nextFr}/${frCap}) — lepas 1 ${frInfo.foreignLabel} dulu`;
  } else if (it.affordCode === 'EXP') {
    verdictCls = 'is-warn';
    verdictTxt = `⚠ Melebihi sisa kas saat ini (${fmtM(costVal)} vs ${fmtM(cm.projBudget)})`;
  } else if (sw && sw.deltaEff > 0) {
    verdictCls = 'is-ok';
    verdictTxt = `✅ Layak Beli — Upgrade +${sw.deltaEff} Eff · Lolos Board &amp; Kuota`;
  } else {
    verdictCls = 'is-ok';
    verdictTxt = `✅ Layak Rekrut — PotCap ${r[7]} (${etaTxt}) · Lolos Board &amp; Kuota`;
  }

  // Side-by-side Starter vs Target
  const ageDiff = sw ? (Number(r[2] || 0) - Number(sw.p.age || 0)) : 0;
  const fDiff = sw ? (Number(r[5] || 0) - Number(sw.p.force || 0)) : 0;
  const capDiff = sw ? (Number(r[7] || 0) - Number(sw.p.potCap || 0)) : 0;
  const salDiff = sw ? (Number(it.sal3y || 0) - Number(sw.p.salary || 0)) : 0;
  const dSpan = (v, invert = false, suf = '') => {
    if (!sw || v === 0) return '';
    const good = invert ? v < 0 : v > 0;
    return ` <span class="${good ? 'c-green' : 'c-amber'}">(${v > 0 ? '+' : ''}${v}${suf})</span>`;
  };
  const salDiffSpan = (sw && salDiff !== 0)
    ? ` <span class="${salDiff < 0 ? 'c-green' : 'c-amber'}">(${salDiff > 0 ? '+' : ''}${fmtM(salDiff)})</span>`
    : '';
  const swPrefFoot = sw ? SLOT_FOOT_PREF[sw.p.pos] : null;
  const swWrongFoot = Boolean(sw && swPrefFoot && sw.p.foot && sw.p.foot !== swPrefFoot && (sw.p.foot === 'D' || sw.p.foot === 'E'));
  const tFootNote = swWrongFoot && !it.isWrongFoot
    ? ' <span class="c-green">✓ Hapus -5%</span>'
    : (it.isWrongFoot ? ' <span class="c-amber">⚠ -5%</span>' : '');
  const tCostLbl = isFree
    ? 'FREE 0€'
    : (it.isBosman
      ? `Bosman · Bonus ${fmtM(it.bosmanBonus || 0)}`
      : `${it.affordCode === 'INST' ? 'DP 25% ' : ''}${fmtM(costVal)}`);

  const swColHtml = sw
    ? `<div class="coba-vs-col">
        <div class="coba-vs-hdr">Starter / Skuad Kamu</div>
        <div class="coba-vs-name">${esc(sw.p.name)}</div>
        <div class="coba-vs-row mono"><span>Pos / Usia</span><b>${esc(fmtPos(sw.p.pos))} · ${sw.p.age}th</b></div>
        <div class="coba-vs-row mono"><span>Force → Cap</span><b>${sw.p.force} → ${sw.p.potCap}</b></div>
        <div class="coba-vs-row mono"><span>Kaki</span><b>${esc(fmtFoot(sw.p.foot))}${swWrongFoot ? ' <span class="c-amber">⚠ -5%</span>' : ''}</b></div>
        <div class="coba-vs-row mono"><span>Skill</span><b>${esc(fmtSkills(sw.p.s1, sw.p.s2))} ${sw.p.nonStack ? '<span class="c-red">0%</span>' : `+${sw.p.stackPct || 0}%`}</b></div>
        <div class="coba-vs-row mono"><span>Gaji/bln</span><b>${fmtM(sw.p.salary)}</b></div>
        <div class="coba-vs-row mono"><span>Status</span><b>${esc(swIsForeign ? frInfo.foreignLabel : frInfo.freeLabel)}</b></div>
      </div>`
    : `<div class="coba-vs-col">
        <div class="coba-vs-hdr">Skuad Kamu</div>
        <div class="coba-vs-name c-muted">Slot Baru / Pelapis</div>
        <div class="c-muted" style="font-size:10.5px;margin-top:6px;line-height:1.4">Belum ada pemain langsung di posisi <b>${esc(fmtPos(r[1]))}</b>. Target ini menambah kedalaman skuad.</div>
      </div>`;

  const tgtColHtml = `<div class="coba-vs-col is-target">
      <div class="coba-vs-hdr c-green">Target Pasar</div>
      <div class="coba-vs-name">${esc(r[0])}</div>
      <div class="coba-vs-row mono"><span>Pos / Usia</span><b>${esc(fmtPos(r[1]))} · ${r[2]}th${dSpan(ageDiff, true, 'th')}</b></div>
      <div class="coba-vs-row mono"><span>Force → Cap</span><b>${r[5]}${dSpan(fDiff)} → ${r[7]}${dSpan(capDiff)}</b></div>
      <div class="coba-vs-row mono"><span>ETA Puncak</span><b class="c-green">${esc(etaTxt)}</b></div>
      <div class="coba-vs-row mono"><span>Kaki</span><b>${esc(fmtFoot(r[3]))}${tFootNote}</b></div>
      <div class="coba-vs-row mono"><span>Skill</span><b>${esc(fmtSkills(r[8], r[9]))} ${r[11] ? '<span class="c-red">0%</span>' : `+${r[10] || 0}%`}</b></div>
      <div class="coba-vs-row mono"><span>Gaji 3Th</span><b>${fmtM(it.sal3y)}${salDiffSpan}</b></div>
      <div class="coba-vs-row mono"><span>Status</span><b>${esc(isForeign ? frInfo.foreignLabel : frInfo.freeLabel)}</b></div>
    </div>`;

  const inC = !!cartIn[pid];
  const pinned = isShortlisted(pid);
  const pidJs = escJs(pid);
  const canSwapAct = Boolean(sw && sw.p && !sw.p.injured && !sw.p.freeSigned);

  body.innerHTML = `
    <div class="flex-between" style="gap:8px;align-items:flex-start">
      <div style="min-width:0">
        <div style="font-size:15px;font-weight:900">⚔️ ${esc(r[0])} <span class="badge b-muted mono">${esc(fmtPos(r[1]))}</span></div>
        <div class="c-muted" style="font-size:11px;margin-top:2px">${esc(r[16])} (${esc(r[4])}) · Kontrak ${r[15]}h${flStr ? ` · ${esc(flStr)}` : ''}</div>
      </div>
      <button type="button" class="btn btn-sm" onclick="closeTryInXiSheet()">✕</button>
    </div>
    <div class="coba-verdict ${verdictCls}">${verdictTxt}</div>
    <div class="coba-vs-grid">${swColHtml}${tgtColHtml}</div>
    <div class="coba-delta-grid mono">
      <div class="coba-delta-box">
        <span>Dampak XI &amp; Menang</span>
        <b class="${sw && sw.deltaEff >= 0 ? 'c-green' : 'c-amber'}">${sw ? `${sw.deltaEff >= 0 ? '+' : ''}${sw.deltaEff} Eff` : 'Pelapis / Baru'}</b>
        <div class="c-muted" style="font-size:9.5px;margin-top:2px">${wi ? `${wi.dWin >= 0 ? '+' : ''}${wi.dWin}% Win · ${esc(fmtForm(wi.form))}` : 'Cek tab Formasi'}</div>
      </div>
      <div class="coba-delta-box">
        <span>Kuota ${esc(frInfo.foreignLabel)}</span>
        <b class="${frCls}">${frInfo.limitActive ? `${nextFr} / ${frCap}` : 'Bebas'}</b>
        <div class="c-muted" style="font-size:9.5px;margin-top:2px">${esc(frSub)}</div>
      </div>
      <div class="coba-delta-box">
        <span>Kas &amp; Biaya</span>
        <b class="${cashAfter >= 0 ? 'c-green' : 'c-red'}">${esc(tCostLbl)}</b>
        <div class="c-muted" style="font-size:9.5px;margin-top:2px">Sisa ~${fmtM(cashAfter)}</div>
      </div>
      <div class="coba-delta-box">
        <span>Ruang Board</span>
        <b class="${boardOk ? 'c-green' : 'c-red'}">${boardOk ? '✅ Lolos' : '⛔ Tahan'}</b>
        <div class="c-muted" style="font-size:9.5px;margin-top:2px">${postBoardHeadroom !== null ? `Sisa ~${postBoardHeadroom >= 0 ? '+' : ''}${fmtM(postBoardHeadroom)}/bln` : (boardNeed > 0 ? `Kurang ${fmtM(boardNeed)}/bln` : 'Aman')}</div>
      </div>
    </div>
    <div class="coba-actions">
      ${canSwapAct ? `<button type="button" class="btn btn-sm btn-accent" style="grid-column:1 / -1" onclick="swapToCart('${pidJs}','${escJs(sw.p.id)}',${it.isBosman ? 'true' : 'false'});openTryInXiSheet('${pidJs}')">⇄ Swap di Cart (${esc(sw.p.name)} → ${esc(r[0])})</button>` : ''}
      <button type="button" class="btn ${inC ? 'btn-amber' : 'btn-green'}" onclick="toggleCartIn('${pidJs}', ${it.isBosman ? 'true' : 'false'});openTryInXiSheet('${pidJs}')">${inC ? '✓ Di Cart (Lepas)' : (isFree ? '+ Rekrut Free 0€' : (it.isBosman ? '+ Tambah Bosman 0€' : '+ Tambah ke Cart'))}</button>
      <button type="button" class="btn" onclick="toggleShortlist('${pidJs}');openTryInXiSheet('${pidJs}')">${pinned ? '★ Watch' : '☆ Watch'}</button>
      <button type="button" class="btn" onclick="closeTryInXiSheet()">Tutup</button>
    </div>`;
  bg.classList.add('open');
}

function closeTryInXiSheet() {
  const bg = document.getElementById('coba-xi-bg');
  if (bg) bg.classList.remove('open');
}

function renderShortlistTab() {
  const ids = Object.keys(shortlistMap || {});
  const cntBadge = document.getElementById('t4-short-cnt');
  if (cntBadge) cntBadge.textContent = String(ids.length);
  const el = document.getElementById('t7-shortlist');
  const sumEl = document.getElementById('t7-short-summary');
  if (!el) return;

  if (!ids.length) {
    if (sumEl) sumEl.innerHTML = '';
    el.innerHTML = `<div class="alert-item"><span class="badge b-accent">SHORTLIST KOSONG</span><div style="flex:1">Klik ikon bintang <b>☆</b> pada pemain mana saja di <b>Belanja Pintar</b>, <b>Pasar Global</b>, atau <b>Player Drawer</b> untuk menyimpannya permanen antar-save!</div><button type="button" class="btn btn-sm btn-green" onclick="goToView('t4','t4-exp')">🔎 Pasar Global →</button></div>`;
    return;
  }

  const cm = getCartMetrics();
  const poolById = new Map((D.scoutPool || []).map(r => [r[19], r]));
  const rosterById = new Map((D.roster || []).map(p => [p.id, p]));
  const activeCards = [];
  const archivedRows = [];
  let totCashBuy = 0, totSal3y = 0, bosmanCnt = 0, activeCnt = 0;

  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;
  ids.forEach(pid => {
    const saved = shortlistMap[pid];
    if (rosterById.has(pid)) {
      const p = rosterById.get(pid);
      archivedRows.push(`<div class="alert-item"><span class="badge b-good">SUDAH DIREKRUT ✓</span><div style="flex:1"><a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(p.id)}')"><b>${esc(p.name)}</b></a> (${fmtPos(p.pos)} • F${p.force}) sudah masuk skuadmu!</div><button type="button" class="btn btn-sm" onclick="toggleShortlist('${escJs(pid)}')">Hapus</button></div>`);
    } else if (poolById.has(pid)) {
      activeCnt++;
      const r = poolById.get(pid);
      const it = enrichScoutRow(r, cm, bp);
      totSal3y += it.sal3y;
      if (it.isBosman) bosmanCnt++;
      else totCashBuy += it.estBuy;

      const diffP = (saved && saved.savedPrice) ? (it.estBuy - saved.savedPrice) : 0;
      const diffF = (saved && saved.savedForce) ? (r[5] - saved.savedForce) : 0;
      const newBos = Boolean(saved && saved.wasBosman === false && it.isBosman);
      const newUnh = Boolean(saved && saved.wasUnh === false && it.flags.includes('UNH'));

      let lbl = '⭐ TARGET SHORTLIST';
      let cls = 'b-accent';
      if (newBos) { lbl = '🆕 BARU JADI BOSMAN · TRANSFER 0€!'; cls = 'b-good'; }
      else if (newUnh) { lbl = '🆕 BARU UNHAPPY -15%!'; cls = 'b-good'; }
      else if (diffP < -20000) { lbl = `⭐ TURUN ${fmtM(-diffP)}!`; cls = 'b-good'; }
      else if (diffF > 0) { lbl = `⭐ FORCE NAIK +${diffF}!`; cls = 'b-info'; }
      else if (it.isBosman) { lbl = '⭐ BOSMAN · TRANSFER 0€'; cls = 'b-good'; }
      activeCards.push(renderDealCard(it, lbl, cls));
    } else {
      archivedRows.push(`<div class="alert-item"><span class="badge b-muted">TIDAK DI POOL</span><div style="flex:1"><b>${esc(saved.name || pid)}</b> (${esc(fmtPos(saved.pos))} • ${esc(saved.club || '-')}) — tidak muncul di top scout pool save ini (disimpan ${esc(saved.savedAt || '-')}).</div><button type="button" class="btn btn-sm" onclick="toggleShortlist('${escJs(pid)}')">Hapus</button></div>`);
    }
  });

  if (sumEl) {
    sumEl.innerHTML = activeCnt ? `
      <div class="shortlist-summary-bar">
        <div class="mono">
          <b>${activeCnt} Target</b> · Est. Tebus Tunai: <b class="c-amber">${fmtM(totCashBuy)}</b>
          ${bosmanCnt ? ` · <b class="c-green">Bosman: ${bosmanCnt}</b>` : ''}
          · Total Gaji 3Th: <b class="c-sky">${fmtM(totSal3y)}/bln</b>
        </div>
        <button type="button" class="btn btn-sm btn-green" onclick="addAllShortlistToCart()">🛒 Masukkan Semua ke Cart</button>
      </div>` : '';
  }

  el.innerHTML = (activeCards.length ? `<div class="deal-grid mb-8">${activeCards.join('')}</div>` : '') + archivedRows.join('');
}

