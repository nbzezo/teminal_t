'use strict';

const assert = require('assert');
const { LocalTerminalManager } = require('../src/main/local-terminal');
const { currentPlatform } = require('../src/main/platform');

const manager = new LocalTerminalManager();
let output = '';
let closed = false;
let connected = false;
let closeLocal;
const closeDone = new Promise((resolve) => {
  closeLocal = resolve;
});

const done = new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Local terminal không trả dữ liệu')), 10000);
  manager.open(
    'local-test',
    { cols: 80, rows: 24 },
    {
      onData(data) {
        output += data;
        if (output.includes('LOCAL_TERMINAL_OK')) {
          clearTimeout(timeout);
          resolve();
        }
      },
      onStatus(status) {
        if (status.state === 'connected') connected = true;
      },
      onClose() {
        closed = true;
        closeLocal();
      },
    },
  );
});

(async () => {
  assert.strictEqual(connected, true);
  manager.resize('local-test', 100, 30);
  manager.write(
    'local-test',
    currentPlatform.id === 'win32' ? "Write-Output 'LOCAL_TERMINAL_OK'\r" : "printf 'LOCAL_TERMINAL_OK\\n'\n",
  );
  await done;
  assert.match(output, /LOCAL_TERMINAL_OK/);
  manager.write('local-test', currentPlatform.id === 'win32' ? 'exit\r' : 'exit\n');
  await closeDone;
  assert.strictEqual(closed, true);
  assert.strictEqual(manager.sessions.size, 0);
  console.log('  PASS  local PTY nhận input, trả output, resize và cleanup');
})().catch((err) => {
  manager.disconnectAll();
  console.error('\nTHAT BAI: ' + err.stack);
  process.exit(1);
});
