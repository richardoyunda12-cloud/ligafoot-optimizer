'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

async function main() {
  const events = {}, calls = [], deleted = [];
  let failInstall = true;
  const cache = {
    add: url => failInstall && url === './styles.css' ? Promise.reject(new Error('missing shell')) : Promise.resolve(),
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
  console.log('PASS: OTA cache migration and fail-closed shell installation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
