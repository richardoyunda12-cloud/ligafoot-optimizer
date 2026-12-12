'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../js/gdrive.js'),'utf8');
function setup(fetchImpl) {
  const values=new Map(), clients=[];
  const ctx=vm.createContext({console,URLSearchParams,AbortController,TextDecoder,TextEncoder,Date,Promise,
    navigator:{onLine:true},location:{},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},
    setTimeout:(fn,ms)=>setTimeout(fn,ms>=10000?15:ms),clearTimeout,fetch:fetchImpl});
  ctx.window=ctx;ctx.globalThis=ctx;
  ctx.google={accounts:{oauth2:{initTokenClient:options=>{clients.push(options);return {requestAccessToken(){}};}}}};
  vm.runInContext(source,ctx);return {ctx,values,clients};
}
async function bounded(p) {
  let timer;
  try { return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('NO_TIMEOUT')),250);})]); }
  finally { clearTimeout(timer); }
}
async function main() {
  const auth=setup(()=>new Promise(()=>{}));
  await assert.rejects(bounded(auth.ctx.LFGDrive.requestAccessToken('test-client',{forceRefresh:true})),/Google.*(waktu|timeout)/i,
    'a missing Google callback must report an error instead of waiting forever');
  const scriptRetry=setup(()=>new Promise(()=>{}));
  delete scriptRetry.ctx.google;
  let activeScript=null, scriptsCreated=0;
  scriptRetry.ctx.document={querySelector:()=>activeScript,createElement:()=>({dataset:{},remove(){if(activeScript===this)activeScript=null;}}),head:{appendChild:s=>{activeScript=s;scriptsCreated++;}}};
  const failedScript=scriptRetry.ctx.LFGDrive.ensureGsiLoaded();
  activeScript.onerror();
  await assert.rejects(failedScript,/Google Sign-In/);
  const retriedScript=scriptRetry.ctx.LFGDrive.ensureGsiLoaded();
  assert.equal(scriptsCreated,2,'a failed Google script must be downloaded again on retry');
  scriptRetry.ctx.google={accounts:{oauth2:{}}};
  activeScript.onload();
  await bounded(retriedScript);
  const network=setup(()=>new Promise(()=>{}));
  await assert.rejects(bounded(network.ctx.LFGDrive.listSavesInFolder('test-token','root')),/Google Drive.*(waktu|timeout)/i,
    'a stalled Drive request must report an error instead of waiting forever');
  const download=setup(async()=>({ok:true,status:200,arrayBuffer:()=>new Promise(()=>{})}));
  await assert.rejects(bounded(download.ctx.LFGDrive.downloadDriveFile('test-token',{id:'x',name:'x.ligafoot'})),/Google Drive.*(waktu|timeout)/i,
    'a stalled response body must also time out');
  const retry=setup(()=>new Promise(()=>{}));
  const first=retry.ctx.LFGDrive.requestAccessToken('test-client',{forceRefresh:true});
  await assert.rejects(bounded(first),/Google.*(waktu|timeout)/i);
  const second=retry.ctx.LFGDrive.requestAccessToken('test-client',{forceRefresh:true});
  await new Promise(setImmediate);
  retry.clients[0].callback({access_token:'stale-token',expires_in:3600});
  retry.clients[1].callback({access_token:'new-token',expires_in:3600});
  assert.equal(await bounded(second),'new-token','a late callback from a timed-out login must not complete the next login');
  const concurrent=setup(()=>new Promise(()=>{}));
  const login=concurrent.ctx.LFGDrive.requestAccessToken('test-client',{forceRefresh:true});
  await new Promise(setImmediate);
  await assert.rejects(concurrent.ctx.LFGDrive.requestAccessToken('test-client',{forceRefresh:true}),/masih berlangsung/);
  await assert.rejects(bounded(login),/Google.*(waktu|timeout)/i);
  const body=new TextEncoder().encode('{"userTeamId":"club"}');
  const ok=setup(async url=>String(url).includes('alt=media')
    ? {ok:true,status:200,arrayBuffer:async()=>body.buffer}
    : {ok:true,status:200,json:async()=>({files:[{id:'file-id',name:'club.ligafoot',modifiedTime:'2025-01-01T00:00:00Z'}]})});
  ok.ctx.LFGDrive.saveConfig({clientId:'test-client',folderId:'root'});
  ok.values.set('lf_gdrive_tok_v1',JSON.stringify({clientId:'test-client',accessToken:'test-token',expiresAt:Date.now()+3600000}));
  const stages=[];
  const save=await bounded(ok.ctx.LFGDrive.fetchNewestSave({interactive:true,onProgress:s=>stages.push(s)}));
  assert.deepEqual(stages,['auth','list','download']);
  assert.equal(await save.file.text(),'{"userTeamId":"club"}');
  console.log('PASS: stalled Google authorization and Drive requests cannot hang indefinitely');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
