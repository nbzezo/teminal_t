const { Channel } = window.parent.__TAURI__.core;
const rawInvoke=(command,args)=>window.parent.backendInvoke(command,args);
const sessionId = location.hash.slice(1) || crypto.randomUUID();
for (const type of ['pointerdown', 'focusin']) window.addEventListener(type, () => window.parent.focusTerminal?.(sessionId));
const invoke = (command, args = {}) => {
  const data = { ...args, id: sessionId };
  if (command === 'open_terminal' || command === 'open_shared_terminal') { if (window.parent.paneCanOpen && !window.parent.paneCanOpen(sessionId)) return Promise.reject(new Error('Pane đã đóng')); const { output, reuseId, ...request } = data; return rawInvoke(command, { request, output, ...(command === 'open_shared_terminal' ? { reuseId: reuseId || null } : {}) }); }
  return rawInvoke(command, data);
};
for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, event => { if (event.isTrusted) window.parent.noteActivity?.(); }, { passive: true });
const term = new Terminal({ allowProposedApi: true, cursorBlink: true, fontSize: 14, theme: { background: '#11151d' } });
const fit = new FitAddon.FitAddon();
term.loadAddon(fit);
term.open(document.getElementById('terminal'));
const status = document.getElementById('status');
const fail = e => { status.textContent = String(e); };
let generation = 0;
let opening = false;
let connected = false;
let lastSize = null;
let activeTunnels = [];
let tunnelDraft = [];
let currentConnection = { host: '', user: '', port: 22, keyPath: '', jumpHost: '' };
let retryOpen = false, retryGeneration = null, retryEpisode = false, paneLocked = false;
window.sharedReconnectState = group => connected && !opening && currentConnection.shared && currentConnection.group === group;
async function open(host = '', user = '', port = 22, tmuxName = '', profile = null, reuseId = null, reconnect = false, valid = () => true, target = null, automatic = false) {
  if (opening) return;
  if (!valid() || paneLocked) return false;
  if (!reconnect) { retry?.stop(); retryEpisode = false; }
  profile = host ? (profile || connectionProfile()) : {};
  const keyPath=profile.keyPath??document.getElementById('keyPath').value.trim(),jumpHost=profile.jumpHost??document.getElementById('jumpHost').value.trim();
  tmuxName ||= profile.tmuxName || ((profile.persistentSession === 'on' || (!profile.persistentSession && window.parent.connectionSettings?.persistentSession)) ? 'work-' + sessionId.slice(0, 8) : '');
  const changed = host !== currentConnection.host || user !== currentConnection.user || port !== currentConnection.port || (host && (profile.connectionId !== currentConnection.profile?.connectionId || keyPath !== currentConnection.keyPath || jumpHost !== currentConnection.jumpHost));
  let nextTunnels = reconnect && !changed ? activeTunnels : [];
  const savedTarget = saved.find(c => c.id === profile.connectionId && c.host === host && c.user === user && c.port === port && (c.keyPath||'') === keyPath && (c.jumpHost||'') === jumpHost);
  if (!reconnect && !reuseId && savedTarget) nextTunnels = (profile.tunnels||[]).map(item=>({...item}));
  if (nextTunnels.length && (reuseId || sharedChoice.checked)) { fail('Tunnel đã lưu cần OpenSSH thường; bỏ chọn SSH chia sẻ trước khi kết nối'); return false; }
  const needsApproval = host && (profile.environment === 'production' || (!reconnect && (profile.onConnect || nextTunnels.length)));
  if (needsApproval) {
    const message = (profile.environment === 'production' ? 'CẢNH BÁO PRODUCTION\n' : '') + user+'@'+host+':'+port+'\n'+(!reconnect && profile.onConnect ? 'Lệnh khởi động (tmux: chỉ chạy khi tạo mới):\n'+profile.onConnect+'\n' : '') + (!reconnect && nextTunnels.length ? 'Mở tunnel đã lưu:\n'+nextTunnels.map(item=>item.kind+' :'+item.listenPort+' → '+item.targetHost+':'+item.targetPort).join('\n')+'\n' : '') + 'Kết nối?';
    if (!automatic && !(host && (reuseId || sharedChoice.checked) ? await window.parent.confirmWorkspace(message) : confirm(message))) return false;
  }
  if (!valid() || paneLocked || window.parent.paneCanOpen?.(sessionId) === false) return false;
  if (tmuxName && (!host || !/^[A-Za-z0-9-]{1,64}$/.test(tmuxName))) { fail('Tên tmux cần 1–64 ký tự: chữ ASCII, số hoặc dấu -'); return; }
  activeTunnels = nextTunnels;
  opening = true;
  document.querySelector('main').setAttribute('aria-busy', 'true');
  window.dispatchEvent(new Event('terminal-opening'));
  connected = false;
  const current = ++generation;
  if (automatic) retryGeneration = current;
  const output = new Channel();
  let releaseOutput;
  const outputReady = new Promise(resolve => { releaseOutput = resolve; });
  output.onmessage = async bytes => { await outputReady; if (current === generation && connected) { window.sessionLog?.append(bytes); term.write(new Uint8Array(bytes)); } };
  try {
    await invoke('close_terminal');
    term.reset();
    fit.fit();
    const initialSize = { rows: term.rows, cols: term.cols };
    const shared = !!host && (!!reuseId || sharedChoice.checked);
    if (!valid() || paneLocked) return false;
    await invoke(shared ? 'open_shared_terminal' : 'open_terminal', { host, user, port, rows: term.rows, cols: term.cols, output, ...(shared ? { reuseId } : {}), tmuxName: tmuxName || null, keyPath, jumpHost, tunnels: host ? activeTunnels : [], environment: profile.environment || '', onConnect: reconnect ? '' : profile.onConnect || '', defaultDirectory: profile.defaultDirectory || '', approved: !!needsApproval, connectionId: profile.connectionId || null, reconnect, tmuxTarget: target });
    if (!valid() || paneLocked || window.parent.paneCanOpen?.(sessionId) === false) { await invoke('close_terminal'); return false; }
    const group = reconnect ? (shared && !automatic && !reuseId ? crypto.randomUUID() : currentConnection.group) : reuseId ? window.parent.sharedGroupFor?.(reuseId) : crypto.randomUUID();
    currentConnection = { host, user, port, tmuxName, profile, shared, group: group || currentConnection.group || crypto.randomUUID(), tmuxTarget: target, keyPath, jumpHost };
    if (host) sharedChoice.checked = shared;
    connected = true;
    lastSize = `${initialSize.rows}:${initialSize.cols}`;
    const remembered = host && profile.connectionId && saved.find(c => c.id === profile.connectionId && c.host === host && c.user === user && c.port === port && (c.keyPath || '') === currentConnection.keyPath && (c.jumpHost || '') === currentConnection.jumpHost && JSON.stringify(c.tunnels||[]) === JSON.stringify(profile.tunnels||[]) && ['environment','onConnect','defaultDirectory','tmuxName','persistentSession'].every(key => (c[key] || (key === 'environment' ? 'development' : '')) === (profile[key] || (key === 'environment' ? 'development' : ''))));
    window.parent.rememberConnection?.(sessionId, remembered?.id || null);
    releaseOutput();
    document.getElementById('title').textContent = host ? `${user ? user + '@' : ''}${host}` : 'Terminal cục bộ';
    status.textContent = host ? (shared ? 'SSH chia sẻ (channel độc lập)' : activeTunnels.length ? `SSH + ${activeTunnels.length} tunnel (xem kết quả trong terminal)` : 'SSH đang chạy (xem terminal)') : 'Local';
    fit.fit();
    await resizeTerminal({ rows: term.rows, cols: term.cols });
    if (window.parent.isActiveTerminal?.(sessionId) !== false && !window.parent.document.querySelector('dialog[open]')) term.focus();
    return true;
  } catch (e) { fail(e); } finally { releaseOutput(); opening = false; document.querySelector('main').setAttribute('aria-busy', 'false'); }
}
window.sharedGroup = () => currentConnection.group;
term.onData(data => { if (connected) invoke('write_terminal', { data }).catch(fail); });
async function resizeTerminal({ rows, cols }) {
  if (!connected || lastSize === `${rows}:${cols}`) return;
  lastSize = `${rows}:${cols}`;
  try { await invoke('resize_terminal', { rows, cols }); } catch (e) { lastSize = null; throw e; }
}
term.onResize(size => resizeTerminal(size).catch(fail));
new ResizeObserver(() => fit.fit()).observe(document.getElementById('terminal'));
document.getElementById('local').onclick = () => open();
document.getElementById('connect').onsubmit = e => { e.preventDefault(); open(document.getElementById('host').value.trim(), document.getElementById('user').value.trim(), Number(document.getElementById('port').value), tmuxInput.value.trim()); };
// Initial open runs after retry controls have been initialized below.

