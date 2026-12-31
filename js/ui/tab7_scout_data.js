// ==================== RENDER TAB 4: TRANSFER, SHORTLIST & AUTO-SCOUT (v8.2.3) ====================
let scoutPageLimit = 30;
let cartBenchOppId = 'AUTO_NEXT';
let bpShowAll = false;
let spendBudgetProfile = 'normal';

function getActivePlannedPlayStyle() {
  const snap = typeof getLatestMcSnapshot === 'function' ? getLatestMcSnapshot() : null;
  if (snap && snap.best && (snap.best.bestStyle || snap.best.playStyle)) {
    return snap.best.bestStyle || snap.best.playStyle;
  }
  return (D && D.meta && D.meta.playStyle) || 'Balanced';
}

function computeCurrentSpendableBudget(profile = spendBudgetProfile) {
  const eco = window.LFEngine && LFEngine.economy;
  if (!eco || typeof eco.estimateSpendableBudget !== 'function' || !D) return null;
  const m = D.meta || {};
  const cf = D.cashflow || {};
  const monthlyExpense = Math.max(0, Number(cf.estCurrentExpense !== undefined ? cf.estCurrentExpense : (cf.monthlyExpense || 0)));
  const monthlyNet = Number(cf.estCurrentNet !== undefined ? cf.estCurrentNet : (cf.monthlyNet || 0));
  const cal = Array.isArray(D.cashflowCalendar) ? D.cashflowCalendar.slice(0, 6) : [];
  let installments6m = 0;
  let bankLoanDue6m = 0;
  if (cal.length) {
    cal.forEach(c => {
      installments6m += Math.max(0, Number(c.transferOut || c.installmentOut || 0));
      bankLoanDue6m += Math.max(0, Number(c.loanDue || 0));
    });
  } else {
    installments6m = Math.max(0, Number(cf.transferDebtParcel || 0)) * 6;
    bankLoanDue6m = Math.max(0, Math.round(Number(m.bankLoan || 0) * 0.25));
  }
  const urgentRenew = (D.roster || []).filter(p => p && p.contractDays <= 59 && !p.loanedFrom);
  const urgentRenewWageSum = urgentRenew.reduce((s, p) => s + Math.max(0, Number(p.salary || 0)), 0);
  return eco.estimateSpendableBudget({
    budget: m.budget || 0,
    monthlyExpense,
    monthlyNet,
    installments6m,
    bankLoanDue6m,
    urgentRenewWageSum,
    urgentRenewCount: urgentRenew.length,
  }, profile);
}

function renderSpendableBudgetCardHtml() {
  const est = computeCurrentSpendableBudget(spendBudgetProfile);
  if (!est) return '';
  const profs = [
    ['conservative', 'Kons.'],
    ['normal', 'Normal'],
    ['aggressive', 'Agresif'],
  ];
  return `
    <div class="budget-compact-card">
      <div class="budget-compact-row">
        <div style="display:flex;align-items:baseline;gap:7px;min-width:0;flex-wrap:wrap">
          <span style="font-size:11px;color:var(--muted);font-weight:700">Anggaran (${esc(est.profileLabel)})</span>
          <b class="mono c-green" style="font-size:17px">${fmtM(est.estimatedSpendable)}</b>
        </div>
        <div class="budget-seg">
          ${profs.map(([k, lbl]) => `<button type="button" class="btn btn-sm ${est.profile === k ? 'btn-green' : ''}" onclick="setSpendBudgetProfile('${k}')">${lbl}</button>`).join('')}
        </div>
      </div>
      <details style="margin-top:4px">
        <summary class="c-muted" style="cursor:pointer;font-size:10.5px;list-style:none">Rincian cadangan &amp; catatan ▾</summary>
        <div class="c-muted mono" style="font-size:10.5px;margin-top:4px;line-height:1.4">
          Kas <b>${fmtM(est.currentBudget)}</b> − Cadangan <b>${fmtM(est.reserveCash)}</b> − Kewajiban <b>${fmtM(est.knownObligations)}</b>${est.urgentRenewCount ? ` (${est.urgentRenewCount} kontrak ≤59h)` : ''}
        </div>
        <div class="c-muted" style="font-size:10.5px;margin-top:3px;line-height:1.35">${esc(est.disclaimer)}</div>
      </details>
    </div>`;
}

function setSpendBudgetProfile(prof) {
  spendBudgetProfile = ['conservative', 'normal', 'aggressive'].includes(prof) ? prof : 'normal';
  const html = renderSpendableBudgetCardHtml();
  const el7 = document.getElementById('t7-budget-card');
  if (el7) el7.innerHTML = html;
  const el6 = document.getElementById('t6-budget-card');
  if (el6) el6.innerHTML = html;
}

