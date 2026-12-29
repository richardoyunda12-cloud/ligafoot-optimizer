// ==================== TAB 4 FILTER, DUAL SORT, RENDER & CART (R4 split from tab7_scout.js) ====================
// ==================== SINKRONISASI 2 ARAH FILTER MOBILE <-> DESKTOP ====================
let scoutPosSet = new Set();
let scoutSkillSet = new Set();

function renderScoutSkillChips() {
  const el = document.getElementById('s-skill-chips');
  if (!el) return;
  el.innerHTML = '<span class="c-muted" style="font-size:11px;font-weight:700">⚡ Skill (maks 2):</span>' +
    SKILL_FILTER_CHIPS.map(([k, lbl]) => {
      const act = k === '' ? scoutSkillSet.size === 0 : scoutSkillSet.has(k);
      return `<button type="button" class="qchip ${act ? 'active' : ''}" onclick="toggleScoutSkill('${k}')">${lbl}</button>`;
    }).join('');
}

function toggleScoutSkill(code) {
  toggleSkillInSet(scoutSkillSet, code);
  scoutPageLimit = 30;
  renderScout();
}

function renderScoutPosChips() {
  const el = document.getElementById('s-pos-chips');
  if (!el) return;
  const defs = [
    ['', 'Semua Pos'], ['G', 'GK'], ['LD', 'RB'], ['LE', 'LB'],
    ['ZD', 'RCB'], ['ZE', 'LCB'], ['VOL', 'CDM'], ['MC', 'CM'],
    ['MD', 'RM'], ['ME', 'LM'], ['MA', 'CAM'], ['PD', 'RW'],
    ['PE', 'LW'], ['SA', 'SS'], ['ATA', 'ST'],
  ];
  el.innerHTML = defs.map(([k, lbl]) => {
    const act = k === '' ? scoutPosSet.size === 0 : scoutPosSet.has(k);
    return `<button type="button" class="qchip ${act ? 'active' : ''}" onclick="toggleScoutPos('${k}')">${lbl}</button>`;
  }).join('');
}

function toggleScoutPos(code) {
  if (!code) scoutPosSet.clear();
  else if (scoutPosSet.has(code)) scoutPosSet.delete(code);
  else scoutPosSet.add(code);
  const single = scoutPosSet.size === 1 ? Array.from(scoutPosSet)[0] : '';
  const sp = document.getElementById('s-pos');
  const spm = document.getElementById('s-pos-mob');
  if (sp) sp.value = single;
  if (spm) spm.value = single;
  scoutPageLimit = 30;
  renderScout();
}

function onScoutPosSelectChange(val) {
  scoutPosSet.clear();
  if (val) scoutPosSet.add(val);
  syncScoutDesktopToMob();
  resetScoutLimitAndRender();
}

let _scoutDebT = null;
function debouncedResetScout() {
  clearTimeout(_scoutDebT);
  _scoutDebT = setTimeout(resetScoutLimitAndRender, 180);
}

function syncScoutQuick(kind, val, useDebounce = false) {
  if (kind === 'q') {
    const el = document.getElementById('s-q');
    if (el) el.value = val;
    if (useDebounce) {
      debouncedResetScout();
      return;
    }
  } else if (kind === 'pos') {
    scoutPosSet.clear();
    if (val) scoutPosSet.add(val);
    const el = document.getElementById('s-pos');
    if (el) el.value = val;
  } else if (kind === 'foot') {
    const el = document.getElementById('s-foot');
    if (el) el.value = val;
  } else if (kind === 'sort') {
    const el = document.getElementById('s-sort');
    if (el) el.value = val;
  } else if (kind === 'sort2') {
    const el = document.getElementById('s-sort2');
    if (el) el.value = val;
  }
  scoutPageLimit = 30;
  renderScout();
}

function syncScoutDesktopToMob() {
  const sq = document.getElementById('s-q'), sqm = document.getElementById('s-q-mob');
  if (sq && sqm && sqm.value !== sq.value) sqm.value = sq.value;
  const sp = document.getElementById('s-pos'), spm = document.getElementById('s-pos-mob');
  if (sp && spm && spm.value !== sp.value) spm.value = sp.value;
  const sf = document.getElementById('s-foot'), sfm = document.getElementById('s-foot-mob');
  if (sf && sfm && sfm.value !== sf.value) sfm.value = sf.value;
  const ss = document.getElementById('s-sort'), ssm = document.getElementById('s-sort-mob');
  if (ss && ssm && ssm.value !== ss.value) ssm.value = ss.value;
  const ss2 = document.getElementById('s-sort2'), ssm2 = document.getElementById('s-sort2-mob');
  if (ss2 && ssm2 && ssm2.value !== ss2.value) ssm2.value = ss2.value;
}

function resetScoutLimitAndRender() {
  scoutPageLimit = 30;
  renderScout();
}

function loadMoreScout() {
  scoutPageLimit += 30;
  renderScout();
}

function toggleScoutReachQuick() {
  const el = document.getElementById('s-only-reach');
  if (el) el.checked = !el.checked;
  resetScoutLimitAndRender();
}

function renderBosmanWindowNotice(ps) {
  if (!ps || ps.open) return '';
  if (ps.openAnyNonSplit) {
    return `<div class="alert-item" style="margin-bottom:8px;border-color:rgba(245,158,11,.45)">
      <span class="badge b-warn">INFO BOSMAN</span>
      <div style="flex:1;font-size:11.5px">Window Pra-Kontrak liga kalender <b>Eropa/Juni (${esc(ps.endDate)})</b> masih sisa <b>${ps.daysLeft} hari</b> (&gt;180h) sehingga kandidat liga Juni (bertanda <b>⏳≤180d</b>) belum bisa di-Pra-Kontrak. Yang tampil di filter Bosman saat ini hanya liga non-split (akhir <b>${esc(ps.nonSplitEndDate)}</b>).</div>
    </div>`;
  }
  return `<div class="alert-item" style="margin-bottom:8px;border-color:rgba(245,158,11,.45)">
    <span class="badge b-warn">WINDOW TUTUP</span>
    <div style="flex:1;font-size:11.5px">Window Pra-Kontrak (Bosman) baru buka saat ≤180 hari sebelum akhir musim (sisa <b>${ps.daysLeft} hari</b> menuju <b>${esc(ps.endDate)}</b>).</div>
  </div>`;
}

function renderScoutPresetChips() {
  const el = document.getElementById('t4-preset-chips');
  if (!el) return;
  const reachOn = Boolean((document.getElementById('s-only-reach') || { checked: true }).checked);
  const frInfo = (typeof getForeignRuleInfo === 'function') ? getForeignRuleInfo() : { nonEU: false };
  const defs = [
    ['ALL', 'Semua'],
    ['STAR', '⭐ Emas (Star)'],
    ['POT60', '🚀 Muda Pot ≥60'],
    ['MONEYBALL', '💎 +Win%'],
    ['HOLES', '🎯 Lubang'],
    ['BOSMAN', '🆓 Bosman (≤6 Bln)'],
    ['UNH', '🔥 Unhappy -15%'],
    ['FLIP', '💸 Flip ≤21th'],
    ['SGEM', '⭐ Super Gem'],
    ['GEM', '💎 Gems'],
    ['FREE', 'Free Agent'],
    ['LOCAL', frInfo.nonEU ? '🇪🇺 Lokal/EU' : '🏠 Bebas Kuota'],
    ['SHORTLIST', '⭐ Shortlist'],
  ];
  const chipsHtml = defs.map(([k, lbl]) =>
    `<button type="button" class="qchip ${scoutPreset === k ? 'active' : ''}" onclick="applyScoutPreset('${k}')">${lbl}</button>`
  ).join('');
  const reachChip = `<button type="button" class="qchip ${reachOn ? 'active' : ''}" onclick="toggleScoutReachQuick()" title="Sembunyikan pemain yang menolak pindah (REFUSE_DIST/REFUSE_LVL)">${reachOn ? '✓ Mau Gabung' : '🌐 +Refuse'}</button>`;
  el.innerHTML = chipsHtml + reachChip;
}

