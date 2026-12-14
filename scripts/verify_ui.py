"""
LigaFoot Optimizer PWA — Playwright Desktop & Mobile UI Verification (`verify_ui.py`)
Dipanggil otomatis oleh `node scripts/verify_e2e.js [savePath]` atau langsung:
  python scripts/verify_ui.py [path/to/save.ligafoot]
"""
import functools
import http.server
import os
import re
import socketserver
import sys
import threading
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def read_expected_version():
    idx_path = os.path.join(REPO_ROOT, 'index.html')
    with open(idx_path, 'r', encoding='utf-8') as f:
        txt = f.read()
    m = re.search(r'v\d+\.\d+\.\d+', txt)
    assert m, 'Tag versi vX.Y.Z tidak ditemukan di index.html'
    return m.group(0)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def start_server():
    handler = functools.partial(QuietHandler, directory=REPO_ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, port


def shift_iso_date(date_str, delta_days):
    dt = datetime.strptime(str(date_str)[:10], '%Y-%m-%d') + timedelta(days=delta_days)
    return dt.strftime('%Y-%m-%d')


def load_save_on_page(page, save_path):
    page.set_input_files('#lf-file-input', save_path)
    page.wait_for_selector('#webapp-dashboard-shell:not(.app-hidden)', timeout=20000)
    page.wait_for_function("() => window.D && window.D.meta && document.getElementById('hdr-badge')", timeout=15000)


def run_ota_cache_migration_check(browser, url):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.goto(url + 'manifest.json')
    page.evaluate("""async () => {
      const source = await (await fetch('js/storage.js', {cache:'no-store'})).text();
      const dbVersion = Number(source.match(/STATIC_DB:\\s*'static_db_v(\\d+)'/)[1]);
      const dashVersion = Number(source.match(/LAST_DASHBOARD:\\s*'last_dashboard_v(\\d+)'/)[1]);
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('LigaFootOptimizerDB', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite'), store = tx.objectStore('kv');
        store.put({players:{stale:{name:'Old database'}},clubs:{}}, 'static_db_v' + (dbVersion - 1));
        store.put({data:{meta:{teamName:'Old dashboard'}}}, 'last_dashboard_v' + (dashVersion - 1));
        // Also seed SAME-KEY stale OTA/DB identity to verify OTA_ID check catches stale mobile caches even without key bump
        store.put({players:{staleSameKey:{name:'Stale same-key'}},clubs:{}}, 'static_db_v' + dbVersion);
        store.put({playersCount:1,clubsCount:0,otaId:'01a263f4-stale',dbId:'stale-db'}, 'static_db_meta_v' + dbVersion);
        store.put({data:{meta:{teamName:'Stale same-key dashboard'}},otaId:'01a263f4-stale',dbKey:'static_db_v' + dbVersion}, 'last_dashboard_v' + dashVersion);
        store.put({sentinel:'preserved'}, 'history_snapshots_v1');
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
      db.close();
    }""")
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("() => document.getElementById('db-status-badge').textContent.includes('SIAP')", timeout=30000)
    result = page.evaluate("""async () => ({
      dbOld: (await LFStorage.getStaticDb()).players.stale || null,
      dbSameStale: (await LFStorage.getStaticDb()).players.staleSameKey || null,
      meta: await LFStorage.getStaticDbMeta(),
      otaId: LFStorage.KEYS.OTA_ID,
      dashboard: await LFStorage.getLastDashboard(),
      history: await LFStorage.getHistory()
    })""")
    assert result['dbOld'] is None and result['dbSameStale'] is None and result['dashboard'] is None, 'Cache OTA lama tidak boleh dipakai'
    assert result['meta'] and result['meta'].get('otaId') == result['otaId'], 'Meta DB harus cocok dengan KEYS.OTA_ID aktif'
    assert result['history'].get('sentinel') == 'preserved', 'History tidak boleh terhapus saat migrasi cache'
    print('  OTA cache migration PASS: database baru, same-key stale dibuang, history tetap ada.')
    ctx.close()


def run_drive_timeout_check(browser, url):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.add_init_script("""(() => {
      const later = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => later(fn, ms === 30000 ? 300 : ms, ...args);
      window.google = { accounts: { oauth2: { initTokenClient: opts => ({
        requestAccessToken: () => later(() => opts.callback({access_token:'test-token',expires_in:3600}), 10)
      }) } } };
      const realFetch = window.fetch;
      window.__driveRequests = 0;
      window.fetch = (url, ...args) => {
        if (String(url).includes('www.googleapis.com/drive/')) {
          window.__driveRequests++;
          return new Promise(() => {});
        }
        return realFetch(url, ...args);
      };
    })();""")
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("() => window.LFApp && window.LFGDrive && (document.getElementById('db-status-badge')?.textContent || '').includes('SIAP')", timeout=30000)
    page.evaluate("() => { LFApp.syncGoogleDrive(true,{force:true}); LFApp.syncGoogleDrive(true,{force:true}); }")
    page.wait_for_selector('#drive-progress:not(.app-hidden)', timeout=5000)
    assert page.locator('#drive-progress').evaluate("el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }"), 'Progress Drive harus terlihat dalam layar HP'
    page.wait_for_function("() => document.getElementById('loader-prog-txt').textContent.includes('Mencari save')", timeout=10000)
    assert 'Mencari save' in page.locator('#drive-progress').inner_text(), 'Progress Drive harus menunjukkan tahap pencarian'
    page.wait_for_function("() => document.getElementById('loader-err').textContent.includes('batas waktu')", timeout=10000)
    assert page.evaluate("() => window.__driveRequests") == 1, 'Klik ganda tidak boleh membuat dua permintaan Drive'
    assert page.locator('#loader-prog-wrap').evaluate("el => el.classList.contains('app-hidden')"), 'Progress harus ditutup setelah timeout Drive'
    assert page.locator('#drive-progress').evaluate("el => el.classList.contains('app-hidden')"), 'Progress Drive harus ditutup setelah timeout'
    page.evaluate("() => LFApp.syncGoogleDrive(true,{force:true})")
    page.wait_for_function("() => window.__driveRequests === 2", timeout=10000)
    page.wait_for_selector('#drive-progress.app-hidden', state='attached', timeout=10000)
    page.evaluate("""() => {
      document.getElementById('webapp-loader-screen').classList.add('app-hidden');
      document.getElementById('webapp-dashboard-shell').classList.remove('app-hidden');
      LFGDrive.fetchNewestSave = opts => {
        window.__driveStage = opts.onProgress;
        return new Promise(resolve => { window.__finishDrive = resolve; });
      };
      LFApp.syncGoogleDrive(true, {force:true});
    }""")
    assert page.locator('#drive-progress').is_visible(), 'Progress Drive harus terlihat dari dashboard'
    page.evaluate("() => window.__driveStage('download')")
    assert 'Mengunduh save' in page.locator('#drive-progress').inner_text(), 'Tahap unduhan harus tampil di dashboard'
    page.evaluate("() => window.__finishDrive({upToDate:true,meta:{name:'save.ligafoot',modifiedTime:''}})")
    page.wait_for_function("() => document.getElementById('drive-progress').classList.contains('app-hidden')")
    print('  Drive timeout PASS: progress mobile dan dashboard, klik ganda dan percobaan ulang.')
    ctx.close()


def run_desktop_checks(browser, url, save_path, expected_ver):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
    page = ctx.new_page()
    page.add_init_script("""(() => {
      window.__quantCommands = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(message, ...rest) {
        if (message && message.cmd) window.__quantCommands.push(message.cmd);
        return post.call(this, message, ...rest);
      };
    })();""")
    errors = []
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))

    page.goto(url, wait_until='domcontentloaded')
    load_save_on_page(page, save_path)

    hdr_badge = page.text_content('#hdr-badge') or ''
    assert expected_ver in hdr_badge, f'Header badge tidak {expected_ver}: {hdr_badge}'
    auto = page.evaluate("() => window.__quantCommands.filter(x => ['runMatchupMonteCarlo','runUniversalFormationMonteCarlo','runLeagueMonteCarlo'].includes(x))")
    assert not auto, f'Simulasi tersembunyi tidak boleh otomatis berjalan saat buka dashboard: {auto}'

    # 0. Tab 2 Desktop: Tabel Top 3 Formasi bebas horizontal scroll + Monte Carlo War Room render
    page.evaluate("() => { goToView('t2'); }")
    page.wait_for_selector('#wr-mc-body .tbl-wrap', timeout=30000)
    preview = page.evaluate("""() => {
      const el = document.getElementById('coach-effect-result');
      const before = el.textContent;
      document.getElementById('coach-effect-order').value = 'allOut';
      document.getElementById('coach-effect-shout').value = 'encourage';
      updateCoachEffectPreview();
      return {before, after: el.textContent};
    }""")
    assert preview['before'] and preview['before'] != preview['after'], 'Preview shout dan order harus memperbarui sektor'
    top3_hscroll = page.evaluate("""() => {
      const t = document.querySelector('#panel-t2 .wr-top3-tbl');
      const w = t && t.closest('.tbl-wrap');
      return w ? Math.max(0, w.scrollWidth - w.clientWidth) : 0;
    }""")
    assert top3_hscroll <= 2, f'Desktop wr-top3-tbl masih horizontal scroll {top3_hscroll}px'

    war_xi_check = page.evaluate("""() => {
      const candidate = warMcLastResult.candidates[0];
      openWarMcCandidate(0, false);
      const shown = solveBestXiJS(candidate.formation, false, tab3SimXi.xi).xi.map(x => x.p.id);
      return { expected: candidate.simulatedXi.xi.map(x => x.player.id), shown };
    }""")
    assert war_xi_check['expected'] == war_xi_check['shown'], 'XI War Room harus sama dengan yang disimulasikan'

    analytic_xi_check = page.evaluate("""() => {
      goToView('t2');
      const rec = warActiveFx.matchup.recommended;
      const expected = rec.xi.map(x => x.id);
      openWarAnalyticRec();
      const shown = solveBestXiJS(rec.formation, Boolean(warActiveFx.safeRotate), tab3SimXi.xi).xi.map(x => x.p.id);
      return { expected, shown };
    }""")
    assert analytic_xi_check['expected'] == analytic_xi_check['shown'], 'XI rekomendasi awal harus sama saat dibuka di pitch'


    # 0b. Tab 3A Desktop: Universal Monte Carlo + Great/Good Fit badges
    page.evaluate("() => { goToView('t3', 't3-xi'); }")
    page.wait_for_selector('#t3-mc-body .tbl-wrap', timeout=30000)
    t3_form_txt = page.text_content('#t3-form-tbl') or ''
    assert 'Great Fit' in t3_form_txt, 'Badge Great Fit tidak tampil di tabel 28 formasi Tab 3A'

    xi_check = page.evaluate("""() => {
      const result = tab3McCache[tab3McActiveKey];
      const row = result.bestOverall;
      selectUniversalMcCandidate(row.formation);
      const expected = row.simulatedXi.xi.map(x => x.player.id);
      const actual = solveBestXiJS(row.formation, xiMode === 'rot', tab3SimXi.xi).xi.map(x => x.p.id);
      const marked = document.getElementById('t3-xi-summary').textContent.includes('XI dari simulasi terpilih');
      const byId = new Map(D.roster.map(p => [p.id, p]));
      const scoreParity = row.simulatedXi.xi.every(item => {
        const player = byId.get(item.player.id);
        const ev = LFEngine.tactics.evalPlayerForSlot(player, item.slot, true, D.meta.repLevel, item.ruleId, true);
        return Math.abs(ev.engineScore - item.engineScore) < 1e-8;
      });
      const previous = window.D;
      window.D = { ...previous }; // same club and date, but a different save analysis object
      renderTab3Pitch();
      const staleUsed = document.getElementById('t3-xi-summary').textContent.includes('XI dari simulasi terpilih');
      window.D = previous;
      setTab3SimXi(null, null, null);
      renderTab3Pitch();
      return { expected, actual, marked, staleUsed, scoreParity };
    }""")
    assert xi_check['expected'] == xi_check['actual'] and xi_check['marked'], 'Pitch harus menampilkan XI yang disimulasikan'
    assert not xi_check['staleUsed'], 'XI simulasi lama tidak boleh terbawa ke save lain'
    assert xi_check['scoreParity'], 'Skor XI worker harus sama dengan pemain lengkap dari save aktif'


    # 1. Tab 3C: Pelacak Progresi Wonderkid + SVG + Selector + Scope Tabs
    page.evaluate("() => { goToView('t3', 't3-train'); }")
    page.wait_for_selector('#t3-growth-tracker svg polyline', timeout=5000)
    opt_vals = page.evaluate("""() => {
      const sel = document.getElementById('t3-wk-select');
      return sel ? Array.from(sel.options).map(o => o.value) : [];
    }""")
    assert len(opt_vals) >= 1, 'Select wonderkid kosong'
    if len(opt_vals) >= 2:
        page.select_option('#t3-wk-select', opt_vals[1])
        cur_val = page.evaluate("() => document.getElementById('t3-wk-select').value")
        assert cur_val == opt_vals[1], 'Ganti pilihan wonderkid di chart gagal'
    page.evaluate("() => { setT3TrainScope('WK'); }")
    wk_only_ct_hidden = page.evaluate("() => getComputedStyle(document.getElementById('t3-ct-card')).display === 'none'")
    assert wk_only_ct_hidden, 'Scope tab tab3-train (WK) tidak menyembunyikan card Training'
    page.evaluate("() => { setT3TrainScope('ALL'); }")

    # 1b. Tab 3B & 3E: Audit Tim — Sortable Force/PotCap headers & Asing/Lokal Notes
    page.evaluate("() => { goToView('t3', 't3-squad'); }")
    page.wait_for_selector('#t4-tbl th[data-sort-col="potCap"]', timeout=5000)

    def read_audit_rows(tbl_sel):
        return page.evaluate("""(sel) => Array.from(document.querySelectorAll(sel + ' tbody tr[data-force]')).map(tr => {
          const noteEl = tr.querySelector('.origin-note');
          const style = noteEl ? getComputedStyle(noteEl) : null;
          return {
            force: Number(tr.dataset.force),
            potCap: Number(tr.dataset.potcap),
            foreign: tr.dataset.foreign === '1',
            noteVisible: Boolean(noteEl && style && style.display !== 'none' && noteEl.getBoundingClientRect().width > 0),
            noteText: noteEl ? noteEl.textContent.trim() : '',
          };
        })""", tbl_sel)

    rows_init = read_audit_rows('#t4-tbl')
    assert len(rows_init) >= 2, 'Tabel Audit Skuad Senior (<2 baris)'
    assert all(
        r['noteVisible'] and (('ASING' if r['foreign'] else 'LOKAL') in r['noteText'])
        for r in rows_init
    ), 'Note Asing/Lokal tidak tampil lengkap pada seluruh baris Audit Skuad Senior'

    page.locator('#t4-tbl th[data-sort-col="potCap"]').click()
    assert 'sort-active' in (page.get_attribute('#t4-tbl th[data-sort-col="potCap"]', 'class') or ''), 'Header potCap tidak aktif setelah diklik'
    pot_desc = [r['potCap'] for r in read_audit_rows('#t4-tbl')]
    assert pot_desc == sorted(pot_desc, reverse=True), f'Sort PotCap DESC gagal: {pot_desc[:8]}'

    page.locator('#t4-tbl th[data-sort-col="potCap"]').click()
    pot_asc = [r['potCap'] for r in read_audit_rows('#t4-tbl')]
    assert pot_asc == sorted(pot_asc), f'Sort PotCap ASC gagal: {pot_asc[:8]}'

    page.locator('#t4-tbl th[data-sort-col="force"]').click()
    assert 'sort-active' in (page.get_attribute('#t4-tbl th[data-sort-col="force"]', 'class') or ''), 'Header force tidak aktif setelah diklik'
    f_desc = [r['force'] for r in read_audit_rows('#t4-tbl')]
    assert f_desc == sorted(f_desc, reverse=True), f'Sort Force DESC gagal: {f_desc[:8]}'

    page.locator('#t4-tbl th[data-sort-col="force"]').click()
    f_asc = [r['force'] for r in read_audit_rows('#t4-tbl')]
    assert f_asc == sorted(f_asc), f'Sort Force ASC gagal: {f_asc[:8]}'

    page.locator('#t4-tbl th[data-sort-col="force"]').click()

    expected_counts = page.evaluate("() => ({ total: (D.roster || []).length, foreign: D.meta.foreignCountSquad || 0 })")
    page.evaluate("() => { setRosterQuickFilter('FOREIGN'); }")
    f_rows = read_audit_rows('#t4-tbl')
    assert len(f_rows) == expected_counts['foreign'] and all(r['foreign'] for r in f_rows), 'Filter FOREIGN mismatch'
    page.evaluate("() => { setRosterQuickFilter('LOCAL'); }")
    l_rows = read_audit_rows('#t4-tbl')
    assert len(l_rows) == (expected_counts['total'] - expected_counts['foreign']) and all(not r['foreign'] for r in l_rows), 'Filter LOCAL mismatch'
    page.evaluate("() => { setRosterQuickFilter('ALL'); }")

    page.evaluate("() => { goToView('t3', 't3-bteam'); }")
    b_rows = read_audit_rows('#t3b-tbl')
    if len(b_rows) >= 2:
        assert all(
            r['noteVisible'] and (('ASING' if r['foreign'] else 'LOKAL') in r['noteText'])
            for r in b_rows
        ), 'Note Asing/Lokal tidak tampil lengkap pada Audit Tim B'
        page.locator('#t3b-tbl th[data-sort-col="potCap"]').click()
        bp_desc = [r['potCap'] for r in read_audit_rows('#t3b-tbl')]
        assert bp_desc == sorted(bp_desc, reverse=True), f'Tim B Sort PotCap DESC gagal: {bp_desc[:8]}'
        page.locator('#t3b-tbl th[data-sort-col="potCap"]').click()
        bp_asc = [r['potCap'] for r in read_audit_rows('#t3b-tbl')]
        assert bp_asc == sorted(bp_asc), f'Tim B Sort PotCap ASC gagal: {bp_asc[:8]}'
        page.locator('#t3b-tbl th[data-sort-col="force"]').click()
        bf_desc = [r['force'] for r in read_audit_rows('#t3b-tbl')]
        assert bf_desc == sorted(bf_desc, reverse=True), f'Tim B Sort Force DESC gagal: {bf_desc[:8]}'
        has_bsetup_xi = page.evaluate("() => Boolean(D.bTeamInfo && D.bTeamInfo.bSetup && D.bTeamInfo.bSetup.xiCount > 0)")
        if has_bsetup_xi:
            bteam_txt = page.text_content('#t3b-tbl') or ''
            assert 'XI B' in bteam_txt, 'Badge XI B dari save.bSetup tidak tampil di Audit Tim B'

    # 2. Tier 2 Controls Spot-Check
    page.evaluate("() => { goToView('t6', 't6-tel'); }")
    tel_txt = page.text_content('#t6-tel-wrap') or ''
    assert len(tel_txt.strip()) > 30, 'Forensik Laga (t6-tel) kosong'
    musim_btn = page.locator('#t6-tel-wrap button:has-text("Musim")').first
    if page.locator('#t6-tel-wrap button:has-text("Musim")').count() > 0 and musim_btn.is_enabled():
        musim_btn.click()

    page.evaluate("() => { goToView('t5', 't5-ov'); }")
    assert len((page.text_content('#t6-calendar-12m') or '').strip()) > 20, 'Kalender 12M kosong'
    t6_debt_txt = (page.text_content('#t6-debt-room-badge') or '').strip()
    assert ('Sisa' in t6_debt_txt) or ('BAN' in t6_debt_txt), f'Badge Plafon Cicilan Tab 5A tidak tampil: {t6_debt_txt}'
    has_upfront_sp = page.evaluate("() => Number((D.finance && D.finance.estUpfrontSponsorMonthly) || 0) > 0")
    if has_upfront_sp:
        eff_txt = (page.text_content('#t6-eff-net-pill') or '').strip()
        assert 'Net Efektif' in eff_txt, f'Pill Net Efektif amortisasi sponsor tidak tampil: {eff_txt}'

    # v8.9.4: War Room Buff Morale (Bicho #22238) + Transfer Debt Room Badge (#21652/#21653)
    page.evaluate("() => { goToView('t2'); }")
    morale_txt = (page.text_content('#wr-morale-box') or '').strip()
    assert 'Buff Morale' in morale_txt and 'MID' in morale_txt, f'Kartu Buff Morale War Room tidak tampil: {morale_txt[:120]}'
    page.locator('#wr-morale-win').click()
    assert page.locator('#wr-morale-delta').count() > 0, 'Simulasi WinGlow tidak menampilkan #wr-morale-delta'
    page.locator('#wr-morale-miss').click()
    miss_delta_txt = (page.text_content('#wr-morale-delta') or '').strip()
    assert 'ΔMID' in miss_delta_txt, f'Simulasi MissGlow tidak memperbarui #wr-morale-delta: {miss_delta_txt}'
    page.locator('#wr-morale-auto').click()

    page.evaluate("() => { goToView('t4', 't4-bp'); }")
    bp_debt_txt = (page.text_content('#t7-debt-room-badge') or '').strip()
    assert 'Sisa Plafon Cicilan' in bp_debt_txt, f'Badge Sisa Plafon Cicilan di Tab 4A tidak tampil: {bp_debt_txt}'

    # v8.10.0: Filter Lokal/Asing di Gratis/Diskon, Peminat di Jual Skuad, & Mini Kalkulator Drawer
    page.evaluate("() => { setBlueprintTab('BARGAIN'); }")
    assert page.locator('#t7-bargain-origin-bar').count() > 0, 'Filter Lokal/Asing Gratis/Diskon tidak tampil'
    page.evaluate("() => { setBargainOrigin('LOCAL'); setBargainOrigin('ALL'); setBlueprintTab('SELL'); }")
    sell_hdr = (page.text_content('#t7-blueprint') or '')
    assert 'Peminat' in sell_hdr, 'Kolom Peminat di Tab 4A Jual Skuad tidak tampil'
    page.evaluate("() => { setBlueprintTab('UPGRADE'); }")

    first_pid = page.evaluate("() => (D.roster && D.roster[0] && D.roster[0].id) || ''")
    assert first_pid, 'Roster kosong untuk uji Player Drawer'
    page.evaluate("(pid) => { openPlayerDrawer('roster', pid); }", first_pid)
    assert page.locator('#drw-buyer-demand').count() > 0, 'Badge Minat Pasar tidak tampil di Player Drawer'
    sell_ceil_txt = (page.text_content('#drw-sell-ceiling') or '').strip()
    assert '1.10x' in sell_ceil_txt or 'Terkunci' in sell_ceil_txt or 'pinjaman' in sell_ceil_txt, f'Batas Harga Jual 1.10x tidak tampil di Player Drawer: {sell_ceil_txt}'
    page.fill('#drw-ctr-inp', '1000')
    ctr_out = (page.text_content('#drw-ctr-out') or '')
    assert '1.400 K' in ctr_out or '1,400 K' in ctr_out, f'Mini Kalkulator Counter Drawer tidak menghitung 1.40x: {ctr_out}'
    page.evaluate("() => { closePlayerDrawer(); }")

    # v8.10.2: Klausul Rilis regional di Scout Drawer & DP 25% Cicilan di Radar Olheiro da Base
    scout_pid = page.evaluate("""() => {
      const row = (D.scoutPool || []).find(r => r && r[13] > 0 && r[16] && r[16] !== 'Free Agent' && !String(r[18] || '').includes('FREE'));
      return row ? row[19] : '';
    }""")
    if scout_pid:
        page.evaluate("(pid) => { openPlayerDrawer('scout', pid); }", scout_pid)
        rc_txt = (page.text_content('#drw-release-clause') or '').strip()
        assert 'Klausul Rilis' in rc_txt and ('1.5x' in rc_txt or '2.0x' in rc_txt or '3.0x' in rc_txt), f'Klausul Rilis regional tidak tampil di Scout Drawer: {rc_txt}'
        page.evaluate("() => { closePlayerDrawer(); }")

    has_rossi = page.evaluate("() => (D.scoutPool || []).some(r => r && r[19] === 'pl-flarj-0')")
    if has_rossi:
        page.evaluate("() => { openSearch(); }")
        page.fill('#qs-input', 'Agustin rossi')
        qs_txt = (page.text_content('#qs-results') or '')
        assert 'Rossi' in qs_txt, f'Quick Search accent-folded tidak menemukan Agustin Rossi: {qs_txt}'
        page.evaluate("() => { closeSearch(); }")

    # v8.20.0: Filter Bosman tunggal (Contract <=6 bln) & posisi asli Samuel Lino PE (LW)
    page.evaluate("() => { goToView('t4', 't4-exp'); applyScoutPreset('BOSMAN'); }")
    chip_txts = page.evaluate("() => Array.from(document.querySelectorAll('#t4-preset-chips button')).map(b => b.textContent.trim())")
    assert len([c for c in chip_txts if 'Bosman' in c or '180h' in c]) == 1, f'Harus ada tepat 1 filter Bosman di Explorer: {chip_txts}'
    bos_check = page.evaluate("""() => {
      const items = getFilteredScout();
      const byId = id => items.find(it => it && it.r && it.r[19] === id);
      const lino = byId('pl-flarj-6');
      const linoAll = (D.scoutPool || []).find(r => r && r[19] === 'pl-flarj-6');
      return {
        count: items.length,
        week: (D.meta && D.meta.week) || 0,
        date: (D.meta && D.meta.currentDate) || '',
        window: (D.meta && D.meta.preContractStatus) || {},
        linoAllPos: linoAll ? linoAll[1] : null,
        linoPos: lino ? lino.r[1] : null,
        hasLino: Boolean(lino),
        hasGiay: Boolean(byId('pl-palmeiras-8')),
        hasRossi: Boolean(byId('pl-flarj-0')),
        hasAngulo: Boolean(byId('pl-penarol-uru-13')),
        hasSatpaev: Boolean(byId('pl-burnley-ing-14')),
      };
    }""")
    if bos_check['linoAllPos']:
        assert bos_check['linoAllPos'] == 'PE', f"Samuel Lino harus bertipe posisi PE (LW): {bos_check['linoAllPos']}"
    if (has_rossi and bos_check['date'].startswith('2027-12-21')
            and not bos_check['window'].get('open') and bos_check['window'].get('openAnyNonSplit')):
        assert bos_check['hasLino'] and bos_check['linoPos'] == 'PE', f"Samuel Lino harus tampil PE (LW) di filter Bosman: {bos_check}"
        assert bos_check['hasGiay'] and bos_check['hasRossi'] and bos_check['hasAngulo'], f"Giay/Rossi/Angulo harus tampil di filter Bosman: {bos_check}"
        assert not bos_check['hasSatpaev'], f"Dastan Satpaev tidak boleh tampil di filter Bosman (window EN belum buka): {bos_check}"
    page.evaluate("() => { applyScoutPreset('ALL'); }")

    # Regresi Filter Kaki Both (A) di Pasar Global (#s-foot & #s-foot-mob) + Belanja Pintar (setBpFoot)
    foot_res = page.evaluate("""() => {
      const sel = document.getElementById('s-foot');
      if (!sel) return { ok: false, reason: 'no #s-foot' };
      sel.value = 'A';
      syncScoutDesktopToMob();
      const mobVal = (document.getElementById('s-foot-mob') || {}).value;
      const items = getFilteredScout();
      const allBoth = items.every(it => it && it.r && (it.r[3] === 'A' || it.r[3] === 'B'));
      sel.value = '';
      syncScoutDesktopToMob();
      renderScout();
      goToView('t4', 't4-bp');
      setBpFoot('A');
      const bpTxt = (document.getElementById('t7-blueprint') || {}).textContent || '';
      const bpBar = (document.getElementById('t7-bp-foot-bar') || {}).textContent || '';
      toggleBpSkill('PAS');
      const bpSkBar = (document.getElementById('t7-bp-skill-bar') || {}).textContent || '';
      const bpSkTxt = (document.getElementById('t7-blueprint') || {}).textContent || '';
      toggleBpSkill('');
      setBpFoot('');
      goToView('t4', 't4-exp');
      toggleScoutSkill('PAS');
      toggleScoutSkill('CRS');
      const skItems = getFilteredScout();
      const allPasCrs = skItems.every(it => {
        const s = [fmtSkill(it.r[8]), fmtSkill(it.r[9])];
        return s.includes('PAS') && s.includes('CRS');
      });
      toggleScoutSkill('');
      return { ok: true, mobVal, count: items.length, allBoth, hasBar: bpBar.includes('Both'), hasBp: bpTxt.length > 0, hasSkBar: bpSkBar.includes('PAS'), hasBpSk: bpSkTxt.length > 0, skCnt: skItems.length, allPasCrs };
    }""")
    assert foot_res.get('ok') and foot_res.get('mobVal') == 'A' and foot_res.get('count', 0) > 0 and foot_res.get('allBoth'), f'Filter Kaki Both (A) gagal di Pasar Global: {foot_res}'
    assert foot_res.get('hasBar') and foot_res.get('hasBp'), f'Filter Kaki di Belanja Pintar gagal tampil: {foot_res}'
    assert foot_res.get('hasSkBar') and foot_res.get('skCnt', 0) > 0 and foot_res.get('allPasCrs'), f'Filter Skill PAS+CRS gagal: {foot_res}'

    page.evaluate("() => { goToView('t3', 't3-acad'); }")
    if page.locator('#t5-yscout-box table').count() > 0:
        ys_txt = (page.text_content('#t5-yscout-box') or '')
        assert 'DP 25%' in ys_txt, 'Keterangan Cicilan DP 25% tidak tampil di Radar Olheiro da Base'

    page.evaluate("() => { goToView('t5', 't5-tkt'); }")
    if page.locator('#t6-preset-audit button:has-text("Tes")').count() > 0:
        page.locator('#t6-preset-audit button:has-text("Tes")').first.click()

    page.evaluate("() => { goToView('t4', 't4-cart'); }")
    cart_debt_txt = (page.text_content('#t7-cart-debt-badge') or '').strip()
    assert 'Plafon Cicilan' in cart_debt_txt or 'Cicil DP 25%' in cart_debt_txt, f'Badge Plafon Cicilan Cart tidak tampil: {cart_debt_txt}'
    if page.locator('#t7-bteam-pick option').count() > 1:
        b_opt = page.evaluate("() => document.getElementById('t7-bteam-pick').options[0].value")
        page.select_option('#t7-bteam-pick', b_opt)
        page.evaluate("() => addBTeamSelectToCart()")
        assert page.locator('#t7-whatif-sim').count() > 0, 'What-If Simulator tidak tampil'

    page.evaluate("() => { goToView('t6', 't6-ext'); }")
    if page.locator('#nat-warroom-box').count() > 0:
        before_wr = page.text_content('#nat-wr-win-badge') or ''
        page.locator('#nat-warroom-box button:has-text("Optimal Call-Up")').click()
        after_wr = page.text_content('#nat-wr-win-badge') or ''
        assert len(before_wr) > 0 and len(after_wr) > 0, 'Timnas War Room badge kosong'

    # 3. Tier 3 Multi-Save IndexedDB Seed + Reload Flow ("Apa yang Berubah?")
    cur_date = page.evaluate("() => window.D.meta.currentDate")
    prev_date = shift_iso_date(cur_date, -28)
    seeded = page.evaluate("""async (prevD) => {
      const hist = (await window.LFStorage.getHistory()) || {};
      const uid = window.D.meta.userId;
      const curD = window.D.meta.currentDate;
      const curSnap = hist[uid] && hist[uid][curD];
      if (!curSnap) return false;
      const oldSnap = JSON.parse(JSON.stringify(curSnap));
      oldSnap.budget = (oldSnap.budget || 0) - 2500000;
      oldSnap.bestXiAvg = Number(((oldSnap.bestXiAvg || 50) - 0.6).toFixed(2));
      const wkId = window.D.progression && window.D.progression.wonderkids && window.D.progression.wonderkids[0] && window.D.progression.wonderkids[0].id;
      if (wkId && oldSnap.players && oldSnap.players[wkId]) {
        oldSnap.players[wkId].force = Math.max(1, oldSnap.players[wkId].force - 1);
        oldSnap.players[wkId].gf = 0.15;
      }
      hist[uid][prevD] = oldSnap;
      await window.LFStorage.saveHistory(hist);
      return true;
    }""", prev_date)
    assert seeded, 'Gagal menulis snapshot sintetis ke LFStorage'

    page.evaluate("() => { LFApp.openSavePicker(); }")
    page.wait_for_selector('#webapp-loader-screen:not(.app-hidden)', timeout=5000)
    load_save_on_page(page, save_path)

    page.evaluate("() => { goToView('t1'); }")
    wn_txt = page.text_content('#t1-whats-new') or ''
    assert 'Apa yang Berubah' in wn_txt and prev_date in wn_txt, f'Kartu What\'s New tidak tampil benar: {wn_txt[:120]}'

    page.evaluate("() => { goToView('t3', 't3-train'); }")
    trk_txt = page.text_content('#t3-growth-tracker') or ''
    assert '2 Snapshot' in trk_txt, f'Wonderkid tracker tidak menampilkan 2 Snapshot: {trk_txt[:120]}'

    page.evaluate("() => { goToView('t1'); dismissWhatsNew(); }")
    wn_after_dismiss = (page.text_content('#t1-whats-new') or '').strip()
    assert wn_after_dismiss == '', 'dismissWhatsNew gagal menutup #t1-whats-new'

    assert errors == [], f'Desktop console/page errors: {errors}'
    print(f'  Desktop (1280x800) PASS: {hdr_badge} | Multi-save & Wonderkid SVG verified | 0 errors.')
    ctx.close()