function renderPositionThreePathsBannerHtml(focusPos, items) {
  const pos = String(focusPos || '').toUpperCase();
  const scMod = window.LFEngine && LFEngine.scout;
  if (!pos || !scMod || typeof scMod.compareRecruitmentPaths !== 'function') return '';
  const posItems = (Array.isArray(items) ? items : []).filter(it => it && it.r && String(it.r[1] || '').toUpperCase() === pos);
  const topBuy = posItems[0] || null;
  const topBos = posItems.find(it => it.isBosman || String(it.flags || '').includes('FREE')) || null;
  const refCand = topBuy
    ? {
        name: topBuy.r[0], pos, age: topBuy.r[2], force: topBuy.r[5], potCap: topBuy.r[7],
        estBuy: topBuy.estBuy, netCostIfSwap: topBuy.netCostIfSwap,
        contractDays: topBuy.r[15], flags: topBuy.flags, isBosman: topBuy.isBosman, swap: topBuy.swap,
      }
    : { name: fmtPos(pos), pos, age: 22, force: 70, potCap: 90, estBuy: 0, contractDays: 365, flags: '' };
  const cmp = scMod.compareRecruitmentPaths(refCand, {
    bTeamRoster: (D && D.bTeamInfo && D.bTeamInfo.roster) || [],
    youth: (D && D.youth) || [],
    preContractStatus: D && D.meta && D.meta.preContractStatus,
    userTeamId: D && D.meta && D.meta.userId,
    currentDate: D && D.meta && D.meta.currentDate,
  });
  const eco = window.LFEngine && LFEngine.economy;
  const boardNote = (() => {
    if (!eco || typeof eco.preContractBoardCheck !== 'function') return '';
    const refSal = topBos ? (topBos.r[12] || 0) : (topBuy ? (topBuy.r[12] || 0) : 0);
    const bp = getBoardPayrollStatus();
    const chk = bp.checkSalary(refSal, 1.0);
    if (!chk.shortfall) return ' · Board pra-kontrak: <b class="c-green">Surplus aman</b>';
    return chk.allowed
      ? ` · Board pra-kontrak: <b class="c-green">Lolos</b> (cadangan ${bp.months}× defisit ${fmtM(chk.reqCash)})`
      : ` · Board pra-kontrak: <b class="c-red">Tahan!</b> Butuh kas <b>${fmtM(chk.reqCash)}</b> (${bp.months}× defisit)`;
  })();
  const scoutLadder = (() => {
    const step = (window.LFEngine && LFEngine.CFG && LFEngine.CFG.SCOUT_USE_STEP) || 0.15;
    const cap = (window.LFEngine && LFEngine.CFG && LFEngine.CFG.SCOUT_USE_CAP) || 3;
    return `1.00× → ${(1 + step).toFixed(2)}× → ${Math.pow(1 + step, 2).toFixed(2)}× → ${Math.pow(1 + step, 3).toFixed(2)}× (maks ${cap.toFixed(2)}×)`;
  })();
  const bosBest = topBos
    ? `<b>${esc(topBos.r[0])}</b> (F${topBos.r[5]}→${topBos.r[7]}, 0€*)`
    : (cmp.waitBosman.statusText || 'Belum ada kandidat Bosman terbuka');
  return `
    <details class="glossary-inline" style="margin-top:6px;padding:7px 10px">
      <summary style="font-size:11.5px;font-weight:700">🛤️ Perbandingan 3 Jalur Posisi ${esc(fmtPos(pos))}: Beli Sekarang vs Tim B / Akademi (0€) vs Bosman ▼</summary>
      <div class="grid g3" style="gap:8px;margin-top:6px;font-size:11.5px">
        <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:7px 9px">
          <div class="c-amber" style="font-weight:700">1. Beli Sekarang</div>
          <div>${topBuy ? `<b>${esc(topBuy.r[0])}</b> (F${topBuy.r[5]}→${topBuy.r[7]}) · <b class="mono">${fmtM(topBuy.estBuy)}</b>` : 'Belum ada target filter'}</div>
          <div class="c-muted" style="font-size:11px">${topBuy ? esc(cmp.buyNow.summary) : 'Sesuaikan filter untuk melihat target beli.'}</div>
        </div>
        <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:7px 9px">
          <div class="c-green" style="font-weight:700">2. Internal Tim B / Akademi (0€)</div>
          <div>${cmp.internalZero.available ? `<b>${esc(cmp.internalZero.name)}</b> (${esc(cmp.internalZero.source)}, F${cmp.internalZero.force}→${cmp.internalZero.potCap})` : 'Belum tersedia'}</div>
          <div class="c-muted" style="font-size:11px">${cmp.internalZero.available ? 'Gratis tanpa biaya transfer &amp; bebas kuota transfer.' : esc(cmp.internalZero.note)}</div>
        </div>
        <div style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:7px 9px">
          <div class="c-sky" style="font-weight:700">3. Tunggu Bosman (0€)</div>
          <div>${bosBest}</div>
          <div class="c-muted" style="font-size:11px">${esc(cmp.caveat)}</div>
        </div>
      </div>
      <div class="c-muted" style="font-size:11px;margin-top:6px;line-height:1.45">
        <b>Aturan OTA 4.0.0:</b> kuota pra-kontrak <b>6/musim</b>${boardNote} · kunci <b>365 hari</b> eks-pemain dijual sendiri (<code>SOLD_LOCK</code>) · tebus dini elite <b>1.25×</b> · <b>HOME_TIE</b> pulang kampung: <i>born</i> 0.8× / <i>back</i> 0.9× / veteran ≥32 0.7× gaji (+25% persuasi) · tangga biaya tombol <i>Scout</i>: <span class="mono">${scoutLadder}</span>.
      </div>
    </details>`;
}

function toggleBpShowAll() {
  bpShowAll = !bpShowAll;
  renderScoutBlueprint();
}

function setCartBenchOpp(val) {
  cartBenchOppId = val || 'AUTO_NEXT';
  if (D) D._benchImpactCache = null;
  renderCart();
}

function bTeamPlayerToSimPlayer(p) {
  const pos = p.pos || 'MC';
  return {
    id: p.id,
    name: p.name,
    pos,
    cat: EXACT_CAT[pos] ?? 3,
    age: p.age || 21,
    foot: p.foot || 'D',
    nationality: p.nationality || '',
    force: p.force || 25,
    effForce: p.effForce || p.force || 25,
    potential: p.potential || p.potCap || p.force || 25,
    potCap: p.potCap || p.force || 25,
    s1: p.s1 || '',
    s2: p.s2 || '',
    stackPct: p.stackPct || 0,
    nonStack: Boolean(p.nonStack),
    salary: p.salary || 0,
    marketValue: p.marketValue || 0,
    energy: p.energy ?? 100,
    injured: Boolean(p.injured),
    suspended: Boolean(p.suspended),
    star: Boolean(p.star),
    top: Boolean(p.top),
    starAwarded: false,
    integration: p.integration ?? 95,
    rx: p.rx ?? 7,
    mood: 'ok',
    fineSlump: 0,
  };
}

function toggleCartBIn(pid) {
  if (!pid) return;
  const list = (D.bTeamInfo && Array.isArray(D.bTeamInfo.roster)) ? D.bTeamInfo.roster : [];
  if (cartBIn[pid]) {
    const nm = cartBIn[pid].name || 'Pemain Tim B';
    delete cartBIn[pid];
    showToast(`Dilepas dari Simulasi Cart: ${nm}`);
  } else {
    const found = list.find(x => x.id === pid);
    if (found) {
      cartBIn[pid] = found;
      showToast(`🅱️ ${found.name} masuk Simulasi Cart (Promosi 0€)!`);
    }
  }
  renderTab7All();
  if (typeof renderBTeamPanel === 'function') renderBTeamPanel();
}

function addBTeamSelectToCart() {
  const sel = document.getElementById('t7-bteam-pick');
  if (!sel || !sel.value) return;
  toggleCartBIn(sel.value);
}

function isRecommendedSell(p) {
  if (p.injured) return false;
  return Boolean(
    p.forSale
    || p.isDeclining
    || p.age >= p.sellWarnAge
    || (p.squadRank >= 15 && p.age >= 24 && !p.isGem)
    || (p.action && p.action.includes('JUAL'))
  );
}

function isBosmanTarget(r) {
  if (!r) return false;
  const fl = String(r[18] || '');
  return fl.includes('BOSMAN') && !fl.includes('KEY_LOCK') && !fl.includes('SOLD_LOCK');
}

function updatePreContractBonus(input) {
  const output = input.parentElement?.querySelector('[data-precontract-bonus]');
  if (!output) return;
  const value = input.value.trim();
  const amount = value && window.LFEngine?.utils?.preContractBonus(Number(value));
  output.textContent = amount === null || amount === '' || amount === false ? 'Masukkan gaji tawaran.' : `Bonus tanda tangan: ${fmtM(amount)}`;
}