const form = document.getElementById('connect');
const sharedLabel = document.createElement('label'); sharedLabel.textContent = 'SSH chia sẻ (host/key/jump rõ ràng, không đọc SSH config)';
const sharedChoice = document.createElement('input'); sharedChoice.type = 'checkbox'; sharedChoice.id = 'sharedSsh'; sharedLabel.append(sharedChoice); form.append(sharedLabel);
const sharedHint = document.createElement('p'); sharedHint.textContent = 'Cần host key đã tin trong known_hosts chuẩn và key/agent hoặc credential đã lưu. Jump cần profile riêng dạng user@host:port. Tunnel dùng chế độ OpenSSH thường.'; form.append(sharedHint);
const tmuxLabel = document.createElement('label'); tmuxLabel.textContent = 'Phiên tmux (tùy chọn)';
const tmuxInput = document.createElement('input'); tmuxInput.placeholder = 'work-1'; tmuxInput.maxLength = 64; tmuxInput.pattern = '(?:[A-Za-z0-9]|-){1,64}'; tmuxLabel.append(tmuxInput); form.append(tmuxLabel);
const tmuxHint = document.createElement('p'); tmuxHint.textContent = 'Tên tmux được lưu theo kết nối. Đóng tab/khóa kho chỉ ngắt SSH; tác vụ tmux vẫn chạy. Tên trống khi bật phiên bền sẽ được đặt riêng cho pane.'; tmuxLabel.after(tmuxHint);
for (const [id, caption, hint] of [['name', 'Tên kết nối', 'Máy chủ production'], ['group', 'Nhóm', 'Công việc'], ['keyPath', 'Private key (tùy chọn)', 'Đường dẫn file key'], ['jumpHost', 'Jump host (tùy chọn)', 'user@bastion:22']]) {
  const label = document.createElement('label'); label.textContent = caption;
  const input = document.createElement('input'); input.id = id; input.placeholder = hint; input.maxLength = id === 'keyPath' ? 4096 : 512;
  label.append(input); form.prepend(label);
}
const profileFields = {};
let selectedConnectionId = null;
let pendingProfileId = new URLSearchParams(location.search).has('pending') ? window.parent.pendingConnection?.(sessionId) : null;
for (const [key, caption, choices] of [['environment','Môi trường',[['development','Development'],['staging','Staging'],['production','Production']]], ['persistentSession','Phiên bền',[['','Theo cài đặt chung'],['on','Bật'],['off','Tắt']]]]) {
  const label = document.createElement('label'); label.textContent = caption; const select = document.createElement('select'); select.id = key;
  for (const [value,text] of choices) { const option = document.createElement('option'); option.value=value; option.textContent=text; select.append(option); }
  label.append(select); form.append(label); profileFields[key]=select;
}
for (const [key, caption] of [['notes','Ghi chú'],['onConnect','Lệnh khởi động POSIX (luôn hỏi trước khi kết nối)'],['defaultDirectory','Thư mục remote POSIX mặc định']]) {
  const label=document.createElement('label'); label.textContent=caption; const input=document.createElement(key==='defaultDirectory'?'input':'textarea'); input.id=key; input.maxLength=4096; label.append(input); form.append(label); profileFields[key]=input;
}
function connectionProfile() { return Object.fromEntries([...Object.entries(profileFields).map(([key,input])=>[key,input.value]), ['tmuxName',tmuxInput.value.trim()], ['connectionId',selectedConnectionId], ['tunnels',tunnelDraft.map(item=>({...item}))]]); }
let editing = null;
let editingSnapshot = null;
const savedList = document.createElement('div'); form.after(savedList);
const search = document.createElement('input'); search.placeholder = 'Tìm kết nối…'; search.setAttribute('aria-label', 'Tìm kết nối'); savedList.before(search); search.oninput = renderSaved;
let saved = [];
let savedSnapshot = '[]';
async function loadSaved() { try { saved = await invoke('vault_load'); savedSnapshot = JSON.stringify(saved); renderSaved(); const pending = saved.find(c => c.id === pendingProfileId); pendingProfileId = null; if (pending) fillConnection(pending); } catch (e) { fail(e); } }
function renderSaved() {
  savedList.replaceChildren();
  for (const c of saved) {
    if (!SnippetTools.fold(`${c.name || ''} ${c.group || ''} ${c.notes || ''} ${c.host} ${c.user}`).includes(SnippetTools.fold(search.value))) continue;
    const row = document.createElement('section');
    const button = document.createElement('button'); button.textContent = `${c.user}@${c.host}:${c.port}`;
    button.textContent = `${c.group ? c.group + ' / ' : ''}${c.name || button.textContent}`;
    const fill = () => fillConnection(c);
    button.onclick = () => { fill(); open(c.host, c.user, c.port); };
    const edit = document.createElement('button'); edit.textContent = 'Sửa'; edit.onclick = () => { fill(); editing = c; editingSnapshot = savedSnapshot; save.textContent = 'Cập nhật kết nối'; };
    const remove = document.createElement('button'); remove.textContent = 'Xóa'; remove.onclick = () => { if (!confirm('Xóa cấu hình ' + (c.name || c.host) + '?')) return; saved = saved.filter(x => x !== c); persist(); };
    const duplicate = document.createElement('button'); duplicate.textContent = 'Sao chép'; duplicate.onclick = async () => { try { await invoke('vault_duplicate',{target:c,expected:JSON.parse(savedSnapshot)}); window.parent.dispatchEvent(new Event('connections-changed')); } catch(e){fail(e);} };
    const credential = document.createElement('button'); credential.textContent = c.hasPassword || c.hasPassphrase ? 'Đổi/xóa credential đã lưu' : 'Lưu credential'; credential.onclick = () => editCredentials(c);
    row.append(button, edit, duplicate, credential, remove); savedList.append(row);
  }
}
function fillConnection(c) { tunnelDraft=(c.tunnels||[]).map(item=>({...item}));renderTunnelDraft(); selectedConnectionId=c.id || null; tmuxInput.value = c.tmuxName || ''; for (const [key,input] of Object.entries(profileFields)) input.value = c[key] || (key==='environment'?'development':''); for (const key of ['host', 'user', 'port', 'name', 'group', 'keyPath', 'jumpHost']) document.getElementById(key).value = c[key] || (key === 'port' ? 22 : ''); }
const save = document.createElement('button'); save.type = 'button'; save.textContent = 'Lưu kết nối'; form.append(save);
async function persist(expected = savedSnapshot) { try { await invoke('vault_save', { connections: saved, expected: JSON.parse(expected) }); savedSnapshot = JSON.stringify(saved); renderSaved(); window.parent.dispatchEvent(new Event('connections-changed')); } catch (e) { fail(e); await loadSaved(); } }
save.onclick = () => {
  if (!form.reportValidity()) return;
  const c = { ...(editing || {}), ...connectionProfile(), host: document.getElementById('host').value.trim(), user: document.getElementById('user').value.trim(), port: Number(document.getElementById('port').value) };
  delete c.connectionId;
  if (!editing) c.id=crypto.randomUUID();
  for (const key of ['name', 'group', 'keyPath', 'jumpHost']) c[key] = document.getElementById(key).value.trim();
  if (!c.host) return;
  const expected = editingSnapshot || savedSnapshot;
  saved = [c, ...saved.filter(x => !(editing && (editing.id ? x.id===editing.id : !x.id && x.host===editing.host && x.user===editing.user && x.port===editing.port)))];
  editing = null; editingSnapshot = null; save.textContent = 'Lưu kết nối'; persist(expected);
};
renderSaved();
const tools = document.createElement('div'); tools.className = 'terminal-tools';
const autoLabel = document.createElement('label'); autoLabel.textContent = 'Tự nối lại';
autoLabel.title = 'Tối đa 3 lần kể từ kết nối thủ công; tmux tối đa 10 phút kể từ mất kết nối đầu tiên. Kết nối lại thủ công đặt lại giới hạn. Không chạy lại startup.';
const autoReconnect = document.createElement('input'); autoReconnect.type = 'checkbox'; autoReconnect.checked = true; autoLabel.append(autoReconnect); tools.append(autoLabel);
const stopRetry = document.createElement('button'); stopRetry.textContent = 'Dừng nối lại'; stopRetry.hidden = true; tools.append(stopRetry);
const retry = createRetry({
  expired: () => { cancelRetry(); status.textContent = 'Đã hết giới hạn 10 phút nối lại'; },
  alive: () => !paneLocked && autoReconnect.checked && window.parent.paneCanOpen?.(sessionId) !== false,
  changed: (state, reason) => { stopRetry.hidden = !state; if (state) status.textContent = `Nối lại lần ${state.attempt} sau ${state.delay / 1000} giây — không chạy lại lệnh khởi động`; else if (reason === 'exhausted') status.textContent = 'Đã hết lượt tự nối lại — dùng Kết nối lại để thử tiếp'; },
  attempt: async valid => {
    const c = currentConnection;
    const attempt = async source => {
      if (!valid()) return false;
      document.getElementById('keyPath').value = c.keyPath; document.getElementById('jumpHost').value = c.jumpHost;
      sharedChoice.checked = c.shared; retryOpen = true;
      try {
        if (!await open(c.host, c.user, c.port, c.tmuxName, c.profile, source, true, valid, c.tmuxTarget, true)) return false;
        // A spawned OpenSSH process is not an authenticated shell; keep the budget until it stays alive.
        await new Promise(resolve => setTimeout(resolve, 5000));
        const success = valid() && await invoke('terminal_running');
        if (success) retryEpisode = false;
        return success;
      } finally { retryOpen = false; }
    };
    return c.shared ? window.parent.reconnectShared(c.group, attempt) : attempt(null);
  },
});
function cancelRetry() { autoReconnect.checked = false; retry.stop(); if (retryOpen && generation === retryGeneration) { connected = false; generation++; invoke('close_terminal').catch(fail); } }
autoReconnect.onchange = () => { if (!autoReconnect.checked) cancelRetry(); else if (!connected && !opening && currentConnection.host && !paneLocked) { retryEpisode = true; retry.start(!!currentConnection.tmuxName); } };
stopRetry.onclick = () => { cancelRetry(); status.textContent = 'Đã dừng tự nối lại'; };
window.addEventListener('unload', () => { paneLocked = true; retry.stop(); });
const reuseButton = document.createElement('button'); reuseButton.textContent = 'Thêm shell dùng chung'; reuseButton.title = 'Thêm channel SSH độc lập; không chạy lại startup/tmux nguồn';
reuseButton.onclick = () => { if (!connected || opening || !currentConnection.shared) { fail('Mở pane nguồn bằng chế độ SSH chia sẻ trước'); return; } if (!window.parent.addSharedPane?.(sessionId, { ...currentConnection, profile: { ...currentConnection.profile, onConnect: '', tmuxName: '', persistentSession: 'off' }, tmuxName: '' })) fail('Không thể thêm pane: tab đã đóng hoặc đạt giới hạn 4 pane mỗi tab / 32 phiên'); };
tools.append(reuseButton);
document.querySelector('header').after(tools);
let fontSize = Number(localStorage.getItem('fontSize')) || 14;
fontSize = Math.min(32, Math.max(10, fontSize)); term.options.fontSize = fontSize;
function zoom(delta) { fontSize = Math.min(32, Math.max(10, fontSize + delta)); term.options.fontSize = fontSize; localStorage.setItem('fontSize', String(fontSize)); fit.fit(); window.parent.dispatchEvent(new Event('display-changed')); }
for (const [text, caption, action] of [['A−', 'Giảm cỡ chữ', () => zoom(-1)], ['A+', 'Tăng cỡ chữ', () => zoom(1)], ['Kết nối lại', 'Kết nối lại phiên hiện tại', () => { document.getElementById('keyPath').value = currentConnection.keyPath; document.getElementById('jumpHost').value = currentConnection.jumpHost; open(currentConnection.host, currentConnection.user, currentConnection.port, currentConnection.tmuxName); }]]) {
  const button = document.createElement('button'); button.textContent = text; button.title = caption; button.onclick = text === 'Kết nối lại' ? () => { retry.stop(); retryEpisode=false; document.getElementById('keyPath').value=currentConnection.keyPath; document.getElementById('jumpHost').value=currentConnection.jumpHost; sharedChoice.checked=currentConnection.shared; open(currentConnection.host,currentConnection.user,currentConnection.port,currentConnection.tmuxName,currentConnection.profile,null,true,()=>!paneLocked,currentConnection.tmuxTarget); } : action; tools.append(button);
}
const terminalFonts = { ubuntu:'"Ubuntu Sans Mono", Consolas, monospace', consolas: 'Consolas, "Liberation Mono", monospace', cascadia: '"Cascadia Code", Consolas, monospace', system: 'monospace' };
const terminalThemes = {
  dark: { background: '#11151d', foreground: '#d8e1ef', cursor: '#d8e1ef', selectionBackground: '#39516d' },
  light: { background: '#fafafa', foreground: '#202124', cursor: '#202124', selectionBackground: '#b8d6f5' },
  aubergine: { background: '#300a24', foreground: '#eeeeec', cursor: '#eeeeec', selectionBackground: '#75506b',black:'#2e3436',red:'#cc0000',green:'#4e9a06',yellow:'#c4a000',blue:'#3465a4',magenta:'#75507b',cyan:'#06989a',white:'#d3d7cf',brightBlack:'#555753',brightRed:'#ef2929',brightGreen:'#8ae234',brightYellow:'#fce94f',brightBlue:'#729fcf',brightMagenta:'#ad7fa8',brightCyan:'#34e2e2',brightWhite:'#eeeeec' },
};
function displayChoice(label, key, choices) {
  const select = document.createElement('select'); select.setAttribute('aria-label', label);
  for (const [value, text] of choices) { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); }
  select.onchange = () => { try { localStorage.setItem(key, select.value); window.parent.dispatchEvent(new Event('display-changed')); } catch (e) { fail(e); } };
  tools.append(select); return select;
}
const fontChoice = displayChoice('Font terminal', 'terminalFont', [['ubuntu','Ubuntu Sans Mono'],['consolas', 'Consolas'], ['cascadia', 'Cascadia Code'], ['system', 'Monospace hệ thống']]);
const themeChoice = displayChoice('Màu terminal', 'terminalTheme', [['dark', 'Tối'], ['light', 'Sáng'], ['aubergine', 'Aubergine'], ['system', 'Theo hệ thống']]);
function applyDisplay() {
  const font = localStorage.getItem('terminalFont'); const theme = localStorage.getItem('terminalTheme');
  fontChoice.value = Object.hasOwn(terminalFonts, font) ? font : 'ubuntu';
  themeChoice.value = theme === 'system' || Object.hasOwn(terminalThemes, theme) ? theme : 'aubergine';
  fontSize = Math.min(32, Math.max(10, Number(localStorage.getItem('fontSize')) || 14));
  term.options.fontSize = fontSize; term.options.fontFamily = terminalFonts[fontChoice.value]; const background = localStorage.getItem('terminalBackground'); const baseTheme = terminalThemes[themeChoice.value === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : themeChoice.value]; term.options.theme = /^#[0-9a-f]{6}$/i.test(background || '') ? { ...baseTheme, background } : baseTheme;
  document.getElementById('terminal').style.background = term.options.theme.background;
  fit.fit();
}
window.parent.addEventListener('display-changed', applyDisplay);
const onDisplayStorage = event => { if (['fontSize', 'terminalFont', 'terminalTheme', 'terminalBackground', null].includes(event.key)) applyDisplay(); };
window.addEventListener('storage', onDisplayStorage);
window.addEventListener('unload', () => { window.parent.removeEventListener('display-changed', applyDisplay); window.removeEventListener('storage', onDisplayStorage); });
applyDisplay();
const terminalSystemTheme = matchMedia('(prefers-color-scheme: light)'); terminalSystemTheme.addEventListener('change', applyDisplay);
window.addEventListener('unload', () => terminalSystemTheme.removeEventListener('change', applyDisplay));
const searchScript = document.createElement('script'); searchScript.src = 'addon-search.js';
searchScript.onload = () => {
  const addon = new SearchAddon.SearchAddon(); term.loadAddon(addon);
  const input = document.createElement('input'); input.placeholder = 'Tìm trong terminal (Ctrl+F)'; input.setAttribute('aria-label', 'Tìm trong terminal');
  const count = document.createElement('span'); count.setAttribute('role', 'status');
  addon.onDidChangeResults(({ resultIndex, resultCount }) => { count.textContent = `${resultIndex < 0 ? 0 : resultIndex + 1}/${resultCount}`;window.parent.dispatchEvent(new CustomEvent('terminal-search-result',{detail:{id:sessionId,generation,text:count.textContent}})); });
  let options = { decorations: { matchBackground: '#6a4b16', matchBorder: '#eab95a', matchOverviewRuler: '#eab95a', activeMatchBackground: '#256d60', activeMatchBorder: '#9ee8d6', activeMatchColorOverviewRuler: '#9ee8d6' } };
  input.oninput = () => { if (input.value) addon.findNext(input.value, options); else { addon.clearDecorations(); count.textContent = ''; } };
  input.onkeydown = event => { if (window.terminalComposing?.() || event.isComposing || event.keyCode === 229) return; if (event.key === 'Enter') { event.preventDefault(); event.shiftKey ? addon.findPrevious(input.value, options) : addon.findNext(input.value, options); } if (event.key === 'Escape') { input.value = ''; addon.clearDecorations(); term.focus(); } };
  const caseLabel = document.createElement('label'); caseLabel.textContent = 'Aa'; caseLabel.title = 'Phân biệt hoa thường';
  const caseSensitive = document.createElement('input'); caseSensitive.type = 'checkbox'; caseSensitive.setAttribute('aria-label','Phân biệt hoa thường'); caseLabel.append(caseSensitive);
  caseSensitive.onchange = () => { options = { ...options, caseSensitive: caseSensitive.checked }; input.oninput(); };
  for (const [caption, previous] of [['Trước',true],['Tiếp',false]]) { const button=document.createElement('button'); button.textContent=caption; button.onclick=()=>{if(input.value)(previous?addon.findPrevious(input.value,options):addon.findNext(input.value,options));};tools.append(button); }
  tools.append(input, count, caseLabel);
  window.terminalSearch={find:(value,sensitive,previous=false)=>{input.value=value;options={...options,caseSensitive:sensitive};if(!value){addon.clearDecorations();count.textContent='';return;}return previous?addon.findPrevious(value,options):addon.findNext(value,options);},clear:()=>{input.value='';addon.clearDecorations();}};
  window.addEventListener('terminal-find', () => { if(window.parent.openTerminalSearch)window.parent.openTerminalSearch(sessionId);else{input.focus();input.select();} });
};
searchScript.onerror = () => fail('Không tải được chức năng tìm terminal'); document.head.append(searchScript);
const tunnelButton = document.createElement('button'); tunnelButton.textContent = 'Tunnel'; tools.append(tunnelButton);
const tunnelDialog = document.createElement('dialog');
const tunnelForm = document.createElement('form');
const tunnelHint = document.createElement('p'); tunnelHint.textContent = 'Tunnel dùng cùng tiến trình SSH, tự đóng theo phiên. Áp dụng/dừng sẽ kết nối lại phiên này. Remote forward còn phụ thuộc chính sách GatewayPorts trên máy chủ.';
const tunnelKind = document.createElement('select'); tunnelKind.setAttribute('aria-label', 'Loại tunnel');
for (const [value, text] of [['local', 'Local (-L)'], ['remote', 'Remote (-R)'], ['dynamic', 'SOCKS5 (-D)']]) { const option = document.createElement('option'); option.value = value; option.textContent = text; tunnelKind.append(option); }
const fields = {};
for (const [key, text, value, type] of [['listenPort', 'Cổng nghe trên loopback', '8080', 'number'], ['targetHost', 'Máy đích (local: nhìn từ server; remote: nhìn từ máy này)', '127.0.0.1', 'text'], ['targetPort', 'Cổng đích', '80', 'number']]) {
  const label = document.createElement('label'); label.textContent = text; const input = document.createElement('input'); input.type = type; input.value = value; input.required = true; if (type === 'number') { input.min = 1; input.max = 65535; } label.append(input); fields[key] = input; tunnelForm.append(label);
}
tunnelKind.onchange = () => { fields.targetHost.disabled = fields.targetPort.disabled = tunnelKind.value === 'dynamic'; };
const tunnelApply = document.createElement('button'); tunnelApply.textContent = 'Áp dụng và kết nối lại';
const tunnelStop = document.createElement('button'); tunnelStop.type = 'button'; tunnelStop.textContent = 'Dừng tunnel và kết nối lại';
const tunnelCancel = document.createElement('button'); tunnelCancel.type = 'button'; tunnelCancel.textContent = 'Đóng';
const tunnelError = document.createElement('p'); tunnelError.setAttribute('role', 'alert');
tunnelForm.prepend(tunnelHint, tunnelKind); tunnelForm.append(tunnelApply, tunnelStop, tunnelCancel, tunnelError); tunnelDialog.append(tunnelForm); document.body.append(tunnelDialog);
tunnelButton.onclick = () => { if (!currentConnection.host) { fail('Mở phiên SSH trước khi tạo tunnel'); return; } if (currentConnection.shared) { fail('Tunnel cần phiên OpenSSH thường; phiên chia sẻ hiện tại được giữ nguyên'); return; } tunnelError.textContent = ''; tunnelDialog.showModal(); };
async function reconnectTunnel() {
  if(currentConnection.shared){tunnelError.textContent='Tunnel cần owner OpenSSH thường';return;}
  sharedChoice.checked=false;
  document.getElementById('keyPath').value = currentConnection.keyPath; document.getElementById('jumpHost').value = currentConnection.jumpHost;
  retry.stop(); retryEpisode = false;
  tunnelDialog.close(); await open(currentConnection.host, currentConnection.user, currentConnection.port, currentConnection.tmuxName, currentConnection.profile, null, true, () => !paneLocked, currentConnection.tmuxTarget);
}
tunnelForm.onsubmit = event => { event.preventDefault(); if (!confirm('Kết nối lại sẽ kết thúc shell hiện tại. Tiếp tục?')) return; activeTunnels = [{ kind: tunnelKind.value, listenPort: Number(fields.listenPort.value), targetHost: fields.targetHost.value.trim(), targetPort: Number(fields.targetPort.value) }]; reconnectTunnel(); };
tunnelStop.onclick = () => { if (!confirm('Dừng tunnel sẽ kết thúc shell hiện tại và kết nối lại. Tiếp tục?')) return; activeTunnels = []; reconnectTunnel(); };
tunnelCancel.onclick = () => tunnelDialog.close();
const tunnelList=document.createElement('div');tunnelList.setAttribute('aria-label','Tunnel trong profile');
const tunnelAdd=document.createElement('button');tunnelAdd.type='button';tunnelAdd.textContent='Thêm vào danh sách';
const tunnelApplyList=document.createElement('button');tunnelApplyList.type='button';tunnelApplyList.textContent='Áp dụng danh sách và kết nối lại';
const tunnelSave=document.createElement('button');tunnelSave.type='button';tunnelSave.textContent='Lưu tunnel vào profile';
const tunnelSavedHint=document.createElement('p');tunnelSavedHint.textContent='Tối đa16 tunnel/profile. Lưu không mở cổng; lần kết nối profile tiếp theo sẽ hỏi trước. Tunnel chưa lưu chỉ dùng phiên hiện tại.';
tunnelForm.append(tunnelSavedHint,tunnelAdd,tunnelList,tunnelApplyList,tunnelSave);
function renderTunnelDraft(){
  tunnelList.replaceChildren();
  tunnelDraft.forEach((item,index)=>{const row=document.createElement('section'),text=document.createElement('span'),remove=document.createElement('button');text.textContent=item.kind+' :'+item.listenPort+' → '+item.targetHost+':'+item.targetPort;remove.type='button';remove.textContent='Xóa tunnel '+(index+1);remove.onclick=()=>{tunnelDraft.splice(index,1);renderTunnelDraft();};row.append(text,remove);tunnelList.append(row);});
}
tunnelAdd.onclick=()=>{
  if(!tunnelForm.reportValidity())return;
  const item={kind:tunnelKind.value,listenPort:Number(fields.listenPort.value),targetHost:fields.targetHost.value.trim(),targetPort:Number(fields.targetPort.value)};
  if(tunnelDraft.length>=16||tunnelDraft.some(old=>(old.kind==='remote')===(item.kind==='remote')&&old.listenPort===item.listenPort)){tunnelError.textContent='Tối đa16 tunnel; không trùng cổng nghe trên cùng máy.';return;}
  tunnelDraft.push(item);tunnelError.textContent='';renderTunnelDraft();
};
tunnelApplyList.onclick=()=>{if(!confirm('Áp dụng '+tunnelDraft.length+' tunnel sẽ kết thúc shell hiện tại. Tiếp tục?'))return;activeTunnels=tunnelDraft.map(item=>({...item}));reconnectTunnel();};
tunnelSave.onclick=async()=>{
  const c=saved.find(item=>item.id===currentConnection.profile?.connectionId&&item.host===currentConnection.host&&item.user===currentConnection.user&&item.port===currentConnection.port&&(item.keyPath||'')===currentConnection.keyPath&&(item.jumpHost||'')===currentConnection.jumpHost);
  if(!c){tunnelError.textContent='Chọn và kết nối một profile đã lưu đúng endpoint trước khi lưu tunnel.';return;}
  const targetGeneration=generation,tunnels=tunnelDraft.map(item=>({...item}));
  tunnelSave.disabled=true;
  try{await invoke('vault_save',{connections:saved.map(item=>item.id===c.id?{...item,tunnels}:item),expected:JSON.parse(savedSnapshot)});if(generation===targetGeneration&&currentConnection.profile?.connectionId===c.id)currentConnection.profile={...currentConnection.profile,tunnels};await loadSaved();window.parent.dispatchEvent(new Event('connections-changed'));tunnelError.textContent='Đã lưu tunnel mã hóa trong profile; cổng đang chạy không thay đổi.';}
  catch(error){tunnelError.textContent=String(error);await loadSaved();}
  finally{tunnelSave.disabled=false;}
};
loadSaved().then(() => {
  const shared = window.parent.takeSharedRequest?.(sessionId);
  if (!shared) return;
  document.getElementById('keyPath').value = shared.keyPath; document.getElementById('jumpHost').value = shared.jumpHost;
  sharedChoice.checked = true;
  open(shared.host, shared.user, shared.port, '', shared.profile, shared.sourceId);
});
window.parent.addEventListener('connections-changed', loadSaved);
window.addEventListener('unload', () => window.parent.removeEventListener('connections-changed', loadSaved));
if (localStorage.getItem('connections')) {
  const migrate = document.createElement('button'); migrate.textContent = 'Nhập cấu hình từ bản thử nghiệm'; savedList.before(migrate);
  migrate.onclick = async () => { try { const old = JSON.parse(localStorage.getItem('connections')); if (!Array.isArray(old)) throw new Error('Cấu hình cũ không hợp lệ'); await invoke('vault_save', { connections: [...saved, ...old], expected: JSON.parse(savedSnapshot) }); localStorage.removeItem('connections'); migrate.remove(); window.parent.dispatchEvent(new Event('connections-changed')); } catch (e) { fail(e); } };
}
setInterval(async () => {
  if (!connected || opening) return;
  const current = generation;
  try { if (!await invoke('terminal_running') && current === generation) { connected = false; status.textContent = 'Phiên đã kết thúc'; if (!retryEpisode && currentConnection.host && autoReconnect.checked && !paneLocked && await invoke('terminal_retryable') && current === generation) { retryEpisode = true; retry.start(!!currentConnection.tmuxName); } } } catch (e) { fail(e); }
}, 2000);
if (!new URLSearchParams(location.search).has('pending')) open();
else status.textContent = 'Bố cục chờ — chọn Local hoặc kết nối để tiếp tục';
const sftpScript = document.createElement('script'); sftpScript.src = 'sftp.js'; document.head.append(sftpScript);
const snippetsScript = document.createElement('script'); snippetsScript.src = 'snippets.js'; document.head.append(snippetsScript);
const logScript = document.createElement('script'); logScript.src = 'session-log.js'; document.head.append(logScript);
const metricsScript = document.createElement('script'); metricsScript.src = 'metrics.js'; document.head.append(metricsScript);
const hostKeysScript = document.createElement('script'); hostKeysScript.src = 'host-keys.js'; document.head.append(hostKeysScript);
const tmuxScript = document.createElement('script'); tmuxScript.src = 'tmux.js'; document.head.append(tmuxScript);
const uxScript = document.createElement('script'); uxScript.src = 'terminal-ux.js'; document.head.append(uxScript);