function updateScoutFilterSummary() {
  const sum = document.getElementById('t4b-filter-summary');
  if (!sum) return;
  const tags = [];
  if (scoutPreset !== 'ALL') tags.push(scoutPreset);
  if (scoutPosSet.size > 0) tags.push('Pos ' + Array.from(scoutPosSet).map(fmtPos).join('+'));
  if (scoutSkillSet.size > 0) tags.push('Skill ' + Array.from(scoutSkillSet).join('+'));
  const foot = (document.getElementById('s-foot') || {}).value;
  if (foot) tags.push('Kaki ' + fmtFoot(foot));
  const ma = (document.getElementById('s-max-age') || {}).value;
  if (ma) tags.push('≤' + ma + 'th');
  const mf = (document.getElementById('s-min-f') || {}).value;
  if (mf) tags.push('F≥' + mf);
  const mp = (document.getElementById('s-max-price') || {}).value;
  if (mp) tags.push('Maks ' + mp);
  const os = (document.getElementById('s-only-stack') || {}).checked;
  if (os) tags.push('Stack OK');
  const af = (document.getElementById('s-afford') || {}).checked;
  if (!af) tags.push('Semua Harga');
  const reachEl = document.getElementById('s-only-reach');
  if (reachEl && !reachEl.checked) tags.push('Termasuk Refuse');
  const boardEl = document.getElementById('s-board-ok');
  if (boardEl && boardEl.checked) tags.push('Lolos Board');
  const hideBosEl = document.getElementById('s-hide-bosman');
  if (hideBosEl && hideBosEl.checked) tags.push('Non-Bosman');
  const noForEl = document.getElementById('s-no-foreign');
  if (noForEl && noForEl.checked) tags.push('Bebas Kuota');
  const sortLabels = {
    SMART: 'Pintar', POTCAP: 'PotCap', CHEAP: 'Termurah', SALARY_ASC: 'Gaji',
    FORCE: 'Force', AGE_ASC: 'Termuda', STACK: 'Stack', CONTRACT: 'Kontrak',
    UPGRADE: 'Upgrade', ROI: 'ROI', PROFIT: 'Profit', WINPCT: '+Win%', WINPERM: '+Win%/1M',
  };
  const s1v = (document.getElementById('s-sort') || {}).value || 'SMART';
  const s2v = (document.getElementById('s-sort2') || {}).value || 'NONE';
  const s1l = sortLabels[s1v] || s1v;
  const s2l = (s2v && s2v !== 'NONE' && s2v !== s1v) ? (sortLabels[s2v] || s2v) : '';
  tags.push(s2l ? `Sort: ${s1l} → ${s2l}` : `Sort: ${s1l}`);
  const badgeHtml = tags.length
    ? ` <span class="badge b-good" style="margin-left:4px">${esc(tags.join(' · '))}</span>`
    : '';
  sum.innerHTML = `<span>🎛️ Filter Lanjutan${badgeHtml}</span><span>▼</span>`;
}

function applyScoutPreset(preset) {
  scoutPreset = preset;
  scoutPageLimit = 30;
  const setVal = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  const setChk = (id, v) => { const e = document.getElementById(id); if (e) e.checked = v; };
  setVal('s-q', '');
  setVal('s-pos', '');
  scoutPosSet.clear();
  scoutSkillSet.clear();
  setVal('s-foot', '');
  setVal('s-max-age', preset === 'FLIP' ? '21' : (preset === 'POT60' ? '23' : (preset === 'SGEM' ? '22' : '')));
  setVal('s-min-f', '');
  setVal('s-max-price', '');
  setChk('s-only-stack', preset === 'FLIP');
  setChk('s-hide-trap', true);
  setChk('s-only-reach', preset !== 'BOSMAN');
  if (preset === 'BOSMAN') setChk('s-hide-bosman', false);
  setVal('s-sort', preset === 'MONEYBALL' ? 'WINPCT' : (preset === 'FLIP' ? 'ROI' : (preset === 'POT60' ? 'POTCAP' : (preset === 'HOLES' ? 'UPGRADE' : (preset === 'BOSMAN' ? 'POTCAP' : 'SMART')))));
  setVal('s-sort2', preset === 'FLIP' ? 'PROFIT' : 'CHEAP');
  syncScoutDesktopToMob();
  renderScout();
  showToast('Preset Scout: ' + preset);
}

function onToggleHideBosman(checked) {
  if (checked && scoutPreset === 'BOSMAN') {
    scoutPreset = 'ALL';
  }
  resetScoutLimitAndRender();
}

function openScoutBoardSafe() {
  scoutPreset = 'ALL';
  scoutPageLimit = 30;
  const setVal = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  const setChk = (id, v) => { const e = document.getElementById(id); if (e) e.checked = v; };
  setChk('s-only-reach', true);
  setChk('s-afford', true);
  setChk('s-board-ok', true);
  setChk('s-hide-trap', true);
  setVal('s-sort', 'POTCAP');
  setVal('s-sort2', 'CHEAP');
  syncScoutDesktopToMob();
  goToView('t4', 't4-exp');
  renderScout();
  showToast('🚦 Menampilkan target yang lolos syarat Board');
}

function foldSearchText(s) {
  const str = String(s || '');
  return (typeof str.normalize === 'function' ? str.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : str).toLowerCase();
}