function isBlockedTransfer(r) {
  if (!r) return false;
  const fl = String(r[18] || '');
  return fl.includes('REFUSE_DIST') || fl.includes('REFUSE_LVL') || fl.includes('REFUSE_POLICY') || fl.includes('LAST_POS') || fl.includes('KEY_LOCK') || fl.includes('PERSUADE') || fl.includes('SOLD_LOCK') || fl.includes('ON_LOAN') || fl.includes('REFUSE');
}

function getEffectiveBuyCost(r) {
  if (!r) return 0;
  const pid = r[19];
  if (cartInBosman && cartInBosman[pid] && isBosmanTarget(r)) return 0;
  return Number(r[14]) || 0;
}

function scoutRowToSimPlayer(r) {
  const pos = r[1] || 'MC';
  return {
    id: r[19],
    name: r[0],
    pos,
    cat: EXACT_CAT[pos] ?? 3,
    age: r[2] || 22,
    foot: r[3] || 'D',
    nationality: r[4] || '',
    force: r[5] || 20,
    effForce: r[5] || 20,
    potential: r[6] || r[5] || 20,
    potCap: r[7] || r[6] || r[5] || 20,
    s1: r[8] || '',
    s2: r[9] || '',
    stackPct: r[10] || 0,
    nonStack: Boolean(r[11]),
    salary: Math.round((r[12] || 0) * 0.95),
    marketValue: r[13] || 0,
    energy: 100,
    injured: false,
    suspended: false,
    star: r[20] === 1,
    top: r[20] === 2,
    starAwarded: false,
    integration: 90,
    rx: 7,
    mood: 'ok',
    fineSlump: 0,
  };
}

function getBenchmarkMatchContext() {
  const Eng = window.LFEngine;
  if (!Eng || !Eng.tactics || typeof Eng.tactics.evaluateSquadImpact !== 'function') return null;
  const fx0 = (D.upcoming && D.upcoming[0]) || null;
  const simList = Array.isArray(D.simOpponents) ? D.simOpponents : [];
  const strongestOpp = [...simList].sort((a, b) => (b.avgScore || 0) - (a.avgScore || 0))[0] || null;

  const buildOppPow = oppObj => {
    const xiArr = (Array.isArray(oppObj.xiLite) && oppObj.xiLite.length)
      ? oppObj.xiLite.map(row => ({ player: { pos: row[0] || 'MC', s1: row[1] || '', s2: row[2] || '', force: row[3] || 38 } }))
      : (oppObj.stars || []).map(s => ({ player: { pos: s.pos || 'MC', s1: s.s1 || '', s2: s.s2 || '', force: s.force || 38 } }));
    const oppXi = {
      formation: oppObj.formation || '4-4-2',
      avgScore: Number(oppObj.avgScore || 38),
      sectors: oppObj.sectors || { GK: 38, DEF: 38, MID: 38, ATK: 38 },
      xi: xiArr,
    };
    return Eng.tactics.computeEngineSectorPower(oppXi, oppXi.formation, {
      isHome: false, crowdOver70: true, style: 'Balanced', marking: 'Heavy',
    });
  };

  let oppName = fx0 ? fx0.oppName : 'Rival Setara';
  let isHome = fx0 ? Boolean(fx0.isHome) : true;
  let neutral = fx0 ? Boolean(fx0.neutral) : false;
  let oppStyle = (fx0 && fx0.aiStyle) || 'Balanced';
  let oppFocus = (fx0 && fx0.aiFocus) || 'Center';
  let oppPow = fx0 && fx0.matchup && fx0.matchup.oppPow;

  if (cartBenchOppId === 'STRONGEST_RIVAL' && strongestOpp) {
    oppName = strongestOpp.name;
    isHome = false;
    neutral = false;
    oppStyle = 'Balanced';
    oppFocus = 'Center';
    oppPow = buildOppPow(strongestOpp);
  } else if (cartBenchOppId !== 'AUTO_NEXT') {
    const picked = simList.find(o => o.id === cartBenchOppId);
    if (picked) {
      oppName = picked.name;
      isHome = true;
      neutral = false;
      oppStyle = 'Balanced';
      oppFocus = 'Center';
      oppPow = buildOppPow(picked);
    }
  }

  const cacheKey = `${(D.meta && D.meta.currentDate) || ''}_${cartBenchOppId}_${oppName}_${(D.roster || []).length}`;
  if (D._benchImpactCache && D._benchImpactCache.key === cacheKey) {
    return D._benchImpactCache.ctx;
  }

  if (!oppPow) {
    const avg = Number((D.bestXi && D.bestXi.avgScore) || 35);
    oppPow = { GK: avg, DEF: avg * 0.75, MID: avg * 0.85, ATK: avg * 0.75, atkCenter: avg * 0.77, atkWings: avg * 0.75, shooterVal: avg };
  }
  const opts = {
    isHome,
    neutral,
    oppStyle,
    oppFocus,
    foreignCap: (D.meta && D.meta.foreignCap) ?? 7,
    foreignRule: D.meta?.xiForeignRule || null,
    userCountry: (D.meta && D.meta.country) || '',
    repLevel: (D.meta && D.meta.repLevel) !== undefined ? D.meta.repLevel : 3,
    activeFormationRaw: (D.meta && D.meta.activeFormationRaw) || null,
  };
  const base = Eng.tactics.evaluateSquadImpact(D.roster || [], oppPow, opts);

  let topRival = null;
  if (strongestOpp && strongestOpp.name !== oppName) {
    const rPow = buildOppPow(strongestOpp);
    const rOpts = { ...opts, isHome: false, oppStyle: 'Balanced', oppFocus: 'Center' };
    const rBase = Eng.tactics.evaluateSquadImpact(D.roster || [], rPow, rOpts);
    if (rBase) {
      topRival = { name: strongestOpp.name, oppPow: rPow, opts: rOpts, base: rBase };
    }
  }

  const ctx = { oppName, isHome, neutral, oppPow, opts, base, fx: fx0, topRival };
  D._benchImpactCache = { key: cacheKey, ctx };
  return ctx;
}