def run_mobile_checks(browser, url, save_path, expected_ver):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))

    page.goto(url, wait_until='domcontentloaded')
    load_save_on_page(page, save_path)

    hdr_badge = page.text_content('#hdr-badge') or ''
    assert expected_ver in hdr_badge, f'Mobile header badge tidak {expected_ver}: {hdr_badge}'

    views = [
        ('t1', None), ('t2', None),
        ('t3', 't3-xi'), ('t3', 't3-squad'), ('t3', 't3-train'), ('t3', 't3-acad'), ('t3', 't3-bteam'),
        ('t4', 't4-bp'), ('t4', 't4-exp'), ('t4', 't4-short'), ('t4', 't4-cart'),
        ('t5', 't5-ov'), ('t5', 't5-tkt'), ('t5', 't5-shop'), ('t5', 't5-roi'),
        ('t6', 't6-lg'), ('t6', 't6-tel'), ('t6', 't6-calc'), ('t6', 't6-ext'),
    ]

    max_overflow = 0
    overflows = []
    for tab, sub in views:
        page.evaluate("([t, s]) => { if (s) goToView(t, s); else goToView(t); }", [tab, sub])
        ov = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
        if ov > max_overflow:
            max_overflow = ov
        if ov > 0:
            overflows.append((sub or tab, ov))

    # Cek global .col-hide-mob berfungsi di luar War Room, Skill Stack selalu tampil di HP, & toggle Semua Kolom aman 0px overflow
    page.evaluate("() => { goToView('t3', 't3-squad'); }")
    senior_stack_vis = page.evaluate("() => { const th = document.querySelector('#t4-tbl th[data-sort-col=\"stackPct\"]'); return Boolean(th && getComputedStyle(th).display !== 'none'); }")
    assert senior_stack_vis, 'Kolom Skill Stack di Audit Skuad Senior harus terlihat di Mobile'

    page.evaluate("() => { goToView('t3', 't3-bteam'); }")
    if page.locator('#t3b-tbl th[data-sort-col="stackPct"]').count() > 0:
        bteam_stack_vis = page.evaluate("() => { const th = document.querySelector('#t3b-tbl th[data-sort-col=\"stackPct\"]'); return Boolean(th && getComputedStyle(th).display !== 'none'); }")
        assert bteam_stack_vis, 'Kolom Skill Stack di Audit Tim B harus terlihat di Mobile'
        hidden_bteam = page.evaluate("() => Array.from(document.querySelectorAll('#t3b-tbl .col-hide-mob')).every(el => getComputedStyle(el).display === 'none')")
        assert hidden_bteam, 'Global .col-hide-mob tidak menyembunyikan kolom sekunder di Mobile'

        page.locator('#t3b-cols-btn').click()
        shown_bteam = page.evaluate("() => Array.from(document.querySelectorAll('#t3b-tbl .col-hide-mob')).every(el => getComputedStyle(el).display === 'table-cell')")
        assert shown_bteam, 'Tombol Semua Kolom tidak menampilkan kolom .col-hide-mob di Mobile'
        ov_all_cols = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
        assert ov_all_cols == 0, f'Mode Semua Kolom Tim B menyebabkan overflow dokumen {ov_all_cols}px'
        page.locator('#t3b-cols-btn').click()

    page.evaluate("() => { goToView('t2'); document.getElementById('wr-cond-details').setAttribute('open',''); }")
    small_t2_btns = page.evaluate("""() => {
      const ids = ['#wr-cond-auto', '#wr-ref-strict', '#wr-w-clear'];
      return ids.filter(sel => {
        const el = document.querySelector(sel);
        return el && el.getBoundingClientRect().height < 32;
      });
    }""")
    assert small_t2_btns == [], f'Tombol War Room Mobile terlalu kecil (<32px): {small_t2_btns}'

    assert not overflows, f'Mobile horizontal overflow ditemukan: {overflows}'
    assert errors == [], f'Mobile console/page errors: {errors}'
    print(f'  Mobile (390x844) PASS: {len(views)}/19 view | maxOverflowPx={max_overflow} | 0 errors.')
    ctx.close()


