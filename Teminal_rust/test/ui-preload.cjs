// Test-only Tauri boundary: exercises the production DOM without real credentials/files.
require('./ui-dom.js');
const callbacks = new Map();
const connections = [];
const snippets = [];
let settings = { idleMinutes:15, persistentSession:false };
const writes = [];
const sessions = new Map();
const outputs = new Map();
window.fixtureOutput = (id, text) => outputs.get(id)?.onmessage([...new TextEncoder().encode(text)]);
const transfers = new Map();
const metricsPending=new Map(),metricsCalls=[],traceRecords=[];let traceEnabled=false;
let unlocked = false;
let vaultExists = true;
window.setFixtureVaultExists=value=>{if(unlocked)throw Error('Fixture phải khóa trước');vaultExists=value;};
const clone = value => JSON.parse(JSON.stringify(value));
window.__TAURI__ = {
  window: { availableMonitors: async () => window.testFixture.monitors, currentMonitor: async () => window.testFixture.monitors[0], getCurrentWindow: () => ({
    setSize: async size => { window.testFixture.windowSize = size; },
    onResized: async callback => { window.testFixture.windowResize = callback; },
    onMoved: async callback => { window.testFixture.windowMove = callback; },
    isMinimized: async () => false,
    isMaximized: async () => !!window.testFixture.windowMaximized,
    maximize: async () => { window.testFixture.windowMaximized = true; },
    setPosition: async position => { window.testFixture.windowPosition = position; },
    outerPosition: async () => window.testFixture.windowPosition || {x:10,y:20},
    outerSize: async () => ({width:(window.testFixture.windowSize?.width || 1100)+16,height:(window.testFixture.windowSize?.height || 750)+39}),
    innerSize: async () => ({ toLogical: () => ({ width: 1100, height: 750 }) }),
    scaleFactor: async () => 1,
    onCloseRequested: async callback => { window.testFixture.windowClose = callback; },
    destroy: async () => { window.testFixture.windowDestroyed = true; },
  }) },
  dpi: { LogicalSize: class { constructor(width,height) { this.width=width; this.height=height; } }, PhysicalPosition: class { constructor(x,y) { this.x=x; this.y=y; } } },
  event: { listen: async (event, fn) => { if (!callbacks.has(event)) callbacks.set(event, new Set()); callbacks.get(event).add(fn); return () => callbacks.get(event)?.delete(fn); } },
  core: {
    Channel: class { constructor() { this.onmessage = () => {}; } },
    invoke: async (command, args = {}) => {
      switch (command) {
        case 'vault_status': if(window.testFixture?.vaultStatusError)throw Error(window.testFixture.vaultStatusError);return {exists:vaultExists};
        case 'vault_create': if(vaultExists)throw Error('Kho đã tồn tại');if(args.password!==args.confirmation)throw Error('Mật khẩu nhập lại không khớp');if(Buffer.byteLength(args.password)<12||Buffer.byteLength(args.password)>1024)throw Error('Mật khẩu cần12–1024 byte');vaultExists=true;unlocked=true;return;
        case 'vault_unlock': if(!vaultExists)throw Error('Kho chưa tồn tại');unlocked = true; return;
        case 'vault_load': if (!unlocked) throw new Error('Kho đang khóa'); return clone(connections);
        case 'snippets_load': if (!unlocked) throw new Error('Kho đang khóa'); return clone(snippets);
        case 'snippets_save': if (!unlocked) throw new Error('Kho đang khóa'); if (JSON.stringify(snippets) !== JSON.stringify(args.expected)) throw new Error('Lệnh nhanh đã đổi ở tab khác'); snippets.splice(0, snippets.length, ...clone(args.snippets)); return;
        case 'vault_save':
          if (JSON.stringify(connections) !== JSON.stringify(args.expected)) throw new Error('Danh sách đã được sửa ở tab khác');
          connections.splice(0, connections.length, ...clone(args.connections)); if(window.testFixture.pauseVaultSave)await new Promise(resolve=>window.testFixture.resumeVaultSave=resolve); return;
        case 'vault_lock': unlocked = false; sessions.clear();traceEnabled=false;for(const pending of metricsPending.values())pending.reject(new Error('Kho đang khóa'));metricsPending.clear();return;
        case 'diagnostics_set': if(!unlocked)throw new Error('Kho đang khóa');traceEnabled=args.enabled;return traceEnabled;
        case 'diagnostics_event': if(!unlocked)throw new Error('Kho đang khóa');if(traceEnabled)traceRecords.push({at:Date.now(),scope:args.scope,outcome:args.outcome});return traceEnabled;
        case 'diagnostics_read': if(!unlocked)throw new Error('Kho đang khóa');return clone(traceRecords);
        case 'r09_test_error': throw new Error('password='+args.password+'; token=R09-token; C:\\Users\\private-user\\.ssh\\id_private');
        case 'vault_activity': case 'vault_idle': return;
        case 'settings_load': if (!unlocked) throw new Error('Kho đang khóa'); return clone(settings);
        case 'settings_save': if (!unlocked) throw new Error('Kho đang khóa'); if (JSON.stringify(settings)!==JSON.stringify(args.expected)) throw new Error('Cài đặt đã đổi ở tab khác'); settings=clone(args.value); return;
        case 'vault_credentials': if (!unlocked) throw new Error('Kho đang khóa'); if(JSON.stringify(connections)!==JSON.stringify(args.expected)) throw new Error('Danh sách đã được sửa ở tab khác'); { const item=connections.find(c=>args.target.id ? c.id===args.target.id : !c.id && c.host===args.target.host && c.user===args.target.user && c.port===args.target.port); if(!item) throw new Error('Kết nối không tồn tại'); item.credentialVersion=(item.credentialVersion||0)+1; if(args.password) item.hasPassword=true; else delete item.hasPassword; if(args.passphrase) item.hasPassphrase=true; else delete item.hasPassphrase; return; }
        case 'vault_mark_used': if (!unlocked) throw new Error('Kho đang khóa'); { const item=connections.find(c=>c.id===args.id); if(!item) throw new Error('Kết nối không còn tồn tại'); item.useCount=(item.useCount||0)+1; item.lastUsedAt=Date.now(); window.testFixture.markUsed=(window.testFixture.markUsed||[]).concat(args.id); return; }
        case 'vault_duplicate': if (!unlocked) throw new Error('Kho ?ang kh?a'); if(JSON.stringify(connections)!==JSON.stringify(args.expected)) throw new Error('Danh s?ch ?? ???c s?a ? tab kh?c'); { const item=connections.find(c=>args.target.id ? c.id===args.target.id : !c.id && c.host===args.target.host && c.user===args.target.user && c.port===args.target.port); connections.push({...clone(item),id:require('node:crypto').randomUUID(),name:(item.name||item.host)+' (b?n sao)'}); return; }
        case 'ssh_config_preview': return {connections:[{host:'imported.test',user:'alice',port:22,name:'Imported',group:'SSH config'}],warnings:['Mock parser; Rust parser tested separately']};
        case 'vault_backup_file': if (!unlocked) throw new Error('Kho đang khóa'); return window.testFixture.backupOutcome;
        case 'vault_restore_file': if (!unlocked) throw new Error('Kho đang khóa'); return window.testFixture.restoreOutcome;
        case 'open_terminal': case 'open_shared_terminal': {
          if (!unlocked) throw new Error('Kho đang khóa');
          if (command==='open_shared_terminal') window.testFixture.sharedRequests.push(clone({request:args.request,reuseId:args.reuseId}));
          sessions.set(args.request.id, args.request);
          outputs.set(args.request.id, args.output);
          if (window.testFixture.outputDuringOpen) {
            args.output.onmessage([...new TextEncoder().encode('\x1b[6n')]);
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          setTimeout(() => args.output.onmessage([...new TextEncoder().encode('Tiếng Việt 🚀\r\nREADY\r\n')]), 20);
          if (window.testFixture.exitAfterOpen) setTimeout(()=>sessions.delete(args.request.id),100);
          return;
        }
        case 'close_terminal': sessions.delete(args.id); outputs.delete(args.id);if(metricsPending.has(args.id)){metricsPending.get(args.id).reject(new Error('Phiên đã đóng'));metricsPending.delete(args.id);}return;
        case 'terminal_log_file': if (!unlocked) throw new Error('Kho đang khóa'); window.testFixture.exportedLog = args.text; return true;
        case 'server_metrics': if (!unlocked) throw new Error('Kho đang khóa');metricsCalls.push(clone(args));if(window.testFixture.metricsError)throw new Error(window.testFixture.metricsError);if(window.testFixture.holdMetrics)return new Promise((resolve,reject)=>metricsPending.set(args.id,{resolve,reject}));return { cpuPercent: 20, memoryUsed: 1024**3, memoryTotal: 2*1024**3, diskUsed: 10*1024**3, diskTotal: 40*1024**3, uptimeSeconds: 90061, loadAverage: [0.1,0.2,0.3] };
        case 'metrics_cancel': {const pending=metricsPending.get(args.id);if(pending){metricsPending.delete(args.id);pending.reject(new Error('Metrics đã hủy'));}return;}
        case 'terminal_running': return sessions.has(args.id);
        case 'terminal_retryable': return true;
        case 'clipboard_read': if (!unlocked) throw new Error('Kho đang khóa'); return window.testFixture.clipboard || '';
        case 'clipboard_write': if (!unlocked) throw new Error('Kho đang khóa'); window.testFixture.clipboard=args.text;window.testFixture.clipboardClear=args.clearAfter; return;
        case 'open_external': if (!/^https?:\/\//.test(args.url)) throw new Error('URL không hợp lệ'); window.testFixture.openedUrl=args.url; return;
        case 'tmux_sessions': return clone(window.testFixture.tmuxSessions || []);
        case 'tmux_terminate': if (!args.confirmed) throw new Error('Cần xác nhận'); window.testFixture.tmuxKilled = clone(args.session); window.testFixture.tmuxSessions = (window.testFixture.tmuxSessions || []).filter(s => s.sessionId !== args.session.sessionId); return;
        case 'resize_terminal': return;
        case 'write_terminal': if (!sessions.has(args.id)) throw new Error('Chưa mở terminal'); writes.push({ id: args.id, data: args.data }); return;
        case 'sftp_connect': return '/scope';
        case 'sftp_list': return { path: args.path, root: '/scope', items: [{ name: '<img src=x onerror=alert(1)>.txt', size: 12, modified: 1, directory: false, symlink: false, mode: 0o644 }] };
        case 'sftp_disconnect': return;
        case 'sftp_upload': case 'sftp_download': {
          args.progress.onmessage({ filename: 'mock.txt', transferred: 12, total: 12 });
          if (window.testFixture.holdTransfers) return new Promise((resolve, reject) => transfers.set(args.transferId, { owner: args.id, reject }));
          const outcome = { path: '/scope/mock.txt', bytes: 12, warning: null }; return command === 'sftp_upload' ? [outcome] : outcome;
        }
        case 'sftp_cancel': { const transfer = transfers.get(args.transferId); if (!transfer || transfer.owner !== args.id) throw new Error('Tác vụ không tồn tại'); transfers.delete(args.transferId); transfer.reject(new Error('Tác vụ đã hủy')); return; }
        default: throw new Error('Unexpected test IPC: ' + command);
      }
    },
  },
};
window.testFixture = { connections, snippets, writes, sessions, transfers, metricsCalls,metricsPending,traceRecords, sharedRequests: [], monitors:[{position:{x:0,y:0},size:{width:1920,height:1080},scaleFactor:1,workArea:{position:{x:0,y:0},size:{width:1920,height:1040}}}], backupOutcome: true, restoreOutcome: 0, holdTransfers: false, autoLock: () => { sessions.clear();traceEnabled=false;for(const pending of metricsPending.values())pending.reject(new Error('Kho đang khóa'));metricsPending.clear();for (const transfer of transfers.values()) transfer.reject(new Error('Kho đang khóa')); transfers.clear(); unlocked = false; for (const callback of callbacks.get('vault-locked') || []) callback(); } };