function getScoutWinImpact(it, ctx, fastForms) {
  if (!ctx || !ctx.base || !it || !it.r) return null;
  const Eng = window.LFEngine;
  if (!Eng || !Eng.tactics || typeof Eng.tactics.evaluateSquadImpact !== 'function') return null;
  const pid = it.r[19];
  const dropId = it.swap ? it.swap.p.id : '';
  const cKey = `${ctx.oppName}|${(D.meta && D.meta.currentDate) || ''}|${pid}|${dropId}`;
  if (!D._scoutWinCache) D._scoutWinCache = new Map();
  if (D._scoutWinCache.has(cKey)) return D._scoutWinCache.get(cKey);

  const simR = (D.roster || []).filter(p => !cartOut[p.id] && p.id !== dropId);
  simR.push(scoutRowToSimPlayer(it.r));
  const aft = Eng.tactics.evaluateSquadImpact(simR, ctx.oppPow, { ...ctx.opts, formations: fastForms });
  if (!aft) {
    D._scoutWinCache.set(cKey, null);
    return null;
  }
  const dWin = +(aft.winPct - ctx.base.winPct).toFixed(1);
  const dXPts = +(aft.xPts - ctx.base.xPts).toFixed(3);
  const effCost = it.isBosman ? 0 : Math.max(0, it.netCostIfSwap);
  const winPerM = effCost > 0 ? +(dWin / (effCost / 1e6)).toFixed(2) : (dWin > 0 ? 999 : 0);
  const res = { dWin, dXPts, effCost, winPerM, form: aft.formation, winPct: aft.winPct };
  D._scoutWinCache.set(cKey, res);
  return res;
}

function getForeignRuleInfo() {
  const m = (D && D.meta) || {};
  const rule = m.xiForeignRule || null;
  const hasRuleCap = Boolean(rule && (rule.max != null || rule.field != null || rule.squadMax != null));
  const limitActive = Boolean(
    !m.foreignLimitsOff && (m.foreignLimitActive !== undefined ? m.foreignLimitActive : (hasRuleCap || (m.foreignCap != null && m.foreignCap < 11)))
  );
  const cap = limitActive ? Number(m.xiForeignCap ?? m.foreignCap ?? (rule && (rule.field ?? rule.max)) ?? 11) : 11;
  const max = limitActive ? Number(m.foreignMax ?? (rule && (rule.max ?? rule.field)) ?? cap) : 11;
  const nonEU = Boolean(rule && rule.nonEU);
  const euPlus = Boolean(rule && rule.euPlus);
  const exempt = (rule && Array.isArray(rule.exempt)) ? rule.exempt : [];
  const country = String(m.country || (rule && rule.country) || '').toUpperCase();
  let freeLabel = `Lokal ${country || ''}`.trim();
  if (nonEU) freeLabel = `${country ? country + ' + ' : ''}${euPlus ? 'EU+' : 'EU'}`;
  else if (exempt.length) freeLabel = `${country} + ${exempt.join('/')}`;
  const foreignLabel = nonEU ? 'Non-EU' : 'Asing';
  return { rule, limitActive, cap, max, nonEU, euPlus, exempt, country, freeLabel, foreignLabel };
}

function isTargetForeign(playerOrRow) {
  if (!playerOrRow) return false;
  const nat = Array.isArray(playerOrRow) ? playerOrRow[4] : playerOrRow.nationality;
  const id = Array.isArray(playerOrRow) ? playerOrRow[19] : playerOrRow.id;
  if (!nat) return false;
  const info = getForeignRuleInfo();
  const rule = info.rule;
  if (rule && (rule.max != null || rule.field != null || rule.squadMax != null || rule.nonEU)
    && window.LFEngine && LFEngine.tactics && typeof LFEngine.tactics.isForeignForRule === 'function') {
    return Boolean(LFEngine.tactics.isForeignForRule({ id, nationality: nat }, rule));
  }
  const sc = window.LFEngine && LFEngine.utils && LFEngine.utils.sameCountry;
  return Boolean(info.country && (sc ? !sc(nat, info.country) : String(nat).toUpperCase() !== info.country));
}

function getCartMetrics() {
  let cashIn = 0, cashOut = 0, salDelta = 0, fDelta = 0;
  D.roster.forEach(p => {
    const sel = cartOut[p.id];
    if (!sel) return;
    cashIn += sel.arab ? p.estArabLow : p.estRealSale;
    salDelta -= p.salary;
    if (isTargetForeign(p)) fDelta -= 1;
  });
  const inList = Object.values(cartIn || {});
  const pendingBosman = inList.filter(r => cartInBosman[r[19]] && isBosmanTarget(r));
  const immediateIn = inList.filter(r => !pendingBosman.includes(r));
  immediateIn.forEach(r => {
    cashOut += getEffectiveBuyCost(r);
    salDelta += Math.round(r[12] * 0.95);
    if (isTargetForeign(r)) fDelta += 1;
  });
  const bInList = Object.values(cartBIn || {});
  bInList.forEach(p => {
    salDelta += (p.salary || 0);
    if (isTargetForeign(p)) fDelta += 1;
  });
  const curForeign = D.roster.filter(p => isTargetForeign(p)).length;
  const projForeign = curForeign + fDelta;
  const projBudget = D.meta.budget + cashIn - cashOut;
  const buyingPower = D.meta.budget + cashIn;
  const outCount = Object.keys(cartOut).length;
  const inCount = immediateIn.length + bInList.length;
  return {
    cashIn, cashOut, salDelta, fDelta, curForeign, projForeign, projBudget, buyingPower,
    inList, immediateIn, pendingBosman, bInList, outCount, inCount, scoutInCount: immediateIn.length, bInCount: bInList.length,
  };
}

let _rosterCacheRef = null;
let _rosterXiRef = null;
let _rosterByPosCache = null;
let _rosterByCatCache = null;
let _starterEffByPosCache = null;
let _starterEffByCatCache = null;
let _rosterBestByPosCache = null;

function ensureRosterIndex() {
  const xiRef = (D && D.bestXi && Array.isArray(D.bestXi.xi)) ? D.bestXi.xi : null;
  if (_rosterCacheRef === D.roster && _rosterXiRef === xiRef && _rosterByPosCache) return;
  _rosterCacheRef = D.roster;
  _rosterXiRef = xiRef;
  _rosterByPosCache = {};
  _rosterByCatCache = {};
  _starterEffByPosCache = {};
  _starterEffByCatCache = {};
  _rosterBestByPosCache = {};
  const effOf = p => {
    const pref = SLOT_FOOT_PREF[p.pos];
    const wf = Boolean(pref && p.foot && p.foot !== pref && (p.foot === 'D' || p.foot === 'E'));
    return (p.force || 0) * (1 + (p.stackPct || 0) / 100) * (wf ? 0.95 : 1.0);
  };
  (D.roster || []).forEach(p => {
    (_rosterByPosCache[p.pos] = _rosterByPosCache[p.pos] || []).push(p);
    const c = EXACT_CAT[p.pos] ?? 3;
    (_rosterByCatCache[c] = _rosterByCatCache[c] || []).push(p);
    const e = effOf(p);
    if (_rosterBestByPosCache[p.pos] === undefined || e > _rosterBestByPosCache[p.pos]) _rosterBestByPosCache[p.pos] = e;
  });
  if (xiRef) {
    xiRef.forEach(x => {
      const p = x && (x.player || x);
      if (!p) return;
      const e = effOf(p);
      const sp = x.slotPos || p.pos;
      if (sp && (_starterEffByPosCache[sp] === undefined || e < _starterEffByPosCache[sp])) _starterEffByPosCache[sp] = e;
      if (p.pos && (_starterEffByPosCache[p.pos] === undefined || e < _starterEffByPosCache[p.pos])) _starterEffByPosCache[p.pos] = e;
      const c = EXACT_CAT[p.pos] ?? 3;
      if (_starterEffByCatCache[c] === undefined || e < _starterEffByCatCache[c]) _starterEffByCatCache[c] = e;
    });
  }
}