def launch_chromium(p):
    try:
        return p.chromium.launch(headless=True)
    except Exception:
        local_app = os.environ.get('LOCALAPPDATA', '')
        ms_pw = os.path.join(local_app, 'ms-playwright')
        if os.path.isdir(ms_pw):
            for entry in sorted(os.listdir(ms_pw), reverse=True):
                if not entry.startswith('chromium'):
                    continue
                for sub in (
                    ('chrome-win64', 'chrome.exe'),
                    ('chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
                    ('chrome-linux', 'chrome'),
                ):
                    cand = os.path.join(ms_pw, entry, *sub)
                    if os.path.isfile(cand):
                        return p.chromium.launch(headless=True, executable_path=cand)
        for chan in ('msedge', 'chrome'):
            try:
                return p.chromium.launch(headless=True, channel=chan)
            except Exception:
                pass
        raise


def main():
    save_arg = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(REPO_ROOT, '..', 'ligafoot_slot1.ligafoot'))
    save_path = os.path.abspath(save_arg)
    if not os.path.isfile(save_path):
        raise FileNotFoundError(f'Save file tidak ditemukan: {save_path}')

    expected_ver = read_expected_version()
    srv, port = start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as p:
            browser = launch_chromium(p)
            try:
                run_ota_cache_migration_check(browser, url)
                run_drive_timeout_check(browser, url)
                run_desktop_checks(browser, url, save_path, expected_ver)
                run_mobile_checks(browser, url, save_path, expected_ver)
            finally:
                browser.close()
    finally:
        srv.shutdown()
        srv.server_close()


if __name__ == '__main__':
    main()
