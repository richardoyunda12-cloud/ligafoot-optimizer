'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

function loadModule(relPath) {
  const code = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');
  const ctx = vm.createContext({
    console,
    URL,
    URLSearchParams,
    Blob,
    Response,
    ReadableStream,
    DecompressionStream,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    setTimeout,
    clearTimeout,
    fetch: () => Promise.reject(new Error('No network in unit test')),
  });
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.runInContext(code, ctx, { filename: relPath });
  return ctx;
}

function makeChunkedStream(buf, chunkSize, onCancel) {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= buf.length) {
        controller.close();
        return;
      }
      const end = Math.min(buf.length, offset + chunkSize);
      controller.enqueue(buf.subarray(offset, end));
      offset = end;
    },
    cancel() {
      if (typeof onCancel === 'function') onCancel(offset);
    },
  });
}

(async () => {
  const stCtx = loadModule('js/storage.js');
  const gdCtx = loadModule('js/gdrive.js');
  const ST = stCtx.LFStorage;
  const GD = gdCtx.LFGDrive;

  // 1. Streaming strip removes large trailing historyArchive and cancels early
  const core = {
    version: '1.2.0',
    slotName: 'slot1',
    userTeamId: 't_luton',
    userTeamName: 'Luton Town',
    compactTeams: { t_luton: { name: 'Luton Town' } },
    note: 'plain text',
  };
  const archiveFiller = 'X'.repeat(2 * 1024 * 1024);
  const fullWithArchive = JSON.stringify({
    ...core,
    historyArchive: { careerId: 'c1', parts: { p1: archiveFiller } },
  });
  const fullBuf = Buffer.from(fullWithArchive, 'utf8');
  let canceledAt = -1;
  // Choose chunkSize=31 so `,"historyArchive":` spans across chunk boundaries
  const parsed1 = await ST.streamToJson(
    makeChunkedStream(fullBuf, 31, (off) => { canceledAt = off; }),
    { stripHistoryArchive: true }
  );
  assert.strictEqual(parsed1.userTeamId, 't_luton');
  assert.strictEqual(parsed1.historyArchive, undefined);
  assert(canceledAt > 0 && canceledAt < 1024, `Expected early cancel before archive tail, got ${canceledAt}`);

  // 2. False positive marker inside a string value must NOT corrupt parse
  const tricky = {
    ...core,
    note: 'fake ,"historyArchive":{"x":1} inside string',
    historyArchive: { careerId: 'c1', parts: { p1: 'tail' } },
  };
  const trickyBuf = Buffer.from(JSON.stringify(tricky), 'utf8');
  const parsed2 = await ST.streamToJson(
    makeChunkedStream(trickyBuf, 13),
    { stripHistoryArchive: true }
  );
  assert.strictEqual(parsed2.note, tricky.note);
  assert.strictEqual(parsed2.historyArchive, undefined);

  // 3. Save WITHOUT historyArchive parses identically
  const noArchBuf = Buffer.from(JSON.stringify(core), 'utf8');
  const parsed3 = await ST.streamToJson(makeChunkedStream(noArchBuf, 17), { stripHistoryArchive: true });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(parsed3)), core);

  // 4. Gzipped save with huge historyArchive works via decompressGzipToJson(stripHistoryArchive: true)
  const gzBuf = zlib.gzipSync(fullBuf);
  const parsed4 = await ST.decompressGzipToJson(gzBuf, { stripHistoryArchive: true });
  assert.strictEqual(parsed4.userTeamId, 't_luton');
  assert.strictEqual(parsed4.historyArchive, undefined);

  // 5. readSaveFile with File-like stream/slice/arrayBuffer (plain & gzip)
  const mockGzFile = {
    name: 'ligafoot_slot1_export.json.gz',
    size: gzBuf.length,
    slice: (s, e) => ({ arrayBuffer: async () => gzBuf.subarray(s, e).buffer.slice(gzBuf.byteOffset + s, gzBuf.byteOffset + e) }),
    stream: () => makeChunkedStream(gzBuf, 4096),
  };
  let sawStripNote = false;
  const parsed5 = await ST.readSaveFile(mockGzFile, (m) => { if (String(m).includes('historyArchive')) sawStripNote = true; });
  assert.strictEqual(parsed5.userTeamId, 't_luton');
  assert.strictEqual(parsed5.historyArchive, undefined);
  assert.strictEqual(sawStripNote, true);

  // 6. Drive query explicitly allows .json.gz inside dedicated folder, keeps root strict
  const qFolder = GD.buildDriveSaveQuery('1AbCdEfGhIjKlMnOp', '');
  assert(qFolder.includes("name contains '.json.gz'"), `Expected .json.gz in folder query: ${qFolder}`);
  const qRoot = GD.buildDriveSaveQuery('root', '');
  assert(!qRoot.includes("name contains '.json.gz'"), `Root query should stay scoped to ligafoot: ${qRoot}`);
  assert(qRoot.includes("name contains 'ligafoot_'"));

  console.log('PASS: test_save_stream_strip (early cancel, boundary split, false-positive guard, gzip, readSaveFile, Drive .json.gz query)');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