function getStarterBaselineEff(pos) {
  ensureRosterIndex();
  const xiAvg = (D && D.bestXi && D.bestXi.avgScore) || 55;
  if (_starterEffByPosCache && _starterEffByPosCache[pos] !== undefined) return _starterEffByPosCache[pos];
  if (_rosterBestByPosCache && _rosterBestByPosCache[pos] !== undefined) return _rosterBestByPosCache[pos];
  const c = EXACT_CAT[pos] ?? 3;
  if (_starterEffByCatCache && _starterEffByCatCache[c] !== undefined) return _starterEffByCatCache[c] - 3;
  return xiAvg - 4;
}

let _peakTrajSig = '';
let _peakTrajCache = new Map();

function getFastPeakInfo(age, force, potCap, decAge) {
  const a0 = age || 20;
  const f0 = force || 20;
  const cap = potCap || f0;
  const da = decAge || 32;
  if (f0 >= cap || a0 >= da) return { reached: f0 >= cap, endForce: f0, years: 0, peakAge: a0 };

  const U = window.LFEngine && LFEngine.utils;
  if (!U || typeof U.estimateWeeklyGrowthRate !== 'function') {
    const yrs = Math.round((Math.max(0, cap - f0) / 5) * 10) / 10;
    return { reached: true, endForce: cap, years: yrs, peakAge: Math.round((a0 + yrs) * 10) / 10 };
  }

  const lv = (D && D.meta && D.meta.userTeamLevel) || 12;
  const ct = (D && D.meta && D.meta.ctLevel) || 1;
  const realScale = Boolean(window.LFEngine && LFEngine.config && LFEngine.config._activeRealScale);
  const sig = `${lv}|${ct}|${realScale ? 1 : 0}`;
  if (_peakTrajSig !== sig) {
    _peakTrajSig = sig;
    _peakTrajCache.clear();
  }

  const key = (a0 << 10) | (Math.min(127, Math.max(0, f0)) << 3) | Math.max(0, Math.min(7, da - 29));
  let traj = _peakTrajCache.get(key);
  if (!traj) {
    let curAge = a0;
    let curF = f0;
    let gf = 0;
    let weeks = 0;
    const maxWeeks = Math.max(1, (da - a0) * 52);
    const weeksAtForce = new Int16Array(101).fill(-1);
    if (curF >= 0 && curF <= 100) weeksAtForce[curF] = 0;
    let curLeg = (realScale && typeof U.legacyForce === 'function') ? Math.max(1, Math.round(U.legacyForce(f0, true))) : 0;
    while (curF < 100 && weeks < maxWeeks) {
      const rate = U.estimateWeeklyGrowthRate(
        { age: curAge, force: curF, top: false, star: false, development: 0, hash: 0 },
        { clubLevel: lv, ctLevel: ct, played: true, inTrain: true, unhappy: false, country: '', realScale }
      );
      gf += rate;
      while (gf >= 1.0 && curF < 100) {
        gf -= 1.0;
        if (realScale && typeof U.toScale100 === 'function') {
          curLeg++;
          const nf = Math.min(100, Math.floor(U.toScale100(curLeg) + 1e-9));
          if (nf > curF) {
            for (let f = curF + 1; f <= nf; f++) if (weeksAtForce[f] < 0) weeksAtForce[f] = weeks + 1;
            curF = nf;
          }
        } else {
          curF++;
          weeksAtForce[curF] = weeks + 1;
        }
      }
      weeks++;
      if (weeks % 52 === 0) curAge++;
    }
    traj = { weeksAtForce, maxF: curF, maxWeeks };
    _peakTrajCache.set(key, traj);
  }

  const c = Math.min(100, Math.max(0, cap));
  const w = traj.weeksAtForce[c];
  if (w >= 0) {
    const yrs = Math.round((w / 52) * 10) / 10;
    return { reached: true, endForce: c, years: yrs, peakAge: Math.round((a0 + yrs) * 10) / 10 };
  }
  const yrs = Math.round((traj.maxWeeks / 52) * 10) / 10;
  return { reached: false, endForce: Math.min(c, traj.maxF), years: yrs, peakAge: da };
}

function findBestReplacement(r, cm) {
  if (!D.roster || !D.roster.length) return null;
  ensureRosterIndex();
  const tPos = r[1], tFoot = r[3], tNat = r[4];
  const tCat = EXACT_CAT[tPos] ?? 3;
  const tEff = r[5] * (1 + (r[10] || 0) / 100);
  const frInfo = getForeignRuleInfo();
  const tIsForeign = isTargetForeign(r);
  const foreignTight = frInfo.limitActive && cm.projForeign >= frInfo.cap;
  const prefFoot = SLOT_FOOT_PREF[tPos];

  let pool = _rosterByPosCache[tPos] || [];
  let matchKind = 'EXACT';
  if (!pool.length) {
    pool = _rosterByCatCache[tCat] || [];
    matchKind = 'CAT';
  }
  if (!pool.length) return null;

  let best = null;
  pool.forEach(p => {
    const pEff = (p.force || 0) * (1 + (p.stackPct || 0) / 100);
    const pWrongFoot = Boolean(prefFoot && p.foot && p.foot !== prefFoot && (p.foot === 'D' || p.foot === 'E'));
    const pIsForeign = isTargetForeign(p);
    const effGain = tEff - (pWrongFoot ? pEff * 0.95 : pEff);

    let replaceScore = effGain * 3.0;
    if (p.age >= p.sellWarnAge || p.isDeclining) replaceScore += 12;
    if (pWrongFoot && (!prefFoot || tFoot === prefFoot)) replaceScore += 10;
    if (p.nonStack && r[11] === 0) replaceScore += 6;
    if (p.forSale && !p.injured) replaceScore += 10;
    if (p.squadRank >= 15 && p.age >= 24) replaceScore += 5;
    if (tIsForeign && foreignTight && pIsForeign) replaceScore += 14;
    if (p.isGem && p.age <= 20) replaceScore -= 12;
    if (p.injured) replaceScore -= 4;

    if (!best || replaceScore > best.replaceScore) {
      const repSale = p.injured ? 0 : p.estRealSale;
      const salMul = String(r[18] || '').includes('CEIL_2X') ? 2.0 : 1.0;
      const sal3y = Math.round(r[12] * salMul * 0.95);
      const reasons = [];
      if (matchKind === 'CAT' && D.holePositions.includes(tPos)) reasons.push(`Tambal lubang ${fmtPos(tPos)}`);
      if (pWrongFoot && (!prefFoot || tFoot === prefFoot)) reasons.push('Hapus penalti salah kaki -5%');
      if (p.age >= p.sellWarnAge || p.isDeclining) reasons.push(`Regenerasi veteran (${p.age}th)`);
      if (effGain >= 2.0) reasons.push(`Upgrade +${effGain.toFixed(1)} Eff`);
      if (sal3y < p.salary) reasons.push(`Hemat gaji -${fmtM(p.salary - sal3y)}/bln`);
      if (tIsForeign && pIsForeign) reasons.push('Tukar slot asing 1-for-1');
      if (p.injured) reasons.push('⚠ Sedang cedera (tunggu sembuh baru jual)');
      best = {
        p, matchKind, replaceScore,
        deltaForce: r[5] - p.force,
        deltaEff: +effGain.toFixed(1),
        deltaCap: r[7] - p.potCap,
        repSale,
        netCost: r[14] - repSale,
        deltaSal: sal3y - p.salary,
        reason: reasons.slice(0, 2).join(' · ') || 'Peremajaan / kedalaman skuad',
      };
    }
  });
  return best;
}

