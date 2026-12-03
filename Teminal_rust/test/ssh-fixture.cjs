// Isolated loopback SSH server for the Rust/OpenSSH integration tests.
const { Server, utils } = require('ssh2');
const { generateKeyPairSync, randomUUID, createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { splitMarker } = require('./marker-input.cjs');
const metricsProbe = fs.readFileSync(path.join(__dirname, '../src-tauri/src/metrics-probe.sh'), 'utf8');
let tmuxDirectory;
let tmuxKeeper;
if (process.argv.includes('--wsl-tmux')) {
  if (!process.argv.includes('--tauri')) throw new Error('--wsl-tmux requires --tauri');
  tmuxDirectory = execFileSync('wsl.exe', ['-d', 'Ubuntu', '--', 'mktemp', '-d', '/tmp/teminal-ssh-tmux.XXXXXX'], { encoding: 'utf8', windowsHide: true }).trim();
  if (!/^\/tmp\/teminal-ssh-tmux\.[A-Za-z0-9]+$/.test(tmuxDirectory)) throw new Error('Unexpected tmux temporary directory');
  tmuxKeeper = spawn('wsl.exe', ['-d', 'Ubuntu', '--', 'sleep', process.env.TEMINAL_MANUAL_R08==='1'?'1800':'300'], { windowsHide: true, stdio: 'ignore' });
  tmuxKeeper.on('error', error => { console.error(error); cleanup(1); });
  execFileSync('wsl.exe', ['-d', 'Ubuntu', '--', 'env', `TMUX_TMPDIR=${tmuxDirectory}`, 'TMUX=', 'SHELL=/bin/sh', 'tmux', '-f', '/dev/null', 'new-session', '-d', '-s', 'scaffold'], { windowsHide: true });
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teminal-rust-ssh-'));
const hostKey = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
const hostFingerprint = 'SHA256:' + createHash('sha256').update(utils.parseKey(hostKey).getPublicSSH()).digest('base64').replace(/=+$/, '');
const clientKey = path.join(dir, 'client');
execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', clientKey]);
const encryptedKey = path.join(dir, 'encrypted-client');
execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', 'fixture-passphrase', '-f', encryptedKey]);
const allowedKeys = [clientKey, encryptedKey].map(file => utils.parseKey(fs.readFileSync(file + '.pub')));
const jumpClientKeys = [1, 2].map(index => {
  const file = path.join(dir, `jump-client-${index}`);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', file]);
  return file;
});
const clients = new Set();
let cleaned = false;
const sharedStatePath = path.join(dir, 'shared-state.json');
const sharedCounts = { connections:0, authenticated:0, channels:0, closedChannels:0, sizes:[], metricsProbes:0, pendingMetrics:0, peakPendingMetrics:0 };
let sharedTrustAction = () => {};
function writeSharedState() {
  if (cleaned) return;
  const state = { ...sharedCounts, liveConnections: clients.size };
  fs.appendFileSync(sharedStatePath, JSON.stringify(state)+'\n');
}
writeSharedState();
const statePath = path.join(dir, 'ssh-state.json');
fs.writeFileSync(statePath, JSON.stringify({ pending: 0 }) + '\n');
function writeSSHState() {
  if (cleaned) return;
  fs.appendFileSync(statePath, JSON.stringify({ pending: [...clients].filter(client => client.teminalPending).length }) + '\n');
}
let extraCleanup = () => {};
const remoteRoot = path.join(dir, 'files'); fs.mkdirSync(path.join(remoteRoot, 'scope'), { recursive: true });
if (process.argv.includes('--tauri')) fs.writeFileSync(path.join(remoteRoot, 'scope', 'UI Tiếng Việt 🚀.txt'), 'native SFTP file');
fs.writeFileSync(path.join(remoteRoot, 'scope', 'Tiếng Việt.txt'), 'SFTP tiếng Việt 🚀');
function serveSftp(stream) {
  const { STATUS_CODE: status, OPEN_MODE: flags } = utils.sftp;
  const handles = new Map(); let next = 1;
  const local = remote => { const full = path.resolve(remoteRoot, '.' + path.posix.resolve('/', remote)); if (full !== remoteRoot && !full.startsWith(remoteRoot + path.sep)) throw new Error('outside fixture'); return full; };
  const attrs = stat => ({ mode: stat.mode, size: stat.size, uid: 0, gid: 0, atime: Math.floor(stat.atimeMs / 1000), mtime: Math.floor(stat.mtimeMs / 1000) });
  const run = (id, fn) => { try { fn(); } catch (error) { stream.status(id, error.code === 'ENOENT' ? status.NO_SUCH_FILE : status.FAILURE, error.message); } };
  const handle = value => { const buffer = Buffer.alloc(4); buffer.writeUInt32BE(next++); handles.set(buffer.toString('hex'), value); return buffer; };
  const get = buffer => { const entry = handles.get(buffer.toString('hex')); if (!entry) throw new Error('invalid handle'); return entry; };
  stream.on('error', () => {});
  stream.on('REALPATH', (id, remote) => run(id, () => { const normalized = remote.endsWith('/escape') ? '/outside' : path.posix.resolve('/', remote); fs.statSync(local(normalized)); stream.name(id, [{ filename: normalized, longname: normalized, attrs: attrs(fs.statSync(local(normalized))) }]); }));
  fs.mkdirSync(path.join(remoteRoot, 'outside'), { recursive: true });
  for (const event of ['STAT', 'LSTAT']) stream.on(event, (id, remote) => run(id, () => stream.attrs(id, attrs(fs.statSync(local(remote))))));
  stream.on('OPENDIR', (id, remote) => run(id, () => { const entries = fs.readdirSync(local(remote)).map(filename => ({ filename, longname: filename, attrs: attrs(fs.statSync(path.join(local(remote), filename))) })); stream.handle(id, handle({ entries })); }));
  stream.on('READDIR', (id, buffer) => run(id, () => { const entry = get(buffer); if (!entry.entries.length) stream.status(id, status.EOF); else stream.name(id, entry.entries.splice(0)); }));
  stream.on('OPEN', (id, remote, mode) => run(id, () => {
    const file = local(remote); let open = 'r';
    if (mode & flags.WRITE) { if (mode & flags.EXCL) open = 'wx+'; else if (mode & flags.TRUNC) open = 'w+'; else if (mode & flags.CREAT) open = fs.existsSync(file) ? 'r+' : 'w+'; else open = 'r+'; }
    stream.handle(id, handle({ fd: fs.openSync(file, open) }));
  }));
  stream.on('READ', (id, buffer, offset, length) => run(id, () => { const bytes = Buffer.alloc(Math.min(length, 65536)); const n = fs.readSync(get(buffer).fd, bytes, 0, bytes.length, offset); if (n) stream.data(id, bytes.subarray(0, n)); else stream.status(id, status.EOF); }));
  stream.on('WRITE', (id, buffer, offset, data) => run(id, () => { fs.writeSync(get(buffer).fd, data, 0, data.length, offset); stream.status(id, status.OK); }));
  stream.on('CLOSE', (id, buffer) => run(id, () => { const entry = get(buffer); if (entry.fd !== undefined) fs.closeSync(entry.fd); handles.delete(buffer.toString('hex')); stream.status(id, status.OK); }));
  stream.on('MKDIR', (id, remote) => run(id, () => { fs.mkdirSync(local(remote)); stream.status(id, status.OK); }));
  stream.on('RMDIR', (id, remote) => run(id, () => { fs.rmdirSync(local(remote)); stream.status(id, status.OK); }));
  stream.on('REMOVE', (id, remote) => run(id, () => { fs.unlinkSync(local(remote)); stream.status(id, status.OK); }));
  stream.on('RENAME', (id, source, destination) => run(id, () => { if (source.includes('/.teminal-upload-') && destination.endsWith('/fail-promote.bin')) throw new Error('injected commit failure'); if (fs.existsSync(local(destination))) throw new Error('destination exists'); fs.renameSync(local(source), local(destination)); stream.status(id, status.OK); }));
  stream.on('SETSTAT', (id, remote, attributes) => run(id, () => { if (attributes.mode !== undefined) fs.chmodSync(local(remote), attributes.mode); stream.status(id, status.OK); }));
  stream.on('close', () => { for (const entry of handles.values()) if (entry.fd !== undefined) { try { fs.closeSync(entry.fd); } catch {} } });
}
function serveClient(client, info, acceptedKeys = allowedKeys, publicUser = 'fixture') {
  if (process.argv.includes('--wsl-tmux')) console.log('SSH fixture client:', info?.header?.versions?.software);
  clients.add(client);
  sharedCounts.connections++; writeSharedState();
  const forwards = new Map();
  client.on('error', () => {});
  client.on('authentication', ctx => {
    if (ctx.username === 'pending-fixture') {
      client.teminalPending = true; writeSSHState(); return;
    }
    const key = ctx.method === 'publickey' && acceptedKeys.find(key => key.getPublicSSH().equals(ctx.key.data));
    if ((ctx.username === publicUser && key && (!ctx.signature || key.verify(ctx.blob, ctx.signature, ctx.hashAlgo) === true)) ||
        (publicUser === 'fixture' && ctx.method === 'password' && ctx.username === 'password-fixture' && ctx.password === 'fixture-password')) ctx.accept();
    else ctx.reject();
  });
  client.on('ready', () => {
    sharedCounts.authenticated++; writeSharedState();
    client.on('session', accept => {
      const session = accept(); const channelId = ++sharedCounts.channels; writeSharedState();
      let ptySize = { rows:30, cols:100 };
      session.once('close', () => { sharedCounts.closedChannels++; writeSharedState(); });
      session.on('sftp', acceptSftp => serveSftp(acceptSftp()));
      session.on('pty', (acceptPty,rejectPty,info) => { ptySize={rows:Math.max(1,Math.min(1000,info.rows||30)),cols:Math.max(1,Math.min(1000,info.cols||100))}; sharedCounts.sizes.push({channelId,rows:info.rows,cols:info.cols}); sharedCounts.sizes=sharedCounts.sizes.slice(-64); writeSharedState(); if (client.r06HoldPty) { client.r06HoldPty=false; return; } acceptPty(); });
      session.on('window-change', (acceptWindow,rejectWindow,info) => { sharedCounts.sizes.push({channelId,rows:info.rows,cols:info.cols}); sharedCounts.sizes=sharedCounts.sizes.slice(-64); writeSharedState(); acceptWindow?.(); });
      if (tmuxDirectory && process.env.TEMINAL_TEST_R08_ONLY === '1') {
        session.on('shell', acceptShell => {
          const stream=acceptShell();
          const child=spawn('wsl.exe',['-d','Ubuntu','--exec','env',`TMUX_TMPDIR=${tmuxDirectory}`,'TMUX=','SHELL=/bin/sh','TERM=xterm-256color','script','-q','-e','-E','never','-c',`stty rows ${ptySize.rows} cols ${ptySize.cols}; exec /bin/sh`,'/dev/null'],{windowsHide:true});
          stream.pipe(child.stdin,{end:false});child.stdout.pipe(stream,{end:false});child.stderr.pipe(stream.stderr,{end:false});
          child.stdin.on('error',()=>{});child.on('error',error=>{stream.stderr.write(error.message);stream.exit(1);stream.end();});
          child.on('close',code=>{if(!stream.destroyed){stream.exit(code??1);stream.end();}});
          stream.on('close',()=>{child.stdin.end();if(child.exitCode===null)child.kill();});
        });
      } else {
      session.on('shell', acceptShell => { const stream = acceptShell(); let recentInput=''; stream.write('Fixture SSH shell ready\r\n'); stream.on('data', data => { const text=data.toString();recentInput=(recentInput+text).slice(-128);if(recentInput.includes('R10_PAUSE_INPUT')){stream.write('R10_INPUT_PAUSED\r\n');stream.pause();return;} if (text.includes('R06_DROP_TRANSPORT')) client.end(); else if(text.includes('R09_HOLD_METRICS')) {client.r09HoldMetrics=true;stream.write('R09_HOLD_READY\r\n');} else if(text.includes('R06_HOLD_NEXT_PTY')) { client.r06HoldPty=true;stream.write('R06_PTY_HOLD_READY\r\n'); } else if (text.includes('R06_REVOKE_HOST')) { sharedTrustAction('revoke'); stream.write('R06_TRUST_REVOKED\r\n'); } else if (text.includes('R06_RESTORE_HOST')) { sharedTrustAction('restore'); stream.write('R06_TRUST_RESTORED\r\n'); } else stream.write(data); }); });
      }
      session.on('exec', (acceptExec, rejectExec, info) => {
        if (tmuxDirectory && (/^tmux new-session -A -s Teminal-[A-Za-z0-9-]{1,64}(?: |$)/.test(info.command) || /^tmux attach-session -t '=Teminal-[A-Za-z0-9-]{1,64}'$/.test(info.command) || info.command.includes('attach-session -t '))) {
          const stream = acceptExec();
          const ttyFile = `${tmuxDirectory}/client-${randomUUID()}.tty`;
          const command = `tty > '${ttyFile}'; stty rows ${ptySize.rows} cols ${ptySize.cols}; ${info.command}`;
          const child = spawn('wsl.exe', ['-d', 'Ubuntu', '--exec', 'env', `TMUX_TMPDIR=${tmuxDirectory}`, 'TMUX=', 'SHELL=/bin/sh', 'TERM=xterm-256color', 'script', '-q', '-e', '-E', 'never', '-c', command, '/dev/null'], { windowsHide: true });
          let pendingInput = Buffer.alloc(0);
          const dropMarker = Buffer.from('R07_DROP_TRANSPORT');
          stream.on('data', data => {
            const input = splitMarker(Buffer.concat([pendingInput, data]), dropMarker);
            if (input.forward.length) child.stdin.write(input.forward);
            pendingInput = input.pending;
            if (input.drop) client.end();
          }); child.stdout.pipe(stream, { end: false }); child.stderr.pipe(stream.stderr, { end: false });
          child.stdin.on('error', () => {});
          child.on('error', error => { stream.stderr.write(error.message); stream.exit(1); stream.end(); });
          child.on('close', code => { if (!stream.destroyed) { stream.exit(code ?? 1); stream.end(); } });
          stream.on('close', () => {
            // Detach the exact client before closing the bridge input pipe.
            const detach = spawn('wsl.exe', ['-d', 'Ubuntu', '--exec', 'env', `TMUX_TMPDIR=${tmuxDirectory}`, 'TMUX=', 'sh', '-c', 'client_tty=$(cat "$1" 2>/dev/null); test -z "$client_tty" || tmux detach-client -t "$client_tty"', 'sh', ttyFile], { windowsHide: true, stdio: 'ignore' });
            const finish = () => { if (child.exitCode === null) child.kill(); };
            detach.once('error', finish); detach.once('close', code => { if (code !== 0) finish(); });
          });
          return;
        }
        if (tmuxDirectory && (info.command.startsWith('tmux list-sessions -F ') || info.command.startsWith('tmux if-shell -F '))) {
          const stream = acceptExec();
          const probe = spawn('wsl.exe', ['-d', 'Ubuntu', '--exec', 'env', `TMUX_TMPDIR=${tmuxDirectory}`, 'TMUX=', 'sh', '-c', info.command], { windowsHide: true });
          probe.stdout.pipe(stream, { end: false }); probe.stderr.pipe(stream.stderr, { end: false });
          probe.on('error', error => { stream.stderr.write(error.message); stream.exit(1); stream.end(); });
          probe.on('close', code => { stream.exit(code ?? 1); stream.end(); });
          stream.on('close', () => { if (probe.exitCode === null) probe.kill(); });
          return;
        }
        if (info.command.trim() !== metricsProbe.trim()) return rejectExec();
        const stream = acceptExec();
        stream.resume(); // Read-only exec has no stdin; drain EOF so ssh2 emits close on cancellation.
        sharedCounts.metricsProbes++;sharedCounts.pendingMetrics++;sharedCounts.peakPendingMetrics=Math.max(sharedCounts.peakPendingMetrics,sharedCounts.pendingMetrics);writeSharedState();
        let metricsFinished=false;const finishMetrics=()=>{if(!metricsFinished){metricsFinished=true;sharedCounts.pendingMetrics--;writeSharedState();}};
        stream.once('close',finishMetrics);
        if(client.r09HoldMetrics){client.r09HoldMetrics=false;return;}
        if (process.argv.includes('--wsl-metrics')) {
          const probe = spawn('wsl.exe', ['-d', 'Ubuntu', '--exec', 'sh', '-c', metricsProbe], { windowsHide: true });
          probe.stdout.pipe(stream, { end: false }); probe.stderr.pipe(stream.stderr, { end: false });
          probe.on('error', error => { finishMetrics();stream.stderr.write(error.message); stream.exit(1); stream.end(); });
          probe.on('close', code => { finishMetrics();stream.exit(code ?? 1); stream.end(); });
          stream.on('close', () => { if (probe.exitCode === null) probe.kill(); });
          return;
        }
        stream.write('__CPU1__\ncpu 10 0 10 80 0 0 0 0 0 0\n__CPU2__\ncpu 20 0 20 160 0 0 0 0 0 0\n__UPTIME__\n123.8 2.0\n__LOAD__\n0.1 0.2 0.3 1/10 2\n__MEM__\nMemTotal: 1000 kB\nMemAvailable: 400 kB\n__DISK__\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/root 2000 500 1500 25% /\n');
        finishMetrics();stream.exit(0); stream.end();
      });
    });
    client.on('tcpip', (accept, reject, info) => {
      if (!['127.0.0.1', 'localhost'].includes(info.destIP)) return reject();
      const socket = net.connect(info.destPort, '127.0.0.1');
      let channel;
      socket.once('connect', () => { channel = accept(); channel.on('error', () => socket.destroy()); socket.pipe(channel).pipe(socket); });
      socket.on('error', error => { console.error(`fixture forwarding ${info.destIP}:${info.destPort}: ${error.message}`); if (channel) channel.destroy(); else reject(); });
    });
    client.on('request', (accept, reject, name, info) => {
      if (!['tcpip-forward','cancel-tcpip-forward'].includes(name)) return reject?.();
      if (info.bindAddr !== '127.0.0.1') return reject();
      if (name === 'cancel-tcpip-forward') { forwards.get(info.bindPort)?.close(); forwards.delete(info.bindPort); return accept(); }
      if (name !== 'tcpip-forward') return reject();
      const listener = net.createServer(socket => {
        client.forwardOut(info.bindAddr, info.bindPort, socket.remoteAddress, socket.remotePort, (error, stream) => {
          if (error) return socket.destroy(); stream.on('error', () => socket.destroy()); socket.on('error', () => stream.destroy()); socket.pipe(stream).pipe(socket);
        });
      });
      listener.once('error', () => reject());
      listener.listen(info.bindPort, info.bindAddr, () => { forwards.set(info.bindPort, listener); accept(info.bindPort); });
    });
  });
  client.on('close', () => { clients.delete(client); writeSSHState(); writeSharedState(); for (const listener of forwards.values()) listener.close(); });
}
const server = new Server({ hostKeys: [hostKey] }, serveClient);
const jumpKey = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
const jumpServer = new Server({ hostKeys: [jumpKey] }, (client, info) => serveClient(client, info, [utils.parseKey(fs.readFileSync(jumpClientKeys[0] + '.pub'))], 'hop-one'));
const jumpKey2 = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
const jumpServer2 = new Server({ hostKeys: [jumpKey2] }, (client, info) => serveClient(client, info, [utils.parseKey(fs.readFileSync(jumpClientKeys[1] + '.pub'))], 'hop-two'));
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const known = path.join(dir, 'known_hosts');
  fs.writeFileSync(known, `[127.0.0.1]:${port} ssh-rsa ${utils.parseKey(hostKey).getPublicSSH().toString('base64')}\n`);
  await new Promise(resolve => jumpServer.listen(0, '127.0.0.1', resolve));
  const jumpPort = jumpServer.address().port;
  await new Promise(resolve => jumpServer2.listen(0, '127.0.0.1', resolve));
  const jumpPort2 = jumpServer2.address().port;
  fs.appendFileSync(known, `[127.0.0.1]:${jumpPort} ssh-rsa ${utils.parseKey(jumpKey).getPublicSSH().toString('base64')}\nr04-changed ssh-rsa ${utils.parseKey(jumpKey).getPublicSSH().toString('base64')}\n`);
  fs.appendFileSync(known, `r04-forget,r04-keep ssh-rsa ${utils.parseKey(hostKey).getPublicSSH().toString('base64')}\n`);
  fs.appendFileSync(known, `[127.0.0.1]:${jumpPort2} ssh-rsa ${utils.parseKey(jumpKey2).getPublicSSH().toString('base64')}\n`);
  const badKnown = path.join(dir, 'bad_known_hosts');
  const emptyKnown = path.join(dir, 'empty_known_hosts');
  fs.writeFileSync(badKnown, `[127.0.0.1]:${jumpPort} ssh-rsa ${utils.parseKey(hostKey).getPublicSSH().toString('base64')}\n`);
  fs.appendFileSync(badKnown, `[127.0.0.1]:${jumpPort2} ssh-rsa ${utils.parseKey(hostKey).getPublicSSH().toString('base64')}\n`);
  fs.writeFileSync(emptyKnown, '');
  // ProxyJump reparses -F through a shell in MSYS OpenSSH; use Windows-compatible forward slashes.
  const config = path.join(dir, 'ssh_config').replaceAll('\\', '/');
  const originalKnown = fs.readFileSync(known,'utf8');
  sharedTrustAction = action => fs.writeFileSync(known, action==='revoke' ? originalKnown + `@revoked [127.0.0.1]:${port} ssh-rsa ${utils.parseKey(hostKey).getPublicSSH().toString('base64')}\n` : originalKnown);
  const quote = value => '"' + value.replaceAll('\\', '/') + '"';
  fs.writeFileSync(config, [1, 2].map(hop => ['r04-jump' + (hop === 1 ? '' : '2'), 'r04-jump' + (hop === 1 ? '' : '2') + '-changed', 'r04-jump' + (hop === 1 ? '' : '2') + '-unknown'].map((alias, index) => `Host ${alias}\n HostName 127.0.0.1\n Port ${hop === 1 ? jumpPort : jumpPort2}\n User ${hop === 1 ? 'hop-one' : 'hop-two'}\n IdentityFile ${quote(jumpClientKeys[hop - 1])}\n IdentitiesOnly yes\n UserKnownHostsFile ${quote([known, badKnown, emptyKnown][index])}\n GlobalKnownHostsFile ${quote(emptyKnown)}\n`).join('')).join('') +
    ['r04-unknown', 'r04-changed', 'r04-new'].map(alias => `Host ${alias}\n HostName 127.0.0.1\n HostKeyAlias ${alias}\n${alias === 'r04-new' ? ' StrictHostKeyChecking ask\n' : ''}`).join('') +
    `Host *\n StrictHostKeyChecking yes\n UserKnownHostsFile ${quote(known)}\n GlobalKnownHostsFile ${quote(emptyKnown)}\n ConnectTimeout 5\n`);
  if (process.argv.includes('--mux-probe')) {
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const socket = path.join(dir, 'mux');
    const common = ['-F', config, '-p', String(port), '-i', clientKey, '-o', 'BatchMode=yes'];
    let baselineError = '';
    const baseline = spawn('ssh', ['-vv', '-N', ...common, 'fixture@127.0.0.1'], { windowsHide: true });
    baseline.stderr.on('data', bytes => { baselineError += bytes; });
    baseline.on('error', error => { baselineError += String(error); });
    await delay(2000);
    const baselineConnected = clients.size === 1 && baseline.exitCode === null;
    if (baseline.exitCode === null) { baseline.kill(); await new Promise(resolve=>baseline.once('close',resolve)); }
    await delay(100);
    let masterError = ''; let slaveError = ''; let output = '';
    const master = spawn('ssh', ['-vv', '-M', '-N', '-S', socket, ...common, 'fixture@127.0.0.1'], { windowsHide: true });
    master.stderr.on('data', bytes => { masterError += bytes; });
    master.on('error', error => { masterError += String(error); });
    await delay(2000);
    let slave;
    if (master.exitCode === null && !master.killed) {
      slave = spawn('ssh', ['-vv', '-S', socket, ...common, '-tt', 'fixture@127.0.0.1'], { windowsHide: true });
      slave.stdout.on('data', bytes => { output += bytes; });
      slave.stderr.on('data', bytes => { slaveError += bytes; });
      slave.on('error', error => { slaveError += String(error); });
      await delay(2000);
    }
    const report = { time: new Date().toISOString(), platform: process.platform, version: masterError.split(/\r?\n/)[0], baselineConnected, baselineError, masterExit: master.exitCode, serverConnections: clients.size, shellReady: output.includes('Fixture SSH shell ready'), masterError, slaveError };
    report.sameTransport = report.shellReady && report.serverConnections === 1 && master.exitCode === null;
    const reportPath = path.join(__dirname, '../test-artifacts/r06-mux-probe.json'); fs.mkdirSync(path.dirname(reportPath),{recursive:true}); fs.writeFileSync(reportPath, JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));
    const children = [slave,master].filter(Boolean);
    for (const child of children) if (child.exitCode === null) child.kill();
    await Promise.all(children.map(child => child.exitCode !== null ? Promise.resolve() : new Promise(resolve => child.once('close',resolve))));
    cleanup(0); return;
  }
  if (process.argv.includes('--manual-sftp')) {
    const run = fs.mkdtempSync(path.join(__dirname, '../test-artifacts/r05-manual-'));
    const uploads = path.join(run, 'uploads'); const downloads = path.join(run, 'downloads');
    fs.mkdirSync(uploads); fs.mkdirSync(downloads);
    fs.writeFileSync(path.join(uploads, 'Tiếng Việt 🚀.txt'), 'R05 truyền file tiếng Việt 🚀\n');
    fs.writeFileSync(path.join(uploads, 'rỗng.txt'), '');
    fs.writeFileSync(path.join(uploads, 'lớn.bin'), Buffer.alloc(32 * 1024 * 1024, 42));
    const files = fs.readdirSync(uploads).map(name => ({ name, bytes: fs.statSync(path.join(uploads, name)).size, sha256: createHash('sha256').update(fs.readFileSync(path.join(uploads, name))).digest('hex') }));
    const manifest = path.join(__dirname, '../test-artifacts/r05-manual-current.json');
    const details = { status: 'BUILDING', nativePickerRun: false, run, uploads, downloads, remoteRoot, port, host: '127.0.0.1', user: 'fixture', key: clientKey, known, config, files, fixturePid: process.pid };
    const save = () => {
      const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
      if (previous.run === run) {
        Object.assign(details, { ...previous, ...details, nativePickerRun: previous.nativePickerRun || details.nativePickerRun });
      }
      const json = JSON.stringify(details, null, 2);
      fs.writeFileSync(path.join(run, 'manifest.json'), json);
      fs.writeFileSync(manifest, json);
    };
    save();
    const build = spawn('cargo', ['build', '--locked', '--offline', '--manifest-path', path.join(__dirname, '../src-tauri/Cargo.toml'), '--features', 'native-smoke', '--message-format=json'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
    let output = ''; let executable;
    build.stdout.on('data', chunk => { output += chunk; const lines = output.split('\n'); output = lines.pop(); for (const line of lines) { try { const item = JSON.parse(line); if (item.reason === 'compiler-artifact' && item.target.name === 'teminal_rust' && item.executable) executable = item.executable; } catch {} } });
    build.on('error', error => { console.error(error); cleanup(1); });
    build.on('close', code => {
      if (code !== 0 || !executable) return cleanup(code || 1);
      const copy = path.join(run, 'teminal-r05.exe'); fs.copyFileSync(executable, copy);
      details.executable = copy; details.sha256 = createHash('sha256').update(fs.readFileSync(copy)).digest('hex');
      const child = spawn(copy, [], { windowsHide: true, stdio: 'inherit', env: { ...process.env, TEMINAL_MANUAL_SFTP: '1', TEMINAL_SMOKE_NONCE: randomUUID(), TEMINAL_TEST_SSH_CONFIG: config, TEMINAL_TEST_KNOWN_HOSTS: known } });
      details.status = 'WAITING_USER'; details.pid = child.pid; save(); console.log(JSON.stringify(details, null, 2));
      child.on('error', error => { console.error(error); details.status = 'FAILED'; save(); cleanup(1); });
      child.on('close', exit => {
        for (const [name, folder] of [['remoteRootFiles', remoteRoot], ['remote', path.join(remoteRoot, 'scope')], ['local', downloads]]) {
          details[name] = fs.readdirSync(folder).filter(file => fs.statSync(path.join(folder, file)).isFile()).map(file => ({ name: file, bytes: fs.statSync(path.join(folder, file)).size, sha256: createHash('sha256').update(fs.readFileSync(path.join(folder, file))).digest('hex') }));
        }
        details.status = 'CLOSED_UNREVIEWED'; details.exitCode = exit; save(); cleanup(exit ?? 1);
      });
    });
    return;
  }
  if (process.argv.includes('--tauri')) {
    const echoSockets = new Set();
    const echo = net.createServer(socket => { echoSockets.add(socket); socket.on('error', () => {}); socket.on('close', () => echoSockets.delete(socket)); socket.pipe(socket); });
    extraCleanup = () => { for (const socket of echoSockets) socket.destroy(); echo.close(); };
    echo.on('error', error => { console.error(error); cleanup(1); });
    echo.listen(0, '127.0.0.1', () => {
      const smoke = spawn(process.execPath, [path.join(__dirname, 'tauri-smoke.cjs')], { stdio: 'inherit', env: { ...process.env, TEMINAL_TEST_SSH_PORT: String(port), TEMINAL_TEST_SSH_KEY: clientKey, TEMINAL_TEST_JUMP_PORT: String(jumpPort), TEMINAL_TEST_JUMP_PORT2: String(jumpPort2), TEMINAL_TEST_JUMP_KEY: jumpClientKeys[0], TEMINAL_TEST_JUMP_KEY2: jumpClientKeys[1], TEMINAL_TEST_HOST_FINGERPRINT: hostFingerprint, TEMINAL_TEST_SSH_STATE: statePath, TEMINAL_TEST_SHARED_STATE: sharedStatePath, TEMINAL_TEST_ENCRYPTED_KEY: encryptedKey, TEMINAL_TEST_SSH_CONFIG: config, TEMINAL_TEST_KNOWN_HOSTS: known, TEMINAL_TEST_ECHO_PORT: String(echo.address().port), TEMINAL_TEST_TMUX: tmuxDirectory ? '1' : '0' } });
      smoke.on('error', error => { console.error(error); cleanup(1); }); smoke.on('exit', code => cleanup(code ?? 1));
    });
    return;
  }
  const manifest = path.join(__dirname, '../src-tauri/Cargo.toml');
  const build = spawn('cargo', ['build', '--offline', ...(process.argv.includes('--release') ? ['--release', '--features', 'custom-protocol'] : []), '--manifest-path', manifest, '--bin', 'teminal_rust', '--message-format=json'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let buffer = ''; let helper;
  build.stdout.on('data', chunk => { buffer += chunk; const lines = buffer.split('\n'); buffer = lines.pop(); for (const line of lines) { try { const item = JSON.parse(line); if (item.reason === 'compiler-artifact' && item.target.name === 'teminal_rust' && item.executable) helper = item.executable; } catch {} } });
  build.on('error', error => { console.error(error); cleanup(1); });
  build.on('close', code => {
    if (code !== 0 || !helper) { console.error('Cannot build askpass executable'); return cleanup(code || 1); }
    const cargo = spawn('cargo', ['test', '--offline', '--manifest-path', manifest, 'native_', '--', '--ignored', '--nocapture', '--test-threads=1'], { stdio: 'inherit', env: { ...process.env, TEMINAL_TEST_SSH_PORT: String(port), TEMINAL_TEST_SSH_KEY: clientKey, TEMINAL_TEST_KNOWN_HOSTS: known, TEMINAL_TEST_HELPER: helper, TEMINAL_TEST_SFTP_ROOT: remoteRoot, TEMINAL_TEST_RUN_NONCE: randomUUID(), TEMINAL_REAL_LINUX: process.argv.includes('--wsl-metrics') ? '1' : '0' } });
    cargo.on('error', error => { console.error(error); cleanup(1); }); cargo.on('exit', code => cleanup(code ?? 1));
  });
});
function cleanup(code) {
  if (cleaned) return; cleaned = true;
  extraCleanup(); for (const client of clients) client.end(); server.close(); jumpServer.close(); jumpServer2.close();
  if (tmuxDirectory) {
    try { execFileSync('wsl.exe', ['-d', 'Ubuntu', '--', 'env', `TMUX_TMPDIR=${tmuxDirectory}`, 'TMUX=', 'tmux', 'kill-server'], { windowsHide: true }); } catch (error) { console.error('tmux cleanup:', error.message); code = 1; }
    if (/^\/tmp\/teminal-ssh-tmux\.[A-Za-z0-9]+$/.test(tmuxDirectory)) execFileSync('wsl.exe', ['-d', 'Ubuntu', '--', 'rm', '-rf', '--', tmuxDirectory], { windowsHide: true });
    if (tmuxKeeper?.exitCode === null) tmuxKeeper.kill();
  }
  if (path.dirname(path.resolve(dir)) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('teminal-rust-ssh-')) fs.rmSync(dir, { recursive: true, force: true }); process.exitCode = code;
}