function getFilteredScout() {
  const cm = getCartMetrics();
  const q = foldSearchText(((document.getElementById('s-q') || {}).value || '').trim());
  const pos = (document.getElementById('s-pos') || {}).value || '';
  const foot = (document.getElementById('s-foot') || {}).value || '';
  const maxAge = parseInt((document.getElementById('s-max-age') || {}).value, 10);
  const minF = parseInt((document.getElementById('s-min-f') || {}).value, 10);
  const maxPRaw = parseFloat((document.getElementById('s-max-price') || {}).value);
  const pUnit = parseFloat((document.getElementById('s-price-unit') || {}).value) || 1;
  const maxP = isNaN(maxPRaw) ? Infinity : maxPRaw * pUnit;
  const onlyReachEl = document.getElementById('s-only-reach');
  const onlyReach = onlyReachEl ? Boolean(onlyReachEl.checked) : true;
  const onlyAfford = Boolean((document.getElementById('s-afford') || {}).checked);
  const onlyBoardOk = Boolean((document.getElementById('s-board-ok') || {}).checked);
  const hideBosman = Boolean((document.getElementById('s-hide-bosman') || {}).checked);
  const onlyFreeQuota = Boolean((document.getElementById('s-no-foreign') || {}).checked);
  const onlyStack = Boolean((document.getElementById('s-only-stack') || {}).checked);
  const hideTrap = Boolean((document.getElementById('s-hide-trap') || {}).checked);
  const hideInj = Boolean((document.getElementById('s-hide-inj') || {}).checked);
  const sortBy = (document.getElementById('s-sort') || {}).value || 'SMART';
  const sortBy2 = (document.getElementById('s-sort2') || {}).value || 'CHEAP';
  const useDual = Boolean(sortBy2 && sortBy2 !== 'NONE' && sortBy2 !== sortBy);
  const holesSet = new Set(D.holePositions || []);
  const bp = (typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null;

  const filtered = [];
  for (const r of D.scoutPool) {
    const flags = r[18] || '';
    if (q && !(foldSearchText(r[0]).includes(q) || foldSearchText(r[16]).includes(q))) continue;
    if (onlyReach && isBlockedTransfer(r) && scoutPreset !== 'SHORTLIST') continue;
    if (scoutPosSet.size > 0 && !scoutPosSet.has(r[1])) continue;
    else if (scoutPosSet.size === 0 && pos && r[1] !== pos) continue;
    if (!matchesFootFilter(r[3], foot)) continue;
    if (!matchesSkillSet(r[8], r[9], scoutSkillSet)) continue;
    if (!isNaN(maxAge) && r[2] > maxAge) continue;
    if (!isNaN(minF) && r[5] < minF) continue;
    const effPriceFilter = isBosmanTarget(r) ? 0 : r[14];
    if (effPriceFilter > maxP) continue;
    if (onlyStack && (r[11] === 1 || r[10] < 3.0)) continue;
    if (hideTrap && flags.includes('TRAP')) continue;
    if (hideInj && flags.includes('INJ')) continue;
    if (hideBosman && (isBosmanTarget(r) || flags.includes('BOSMAN'))) continue;
    if (onlyFreeQuota && scoutPreset !== 'SHORTLIST' && isTargetForeign(r)) continue;

    if (scoutPreset === 'STAR' && r[20] !== 1) continue;
    if (scoutPreset === 'POT60' && (r[7] < 60 || r[2] > 23)) continue;
    if (scoutPreset === 'HOLES' && !holesSet.has(r[1])) continue;
    if (scoutPreset === 'FLIP' && (r[2] > 21 || r[17] < 30)) continue;
    if (scoutPreset === 'BOSMAN' && !isBosmanTarget(r)) continue;
    if (scoutPreset === 'UNH' && !flags.includes('UNH')) continue;
    if (scoutPreset === 'SGEM' && !flags.includes('SGEM')) continue;
    if (scoutPreset === 'GEM' && !flags.includes('GEM')) continue;
    if (scoutPreset === 'FREE' && !flags.includes('FREE')) continue;
    if (scoutPreset === 'LOCAL' && isTargetForeign(r)) continue;
    if (scoutPreset === 'SHORTLIST' && !isShortlisted(r[19])) continue;

    const item = enrichScoutRow(r, cm, bp);
    if (onlyAfford && item.affordCode === 'EXP' && scoutPreset !== 'SHORTLIST') continue;
    if (onlyBoardOk && item.boardCheck && !item.boardCheck.allowed && scoutPreset !== 'SHORTLIST') continue;
    filtered.push(item);
  }

  const needWin = (sortBy === 'WINPCT' || sortBy === 'WINPERM' || sortBy2 === 'WINPCT' || sortBy2 === 'WINPERM');
  if (needWin) {
    const ctx = getBenchmarkMatchContext();
    if (ctx && ctx.base) {
      const fastForms = Array.from(new Set([ctx.base.formation, '3-5-2', '4-2-3-1', '4-3-3']))
        .filter(fk => D.formations && (fk in D.formations));
      // Evaluasi Top 45 kandidat terbaik (atau seluruh hasil filter jika <=45) di Match Engine
      if (sortBy !== 'WINPCT' && sortBy !== 'WINPERM') {
        filtered.sort((a, b) => (
          sortBy === 'POTCAP' ? b.r[7] - a.r[7]
            : (sortBy === 'FORCE' ? b.r[5] - a.r[5]
              : (sortBy === 'CHEAP' ? (a.isBosman ? 0 : a.estBuy) - (b.isBosman ? 0 : b.estBuy)
                : (sortBy === 'SALARY_ASC' ? (a.r[12] ?? 0) - (b.r[12] ?? 0)
                  : (sortBy === 'AGE_ASC' ? (a.r[2] ?? 99) - (b.r[2] ?? 99)
                    : b.upgradeScore - a.upgradeScore))))
        ));
      } else {
        filtered.sort((a, b) => b.upgradeScore - a.upgradeScore);
      }
      for (const it of filtered.slice(0, 45)) {
        it.winImpact = getScoutWinImpact(it, ctx, fastForms);
      }
    }
  }

  function cmpScoutKey(a, b, key) {
    if (!key || key === 'NONE') return 0;
    if (key === 'WINPCT') return (b.winImpact ? b.winImpact.dXPts : -999) - (a.winImpact ? a.winImpact.dXPts : -999);
    if (key === 'WINPERM') return (b.winImpact ? b.winImpact.winPerM : -999) - (a.winImpact ? a.winImpact.winPerM : -999);
    if (key === 'UPGRADE') return b.upgradeScore - a.upgradeScore;
    if (key === 'ROI') return b.roiPct - a.roiPct;
    if (key === 'PROFIT') return b.estProfit - a.estProfit;
    if (key === 'CHEAP') return (a.isBosman ? 0 : a.estBuy) - (b.isBosman ? 0 : b.estBuy);
    if (key === 'SALARY_ASC') return (a.r[12] ?? 0) - (b.r[12] ?? 0);
    if (key === 'FORCE') return b.r[5] - a.r[5];
    if (key === 'POTCAP') return b.r[7] - a.r[7];
    if (key === 'AGE_ASC') return (a.r[2] ?? 99) - (b.r[2] ?? 99);
    if (key === 'STACK') return (b.r[11] ? -1 : Number(b.r[10] || 0)) - (a.r[11] ? -1 : Number(a.r[10] || 0));
    if (key === 'CONTRACT') return (a.r[15] ?? 9999) - (b.r[15] ?? 9999);
    return b.smartScore - a.smartScore;
  }

  function cmpScoutPrimaryBucket(a, b, key) {
    if (!key || key === 'NONE') return 0;
    if (key === 'POTCAP' || key === 'FORCE' || key === 'AGE_ASC' || key === 'STACK' || key === 'CONTRACT') {
      return cmpScoutKey(a, b, key);
    }
    if (key === 'CHEAP') {
      const tier = (it) => {
        const p = it.isBosman ? 0 : (it.estBuy || 0);
        if (p <= 0) return 0;
        if (p <= 100000) return 1;
        if (p <= 250000) return 2;
        if (p <= 500000) return 3;
        return 3 + Math.ceil((p - 500000) / 500000);
      };
      return tier(a) - tier(b);
    }
    if (key === 'SALARY_ASC') return Math.floor((a.r[12] ?? 0) / 10000) - Math.floor((b.r[12] ?? 0) / 10000);
    if (key === 'SMART') return Math.floor((b.smartScore || 0) / 5) - Math.floor((a.smartScore || 0) / 5);
    if (key === 'UPGRADE') return Math.floor((b.upgradeScore || 0) / 5) - Math.floor((a.upgradeScore || 0) / 5);
    if (key === 'ROI') return Math.floor((b.roiPct || 0) / 25) - Math.floor((a.roiPct || 0) / 25);
    if (key === 'PROFIT') return Math.floor((b.estProfit || 0) / 250000) - Math.floor((a.estProfit || 0) / 250000);
    if (key === 'WINPCT') return Math.floor((b.winImpact ? b.winImpact.dXPts : -999) * 20) - Math.floor((a.winImpact ? a.winImpact.dXPts : -999) * 20);
    if (key === 'WINPERM') return Math.floor((b.winImpact ? b.winImpact.winPerM : -999) * 20) - Math.floor((a.winImpact ? a.winImpact.winPerM : -999) * 20);
    return Math.floor((b.smartScore || 0) / 5) - Math.floor((a.smartScore || 0) / 5);
  }

  filtered.sort((a, b) => {
    if (useDual) {
      const b1 = cmpScoutPrimaryBucket(a, b, sortBy);
      if (b1 !== 0) return b1;
      const d2 = cmpScoutKey(a, b, sortBy2);
      if (d2 !== 0) return d2;
    }
    const d1 = cmpScoutKey(a, b, sortBy);
    if (d1 !== 0) return d1;
    return b.smartScore - a.smartScore;
  });
  return filtered;
}

function renderScout() {
  syncScoutDesktopToMob();
  renderScoutPresetChips();
  renderScoutPosChips();
  renderScoutSkillChips();
  updateScoutFilterSummary();

  const items = getFilteredScout();
  document.getElementById('t7-cnt').textContent = items.length.toLocaleString('id-ID') + ' target';
  const budEl = document.getElementById('t7-budget-card');
  if (budEl) budEl.innerHTML = renderSpendableBudgetCardHtml();

  const frInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: (D.meta && D.meta.foreignCap) || 7, nonEU: false, euPlus: false, exempt: [], country: '', freeLabel: 'Lokal', foreignLabel: 'Asing' };
  const noForLbl = document.getElementById('s-no-foreign-lbl');
  if (noForLbl) {
    noForLbl.textContent = frInfo.limitActive
      ? `🛡️ Bebas Kuota (${frInfo.freeLabel})`
      : `🛡️ Lokal (${frInfo.country || '-'})`;
  }
  const cmBanner = getCartMetrics();
  const bannerEl = document.getElementById('t7-scout-banner');
  if (bannerEl) {
    const ps = D.meta && D.meta.preContractStatus;
    const activeStyle = getActivePlannedPlayStyle();
    const stLabels = (window.LFEngine && LFEngine.config && LFEngine.config.PLAY_STYLE_LABELS) || {};
    const stLbl = stLabels[activeStyle] || activeStyle;
    const focusPos = scoutPosSet.size === 1
      ? Array.from(scoutPosSet)[0]
      : (((document.getElementById('s-pos') || {}).value) || (D.holePositions && D.holePositions[0]) || '');
    const bosHtml = scoutPreset === 'BOSMAN' ? renderBosmanWindowNotice(ps) : '';
    const quotaPill = frInfo.limitActive
      ? `<span class="badge ${cmBanner.projForeign > frInfo.cap ? 'b-warn' : 'b-good'}" title="Aturan aktif liga: bebas kuota untuk ${esc(frInfo.freeLabel)}">Kuota ${frInfo.foreignLabel}: ${cmBanner.projForeign}/${frInfo.cap} (${esc(frInfo.country)} Div ${(D.meta && D.meta.division) || '?'}${frInfo.nonEU ? (frInfo.euPlus ? ' · EU+ bebas' : ' · 27 negara EU bebas') : (frInfo.exempt.length ? ' · +' + esc(frInfo.exempt.join('/')) + ' bebas' : '')})</span>`
      : `<span class="badge b-good">Tanpa Batas ${frInfo.foreignLabel}</span>`;
    const styleLine = `<div style="font-size:11px;margin-bottom:4px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">
      <span class="badge b-info" title="Playstyle dari taktik aktif di save saat ini; rekomendasi War Room bisa berbeda tergantung lawan.">Playstyle save: ${esc(stLbl)}</span>
      ${quotaPill}
      <span class="c-muted"><code>StyleFit</code> menilai kecocokan skill kandidat.</span>
    </div>`;
    const pathsHtml = focusPos ? renderPositionThreePathsBannerHtml(focusPos, items) : '';
    bannerEl.innerHTML = `${bosHtml}${styleLine}${pathsHtml}`;
  }
  const show = items.slice(0, scoutPageLimit);

  const ctx = getBenchmarkMatchContext();
  const fastForms = (ctx && ctx.base)
    ? Array.from(new Set([ctx.base.formation, '3-5-2', '4-2-3-1', '4-3-3'])).filter(fk => D.formations && (fk in D.formations))
    : [];
  if (ctx && ctx.base) {
    for (const it of show.slice(0, 40)) {
      if (!it.winImpact) it.winImpact = getScoutWinImpact(it, ctx, fastForms);
    }
  }

  const emptyBosMsg = (() => {
    if (scoutPreset !== 'BOSMAN') return 'Tidak ada target sesuai filter (coba lepas centang "Masuk Daya Beli" atau pilih pemain dijual dulu).';
    const ps = D.meta && D.meta.preContractStatus;
    if (ps && !ps.open && !ps.openAnyNonSplit) {
      return `⏳ Window Pra-Kontrak (Bosman) BELUM BUKA: sisa ${ps.daysLeft} hari menuju akhir musim (${ps.endDate}). Aturan game baru membuka Pra-Kontrak saat ≤180 hari sebelum akhir musim.`;
    }
    if (ps && !ps.open && ps.openAnyNonSplit) {
      return `⏳ Window Pra-Kontrak liga kalender Eropa (akhir ${ps.endDate}, sisa ${ps.daysLeft} hari) BELUM BUKA (>180h), hanya liga non-split (akhir ${ps.nonSplitEndDate}) yang terbuka — tidak ada target Bosman non-split yang lolos filter Anda.`;
    }
    return 'Tidak ada target Bosman yang lolos filter (ingat: Top-3 klub, Top-5 usia ≤23th, atau Bintang terkunci Key Lock tidak bisa Pra-Kontrak).';
  })();

  document.getElementById('t7-scout-tbl').innerHTML = `<thead><tr>
    <th>Pemain &amp; Aksi Cepat</th><th>Pos / Usia</th><th>F → Cap &amp; Skill</th>
    <th>Est. Beli &amp; Fit</th><th class="col-hide-mob">Saran Swap</th><th class="col-hide-mob">Flip &amp; ROI</th><th class="col-desk-only">Aksi</th>
  </tr></thead><tbody>` + (show.length ? show.map(it => {
    const r = it.r;
    const sw = it.swap;
    const pid = r[19];
    const inC = !!cartIn[pid];
    const isBosFree = Boolean(inC && cartInBosman[pid]);
    const pinned = isShortlisted(pid);
    const stIcon = r[20] === 2 ? '👑' : (r[20] === 1 ? '⭐' : '');

    let fitBadge = '<span class="badge b-muted">✗ MAHAL</span>';
    if (it.affordCode === 'BOSMAN') fitBadge = '<span class="badge b-good">🆓 0€</span>';
    else if (it.affordCode === 'CASH') fitBadge = '<span class="badge b-good">✓ KAS</span>';
    else if (it.affordCode === 'SWAP') fitBadge = '<span class="badge b-info">⇄ SWAP</span>';
    else if (it.affordCode === 'INST') fitBadge = '<span class="badge b-info" title="Cicilan 24 bln (OTA TRANSFER_INSTALLMENTS): DP 25%">💳 DP 25%</span>';

    const wi = it.winImpact;
    const winTagHtml = wi
      ? `<span class="badge ${wi.dWin > 0 ? 'b-good' : (wi.dWin < 0 ? 'b-crit' : 'b-muted')} mono" title="Simulasi Match Engine vs ${esc(ctx ? ctx.oppName : '')} (${fmtForm(wi.form)} · ${wi.winPct}% Win)">${wi.dWin >= 0 ? '+' : ''}${wi.dWin}% Win</span>`
      : '';
    const swCell = sw
      ? `<div><a class="clickable-name" onclick="openPlayerDrawer('roster','${escJs(sw.p.id)}')"><b>${esc(sw.p.name)}</b></a> <span class="mono ${sw.deltaEff >= 0 ? 'c-green' : 'c-amber'}">(${sw.deltaEff >= 0 ? '+' : ''}${sw.deltaEff} Eff)</span></div>
         <div class="c-muted" style="font-size:10px">Net: <b class="mono">${it.netCostIfSwap <= 0 ? '+' + fmtM(-it.netCostIfSwap) : '-' + fmtM(it.netCostIfSwap)}</b> • ΔGaji ${sw.deltaSal >= 0 ? '+' : ''}${fmtM(sw.deltaSal)} ${winTagHtml}</div>`
      : (winTagHtml ? `<div>${winTagHtml}</div>` : '<span class="c-muted">-</span>');

    const pidJs = escJs(pid);
    const repIdJs = sw ? escJs(sw.p.id) : '';
    const buyBtnLbl = inC ? (isBosFree ? '✓ 0€' : '✓') : (it.isBosman ? '+0€' : '+Beli');
    const buyBtnsHtml = `
      <button type="button" class="star-btn ${pinned ? 'pinned' : ''}" title="${pinned ? 'Hapus Shortlist' : 'Pin Shortlist'}" onclick="toggleShortlist('${pidJs}')">${pinned ? '★' : '☆'}</button>
      <button type="button" class="btn btn-sm" title="Simulasi cepat dampak ke XI & kas" onclick="openTryInXiSheet('${pidJs}')">Coba XI</button>
      <button type="button" class="btn btn-sm ${inC ? 'btn-amber' : 'btn-green'}" onclick="toggleCartIn('${pidJs}', ${it.isBosman ? 'true' : 'false'})">${buyBtnLbl}</button>
      ${sw ? `<button type="button" class="btn btn-sm" title="Swap dgn ${esc(sw.p.name)}" onclick="swapToCart('${pidJs}','${repIdJs}', ${it.isBosman ? 'true' : 'false'})">⇄</button>` : ''}`;

    return `<tr>
      <td>
        <div><a class="clickable-name" onclick="openPlayerDrawer('scout','${pidJs}')"><b>${esc(r[0])}</b></a> ${stIcon} <span class="c-muted" style="font-size:10px">(${r[4]}·${esc(r[16])})</span></div>
        <div style="margin-top:2px">${frInfo.limitActive ? (it.isEuExempt ? `<span class="badge b-good" title="Warga EU — bebas kuota ${frInfo.foreignLabel}">🇪🇺 EU</span> ` : (it.isForeign ? `<span class="badge ${cmBanner.projForeign >= frInfo.cap ? 'b-crit' : 'b-warn'}" title="${frInfo.foreignLabel} — memakan slot kuota (${cmBanner.projForeign}/${frInfo.cap})">${frInfo.foreignLabel}</span> ` : '')) : ''}${renderCompactScoutBadges(r[18], it.fillsHole)}</div>
        <div class="sticky-inline-acts">${buyBtnsHtml}</div>
      </td>
      <td class="mono"><b>${fmtPos(r[1])}</b> • ${r[2]}th • <b>${fmtFoot(r[3])}</b><div class="c-muted" style="font-size:10px">Kontrak ${r[15]}d</div></td>
      <td class="mono">
        <b>${r[5]}</b> → <b class="c-green">${r[7]}</b>
        ${(() => {
          const decAge = (window.LFEngine && LFEngine.config && LFEngine.config.DECLINE_AGE_BY_CAT) ? (LFEngine.config.DECLINE_AGE_BY_CAT[EXACT_CAT[r[1]] ?? 3] || 32) : 32;
          const eta = (window.LFEngine && LFEngine.roster && LFEngine.roster.estimatePeakEta && r[7] > r[5] && r[2] < decAge)
            ? LFEngine.roster.estimatePeakEta(r[2], r[5], r[7], 0, D.meta && D.meta.userTeamLevel, D.meta && D.meta.ctLevel, decAge)
            : null;
          if (!eta) return '';
          return eta.train.reached
            ? `<div class="c-muted" style="font-size:10px" title="Slot Latihan + Main Rutin: ${eta.train.peakAge}th (${eta.train.years} msm) · Tanpa Slot: ${eta.normal.reached ? eta.normal.peakAge + 'th' : 'F' + eta.normal.endForce}">⏱ Cap ~${eta.train.peakAge}th (${eta.train.years} msm)</div>`
            : `<div class="c-muted" style="font-size:10px" title="Maks sebelum usia turun @${decAge}th">⏱ Max F${eta.train.endForce} @${decAge}th</div>`;
        })()}
        <div><span class="badge ${r[11] ? 'b-crit' : 'b-muted'}" title="${r[10] === 0 ? 'Bonus sektor dasar +0% untuk posisi ini (CRU/PAS tidak masuk rumus sektor DEF; hanya DES/MAR/CAB/VEL yang memberi +%). Tetap berguna untuk crossing/korner/assist.' : 'Bonus stacking sektor pada posisi alami'}">${fmtSkills(r[8], r[9])} (+${r[10]}%)</span>${(it.styleFit && it.styleFit.badgeText) ? ` <span class="badge ${it.styleFit.tone === 'good' ? 'b-good' : (it.styleFit.tone === 'warn' ? 'b-warn' : 'b-info')}" title="Playstyle ${esc(it.styleFit.styleLabel)}: Fit ${Number(it.styleFit.beforeFit || 1).toFixed(2)}× → ${Number(it.styleFit.afterFit || 1).toFixed(2)}×">${esc(it.styleFit.badgeText)}</span>` : ''}</div>
      </td>
      <td class="mono">
        <b title="${(it.flags || '').includes('EXP6') ? 'EXP6: sisa kontrak ≤180d tapi pra-kontrak belum buka/menolak pindah, sehingga Est. Beli tetap harga tebus normal.' : ''}">${it.isBosman ? '<span class="c-green">0€*</span>' : fmtM(it.estBuy)}</b> ${fitBadge}${it.boardCheck ? (it.boardCheck.allowed ? (it.isBosman ? ' <span class="badge b-good" title="Gaji + margin 20% lolos aturan 12× defisit Board">Board ✓</span>' : '') : ` <span class="badge b-crit" title="Ditolak Board OTA 4.0.0 (#26665): butuh kas ${fmtM(it.boardCheck.reqCash)} atau pangkas gaji ${fmtM(it.boardCheck.extraNeedMonthly)}/bln">Board ✗</span>`) : ''}
        <div class="c-muted" style="font-size:10px">${it.isBosman ? 'Tebus ' + fmtM(it.estBuy) + ' · ' : (it.affordCode === 'INST' ? `DP ${fmtM(it.dp25)} (${fmtM(it.inst24)}/b) · ` : '')}Gaji ${fmtM(it.sal3y)}</div>
      </td>
      <td class="col-hide-mob">${swCell}</td>
      <td class="mono col-hide-mob">
        <b class="${it.estProfit > 0 ? 'c-green' : 'c-muted'}" title="Kotor (Jual - Beli): ${it.estProfit >= 0 ? '+' : ''}${fmtM(it.estProfit)} · Laba Bersih 12 bln (−gaji −renew): ${it.netProfit >= 0 ? '+' : ''}${fmtM(it.netProfit)} (${it.netRoiPct}%)">${it.estProfit >= 0 ? '+' : ''}${fmtM(it.estProfit)} (${it.roiPct}%)</b>
        <div class="c-muted" style="font-size:10px">Jual ~${fmtM(it.estResale)} (+${it.projGain}F)${it.netFlip ? ` · Net 12b: ${it.netProfit >= 0 ? '+' : ''}${fmtM(it.netProfit)}` : ''}</div>
      </td>
      <td class="col-desk-only"><div style="display:flex;gap:4px;align-items:center">${buyBtnsHtml}</div></td>
    </tr>`;
  }).join('') : `<tr><td colspan="7" class="c-muted">${esc(emptyBosMsg)}</td></tr>`) + `</tbody>`;

  // Pagination bertahap (+30 lagi)
  const moreEl = document.getElementById('t7-scout-more');
  if (moreEl) {
    if (!items.length) {
      moreEl.innerHTML = '';
    } else if (show.length < items.length) {
      const rem = items.length - show.length;
      moreEl.innerHTML = `
        <span class="c-muted mono">Menampilkan <b>${show.length}</b> dari <b>${items.length}</b> target</span>
        <button type="button" class="btn btn-sm btn-green" onclick="loadMoreScout()">Muat +${Math.min(30, rem)} Lagi (${rem} tersisa)</button>`;
    } else {
      moreEl.innerHTML = `<span class="c-muted mono">Menampilkan seluruh <b>${items.length}</b> target sesuai filter.</span>`;
    }
  }
}