function getBoardPayrollStatus() {
  const m = (D && D.meta) || {};
  const cf = (D && D.cashflow) || {};
  const eco = (window.LFEngine && LFEngine.economy) || null;
  const cfg = (window.LFEngine && LFEngine.config) || null;
  const months = (cfg && cfg.PRECONTRACT_BOARD_MONTHS !== undefined) ? cfg.PRECONTRACT_BOARD_MONTHS : 12;
  const budget = Number(m.budget || 0);
  const monthlyNet = Number(
    cf.monthlyNet !== undefined ? cf.monthlyNet
      : (cf.estCurrentNet !== undefined ? cf.estCurrentNet
        : (cf.netMonthly !== undefined ? cf.netMonthly : 0))
  );
  const pendingPreSal = (Array.isArray(D && D.preContracts) ? D.preContracts : [])
    .reduce((s, pc) => s + Math.max(0, Number((pc && pc.salary) || 0)), 0);
  const effectiveMonthlyNet = monthlyNet - pendingPreSal;
  const deficit = Math.max(0, -effectiveMonthlyNet);
  const monthlyRef = Math.max(1000, Number(cf.totalPayrollAll || cf.seniorPayroll || cf.estMonthlyExp || cf.monthlyExpense || 1000));
  const baseChk = (eco && typeof eco.preContractBoardCheck === 'function')
    ? eco.preContractBoardCheck(budget, deficit)
    : { allowed: budget >= deficit * months, requiredReserve: Math.round(deficit * months), shortfall: deficit, months };
  const requiredReserve = baseChk.requiredReserve || 0;
  // Ruang gaji tambahan maksimal per bulan sebelum kas < months * defisit
  const headroom = Math.floor(budget / Math.max(1, months)) + effectiveMonthlyNet;
  const comfortableMin = Math.max(5000, Math.round(monthlyRef * 0.12));
  const status = headroom >= comfortableMin ? 'open' : (headroom > 0 ? 'tight' : 'blocked');

  const checkSalary = (rawSalary, margin = 1.2) => {
    const estSal = Math.max(0, Math.round(Number(rawSalary || 0) * margin));
    const postNet = effectiveMonthlyNet - estSal;
    const shortfall = Math.max(0, -postNet);
    const reqCash = shortfall > 0 ? Math.round(shortfall * months) : 0;
    const allowed = budget >= reqCash;
    const extraNeedMonthly = allowed ? 0 : Math.ceil(Math.max(0, reqCash - budget) / Math.max(1, months));
    return {
      allowed,
      reqCash,
      shortfall,
      extraNeedMonthly,
      cashGap: Math.max(0, reqCash - budget),
      estSal,
    };
  };

  // Rekomendasi dinamis pangkas gaji (pemain non-inti / jual / usia regresi dengan gaji tertinggi)
  const roster = Array.isArray(D && D.roster) ? D.roster : [];
  const xiIds = new Set(((D && D.bestXi && D.bestXi.xi) || []).map(x => x.id || (x.player && x.player.id)).filter(Boolean));
  const gkCount = roster.filter(p => p && p.pos === 'G' && !p.loanedFrom).length;
  const cutPool = roster
    .filter(p => {
      if (!p || p.loanedFrom || Number(p.salary || 0) <= 0) return false;
      if (p.pos === 'G' && gkCount <= 1) return false;
      const decLbl = String((p.decision && p.decision.label) || p.action || '');
      const isSell = /jual|evaluasi|lepas/i.test(decLbl);
      const isDecline = p.age >= (p.declineAge || 32);
      const isBench = !xiIds.has(p.id);
      return isSell || isDecline || isBench;
    })
    .sort((a, b) => {
      const sA = /jual|evaluasi|lepas/i.test(String((a.decision && a.decision.label) || a.action || '')) ? 1 : 0;
      const sB = /jual|evaluasi|lepas/i.test(String((b.decision && b.decision.label) || b.action || '')) ? 1 : 0;
      if (sB !== sA) return sB - sA;
      return Number(b.salary || 0) - Number(a.salary || 0);
    })
    .slice(0, 3);
  const cutTotalMonthly = cutPool.reduce((s, p) => s + Number(p.salary || 0), 0);

  // Potensi hemat kontrak Golden Window (11-59 hari: dinamis dari RENEWAL_DISCOUNT, default -5% untuk 2Th)
  const goldDiscRate = (cfg && Array.isArray(cfg.RENEWAL_DISCOUNT))
    ? Math.abs(Math.min(0, ...cfg.RENEWAL_DISCOUNT))
    : 0.05;
  const goldenPool = roster.filter(p => p && !p.loanedFrom && p.contractDays >= 11 && p.contractDays <= 59 && Number(p.salary || 0) > 0);
  const goldenSaveMonthly = Math.round(goldenPool.reduce((s, p) => s + Number(p.salary || 0) * goldDiscRate, 0));

  // Potensi kenaikan tiket bila okupansi stadion < 70.5%
  const occPct = (cf.adsMeta && typeof cf.adsMeta.occPct === 'number') ? cf.adsMeta.occPct : null;
  const estTickets = Number(cf.estTickets || 0);
  const ticketNeedBoost = occPct !== null && occPct < 70.5;
  const ticketEstGain = ticketNeedBoost && estTickets > 0
    ? Math.round(estTickets * Math.min(0.45, Math.max(0.08, (70.5 - occPct) / Math.max(25, occPct) * 0.35)))
    : 0;

  return {
    months,
    budget,
    monthlyNet,
    pendingPreSal,
    effectiveMonthlyNet,
    deficit,
    requiredReserve,
    headroom,
    comfortableMin,
    status,
    checkSalary,
    wageCuts: { players: cutPool, totalMonthly: cutTotalMonthly, boardRoomAdded: Math.round(cutTotalMonthly * months) },
    golden: { count: goldenPool.length, discPct: Math.round(goldDiscRate * 100), monthlySave: goldenSaveMonthly, boardRoomAdded: Math.round(goldenSaveMonthly * months) },
    tickets: { occPct, needBoost: ticketNeedBoost, estGainMonthly: ticketEstGain },
  };
}