const credentialDialog=document.createElement('dialog'); const credentialForm=document.createElement('form');
const credentialHint=document.createElement('p'); credentialHint.textContent='Lưu trong kho mã hóa. Không đưa vào backup. Credential chỉ dùng khi endpoint/key/jump khớp và host key đã tin. Nhập lại cả hai trường; để trống cả hai để xóa.';
const credentialInputs={};
for(const [key,caption] of [['password','Mật khẩu SSH'],['passphrase','Passphrase private key']]) { const label=document.createElement('label'); label.textContent=caption; const input=document.createElement('input'); input.type='password'; input.autocomplete='new-password'; input.maxLength=4096; label.append(input); credentialForm.append(label); credentialInputs[key]=input; }
const credentialSave=document.createElement('button'); credentialSave.textContent='Lưu credential'; const credentialCancel=document.createElement('button'); credentialCancel.type='button'; credentialCancel.textContent='Hủy'; const credentialError=document.createElement('p'); credentialError.setAttribute('role','alert');
credentialForm.prepend(credentialHint); credentialForm.append(credentialSave,credentialCancel,credentialError); credentialDialog.append(credentialForm); document.body.append(credentialDialog);
let credentialTarget=null; let credentialExpected=null;
function editCredentials(c) { credentialTarget=c; credentialExpected=JSON.parse(savedSnapshot); credentialError.textContent=''; credentialDialog.showModal(); }
credentialCancel.onclick=()=>credentialDialog.close(); credentialDialog.onclose=()=>{ for(const input of Object.values(credentialInputs)) input.value=''; credentialTarget=credentialExpected=null; };
credentialForm.onsubmit=async event=>{ event.preventDefault(); if(!credentialTarget || credentialSave.disabled) return; if(!confirm('Thay credential đã lưu cho '+credentialTarget.host+'? Để trống cả hai trường sẽ xóa.')) return; credentialSave.disabled=true;
  const password=credentialInputs.password.value,passphrase=credentialInputs.passphrase.value; for(const input of Object.values(credentialInputs)) input.value='';
  try { await invoke('vault_credentials',{target:credentialTarget,password,passphrase,expected:credentialExpected}); credentialDialog.close(); window.parent.dispatchEvent(new Event('connections-changed')); } catch(e){ credentialError.textContent=String(e); } finally { credentialSave.disabled=false; }
};