function exportScoutCsv() {
  const items = getFilteredScout().slice(0, 500);
  const hdr = ['Name','Pos','Age','Foot','Nat','Force','Pot','PotCap','S1','S2','StackPct','Sal3Y','MV','EstBuy','BosmanFree','EstResale','EstProfit','RoiPct','SuggestedReplace','DeltaEff','NetSwapCost','ContractDays','Club','Flags','Shortlisted'];
  const lines = [hdr.join(',')].concat(items.map(it => {
    const r = it.r, sw = it.swap;
    return [
      `"${r[0].replace(/"/g,'""')}"`, fmtPos(r[1]), r[2], fmtFoot(r[3]), r[4], r[5], r[6], r[7],
      fmtSkill(r[8]), fmtSkill(r[9]), r[10], it.sal3y, r[13], it.estBuy, it.isBosman ? 'YES' : 'NO', it.estResale, it.estProfit, it.roiPct,
      sw ? `"${sw.p.name.replace(/"/g,'""')}"` : '""', sw ? sw.deltaEff : 0, it.netCostIfSwap,
      r[15], `"${r[16].replace(/"/g,'""')}"`, `"${r[18]}"`, isShortlisted(r[19]) ? 'YES' : 'NO'
    ].join(',');
  }));
  downloadCsv('ligafoot_scout.csv', lines.join('\n'));
}

