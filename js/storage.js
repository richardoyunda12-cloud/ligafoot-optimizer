/**
 * LigaFoot Optimizer Web App — storage.js
 * Penyimpanan lokal persisten di browser HP/PC (IndexedDB + fallback memori):
 *   1. Cache `static_db` (unduh static_db.min.json.gz 1x saja -> offline selamanya!)
 *   2. Simpan hasil dashboard terakhir (`last_dashboard`) agar buka ulang instan.
 *   3. Simpan `history_snapshots` untuk Delta Tracker antar-save di HP.
 *   4. Helper baca file `.ligafoot` & ekstrak `.gz` memakai DecompressionStream native.
 */
(function (root) {
  'use strict';

  const DB_NAME = 'LigaFootOptimizerDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv';

  const KEYS = {
    OTA_ID: '01a273a4-f129-7461-8154-e25579ccada1',
    DB_ID: '01a273a4-db27',
    STATIC_DB: 'static_db_v27',
    STATIC_DB_META: 'static_db_meta_v27',
    LAST_DASHBOARD: 'last_dashboard_v34',
    HISTORY: 'history_snapshots_v1',
  };

  // Fallback memori apabila IndexedDB diblokir (mode private ketat / Node.js)
  const memStore = new Map();
  let dbPromise = null;

  function hasIndexedDB() {
    try {
      return typeof indexedDB !== 'undefined' && indexedDB !== null;
    } catch (_) {
      return false;
    }
  }

  function openDb() {
    if (!hasIndexedDB()) return Promise.resolve(null);
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = (ev) => resolve(ev.target.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function idbGet(key) {
    const db = await openDb();
    if (!db) return memStore.has(key) ? memStore.get(key) : null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
        req.onerror = () => resolve(memStore.has(key) ? memStore.get(key) : null);
      } catch (_) {
        resolve(memStore.has(key) ? memStore.get(key) : null);
      }
    });
  }

  async function idbSet(key, val) {
    memStore.set(key, val);
    const db = await openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function idbDel(key) {
    memStore.delete(key);
    const db = await openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  /**
   * Ekstrak ArrayBuffer Gzip menjadi objek JSON menggunakan API native browser
   * (`DecompressionStream('gzip')`) tanpa library eksternal.
   */
  async function decompressGzipToJson(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
    if (!isGzip) {
      const text = new TextDecoder('utf-8').decode(bytes);
      return JSON.parse(text);
    }
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser tidak mendukung DecompressionStream(gzip). Gunakan Chrome/Edge/Safari versi terbaru.');
    }
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }

  async function idbAllKeys() {
    const db = await openDb();
    if (!db) return Array.from(memStore.keys());
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        if (typeof store.getAllKeys === 'function') {
          const req = store.getAllKeys();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve(Array.from(memStore.keys()));
        } else {
          resolve(Array.from(memStore.keys()));
        }
      } catch (_) {
        resolve(Array.from(memStore.keys()));
      }
    });
  }

  async function cleanupStaleCaches(preserveHistory = true) {
    const allKeys = await idbAllKeys();
    const keep = new Set([KEYS.STATIC_DB, KEYS.STATIC_DB_META, KEYS.LAST_DASHBOARD]);
    if (preserveHistory) keep.add(KEYS.HISTORY);
    let deleted = 0;
    for (const k of allKeys) {
      const sk = String(k || '');
      if (keep.has(sk)) continue;
      if (/^(static_db|static_db_meta|last_dashboard)_v\d+$/.test(sk)) {
        await idbDel(sk);
        deleted++;
      }
    }
    return deleted;
  }

  async function saveStaticDb(dbObj, meta = {}) {
    const playersCnt = dbObj && dbObj.players ? Object.keys(dbObj.players).length : 0;
    const clubsCnt = dbObj && dbObj.clubs ? Object.keys(dbObj.clubs).length : 0;
    const metaPayload = {
      playersCount: playersCnt,
      clubsCount: clubsCnt,
      savedAt: new Date().toISOString(),
      source: meta.source || 'network',
      version: meta.version || 'v1',
      otaId: meta.otaId || (dbObj && dbObj.otaId) || KEYS.OTA_ID,
      dbId: meta.dbId || (dbObj && dbObj.dbId) || KEYS.DB_ID,
    };
    await idbSet(KEYS.STATIC_DB, dbObj);
    await idbSet(KEYS.STATIC_DB_META, metaPayload);
    return metaPayload;
  }

  async function getStaticDb() {
    return idbGet(KEYS.STATIC_DB);
  }

  async function getStaticDbMeta() {
    return idbGet(KEYS.STATIC_DB_META);
  }

  /**
   * Muat Static DB: cek cache IndexedDB + kecocokan identitas OTA/DB terlebih dahulu;
   * jika kosong atau berasal dari OTA/DB lama, unduh ulang dari server agar tidak memakai DB basi.
   */
  async function ensureStaticDb(url = 'data/static_db.min.json.gz', onProgress = null, forceRefresh = false) {
    const prog = (msg) => { if (typeof onProgress === 'function') onProgress(msg); };
    let staleCached = null;
    let staleMeta = null;
    if (!forceRefresh) {
      const cached = await getStaticDb();
      if (cached && cached.players && Object.keys(cached.players).length > 0) {
        const meta = await getStaticDbMeta();
        const metaOta = (meta && meta.otaId) || '';
        const dbOta = cached.otaId || '';
        const otaMatch = metaOta === KEYS.OTA_ID && (!dbOta || dbOta === KEYS.OTA_ID);
        const dbIdMatch = Boolean(meta && meta.dbId === KEYS.DB_ID);
        if (otaMatch && dbIdMatch) {
          await cleanupStaleCaches(true);
          prog(`Database statis siap dari cache lokal (${(meta && meta.playersCount) || Object.keys(cached.players).length} pemain · OTA ${KEYS.OTA_ID.slice(0, 8)}).`);
          return { db: cached, meta, fromCache: true };
        }
        staleCached = cached;
        staleMeta = meta;
        prog('Terdeteksi cache database OTA lama — memperbarui database terbaru...');
      }
    }

    await cleanupStaleCaches(true);
    prog('Mengunduh database statis terbaru (~2–3 MB)...');
    let resp;
    try {
      resp = await fetch(url, { cache: 'no-cache' });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} saat mengunduh ${url}`);
      }
    } catch (netErr) {
      if (staleCached) {
        prog('⚠️ Offline saat pembaruan DB — memakai sementara cache lama hingga terhubung internet.');
        return { db: staleCached, meta: { ...(staleMeta || {}), staleFallback: true }, fromCache: true, staleFallback: true };
      }
      throw netErr;
    }
    const buf = await resp.arrayBuffer();
    prog('Mengekstrak database statis di browser...');
    const dbObj = await decompressGzipToJson(buf);
    if (dbObj && dbObj.otaId && dbObj.otaId !== KEYS.OTA_ID) {
      console.warn('[LFStorage] otaId payload DB tidak sama dengan KEYS.OTA_ID:', dbObj.otaId, KEYS.OTA_ID);
    }
    prog('Menyimpan cache database ke IndexedDB HP...');
    const meta = await saveStaticDb(dbObj, {
      source: url,
      otaId: (dbObj && dbObj.otaId) || KEYS.OTA_ID,
      dbId: (dbObj && dbObj.dbId) || KEYS.DB_ID,
    });
    return { db: dbObj, meta, fromCache: false };
  }

  async function loadStaticDbFromFile(file, onProgress = null) {
    const prog = (msg) => { if (typeof onProgress === 'function') onProgress(msg); };
    if (!file) throw new Error('File database statis belum dipilih.');
    prog(`Membaca ${file.name}...`);
    const buf = await file.arrayBuffer();
    const dbObj = await decompressGzipToJson(buf);
    if (!dbObj || !dbObj.players) {
      throw new Error('Format database statis tidak valid (key "players" tidak ditemukan).');
    }
    const meta = await saveStaticDb(dbObj, { source: `file:${file.name}` });
    return { db: dbObj, meta };
  }

  async function readSaveFile(file, onProgress = null) {
    const prog = (msg) => { if (typeof onProgress === 'function') onProgress(msg); };
    if (!file) throw new Error('File save .ligafoot belum dipilih.');
    prog(`Membaca ${(file.size / (1024 * 1024)).toFixed(2)} MB (${file.name})...`);
    let parsed;
    try {
      if (typeof file.arrayBuffer === 'function') {
        const buf = await file.arrayBuffer();
        prog('Mem-parse JSON save LigaFoot...');
        parsed = await decompressGzipToJson(buf);
      } else {
        const text = await file.text();
        prog('Mem-parse JSON save LigaFoot...');
        parsed = JSON.parse(text);
      }
    } catch (err) {
      throw new Error(`File bukan JSON LigaFoot yang valid (${err.message}). Pastikan memilih file .ligafoot hasil Export Save.`);
    }
    if (!parsed || !parsed.userTeamId || !parsed.compactTeams) {
      throw new Error('Struktur save LigaFoot tidak lengkap (userTeamId / compactTeams tidak ditemukan).');
    }
    return parsed;
  }

  async function saveLastDashboard(dataObj, fileMeta = {}) {
    return idbSet(KEYS.LAST_DASHBOARD, {
      data: dataObj,
      fileName: fileMeta.fileName || 'ligafoot_slot1.ligafoot',
      source: fileMeta.source || 'local',
      gdriveMeta: fileMeta.gdriveMeta || null,
      otaId: fileMeta.otaId || KEYS.OTA_ID,
      dbKey: KEYS.STATIC_DB,
      appVersion: (dataObj && dataObj.meta && dataObj.meta.version) || '',
      savedAt: new Date().toISOString(),
    });
  }

  async function getLastDashboard(expectedOtaId = KEYS.OTA_ID) {
    const rec = await idbGet(KEYS.LAST_DASHBOARD);
    if (!rec || !rec.data) return null;
    if (expectedOtaId && (rec.otaId !== expectedOtaId || rec.dbKey !== KEYS.STATIC_DB)) {
      await idbDel(KEYS.LAST_DASHBOARD);
      return null;
    }
    return rec;
  }

  async function clearLastDashboard() {
    return idbDel(KEYS.LAST_DASHBOARD);
  }

  async function getHistory() {
    const h = await idbGet(KEYS.HISTORY);
    if (h && typeof h === 'object') return h;
    try {
      const ls = typeof localStorage !== 'undefined' && localStorage.getItem(KEYS.HISTORY);
      if (ls) return JSON.parse(ls);
    } catch (_) {}
    return {};
  }

  async function saveHistory(histObj) {
    const ok = await idbSet(KEYS.HISTORY, histObj);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(KEYS.HISTORY, JSON.stringify(histObj));
      }
    } catch (_) {}
    return ok;
  }

  async function clearAllCache() {
    await idbDel(KEYS.STATIC_DB);
    await idbDel(KEYS.STATIC_DB_META);
    await idbDel(KEYS.LAST_DASHBOARD);
    await cleanupStaleCaches(true);
  }

  root.LFStorage = {
    KEYS,
    hasIndexedDB,
    decompressGzipToJson,
    cleanupStaleCaches,
    saveStaticDb,
    getStaticDb,
    getStaticDbMeta,
    ensureStaticDb,
    loadStaticDbFromFile,
    readSaveFile,
    saveLastDashboard,
    getLastDashboard,
    clearLastDashboard,
    getHistory,
    saveHistory,
    clearAllCache,
  };
})(typeof window !== 'undefined' ? window : globalThis);
