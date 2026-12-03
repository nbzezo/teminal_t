'use strict';

const nodePty = require('node-pty');
const { validateId, clampTerminalSize } = require('./validation');
const { currentPlatform } = require('./platform');

class LocalTerminalManager {
  constructor(platform = currentPlatform, pty = nodePty) {
    this.platform = platform;
    this.pty = pty;
    this.sessions = new Map();
  }

  has(sessionId) {
    return this.sessions.has(sessionId);
  }

  open(sessionId, size, handlers) {
    sessionId = validateId(sessionId, 'Session ID');
    if (this.sessions.has(sessionId)) throw new Error('Phiên local đã tồn tại');
    size = clampTerminalSize(size);
    const shell = this.platform.localShell();
    const env = Object.fromEntries(
      Object.entries(process.env)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    );
    env.TERM = 'xterm-256color';
    env.COLORTERM = 'truecolor';
    const terminal = this.pty.spawn(shell.file, shell.args, {
      name: 'xterm-256color',
      cols: size.cols,
      rows: size.rows,
      cwd: this.platform.homeDir(),
      env,
      useConptyDll: this.platform.id === 'win32',
    });
    const entry = { terminal, handlers };
    this.sessions.set(sessionId, entry);
    entry.dataSubscription = terminal.onData((data) => handlers.onData(data));
    entry.exitSubscription = terminal.onExit(({ exitCode }) => {
      if (this.sessions.get(sessionId) !== entry) return;
      this.sessions.delete(sessionId);
      entry.dataSubscription.dispose();
      entry.exitSubscription.dispose();
      // shortcut: node-pty 1.1.0 không dọn worker ConPTY khi shell tự thoát; bỏ khi upstream có public dispose.
      terminal._agent?._conoutSocketWorker?.dispose();
      handlers.onStatus({
        state: 'closed',
        message: 'Shell local đã thoát' + (exitCode ? ' (' + exitCode + ')' : ''),
      });
      handlers.onClose();
    });
    handlers.onStatus({ state: 'connected', message: 'Đã mở ' + shell.label });
    return { sessionId, pid: terminal.pid, shell: shell.label };
  }

  write(sessionId, data) {
    const entry = this.sessions.get(validateId(sessionId, 'Session ID'));
    if (entry) entry.terminal.write(data);
  }

  resize(sessionId, cols, rows) {
    const entry = this.sessions.get(validateId(sessionId, 'Session ID'));
    if (!entry) return;
    const size = clampTerminalSize({ cols, rows });
    entry.terminal.resize(size.cols, size.rows);
  }

  setFlow(sessionId, paused) {
    const entry = this.sessions.get(sessionId);
    if (!entry) return false;
    if (paused) entry.terminal.pause();
    else entry.terminal.resume();
    return true;
  }

  disconnect(sessionId) {
    const entry = this.sessions.get(sessionId);
    if (!entry) return false;
    this.sessions.delete(sessionId);
    entry.dataSubscription.dispose();
    entry.exitSubscription.dispose();
    try {
      entry.terminal.kill();
    } catch {
      // PTY có thể đã tự thoát.
    }
    entry.terminal._agent?._conoutSocketWorker?.dispose();
    entry.handlers.onClose();
    return true;
  }

  disconnectAll() {
    for (const sessionId of [...this.sessions.keys()]) this.disconnect(sessionId);
  }
}

module.exports = { LocalTerminalManager };
