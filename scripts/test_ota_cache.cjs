'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

async function main() {
  const events = {}, calls = [], deleted = [];
  let failInstall = true;
  const cache = {
    add: url => failInstall && url === './css/01_base_components.css' ? Promise.reject(new Error('missing shell')) : Promise.resolve(),
    match: url => { calls.push(String(url)); return Promise.resolve(null); },
    put: () => Promise.resolve(),
  };
  const sandbox = {
    self: {location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){},addEventListener:(name,fn)=>{events[name]=fn;}},
    caches: {open: name => { assert(name.includes('-ota-')); return Promise.resolve(cache); },keys:()=>Promise.resolve(['ligafoot-opt-pwa-v8-28-4','other-app-cache']),delete:key=>{deleted.push(key);return Promise.resolve();}},
    fetch: () => Promise.reject(new Error('offline')), URL, Promise,
  };
  vm.runInNewContext(fs.readFileSync(require('path').join(__dirname,'../sw.js'),'utf8'),sandbox);
  let pending;
  events.install({waitUntil:p=>{pending=p;}});
  await assert.rejects(pending, /missing shell/);
  failInstall = false;
  events.install({waitUntil:p=>{pending=p;}});
  await pending;
  events.activate({waitUntil:p=>{pending=p;}});
  await pending;
  assert.deepStrictEqual(deleted, ['ligafoot-opt-pwa-v8-28-4']);
  let response;
  events.fetch({request:{method:'GET',url:'https://example.test/js/storage.js',mode:'cors'},respondWith:p=>{response=p;},waitUntil() {}});
  assert.strictEqual(await response, null);
  assert.strictEqual(calls.length,1, 'missing script must not fall back to index.html');
  const storage = fs.readFileSync(require('path').join(__dirname,'../js/storage.js'),'utf8');
  const dbVersion = Number(storage.match(/STATIC_DB:\s*'static_db_v(\d+)'/)[1]);
  const metaVersion = Number(storage.match(/STATIC_DB_META:\s*'static_db_meta_v(\d+)'/)[1]);
  const dashVersion = Number(storage.match(/LAST_DASHBOARD:\s*'last_dashboard_v(\d+)'/)[1]);
  assert(dbVersion >= 25 && dbVersion === metaVersion && dashVersion >= 31);

  // Verify OTA_ID & DB_ID identity checks in storage.js reject stale same-key DB & dashboard caches
  const freshPayload = JSON.stringify({ v: 2, otaId: null, clubs: { c1: ['C1'] }, players: { fresh: ['Fresh'] } });
  let fetchCount = 0;
  const stBox = {
    URL, Promise, TextDecoder,
    Response: class { constructor(s) { this._s = s; } async text() { return this._s; } },
    fetch: async () => {
      fetchCount++;
      const bytes = new TextEncoder().encode(freshPayload);
      return { ok: true, arrayBuffer: async () => bytes.buffer };
    },
  };
  stBox.window = stBox;
  vm.runInContext(storage, vm.createContext(stBox));
  const ST = stBox.LFStorage;
  assert(ST.KEYS.OTA_ID && ST.KEYS.DB_ID, 'KEYS.OTA_ID and KEYS.DB_ID must exist');
  await ST.saveStaticDb({ players: { staleSameKey: ['Old'] }, clubs: {} }, { otaId: 'old-ota-id', dbId: 'old-db-id' });
  await ST.saveLastDashboard({ meta: { teamName: 'Old' } }, { otaId: 'old-ota-id' });
  await ST.saveHistory({ t1: { '2030-01-01': { budget: 1 } } });
  assert.strictEqual(await ST.getLastDashboard(), null, 'Stale OTA dashboard under same key must be rejected');
  const ensured = await ST.ensureStaticDb('data/static_db.min.json.gz');
  assert.strictEqual(fetchCount, 1, 'Stale OTA DB under same key must trigger network refresh');
  assert.strictEqual(ensured.fromCache, false);
  assert.ok(ensured.db.players.fresh && !ensured.db.players.staleSameKey, 'Fresh DB must replace stale same-key DB');
  const ensured2 = await ST.ensureStaticDb('data/static_db.min.json.gz');
  assert.strictEqual(ensured2.fromCache, true, 'Matching OTA/DB identity should use cache on second read');
  assert.ok((await ST.getHistory()).t1, 'History must remain preserved');

  console.log('PASS: OTA cache migration, identity verification, and fail-closed shell installation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
