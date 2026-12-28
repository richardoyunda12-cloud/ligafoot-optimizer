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
    OTA_ID: 'fac5fb1f-2928-4225-a8dc-131e8848398a',
    DB_ID: 'fac5fb1f-db29',
    STATIC_DB: 'static_db_v29',
    STATIC_DB_META: 'static_db_meta_v29',
    LAST_DASHBOARD: 'last_dashboard_v36',
    LAST_DASHBOARD_META: 'last_dashboard_meta_v1',
    SLOT_INDEX: 'slot_dashboard_index_v1',
    SLOT_DASH_PREFIX: 'slot_dashboard_v1_',
    MC_CACHE_PREFIX: 'mc_cache_v1_',
    HISTORY: 'history_snapshots_v1',
  };

  // Fallback memori apabila IndexedDB diblokir (mode private ketat / Node.js)
  const memStore = new Map();
  let dbPromise = null;
  let lastIdbError = null;
  let persistAttempted = false;

  function getLastIdbError() {
    return lastIdbError;
  }

  async function requestPersistentStorage() {
    if (persistAttempted) return null;
    persistAttempted = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
        const already = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : false;
        if (already) return true;
        return await navigator.storage.persist();
      }
    } catch (_) {}
    return null;
  }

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
    if (!db) {
      lastIdbError = { name: 'NoIndexedDB', message: 'IndexedDB tidak tersedia di browser ini.' };
      return false;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => { lastIdbError = null; resolve(true); };
        tx.onerror = () => {
          lastIdbError = tx.error ? { name: tx.error.name, message: tx.error.message } : { name: 'WriteError', message: 'Gagal menulis ke IndexedDB.' };
          resolve(false);
        };
        tx.onabort = () => {
          lastIdbError = tx.error ? { name: tx.error.name, message: tx.error.message } : { name: 'AbortError', message: 'Penyimpanan dibatalkan (kuota penuh atau tab ditutup).' };
          resolve(false);
        };
      } catch (err) {
        lastIdbError = { name: (err && err.name) || 'Exception', message: (err && err.message) || String(err) };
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
        tx.onabort = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  // Separator resmi akhir JSON ekspor web game: ,"historyArchive": (fitImportText #29290 / copyWithHistory #76214)
  const HISTORY_ARCHIVE_MARKER = new Uint8Array([44, 34, 104, 105, 115, 116, 111, 114, 121, 65, 114, 99, 104, 105, 118, 101, 34, 58]);

  function findByteSequence(haystack, needle, fromIdx = 0) {
    const nLen = needle.length;
    const limit = haystack.length - nLen;
    if (limit < fromIdx || nLen === 0) return -1;
    const b0 = needle[0];
    const b1 = nLen > 1 ? needle[1] : 0;
    for (let i = fromIdx; i <= limit; i++) {
      if (haystack[i] !== b0) continue;
      if (nLen > 1 && haystack[i + 1] !== b1) continue;
      let ok = true;
      for (let j = 2; j < nLen; j++) {
        if (haystack[i + j] !== needle[j]) { ok = false; break; }
      }
      if (ok) return i;
    }
    return -1;
  }

  function concatChunksWithCloseBrace(chunks, cutOffset) {
    const out = new Uint8Array(cutOffset + 1);
    let pos = 0;
    for (let i = 0; i < chunks.length && pos < cutOffset; i++) {
      const c = chunks[i];
      const take = Math.min(c.length, cutOffset - pos);
      out.set(take === c.length ? c : c.subarray(0, take), pos);
      pos += take;
    }
    out[cutOffset] = 0x7d; // '}'
    return out;
  }

  function concatAllChunks(chunks, totalBytes) {
    const out = new Uint8Array(totalBytes);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  /**
   * Baca ReadableStream byte JSON secara bertahap.
   * Jika `stripHistoryArchive` aktif, hentikan dekompresi begitu menemukan
   * `,"historyArchive":` yang valid di akhir save (format resmi game) sehingga
   * file ekspor penuh 136 MB+ tidak menghabiskan RAM HP.
   */
  async function streamToJson(readableStream, options = {}) {
    const stripArchive = Boolean(options && options.stripHistoryArchive);
    const onProgress = options && typeof options.onProgress === 'function' ? options.onProgress : null;
    const reader = readableStream.getReader();
    const decoder = new TextDecoder('utf-8');
    const chunks = [];
    let totalBytes = 0;
    const overlapLen = HISTORY_ARCHIVE_MARKER.length - 1;
    let tail = new Uint8Array(0);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.length === 0) continue;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        const prevTotal = totalBytes;
        chunks.push(chunk);
        totalBytes += chunk.length;

        if (stripArchive) {
          let searchBuf;
          let baseOffset;
          if (tail.length > 0) {
            searchBuf = new Uint8Array(tail.length + chunk.length);
            searchBuf.set(tail, 0);
            searchBuf.set(chunk, tail.length);
            baseOffset = prevTotal - tail.length;
          } else {
            searchBuf = chunk;
            baseOffset = prevTotal;
          }
          let from = 0;
          while (true) {
            const idx = findByteSequence(searchBuf, HISTORY_ARCHIVE_MARKER, from);
            if (idx < 0) break;
            const cutOffset = baseOffset + idx;
            try {
              const candidate = concatChunksWithCloseBrace(chunks, cutOffset);
              const parsed = JSON.parse(decoder.decode(candidate));
              if (parsed && typeof parsed === 'object' && parsed.userTeamId && parsed.compactTeams) {
                if (onProgress) onProgress('Melewati historyArchive (mode hemat RAM)...');
                try { await reader.cancel(); } catch (_) {}
                return parsed;
              }
            } catch (_) {
              // False positive di dalam string JSON — lanjut membaca sampai akhir objek.
            }
            from = idx + 1;
          }
          tail = searchBuf.length > overlapLen
            ? searchBuf.slice(searchBuf.length - overlapLen)
            : searchBuf.slice();
        }
      }
    } finally {
      try { reader.releaseLock(); } catch (_) {}
    }

    const fullBytes = concatAllChunks(chunks, totalBytes);
    return JSON.parse(decoder.decode(fullBytes));
  }

  /**
   * Ekstrak ArrayBuffer Gzip menjadi objek JSON menggunakan API native browser
   * (`DecompressionStream('gzip')`) tanpa library eksternal.
   */
  async function decompressGzipToJson(arrayBuffer, options = {}) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (isZip) {
      throw new Error('File ini adalah arsip ZIP (.zip), bukan save .ligafoot / .json.gz. Ekstrak dulu atau pilih file ligafoot_slot1.json.gz.');
    }
    const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
    const stripArchive = Boolean(options && options.stripHistoryArchive);
    if (!isGzip) {
      if (stripArchive) {
        const idx = findByteSequence(bytes, HISTORY_ARCHIVE_MARKER, 0);
        if (idx >= 0) {
          const decoder = new TextDecoder('utf-8');
          let searchFrom = idx;
          while (searchFrom >= 0) {
            try {
              const cand = concatChunksWithCloseBrace([bytes], searchFrom);
              const parsed = JSON.parse(decoder.decode(cand));
              if (parsed && typeof parsed === 'object' && parsed.userTeamId && parsed.compactTeams) {
                if (options.onProgress) options.onProgress('Melewati historyArchive (mode hemat RAM)...');
                return parsed;
              }
            } catch (_) {}
            searchFrom = findByteSequence(bytes, HISTORY_ARCHIVE_MARKER, searchFrom + 1);
          }
        }
      }
      const text = new TextDecoder('utf-8').decode(bytes);
      return JSON.parse(text);
    }
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser tidak mendukung DecompressionStream(gzip). Gunakan Chrome/Edge/Safari versi terbaru.');
    }
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    if (stripArchive) {
      return streamToJson(stream, options);
    }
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
    if (!file) throw new Error('File save .ligafoot / .json.gz belum dipilih.');
    prog(`Membaca ${(file.size / (1024 * 1024)).toFixed(2)} MB (${file.name})...`);
    let parsed;
    try {
      if (typeof file.stream === 'function' && typeof file.slice === 'function') {
        const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        if (magic.length >= 2 && magic[0] === 0x50 && magic[1] === 0x4b) {
          throw new Error('File ini adalah arsip ZIP (.zip), bukan save .ligafoot / .json.gz. Ekstrak dulu atau pilih file ligafoot_slot1.json.gz.');
        }
        const isGzip = magic.length >= 2 && magic[0] === 0x1f && magic[1] === 0x8b;
        prog('Mem-parse JSON save LigaFoot (mode hemat RAM)...');
        if (isGzip) {
          if (typeof DecompressionStream === 'undefined') {
            throw new Error('Browser tidak mendukung DecompressionStream(gzip). Gunakan Chrome/Edge/Safari versi terbaru.');
          }
          const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
          parsed = await streamToJson(stream, { stripHistoryArchive: true, onProgress: prog });
        } else {
          parsed = await streamToJson(file.stream(), { stripHistoryArchive: true, onProgress: prog });
        }
      } else if (typeof file.arrayBuffer === 'function') {
        const buf = await file.arrayBuffer();
        prog('Mem-parse JSON save LigaFoot...');
        parsed = await decompressGzipToJson(buf, { stripHistoryArchive: true, onProgress: prog });
      } else {
        const text = await file.text();
        prog('Mem-parse JSON save LigaFoot...');
        parsed = await decompressGzipToJson(new TextEncoder().encode(text), { stripHistoryArchive: true, onProgress: prog });
      }
    } catch (err) {
      throw new Error(`File bukan JSON LigaFoot yang valid (${err.message}). Pastikan memilih file .ligafoot atau .json.gz hasil Export Save.`);
    }
    if (!parsed || !parsed.userTeamId || !parsed.compactTeams) {
      throw new Error('Struktur save LigaFoot tidak lengkap (userTeamId / compactTeams tidak ditemukan).');
    }
    return parsed;
  }

  function slotKeyFromName(fileName) {
    const raw = String(fileName || '').trim();
    const m = raw.match(/^(?:ligafoot_)?slot\s*([1-9]\d*)(?:[._-]|$)/i);
    if (m) return `slot${m[1]}`;
    return 'local';
  }

  function slotLabelFromKey(slotKey) {
    const m = String(slotKey || '').match(/^slot(\d+)$/i);
    return m ? `Slot ${m[1]}` : 'Lokal';
  }

  async function listCachedSlots() {
    const idx = await idbGet(KEYS.SLOT_INDEX);
    if (!Array.isArray(idx)) return [];
    return idx.slice().sort((a, b) => Date.parse(b.savedAt || 0) - Date.parse(a.savedAt || 0));
  }

  async function saveLastDashboard(dataObj, fileMeta = {}) {
    const fileName = fileMeta.fileName || 'ligafoot_slot1.ligafoot';
    const slotKey = fileMeta.slotKey || slotKeyFromName(fileName);
    const storageKey = `${KEYS.SLOT_DASH_PREFIX}${slotKey}`;
    const savedAt = new Date().toISOString();
    const m = (dataObj && dataObj.meta) || {};
    const rec = {
      data: dataObj,
      slotKey,
      fileName,
      source: fileMeta.source || 'local',
      gdriveMeta: fileMeta.gdriveMeta || null,
      otaId: fileMeta.otaId || KEYS.OTA_ID,
      dbKey: KEYS.STATIC_DB,
      appVersion: m.version || '',
      savedAt,
    };

    let ok = await idbSet(storageKey, rec);
    // Jika kuota penuh, buang 1 slot lama lain lalu coba simpan sekali lagi.
    if (!ok && lastIdbError && /quota/i.test(`${lastIdbError.name} ${lastIdbError.message}`)) {
      const existing = await listCachedSlots();
      const victim = existing.filter(x => x.slotKey !== slotKey).pop();
      if (victim) {
        await idbDel(`${KEYS.SLOT_DASH_PREFIX}${victim.slotKey}`);
        const pruned = existing.filter(x => x.slotKey !== victim.slotKey);
        await idbSet(KEYS.SLOT_INDEX, pruned);
        ok = await idbSet(storageKey, rec);
      }
    }
    if (!ok) return false;

    const entryMeta = {
      slotKey,
      key: storageKey,
      label: slotLabelFromKey(slotKey),
      fileName,
      teamName: m.teamName || 'Klub',
      currentDate: m.currentDate || '-',
      budget: Number(m.budget || 0),
      source: rec.source,
      gdriveMeta: rec.gdriveMeta,
      otaId: rec.otaId,
      dbKey: rec.dbKey,
      savedAt,
    };
    await idbSet(KEYS.LAST_DASHBOARD_META, entryMeta);

    const prevIdx = await listCachedSlots();
    const nextIdx = [entryMeta, ...prevIdx.filter(x => x && x.slotKey !== slotKey)].slice(0, 5);
    await idbSet(KEYS.SLOT_INDEX, nextIdx);
    // Hapus salinan legacy tunggal agar kuota IndexedDB tidak terpakai dua kali
    await idbDel(KEYS.LAST_DASHBOARD);
    return true;
  }

  function markStaleFlag(rec, expectedOtaId) {
    if (!rec || !rec.data) return null;
    const isStale = Boolean(expectedOtaId && (rec.otaId !== expectedOtaId || rec.dbKey !== KEYS.STATIC_DB));
    return isStale ? Object.assign({}, rec, { staleOta: true }) : rec;
  }

  async function getSlotDashboard(slotKey, expectedOtaId = KEYS.OTA_ID) {
    const key = `${KEYS.SLOT_DASH_PREFIX}${slotKey}`;
    const rec = await idbGet(key);
    return markStaleFlag(rec, expectedOtaId);
  }

  async function getLastDashboard(expectedOtaId = KEYS.OTA_ID) {
    const ptr = await idbGet(KEYS.LAST_DASHBOARD_META);
    if (ptr && ptr.key) {
      const rec = await idbGet(ptr.key);
      if (rec && rec.data) return markStaleFlag(rec, expectedOtaId);
    }
    // Fallback migrasi dari key versi lama (jangan dihapus saat OTA berubah!)
    const legacy = await idbGet(KEYS.LAST_DASHBOARD);
    return markStaleFlag(legacy, expectedOtaId);
  }

  async function clearLastDashboard() {
    const idx = await listCachedSlots();
    for (const item of idx) {
      if (item && item.key) await idbDel(item.key);
    }
    await idbDel(KEYS.SLOT_INDEX);
    await idbDel(KEYS.LAST_DASHBOARD_META);
    return idbDel(KEYS.LAST_DASHBOARD);
  }

  async function saveMcCache(kind, cacheSig, payload) {
    if (!kind || !cacheSig || !payload) return false;
    const key = `${KEYS.MC_CACHE_PREFIX}${kind}_${cacheSig}`;
    const ok = await idbSet(key, { kind, cacheSig, savedAt: new Date().toISOString(), payload });
    try {
      const allKeys = await idbAllKeys();
      const samePrefix = allKeys.filter(k => String(k || '').startsWith(`${KEYS.MC_CACHE_PREFIX}${kind}_`) && String(k) !== key);
      if (samePrefix.length > 4) {
        const items = [];
        for (const k of samePrefix) {
          const r = await idbGet(k);
          items.push({ k, ts: r && r.savedAt ? Date.parse(r.savedAt) : 0 });
        }
        items.sort((a, b) => b.ts - a.ts);
        for (const old of items.slice(4)) await idbDel(old.k);
      }
    } catch (_) {}
    return ok;
  }

  async function getMcCache(kind, cacheSig) {
    if (!kind || !cacheSig) return null;
    const rec = await idbGet(`${KEYS.MC_CACHE_PREFIX}${kind}_${cacheSig}`);
    return (rec && rec.payload) ? rec : null;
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
    await clearLastDashboard();
    const allKeys = await idbAllKeys();
    for (const k of allKeys) {
      const sk = String(k || '');
      if (sk.startsWith(KEYS.SLOT_DASH_PREFIX) || sk.startsWith(KEYS.MC_CACHE_PREFIX)) {
        await idbDel(sk);
      }
    }
    await cleanupStaleCaches(true);
  }

  root.LFStorage = {
    KEYS,
    hasIndexedDB,
    getLastIdbError,
    requestPersistentStorage,
    slotKeyFromName,
    slotLabelFromKey,
    listCachedSlots,
    getSlotDashboard,
    saveMcCache,
    getMcCache,
    decompressGzipToJson,
    streamToJson,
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