window._t7Dirty = { bp: false, exp: false, short: false, cart: false };

function flushTab7Dirty(sub) {
  const dirty = window._t7Dirty || {};
  if (sub === 't4-bp' && dirty.bp) { dirty.bp = false; renderScoutBlueprint(); }
  else if (sub === 't4-exp' && dirty.exp) { dirty.exp = false; renderScout(); }
  else if (sub === 't4-short' && dirty.short) { dirty.short = false; renderShortlistTab(); }
  else if (sub === 't4-cart' && dirty.cart) { dirty.cart = false; renderCart(); }
}

function renderTab7All(forceAll = false) {
  const dirty = (window._t7Dirty = window._t7Dirty || { bp: false, exp: false, short: false, cart: false });
  const curSub = (typeof activeTab !== 'undefined' && activeTab === 't4' && typeof activeSubTabs === 'object' && activeSubTabs)
    ? (activeSubTabs.t4 || 't4-bp')
    : null;
  if (forceAll || !curSub) {
    dirty.bp = dirty.exp = dirty.short = dirty.cart = false;
    renderCart();
    renderScoutBlueprint();
    renderShortlistTab();
    renderScout();
  } else {
    dirty.bp = curSub !== 't4-bp';
    dirty.exp = curSub !== 't4-exp';
    dirty.short = curSub !== 't4-short';
    dirty.cart = curSub !== 't4-cart';
    if (curSub === 't4-cart') renderCart();
    else if (curSub === 't4-bp') renderScoutBlueprint();
    else if (curSub === 't4-short') renderShortlistTab();
    else if (curSub === 't4-exp') renderScout();
  }
  if (typeof renderStickyCartBar === 'function') renderStickyCartBar();
  if (typeof renderShopAnalytics === 'function') renderShopAnalytics();
}

