const assert = require('node:assert/strict');
const { createRetry } = require('../ui/retry.js');
(async () => {
  let time = 0, tasks = [], delays = [], calls = 0, alive = true, pending, expirations = 0;
  const retry = createRetry({ attempt: async valid => { calls++; if (pending) await pending; return valid() && false; }, expired:()=>expirations++, alive: () => alive, changed() {}, now: () => time,
    schedule(fn, delay) { const task = { fn, at:time+delay }; tasks.push(task); tasks.sort((a,b)=>a.at-b.at); if(delay<600000)delays.push(delay); return task; }, cancel(task) { tasks = tasks.filter(t => t !== task); } });
  async function tick() { const task = tasks.shift(); time = task.at; await task.fn(); }
  retry.start(false); while (tasks.length) await tick();
  assert.deepEqual(delays, [1000, 2000, 4000]); assert.equal(calls, 3); assert.equal(retry.active, false);
  retry.stop(); delays = []; calls = 0; retry.start(true); while (tasks.length) await tick();
  assert.equal(delays[0], 1000); assert.equal(Math.max(...delays), 30000); assert(time <= 607000); assert(calls > 3);
  retry.stop(); retry.start(false); retry.stop(); assert.equal(tasks.length, 0);
  alive = false; retry.start(false); assert.equal(tasks.length, 0); alive = true;
  let release; pending = new Promise(r => { release = r; }); retry.start(false); const running = tick(); retry.stop(); release(); await running;
  assert.equal(tasks.length, 0); assert.equal(retry.active, false);
  pending = new Promise(r => { release = r; }); retry.start(true); const stalled = tick(); await tick();
  assert.equal(retry.active,false); assert.equal(expirations,1); release(); await stalled; assert.equal(tasks.length,0);
  let successes = 0; const flapping = createRetry({attempt:async()=>{successes++;return true;},alive:()=>true,changed(){},schedule(fn,delay){const task={fn,at:time+delay};tasks.push(task);tasks.sort((a,b)=>a.at-b.at);return task;},cancel(task){tasks=tasks.filter(t=>t!==task);},now:()=>time});
  for(let i=0;i<4;i++){flapping.start(false);if(tasks.length)await tick();}
  assert.equal(successes,3); assert.equal(tasks.length,0);flapping.stop();flapping.start(false);await tick();assert.equal(successes,4);
  console.log('Retry passed: 1/2/4s, persistent 10min cap, Stop, closed/locked guard and in-flight cancellation');
})().catch(error => { console.error(error); process.exitCode = 1; });