const importButton=document.createElement('button'); importButton.textContent='Nhập SSH config'; savedList.before(importButton);
const importDialog=document.createElement('dialog'); const importText=document.createElement('textarea'); importText.setAttribute('aria-label','Nội dung SSH config'); importText.maxLength=1024*1024;
const importRead=document.createElement('button'); importRead.textContent='Đọc ~/.ssh/config'; const importPreview=document.createElement('button'); importPreview.textContent='Xem trước nội dung'; const importApply=document.createElement('button'); importApply.textContent='Nhập các mục mới'; importApply.disabled=true;
const importClose=document.createElement('button'); importClose.textContent='Đóng'; const importResult=document.createElement('pre'); importResult.setAttribute('role','status');
importDialog.append(importText,importRead,importPreview,importResult,importApply,importClose); document.body.append(importDialog); let importData=null; let importExpected=null;
importButton.onclick=()=>{ importDialog.showModal(); }; importClose.onclick=()=>importDialog.close(); importDialog.onclose=()=>{ importText.value=''; importResult.textContent=''; importData=null; importExpected=null; importApply.disabled=true; };
importText.oninput=()=>{ importData=null; importApply.disabled=true; };
async function previewImport(text) { importApply.disabled=true; importData=null; try { const result=await invoke('ssh_config_preview',{text}); importExpected=JSON.parse(savedSnapshot); importData=result.connections; importResult.textContent=importData.map(c=>`${c.name}: ${c.user}@${c.host}:${c.port}${c.jumpHost?' qua '+c.jumpHost:''}`).join('\n')+'\n'+result.warnings.join('\n')+'\nKhông tự kết nối hay chạy lệnh. Mục trùng endpoint được giữ nguyên.'; importApply.disabled=!importData.length; } catch(e){ importResult.textContent=String(e); } }
importRead.onclick=()=>previewImport(null); importPreview.onclick=()=>previewImport(importText.value);
importApply.onclick=async()=>{ if(!importData || !confirm('Nhập cấu hình mới vào kho, giữ nguyên endpoint trùng?')) return; importApply.disabled=true;
  const merged=[...importExpected]; for(const item of importData) if(!merged.some(c=>c.host===item.host && c.user===item.user && c.port===item.port)) merged.push(item);
  try { await invoke('vault_save',{connections:merged,expected:importExpected}); importDialog.close(); window.parent.dispatchEvent(new Event('connections-changed')); } catch(e){ importResult.textContent=String(e); }
};
window.parent.__TAURI__.event.listen('vault-locked',()=>{ paneLocked=true; retry.stop(); generation++; connected=false; credentialDialog.close(); importDialog.close(); });
const paneHostScript=document.createElement('script');paneHostScript.src='pane-host.js';document.head.append(paneHostScript);