function enrichScoutRow(r, cm, bp = null) {
  const flags = r[18] || '';
  const isBosman = isBosmanTarget(r);
  const estBuy = r[14];
  const sal3y = Math.round(r[12] * (flags.includes('CEIL_2X') ? 2.0 : 1.0) * 0.95);
  const estResale = r[21] || Math.round(r[13] * 1.25);
  const projGain = r[22] || 0;
  const estProfit = estResale - estBuy;
  const costBasis = Math.max(estBuy, sal3y * 12, 120000);
  const roiPct = Math.round((estProfit / costBasis) * 100);
  const netFlipFn = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.calcNetFlipMetrics;
  const netFlip = netFlipFn ? netFlipFn({
    buyPrice: isBosman ? 0 : estBuy,
    monthlySalary: sal3y,
    contractDays: r[15] || 365,
    resaleGross: estResale,
    holdMonths: 12,
    isFree: flags.includes('FREE'),
    isBosman,
    useCounter: true,
  }) : null;
  const netProfit = netFlip ? netFlip.netProfit : (estProfit - sal3y * 12);
  const netRoiPct = netFlip ? netFlip.roiPct : roiPct;
  const fillsHole = (D.holePositions || []).includes(r[1]);
  const frInfo = getForeignRuleInfo();
  const hc = frInfo.country;
  const scFnE = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.sameCountry;
  const isForeign = isTargetForeign(r);
  const isEuExempt = Boolean(frInfo.nonEU && !isForeign && hc && r[4] && (scFnE ? !scFnE(r[4], hc) : String(r[4]).toUpperCase() !== hc));
  const swap = findBestReplacement(r, cm);
  const scMod = window.LFEngine && window.LFEngine.scout;
  const styleFit = (scMod && typeof scMod.evaluateScoutPlayStyleFit === 'function')
    ? scMod.evaluateScoutPlayStyleFit(
        { id: r[19], pos: r[1], s1: r[8], s2: r[9] },
        getActivePlannedPlayStyle(),
        (D.bestXi && D.bestXi.xi) || [],
        swap ? swap.p.id : null
      )
    : null;

  const remCash = cm.projBudget;
  const netCostIfSwap = swap ? swap.netCost : estBuy;
  const dp25 = isBosman ? 0 : Math.round(estBuy * 0.25);
  const ecoPlanFn = (window.LFEngine && window.LFEngine.economy && window.LFEngine.economy.computeInstallmentPlan);
  const inst12 = isBosman ? 0 : (ecoPlanFn ? ecoPlanFn(estBuy, 12).monthly : Math.round((estBuy - dp25) * 1.08 / 12));
  const inst24 = isBosman ? 0 : (ecoPlanFn ? ecoPlanFn(estBuy, 24).monthly : Math.round((estBuy - dp25) * 1.18 / 24));
  const instCap = Math.max(500000, Math.round(((D.meta && D.meta.payroll) || 0) * 0.30));

  const preBonusFn = window.LFEngine && window.LFEngine.utils && window.LFEngine.utils.preContractBonus;
  const bosmanBonus = isBosman
    ? (preBonusFn ? (Number(preBonusFn(sal3y)) || 0) : Math.round(sal3y * 6))
    : 0;

  let affordCode = 'EXP';
  // Target BOSMAN 0€ transfer fee, namun tetap butuh kas untuk bonus tanda tangan
  if (isBosman) affordCode = (bosmanBonus <= remCash) ? 'BOSMAN' : 'EXP';
  else if (estBuy <= remCash) affordCode = 'CASH';
  else if (swap && !swap.p.injured && !cartOut[swap.p.id] && netCostIfSwap <= remCash) affordCode = 'SWAP';
  else if (dp25 <= remCash && inst24 <= instCap) affordCode = 'INST';

  const bpObj = bp || ((typeof getBoardPayrollStatus === 'function') ? getBoardPayrollStatus() : null);
  const salForBoard = isBosman
    ? Math.round((r[12] || 0) * (flags.includes('CEIL_2X') ? 2.0 : 1.0))
    : sal3y;
  const boardCheck = bpObj
    ? bpObj.checkSalary(salForBoard, isBosman ? 1.2 : 1.0)
    : { allowed: true, reqCash: 0, extraNeedMonthly: 0, cashGap: 0, estSal: sal3y };

  let postBuyBoardOk = true;
  if (bpObj) {
    if (isBosman) {
      postBuyBoardOk = Boolean(boardCheck.allowed && (bpObj.budget - bosmanBonus) >= boardCheck.reqCash);
    } else {
      const cashAfter = affordCode === 'INST'
        ? (remCash - dp25)
        : (affordCode === 'SWAP' ? (remCash - Math.max(0, netCostIfSwap)) : (remCash - estBuy));
      const monthlyAdd = affordCode === 'INST'
        ? (sal3y + inst24)
        : (affordCode === 'SWAP' && swap ? Math.max(0, sal3y - (swap.p.salary || 0)) : sal3y);
      const baseNet = (bpObj.effectiveMonthlyNet !== undefined ? bpObj.effectiveMonthlyNet : bpObj.monthlyNet);
      const postDeficit = Math.max(0, -(baseNet - monthlyAdd));
      postBuyBoardOk = cashAfter >= Math.round(postDeficit * bpObj.months);
    }
  }

  const decMap = (window.LFEngine && LFEngine.config && LFEngine.config.DECLINE_AGE_BY_CAT) || { 0: 35, 1: 33, 2: 32, 3: 32, 4: 32 };
  const decAge = decMap[EXACT_CAT[r[1]] ?? 3] || 32;
  const peakInfo = getFastPeakInfo(r[2] || 20, r[5] || 20, r[7] || r[5] || 20, decAge);
  const prefFoot = SLOT_FOOT_PREF[r[1]];
  const isWrongFoot = Boolean(prefFoot && r[3] && r[3] !== prefFoot && (r[3] === 'D' || r[3] === 'E'));
  const tEff = (r[5] || 0) * (1 + (r[10] || 0) / 100) * (isWrongFoot ? 0.95 : 1.0);
  const xiAvg = (D && D.bestXi && D.bestXi.avgScore) || 55;
  const starterBase = getStarterBaselineEff(r[1]);
  const realDeltaEff = +(tEff - starterBase).toFixed(1);
  const budgetAnchor = Math.max(400000, (cm && cm.buyingPower) || (D && D.meta && D.meta.budget) || 1000000);
  const avgSal = Math.max(5000, ((D && D.meta && D.meta.payroll) || 100000) / Math.max(11, ((D && D.roster) || []).length));

  const effCostForScore = isBosman ? 0 : Math.max(0, netCostIfSwap);
  const dynCostPen = Math.min(20, (effCostForScore / budgetAnchor) * 14);
  let upgradeScore = Math.max(-18, Math.min(24, realDeltaEff)) * 4.5
    + (fillsHole ? 14 : 0)
    + (r[10] || 0) * 1.25
    + Math.min(12, Math.max(0, peakInfo.endForce - r[5]) * 1.0)
    - dynCostPen;
  if (r[11] === 1) upgradeScore -= 8;
  if (isWrongFoot) upgradeScore -= 9;
  if (flags.includes('TRAP')) upgradeScore -= 15;
  if (flags.includes('INJ')) upgradeScore -= 13;
  if (flags.includes('SCARCE')) upgradeScore -= 4;
  if (affordCode === 'EXP') upgradeScore -= 18;

  // Rekomendasi Pintar v2: tanpa penalti kuota asing & tanpa kunci Playstyle & tanpa bias Striker
  const clampedDelta = Math.max(-18, Math.min(22, realDeltaEff));
  const startGap = Math.max(-18, Math.min(16, (r[5] || 0) - xiAvg));
  const reachCap = Math.max(r[5] || 0, peakInfo.endForce || r[5] || 0);
  const capAboveXi = reachCap - xiAvg;
  const realGain = Math.max(0, reachCap - (r[5] || 0));

  let smart = clampedDelta * 3.2 + startGap * 1.15 + (fillsHole ? 11 : 0);
  smart += Math.max(-10, Math.min(28, capAboveXi * 1.45));
  if (realGain > 0) {
    const speedMul = peakInfo.reached
      ? (peakInfo.years <= 1.8 ? 1.35 : (peakInfo.years <= 3.0 ? 1.18 : (peakInfo.years <= 4.5 ? 0.95 : 0.72)))
      : 0.55;
    smart += Math.min(20, realGain * 0.85 * speedMul);
    if (!peakInfo.reached && ((r[7] || 0) - reachCap) >= 4) {
      smart -= Math.min(10, ((r[7] || 0) - reachCap) * 0.65);
    }
  }
  const primeLeft = decAge - (r[2] || 22);
  if (primeLeft <= 1) smart -= 20;
  else if (primeLeft <= 3) smart -= 9;
  else if (primeLeft >= 8 && (r[5] || 0) >= xiAvg - 10) smart += 6;

  smart += (r[10] || 0) * 1.35;
  if (r[11] === 1) smart -= 9;
  if (isWrongFoot) smart -= 9;
  else if (r[3] === 'A') smart += 2;
  if (flags.includes('TRAP')) smart -= 16;
  if (flags.includes('INJ')) smart -= 14;
  if (flags.includes('SCARCE')) smart -= 5;
  if (flags.includes('CEIL_2X')) smart -= 5;
  if (isBosman || flags.includes('FREE')) smart += 7;
  if (flags.includes('UNH')) smart += 6;
  if (affordCode === 'EXP') smart -= 20;

  const effBuyCost = isBosman ? 0 : Math.max(0, estBuy);
  smart -= Math.min(26, (effBuyCost / budgetAnchor) * 18);

  if (boardCheck && !boardCheck.allowed) smart -= 38;
  else if (!postBuyBoardOk) smart -= 16;
  else {
    const salRatio = sal3y / avgSal;
    if (salRatio <= 0.85) smart += 5;
    else if (salRatio > 1.8) smart -= Math.min(10, (salRatio - 1.8) * 5);
  }

  smart += Math.max(-10, Math.min(14, (netRoiPct || 0) * 0.08));
  const smartScore = +smart.toFixed(1);

  return {
    r, flags, isBosman, bosmanBonus, estBuy, sal3y, estResale, projGain, estProfit, roiPct, netFlip, netProfit, netRoiPct,
    fillsHole, isForeign, isEuExempt, swap, styleFit, affordCode, netCostIfSwap, dp25, inst12, inst24, instCap,
    boardCheck, postBuyBoardOk, peakInfo, realDeltaEff, isWrongFoot,
    upgradeScore: +upgradeScore.toFixed(1),
    smartScore,
  };
}