function selectAllRecommendedSells() {
  let added = 0;
  D.roster.forEach(p => {
    if (isRecommendedSell(p) && !cartOut[p.id]) {
      cartOut[p.id] = { arab: false };
      added++;
    }
  });
  renderTab7All();
  showToast(added ? `${added} pemain layak jual masuk ke Cart!` : 'Semua pemain layak jual sudah ada di Cart');
}

function swapToCart(targetId, replaceId, asBosmanFree) {
  const found = D.scoutPool.find(r => r[19] === targetId);
  if (found) {
    cartIn[targetId] = found;
    if (asBosmanFree && isBosmanTarget(found)) cartInBosman[targetId] = true;
    else delete cartInBosman[targetId];
  }
  const rep = D.roster.find(p => p.id === replaceId);
  if (rep) {
    if (rep.injured) {
      showToast(`${found ? found[0] : 'Target'} masuk Beli! (${rep.name} sedang cedera, jangan dijual dulu)`);
    } else {
      cartOut[replaceId] = cartOut[replaceId] || { arab: false };
      showToast(`Swap dipasang: Beli ${found ? found[0] : ''} ⇄ Jual ${rep.name}`);
    }
  }
  renderTab7All();
}

function toggleCartOut(pid) {
  if (cartOut[pid]) delete cartOut[pid];
  else cartOut[pid] = { arab: false };
  renderTab7All();
}

function toggleCartArab(pid) {
  if (!cartOut[pid]) cartOut[pid] = { arab: true };
  else cartOut[pid].arab = !cartOut[pid].arab;
  renderTab7All();
}

function toggleCartIn(pid, asBosmanFree) {
  if (cartIn[pid]) {
    delete cartIn[pid];
    delete cartInBosman[pid];
  } else {
    const found = D.scoutPool.find(r => r[19] === pid);
    if (found) {
      cartIn[pid] = found;
      if (asBosmanFree && isBosmanTarget(found)) cartInBosman[pid] = true;
    }
  }
  renderTab7All();
}

function toggleCartInBosman(pid) {
  if (!cartIn[pid]) return;
  if (cartInBosman[pid]) delete cartInBosman[pid];
  else cartInBosman[pid] = true;
  renderTab7All();
}

function clearCart() {
  cartOut = {};
  cartIn = {};
  cartInBosman = {};
  cartBIn = {};
  renderTab7All();
  if (typeof renderBTeamPanel === 'function') renderBTeamPanel();
  showToast('Keranjang transfer dikosongkan');
}

