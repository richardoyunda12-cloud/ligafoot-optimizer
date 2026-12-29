'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const repo=path.resolve(__dirname,'..');
async function main() {
  const timers=[];let worker;
  class SlowWorker {
    constructor() { worker=this; }
    postMessage(message) { this.message=message; }
    terminate() { this.terminated=true; }
  }
  const ctx=vm.createContext({console,Worker:SlowWorker,location:{protocol:'https:'},
    setTimeout:(fn,ms)=>{const t={fn,ms};timers.push(t);return t;},clearTimeout:()=>{}});
  ctx.window=ctx;ctx.globalThis=ctx;
  for(const f of ['config','utils','conditions','economy','tactics', 'tactics_matchup', 'tactics_training','quant', 'quant_lances'])
    vm.runInContext(fs.readFileSync(path.join(repo,'js/engine',f+'.js'),'utf8'),ctx,{filename:f});
  let syncCalls=0;
  ctx.LFEngine.quant.runUniversalFormationMonteCarlo=()=>{syncCalls++;return {source:'ui'};};
  let settled=false;
  const result=ctx.LFQuantRunner.run('runUniversalFormationMonteCarlo',[]).then(v=>{settled=true;return v;});
  // A slow worker must not duplicate the heavy simulation on the UI thread.
  for(const t of timers.filter(t=>t.ms<=12000))t.fn();
  await Promise.resolve();
  assert.equal(syncCalls,0,'slow worker must never run Monte Carlo synchronously on the UI thread');
  assert.equal(settled,false,'a healthy slow worker must be allowed to finish');
  worker.onmessage({data:{reqId:worker.message.reqId,ok:true,result:{source:'worker'}}});
  assert.equal((await result).source,'worker');
  const timedOut=ctx.LFQuantRunner.run('runUniversalFormationMonteCarlo',[]);
  const pendingTimer=timers[timers.length-1], oldWorker=worker;
  const queued=ctx.LFQuantRunner.run('runMatchupMonteCarlo',[]);
  assert(pendingTimer.ms>12000,'slow devices need more than the old timeout');
  pendingTimer.fn();
  await assert.rejects(timedOut,/terlalu lama/);
  await assert.rejects(queued,/terlalu lama/);
  assert.equal(syncCalls,0,'timeout must not run heavy work on UI');
  assert(worker.terminated,'timed out worker must stop before retry');
  const failing=ctx.LFQuantRunner.run('runUniversalFormationMonteCarlo',[]);
  oldWorker.onerror({});
  assert(!worker.terminated,'an event from the old worker must not stop a new worker');
  worker.onerror({});
  await assert.rejects(failing,/Worker simulasi gagal/);
  await assert.rejects(ctx.LFQuantRunner.run('runUniversalFormationMonteCarlo',[]),/tidak tersedia/);
  assert.equal(syncCalls,0,'failed or unavailable worker must not block UI');
  console.log('PASS: slow worker does not block UI with synchronous Monte Carlo fallback');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