function renderCompactScoutBadges(flagsStr, fillsHole) {
  const all = flagsStr ? flagsStr.split(',').filter(Boolean) : [];
  const primaryOrder = ['FREE', 'BOSMAN', 'EXP6', 'UNH', 'PERSUADE', 'YSCOUT', 'SOLD_LOCK', 'ON_LOAN', 'REFUSE_DIST', 'REFUSE_LVL', 'REFUSE_POLICY', 'LAST_POS', 'KEY_LOCK', 'CEIL_2X', 'SCARCE', 'TRAP', 'SGEM', 'GEM', 'GOD', 'INJ', 'INJ_DISC'];
  const primary = [];
  if (fillsHole) primary.push({ k: 'LUBANG', cls: 'b-warn', tip: 'Mengisi lubang posisi di skuad senior' });
  primaryOrder.forEach(k => {
    if (all.includes(k) && primary.length < 3) {
      let cls = 'b-good';
      if (['SCARCE', 'TRAP', 'INJ', 'SOLD_LOCK', 'ON_LOAN', 'REFUSE_DIST', 'REFUSE_LVL', 'REFUSE_POLICY', 'LAST_POS', 'KEY_LOCK', 'REFUSE'].includes(k)) cls = 'b-crit';
      else if (['PERSUADE', 'CEIL_2X'].includes(k)) cls = 'b-warn';
      else if (k === 'SGEM') cls = 'b-accent';
      else if (['YSCOUT', 'INJ_DISC', 'EXP6'].includes(k)) cls = 'b-info';
      const lbl = k === 'SGEM' ? '⭐ SUPER GEM' : (k === 'EXP6' ? '⏳≤180d' : k);
      primary.push({ k, lbl, cls, tip: tipFor(k) });
    }
  });
  const used = new Set(primary.map(x => x.k));
  const secondary = all.filter(k => !used.has(k));

  const primHtml = primary.map(x => `<span class="badge ${x.cls}" title="${esc(x.tip)}">${x.lbl || x.k}</span>`).join(' ');
  const secHtml = secondary.length
    ? `<span class="micro-tags">${secondary.map(k => `<span class="micro-tag" title="${esc(tipFor(k))}">${k === 'SGEM' ? '⭐SGEM' : k}</span>`).join('')}</span>`
    : '';
  return primHtml + secHtml;
}