function renderCart() {
  const cm = getCartMetrics();
  const frCartInfo = (typeof getForeignRuleInfo === 'function')
    ? getForeignRuleInfo()
    : { limitActive: true, cap: (D.meta && D.meta.foreignCap) || 7, foreignLabel: 'Asing' };
  const { cashIn, cashOut, salDelta, projBudget, projForeign, inList, bInList, outCount, inCount, scoutInCount, bInCount } = cm;

  document.getElementById('t7-cart-kpis').innerHTML = `
    <div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:9px">
      <div class="kpi-lbl">Dana Masuk (1.25x)</div>
      <div class="kpi-val mono c-green">+${fmtM(cashIn)}</div>
      <div class="kpi-sub">${outCount} pemain dijual</div>
    </div>
    <div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:9px">
      <div class="kpi-lbl">Belanja Masuk</div>
      <div class="kpi-val mono c-amber">-${fmtM(cashOut)}</div>
      <div class="kpi-sub">${scoutInCount} scout${bInCount ? ` + ${bInCount} Tim B (0€)` : ''}</div>
    </div>
    <div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:9px">
      <div class="kpi-lbl">Sisa Kas</div>
      <div class="kpi-val mono ${projBudget >= 0 ? 'c-green' : 'c-red'}">${fmtM(projBudget)}</div>
      <div class="kpi-sub">ΔGaji: <b class="mono">${salDelta >= 0 ? '+' : ''}${fmtM(salDelta)}</b></div>
    </div>
    <div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:9px">
      <div class="kpi-lbl">Kuota ${frCartInfo.foreignLabel}</div>
      <div class="mono kpi-val ${frCartInfo.limitActive && projForeign > frCartInfo.cap ? 'c-amber' : 'c-sky'}">${frCartInfo.limitActive ? `${projForeign}/${frCartInfo.cap}` : `${projForeign} (Bebas)`}</div>
      <div class="kpi-sub">${frCartInfo.limitActive ? (projForeign > frCartInfo.cap ? '⚠ Melebihi batas XI!' : '✓ Aman masuk XI') : '✓ Tanpa batas kuota'}</div>
    </div>`;

  // Strip Proyeksi Dampak Skuad + What-If Transfer & Squad Simulator (Tier 2 #7)
  const impEl = document.getElementById('t7-cart-impact');
  if (impEl) {
    const curSq = (D.roster || []).length;
    const projSq = curSq - outCount + inCount;
    const extraForeignWarn = (frCartInfo.limitActive && projForeign > frCartInfo.cap)
      ? `<span class="badge b-warn">⚠ Kelebihan ${projForeign - frCartInfo.cap} ${frCartInfo.foreignLabel} — pertimbangkan jual/rotasi ke Tim B</span>`
      : `<span class="badge b-good">✓ Komposisi ${frCartInfo.foreignLabel} &amp; Kas Sehat</span>`;
    const ecoPlan = (window.LFEngine && window.LFEngine.economy && window.LFEngine.economy.computeInstallmentPlan);
    const p6 = ecoPlan ? ecoPlan(cashOut, 6) : { dp: Math.round(cashOut * 0.25), totalFinanced: Math.round(cashOut * 0.75 * 1.03), monthly: Math.ceil(cashOut * 0.75 * 1.03 / 6) };
    const p12 = ecoPlan ? ecoPlan(cashOut, 12) : { dp: Math.round(cashOut * 0.25), totalFinanced: Math.round(cashOut * 0.75 * 1.08), monthly: Math.ceil(cashOut * 0.75 * 1.08 / 12) };
    const p24 = ecoPlan ? ecoPlan(cashOut, 24) : { dp: Math.round(cashOut * 0.25), totalFinanced: Math.round(cashOut * 0.75 * 1.18), monthly: Math.ceil(cashOut * 0.75 * 1.18 / 24) };
    const cfCart = D.cashflow || {};
    const debtCap = cfCart.transferDebtCap ?? Math.max(500000, Math.round(((D.meta && D.meta.payroll) || 0) * 12 * 0.30));
    const debtUsed = Number(cfCart.transferDebtTotal) || 0;
    const debtRoom = cfCart.transferDebtRoom ?? Math.max(0, debtCap - debtUsed);
    const debtMaxBuy24 = cfCart.transferDebtMaxBuy24 ?? Math.floor(debtRoom / (0.75 * 1.18));
    const debtBanned = Boolean(cfCart.transferBanned || (D.meta && D.meta.transferBanned));
    const estSurplus = (typeof cfCart.estProjectedNet === 'number') ? cfCart.estProjectedNet : null;
    const ok24 = !debtBanned && p24.totalFinanced <= debtRoom;
    const ok6 = !debtBanned && p6.totalFinanced <= debtRoom;
    const remAfter24 = debtRoom - p24.totalFinanced;
    const instHtml = cashOut > 0
      ? `<span id="t7-cart-debt-badge" class="badge ${ok24 ? 'b-info' : (ok6 ? 'b-warn' : 'b-crit')} mono" title="OTA 01a20f1b (#21652/#21653): total cicilan harus <= Sisa Plafon (${fmtM(debtRoom)} / ${fmtM(debtCap)}). DP 25% + bunga 6b +3% / 12b +8% / 24b +18%.">💳 Cicil DP 25% (${fmtM(p24.dp)}): 6b ${fmtM(p6.monthly)} · 12b ${fmtM(p12.monthly)} · 24b ${fmtM(p24.monthly)}/bln · Plafon 24b: ${debtBanned ? '⛔ BAN' : (ok24 ? `✓ Sisa ${fmtM(remAfter24)}` : `⛔ Kurang ${fmtM(-remAfter24)}`)}${estSurplus !== null ? ` (Net/bln: ${fmtM(estSurplus - p24.monthly - salDelta)})` : ''}</span>`
      : `<span id="t7-cart-debt-badge" class="badge ${debtBanned ? 'b-crit' : (debtRoom > 0 ? 'b-info' : 'b-warn')} mono" title="OTA 01a20f1b (#21652/#21653): Plafon utang cicilan = max(500K, 30% gaji tahunan) - sisa utang berjalan">💳 Plafon Cicilan: ${debtBanned ? '⛔ TRANSFER BAN' : `Sisa ${fmtM(debtRoom)} / ${fmtM(debtCap)}`} · Maks Beli 24b: ${fmtM(debtMaxBuy24)}</span>`;

    const simList = Array.isArray(D.simOpponents) ? D.simOpponents : [];
    const strongestOpp = [...simList].sort((a, b) => (b.avgScore || 0) - (a.avgScore || 0))[0] || null;
    const fx0Name = (D.upcoming && D.upcoming[0]) ? D.upcoming[0].oppName : 'Laga Berikutnya';
    const bList = (D.bTeamInfo && D.bTeamInfo.hasBTeam && Array.isArray(D.bTeamInfo.roster)) ? D.bTeamInfo.roster : [];

    const whatIfCtrlBar = `
      <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--bg2);border:1px solid var(--border);border-radius:9px;padding:7px 10px;font-size:11px">
        <span class="c-muted">🎯 Benchmark Lawan:</span>
        <select id="t7-bench-select" style="width:auto;max-width:240px;padding:4px 7px;font-size:11px" onchange="setCartBenchOpp(this.value)">
          <option value="AUTO_NEXT" ${cartBenchOppId === 'AUTO_NEXT' ? 'selected' : ''}>Berikutnya: ${esc(fx0Name)}</option>
          ${strongestOpp ? `<option value="STRONGEST_RIVAL" ${cartBenchOppId === 'STRONGEST_RIVAL' ? 'selected' : ''}>⭐ Rival Terkuat: ${esc(strongestOpp.name)} (Avg ${strongestOpp.avgScore})</option>` : ''}
          ${simList.slice(0, 8).map(o => `<option value="${esc(o.id)}" ${cartBenchOppId === o.id ? 'selected' : ''}>${esc(o.name)} (Avg ${o.avgScore})</option>`).join('')}
        </select>
        ${bList.length ? `
          <span class="c-muted" style="margin-left:auto">🅱️ Promosi ${esc(D.bTeamInfo.bTeamName || 'Tim B')}:</span>
          <select id="t7-bteam-pick" style="width:auto;max-width:210px;padding:4px 7px;font-size:11px">
            ${bList.map(bp => `<option value="${esc(bp.id)}" ${cartBIn[bp.id] ? 'disabled' : ''}>${esc(bp.name)} (${fmtPos(bp.pos)} F${bp.force}→${bp.potCap}${bp.isForeign ? ' · ASING' : ''})</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-accent" onclick="addBTeamSelectToCart()">+ Promosi Tim B (0€)</button>
        ` : ''}
      </div>`;

    let matchImpactHtml = '';
    if (outCount > 0 || inCount > 0) {
      const ctx = getBenchmarkMatchContext();
      const Eng = window.LFEngine;
      if (ctx && ctx.base && Eng && Eng.tactics) {
        const simRoster = (D.roster || [])
          .filter(p => !cartOut[p.id])
          .concat(cm.immediateIn.map(scoutRowToSimPlayer))
          .concat(bInList.map(bTeamPlayerToSimPlayer));
        const aft = simRoster.length >= 11
          ? Eng.tactics.evaluateSquadImpact(simRoster, ctx.oppPow, ctx.opts)
          : null;
        if (aft) {
          const b = ctx.base;
          const dAvg = +(aft.avgScore - b.avgScore).toFixed(2);
          const dWin = +(aft.winPct - b.winPct).toFixed(1);
          const dXPts = +(aft.xPts - b.xPts).toFixed(3);
          const dPoss = +(aft.possPct - b.possPct).toFixed(1);
          const dGk = +(aft.uPow.GK - b.uPow.GK).toFixed(1);
          const dDef = +(aft.uPow.DEF - b.uPow.DEF).toFixed(1);
          const dMid = +(aft.uPow.MID - b.uPow.MID).toFixed(1);
          const dAtk = +(aft.uPow.ATK - b.uPow.ATK).toFixed(1);
          const dChem = (aft.chemistry ?? 100) - (b.chemistry ?? 100);
          const dWf = (aft.wrongFootCount ?? 0) - (b.wrongFootCount ?? 0);
          const fmtD = (v, suf = '') => `<span class="${v > 0 ? 'c-green' : (v < 0 ? 'c-red' : 'c-muted')}">(${v >= 0 ? '+' : ''}${v}${suf})</span>`;
          const netSpend = cashOut - cashIn;
          const effBadge = (dWin > 0 && cashOut > 0)
            ? `<span class="badge b-info mono">+${(dWin / (cashOut / 1e6)).toFixed(2)}% Win / 1M</span>`
            : (dWin > 0 && netSpend <= 0 ? '<span class="badge b-good">🆓 Gratis / Surplus Kas!</span>' : '');

          let rivalLine = '';
          if (ctx.topRival) {
            const aftR = Eng.tactics.evaluateSquadImpact(simRoster, ctx.topRival.oppPow, ctx.topRival.opts);
            if (aftR) {
              const bR = ctx.topRival.base;
              const dWR = +(aftR.winPct - bR.winPct).toFixed(1);
              rivalLine = ` · vs ${esc(ctx.topRival.name)}: <b>${bR.winPct}% → ${aftR.winPct}%</b> ${fmtD(dWR, '%')}`;
            }
          }

          const baseIds = new Set(Array.isArray(b.xiIds) ? b.xiIds : []);
          const aftSummary = Array.isArray(aft.xiSummary) ? aft.xiSummary : [];
          const aftIds = new Set(Array.isArray(aft.xiIds) ? aft.xiIds : []);
          const xiAdded = aftSummary.filter(x => !baseIds.has(x.id));
          const xiDropped = (Array.isArray(b.xiSummary) ? b.xiSummary : []).filter(x => !aftIds.has(x.id));
          const xiDiffLine = (xiAdded.length || xiDropped.length) ? `
            <div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--border);font-size:10.5px">
              ${xiAdded.length ? `<span class="c-green"><b>⬆ Masuk Starter XI:</b> ${xiAdded.map(x => `${esc(x.name)} (${fmtPos(x.slot)} F${x.force})`).join(', ')}</span>` : ''}
              ${xiDropped.length ? ` <span class="c-amber">· <b>⬇ Tergeser:</b> ${xiDropped.map(x => `${esc(x.name)} (${fmtPos(x.slot)} F${x.force})`).join(', ')}</span>` : ''}
            </div>` : '';

          matchImpactHtml = `
            <div id="t7-whatif-sim" style="margin-top:8px;padding:10px 12px;background:var(--bg2);border:1px solid ${dXPts >= 0 ? 'rgba(16,185,129,.45)' : 'rgba(239,68,68,.45)'};border-radius:10px;font-size:11.5px">
              <div class="flex-between mb-8" style="gap:6px;flex-wrap:wrap">
                <div><b>🧪 What-If Simulator (Before → After) vs ${esc(ctx.oppName)}</b> <span class="c-muted">(${ctx.isHome ? 'Kandang' : 'Tandang'})</span></div>
                <div style="display:flex;gap:5px;flex-wrap:wrap">
                  <span class="badge ${dWin >= 0 ? 'b-good' : 'b-crit'} mono">Win ${b.winPct}% → ${aft.winPct}% ${dWin >= 0 ? '+' : ''}${dWin}%</span>
                  ${effBadge}
                </div>
              </div>
              <div class="mono" style="display:flex;flex-wrap:wrap;gap:12px;font-size:11px">
                <span>Best XI Avg: <b>${b.avgScore} → ${aft.avgScore}</b> ${fmtD(dAvg)}</span>
                <span>Formasi: <b>${esc(fmtForm(b.formation))} → ${esc(fmtForm(aft.formation))}</b></span>
                <span>xPts: <b>${b.xPts} → ${aft.xPts}</b> ${fmtD(dXPts)}</span>
                <span>xG: <b>${b.xGF}–${b.xGA} → ${aft.xGF}–${aft.xGA}</b></span>
                <span>Ball: <b>${b.possPct}% → ${aft.possPct}%</b> ${fmtD(dPoss, '%')}${rivalLine}</span>
              </div>
              <div class="mono c-muted" style="margin-top:5px;font-size:10.5px">
                Sektor: GK <b>${b.uPow.GK}→${aft.uPow.GK}</b> ${fmtD(dGk)} · DEF <b>${b.uPow.DEF}→${aft.uPow.DEF}</b> ${fmtD(dDef)} · MID <b>${b.uPow.MID}→${aft.uPow.MID}</b> ${fmtD(dMid)} · ATK <b>${b.uPow.ATK}→${aft.uPow.ATK}</b> ${fmtD(dAtk)} · Chem <b>${b.chemistry ?? 100}%→${aft.chemistry ?? 100}%</b> ${dChem !== 0 ? fmtD(dChem, '%') : ''} · WF <b>${b.wrongFootCount ?? 0}→${aft.wrongFootCount ?? 0}</b>${dWf !== 0 ? ` ${fmtD(dWf)}` : ''}
                ${aft.falseNineTarget ? ` · <span class="c-sky">⚡ F9 Aktif: ${esc(aft.falseNineTarget.name)}</span>` : ''}
              </div>
              ${xiDiffLine}
            </div>`;
        } else {
          matchImpactHtml = `<div class="alert-item CRITICAL mt-8"><span class="badge b-crit">SKUAD &lt;11</span><div>Sisa pemain di Cart kurang dari 11 — tambahkan target masuk sebelum menjual!</div></div>`;
        }
      }
    }

    impEl.innerHTML = `
      ${cm.pendingBosman.length ? `<div class="alert-item mb-8"><span class="badge b-warn">PRA-KONTRAK TERTUNDA</span><div>${cm.pendingBosman.length} pemain belum dihitung pada XI atau kas saat ini. Untuk menghitung bonus, masukkan gaji bulanan dari tawaran di game; tanggal kedatangan dan bonus belum dimasukkan ke proyeksi kas.
        ${cm.pendingBosman.map(r => `<label style="display:block;margin-top:6px">${esc(r[0])}: <input type="number" min="0" step="1" placeholder="Gaji bulanan (€)" oninput="updatePreContractBonus(this)" style="width:150px"> <span data-precontract-bonus>Masukkan gaji tawaran.</span></label>`).join('')}</div></div>` : ''}
      <div class="cart-impact-strip">
        <div class="mono">
          📊 Proyeksi Skuad: <b>${curSq} → ${projSq} pemain</b> ·
          ${frCartInfo.foreignLabel}: <b>${cm.curForeign} → ${frCartInfo.limitActive ? `${projForeign}/${frCartInfo.cap}` : `${projForeign} (Bebas)`}</b> ·
          Gaji/Bln: <b>${fmtM(D.meta.payroll + salDelta)}</b>
        </div>
        ${extraForeignWarn}
        ${instHtml}
      </div>${whatIfCtrlBar}${matchImpactHtml}`;
  }

  // Tabel Pemain Keluar dengan pencarian cepat
  const outQ = ((document.getElementById('t7-out-search') || {}).value || '').toLowerCase();
  const sortedOut = [...D.roster]
    .filter(p => !outQ || p.name.toLowerCase().includes(outQ) || fmtPos(p.pos).toLowerCase().includes(outQ))
    .sort((a, b) => (cartOut[b.id] ? 1 : 0) - (cartOut[a.id] ? 1 : 0) || (isRecommendedSell(b) ? 1 : 0) - (isRecommendedSell(a) ? 1 : 0) || b.estRealSale - a.estRealSale);

  document.getElementById('t7-out-tbl').innerHTML = `<thead><tr><th>Pemain</th><th>Jual</th><th>Real 1.25x</th><th>Arab 2.5x</th></tr></thead><tbody>` +
    (sortedOut.length ? sortedOut.map(p => {
      const sel = cartOut[p.id];
      const recSell = isRecommendedSell(p);
      const injWarn = p.injured ? ' <span class="badge b-crit">🏥INJ</span>' : (recSell ? ' <span class="badge b-warn">LAYAK</span>' : '');
      const pidJs = escJs(p.id);
      return `<tr>
        <td>
          <a class="clickable-name" onclick="openPlayerDrawer('roster','${pidJs}')"><b>${esc(p.name)}</b></a>
          <div class="c-muted" style="font-size:10px">${fmtPos(p.pos)} ${p.age}th · F${p.force}${injWarn}</div>
        </td>
        <td><input type="checkbox" style="width:18px;height:18px;accent-color:#10b981;cursor:pointer" ${sel ? 'checked' : ''} onchange="toggleCartOut('${pidJs}')" /></td>
        <td class="mono">${fmtM(p.estRealSale)}<div class="c-muted" style="font-size:10px">Ctr ${fmtM(p.estCounter40)}</div></td>
        <td>${p.isTop5Arab ? `<button type="button" class="btn btn-sm ${sel && sel.arab ? 'btn-amber' : ''}" onclick="toggleCartArab('${pidJs}')">${fmtM(p.estArabLow)}</button>` : '<span class="c-muted">-</span>'}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="4" class="c-muted">Pemain tidak ditemukan.</td></tr>') + `</tbody>`;

  // Tabel Target Masuk (Scout + Promosi Tim B 0€)
  const scoutRowsHtml = inList.map(r => {
    const pid = r[19];
    const pidJs = escJs(pid);
    const canBos = isBosmanTarget(r);
    const isBosOn = Boolean(canBos && cartInBosman[pid]);
    const effCost = getEffectiveBuyCost(r);
    return `<tr>
      <td>
        <a class="clickable-name" onclick="openPlayerDrawer('scout','${pidJs}')"><b>${esc(r[0])}</b></a>
        <div class="c-muted mono" style="font-size:10px">${fmtPos(r[1])} · ${r[5]}→${r[7]} · ${r[15]}d</div>
      </td>
      <td class="mono ${isBosOn ? 'c-green' : 'c-amber'}"><b>${isBosOn ? '0€ (Gratis)' : fmtM(effCost)}</b></td>
      <td>${canBos
        ? `<button type="button" class="btn btn-sm ${isBosOn ? 'btn-green' : ''}" onclick="toggleCartInBosman('${pidJs}')">${isBosOn ? '🆓0€' : '0€ Off'}</button>`
        : '<span class="c-muted">-</span>'}</td>
      <td class="mono">${fmtM(Math.round(r[12] * 0.95))}</td>
      <td><button type="button" class="btn btn-sm" onclick="toggleCartIn('${pidJs}')">✕</button></td>
    </tr>`;
  }).join('');

  const bRowsHtml = bInList.map(bp => {
    const pidJs = escJs(bp.id);
    return `<tr>
      <td>
        <a class="clickable-name" onclick="openPlayerDrawer('bteam','${pidJs}')"><b>${esc(bp.name)}</b></a> <span class="badge b-accent">TIM B</span>
        <div class="c-muted mono" style="font-size:10px">${fmtPos(bp.pos)} · ${bp.force}→${bp.potCap} · ${bp.age}th</div>
      </td>
      <td class="mono c-green"><b>0€ (Promosi)</b></td>
      <td><span class="badge b-good">GRATIS</span></td>
      <td class="mono">${fmtM(bp.salary || 0)}</td>
      <td><button type="button" class="btn btn-sm" onclick="toggleCartBIn('${pidJs}')">✕</button></td>
    </tr>`;
  }).join('');

  const allInRows = scoutRowsHtml + bRowsHtml;
  document.getElementById('t7-in-tbl').innerHTML = `<thead><tr><th>Target</th><th>Beli</th><th>0€ Bosman</th><th>Gaji</th><th>Hapus</th></tr></thead><tbody>` +
    (allInRows || `<tr><td colspan="5" class="c-muted">Belum ada target. Klik "+ Beli" atau <button type="button" class="btn btn-sm btn-green" onclick="goToView('t4','t4-bp')">🧠 Buka Belanja Pintar →</button></td></tr>`) + `</tbody>`;
}
