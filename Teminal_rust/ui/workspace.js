const tabs = document.createElement('nav');
const panes = document.createElement('div'); panes.id = 'panes';
const add = document.createElement('button'); add.textContent = '+ Terminal';
document.body.replaceChildren(tabs, panes);
tabs.append(add);
const sessions = new Map();
let workspaceQuestion = null;
function askWorkspace(message, initial) {
  if (workspaceQuestion) return Promise.resolve(null);
  const dialog = document.createElement('dialog'); dialog.className = 'workspace-question';
  const form = document.createElement('form'); const text = document.createElement('p'); text.textContent = message; form.append(text);
  const input = initial === undefined ? null : document.createElement('input');
  if (input) { input.value = initial; input.maxLength = 100; input.required = true; input.setAttribute('aria-label','Tên tab'); form.append(input); }
  const agree = document.createElement('button'); agree.textContent = input ? 'Lưu tên' : 'Đồng ý';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Hủy';
  form.append(agree,cancel); dialog.append(form); document.body.append(dialog); workspaceQuestion = dialog;
  return new Promise(resolve => {
    let finished = false;
    const finish = result => { if (finished) return; finished = true; if (workspaceQuestion === dialog) workspaceQuestion = null; dialog.close(); dialog.remove(); focusPane(activeId); resolve(result); };
    form.onsubmit = event => { event.preventDefault(); if (input && !input.value.trim()) { input.setCustomValidity('Tên tab không được để trống'); input.reportValidity(); return; } finish(input ? input.value.trim() : true); };
    if (input) input.oninput = () => input.setCustomValidity('');
    cancel.onclick = () => finish(null);
    dialog.oncancel = event => { event.preventDefault(); finish(null); };
    dialog.onclose = () => finish(null);
    dialog.showModal(); if (input) { input.focus(); input.select(); } else cancel.focus();
  });
}
window.confirmWorkspace = message => askWorkspace(message);
const reconnectGroups = new Map();
window.sharedGroupFor = id => sessions.get(id)?.frame.contentWindow.sharedGroup?.();
window.reconnectShared = async (group, action) => {
  const previous = reconnectGroups.get(group) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => {
    const source = [...sessions].find(([, pane]) => !pane.closing && pane.frame.contentWindow.sharedReconnectState?.(group));
    return action(source?.[0] || null);
  });
  reconnectGroups.set(group, next);
  try { return await next; } finally { if (reconnectGroups.get(group) === next) reconnectGroups.delete(group); }
};
// Window size is separate from the pane layout; neither stores terminal input.
async function initWindow() {
  const api = window.__TAURI__.window;
  if (!api) return;
  const current = api.getCurrentWindow();
  let bounds = {}; let restoring = true; let saveTimer;
  async function rememberWindow() {
    if (restoring || await current.isMinimized()) return;
    if (await current.isMaximized()) bounds = { ...bounds, maximized: true };
    else {
      const size = (await current.innerSize()).toLogical(await current.scaleFactor()); const position = await current.outerPosition();
      bounds = { width: size.width, height: size.height, x: position.x, y: position.y, maximized: false };
    }
    localStorage.setItem('workspaceWindow', JSON.stringify(bounds));
  }
  const changed = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => rememberWindow().catch(e => { add.title = String(e); }), 100); };
  try {
    await current.onCloseRequested(async event => {
      event.preventDefault();
      try {
        const running = await Promise.all([...sessions.keys()].map(id => window.backendInvoke('terminal_running', { id })));
        if (running.some(Boolean) && !await askWorkspace('Còn phiên terminal. Thoát sẽ ngắt mọi phiên SSH/local; phiên tmux vẫn chạy. Thoát?')) return;
        clearTimeout(saveTimer); await rememberWindow().catch(e => { add.title = String(e); });
        await window.backendInvoke('vault_lock');
        await current.destroy();
      } catch (e) { add.title = String(e); }
    });
    await current.onResized(changed); await current.onMoved(changed);
    bounds = JSON.parse(localStorage.getItem('workspaceWindow')) || {};
    if (Number.isFinite(bounds.width) && Number.isFinite(bounds.height)) {
      const monitors = await api.availableMonitors();
      const monitor = monitors.find(m => Number.isFinite(bounds.x) && Number.isFinite(bounds.y) && bounds.x >= m.position.x && bounds.y >= m.position.y && bounds.x < m.position.x + m.size.width && bounds.y < m.position.y + m.size.height) || await api.currentMonitor() || monitors[0];
      const area = monitor?.workArea; const scale = monitor?.scaleFactor || 1;
      if (area) await current.setPosition(new window.__TAURI__.dpi.PhysicalPosition(area.position.x, area.position.y));
      bounds.width = Math.max(700, Math.min(area ? area.size.width / scale : screen.availWidth, bounds.width)); bounds.height = Math.max(450, Math.min(area ? area.size.height / scale - 40 : screen.availHeight, bounds.height));
      await current.setSize(new window.__TAURI__.dpi.LogicalSize(bounds.width, bounds.height));
      if (area) {
        const outer = await current.outerSize();
        bounds.x = Math.max(area.position.x, Math.min(area.position.x + Math.max(0, area.size.width - outer.width), Number.isFinite(bounds.x) ? bounds.x : area.position.x));
        bounds.y = Math.max(area.position.y, Math.min(area.position.y + Math.max(0, area.size.height - outer.height), Number.isFinite(bounds.y) ? bounds.y : area.position.y));
        await current.setPosition(new window.__TAURI__.dpi.PhysicalPosition(bounds.x, bounds.y));
      }
      if (bounds.maximized === true) await current.maximize();
    }
  } catch (e) { add.title = String(e); } finally { restoring = false; await rememberWindow().catch(e => { add.title = String(e); }); }
}
initWindow();
const appearance = document.createElement('select'); appearance.className = 'app-appearance'; appearance.setAttribute('aria-label', 'Giao diện ứng dụng');
for (const [value, text] of [['system', 'Theo hệ thống'], ['dark', 'Giao diện tối'], ['light', 'Giao diện sáng']]) { const option = document.createElement('option'); option.value = value; option.textContent = text; appearance.append(option); }
tabs.append(appearance);
appearance.onchange = () => { try { localStorage.setItem('appTheme', appearance.value); window.dispatchEvent(new Event('appearance-changed')); } catch (e) { appearance.title = String(e); } };
window.AppAppearance.apply();
let activeId = null;
const jobs = new Map();
let activeJob = null;
const split = document.createElement('button'); split.textContent = 'Chia màn hình'; split.setAttribute('aria-pressed', 'false'); tabs.append(split);
const direction = document.createElement('button'); direction.textContent = 'Xếp trên/dưới'; direction.hidden = true; tabs.append(direction);
function saveLayout() {
  try { localStorage.setItem('workspaceLayout', JSON.stringify({ version: 1, active: [...jobs.keys()].indexOf(activeJob), jobs: [...jobs.values()].map(job => ({ title: job.button.textContent, active: job.ids.indexOf(job.activeId), stacked: job.stacked, ratio: job.ratio, panes: job.ids.map(id => ({ connectionId: sessions.get(id).connectionId || null })) })) })); }
  catch (e) { add.title = String(e); }
}
function renderPanes() {
  const job = jobs.get(activeJob);
  const divided = job?.ids.length > 1 && !job.zoom;
  panes.classList.toggle('split', divided);
  panes.classList.toggle('stacked', !!job?.stacked);
  panes.dataset.count = job?.ids.length || 0;
  panes.style.setProperty('--ratio', (job?.ratio || 50) + '%');
  split.setAttribute('aria-pressed', String(divided)); split.disabled = !job || job.ids.length >= 4; direction.hidden = !divided;
  split.disabled ||= sessions.size >= 32; add.disabled = sessions.size >= 32;
  closeActive.disabled = !job; detach.disabled = !divided;
  zoomPane.disabled = !job || job.ids.length < 2; zoomPane.setAttribute('aria-pressed', String(!!job?.zoom));
  direction.textContent = job?.stacked ? 'Xếp trái/phải' : 'Xếp trên/dưới';
  for (const [id, item] of jobs) item.button.setAttribute('aria-pressed', String(id === activeJob));
  for (const [key, s] of sessions) {
    const owner = jobs.get(s.jobId); s.frame.title = owner.button.textContent + ' / Pane ' + (owner.ids.indexOf(key) + 1);
    const wasHidden=s.frame.hidden;
    s.frame.hidden = !job?.ids.includes(key) || (!!job?.zoom && key !== activeId);
    if(wasHidden!==s.frame.hidden)s.frame.contentWindow.dispatchEvent(new Event('terminal-visibility'));
    s.frame.classList.toggle('active-pane', key === activeId);
    s.frame.contentDocument?.body?.classList.toggle('workspace-split',!!divided);
    s.frame.contentDocument?.body?.classList.toggle('workspace-active',key===activeId);
    if (!s.frame.hidden) { const index = job.ids.indexOf(key); s.frame.style.gridColumn = String(job.stacked ? Math.floor(index / 2) + 1 : index % 2 + 1); s.frame.style.gridRow = String(job.stacked ? index % 2 + 1 : Math.floor(index / 2) + 1); }
  }
  divider.hidden = !divided;
  divider.setAttribute('aria-orientation', job?.stacked ? 'horizontal' : 'vertical');
  divider.setAttribute('aria-valuenow', String(job?.ratio || 50));
  window.dispatchEvent(new Event('pane-state'));
}
function activate(id) {
  if (!sessions.has(id)) return;
  activeJob = sessions.get(id).jobId;
  jobs.get(activeJob).activeId = id;
  activeId = id; renderPanes();
  window.workspaceSelectionChanged?.();
  saveLayout();
}
window.focusTerminal = id => { if (sessions.has(id) && !sessions.get(id).frame.hidden) activate(id); };
function focusPane(id) { activate(id); sessions.get(id)?.frame.contentWindow.dispatchEvent(new Event('terminal-focus')); }
split.onclick = () => { const job = jobs.get(activeJob); if (job && job.ids.length < 4) { job.zoom = false; openPane(activeJob); } };
direction.onclick = () => { const job = jobs.get(activeJob); if (job) { job.stacked = !job.stacked; renderPanes(); saveLayout(); } };
const divider = document.createElement('div'); divider.className = 'pane-divider'; divider.tabIndex = 0; divider.setAttribute('role', 'separator'); divider.setAttribute('aria-label', 'Tỷ lệ pane'); divider.setAttribute('aria-valuemin', '20'); divider.setAttribute('aria-valuemax', '80'); panes.append(divider);
function setRatio(value) { const job = jobs.get(activeJob); if (job) { job.ratio = Math.max(20, Math.min(80, value)); renderPanes(); saveLayout(); } }
divider.onpointerdown = event => { divider.setPointerCapture(event.pointerId); };
divider.onpointermove = event => { if (!divider.hasPointerCapture(event.pointerId)) return; const rect = panes.getBoundingClientRect(); setRatio(jobs.get(activeJob).stacked ? (event.clientY - rect.top) / rect.height * 100 : (event.clientX - rect.left) / rect.width * 100); };
divider.onpointerup = event => divider.releasePointerCapture(event.pointerId);
divider.onkeydown = event => { if (['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home'].includes(event.key)) { event.preventDefault(); setRatio(event.key === 'Home' ? 50 : jobs.get(activeJob).ratio + (['ArrowLeft','ArrowUp'].includes(event.key) ? -5 : 5)); } };
window.terminalTabs = () => Array.from(sessions, ([id, session]) => ({ id, title: jobs.get(session.jobId).button.textContent + ' / Pane ' + (jobs.get(session.jobId).ids.indexOf(id) + 1) }));
window.activateTerminal = focusPane;
window.rememberConnection = (id, connectionId) => { const session = sessions.get(id); if (session) { session.connectionId = connectionId || null; saveLayout(); } };
window.pendingConnection = id => sessions.get(id)?.connectionId;
window.paneCanOpen = id => sessions.has(id) && !sessions.get(id).closing;
window.paneVisible = id => sessions.has(id) && !sessions.get(id).frame.hidden && !sessions.get(id).closing;
window.isActiveTerminal = id => activeId === id;
window.addSharedPane = (sourceId, connection) => {
  const source = sessions.get(sourceId); if (!source || source.closing) return false;
  const job = jobs.get(source.jobId); if (!job || job.ids.length >= 4 || sessions.size >= 32) return false;
  job.zoom = false;
  const id = openPane(source.jobId, true, connection.profile?.connectionId);
  if (id) sessions.get(id).sharedRequest = { ...connection, sourceId };
  return id;
};
window.takeSharedRequest = id => { const session = sessions.get(id); const request = session?.sharedRequest; if (session) delete session.sharedRequest; return request; };
async function closePane(id) {
  const session = sessions.get(id); if (!session || session.closing) return;
  session.closing = true;
  try {
    await window.backendInvoke('close_terminal', { id });
    session.frame.remove(); sessions.delete(id);
    const job = jobs.get(session.jobId); job.ids = job.ids.filter(key => key !== id);
    if (!job.ids.length) { job.tab.remove(); jobs.delete(session.jobId); }
    if (activeId === id) { const next = job.ids[0] || jobs.values().next().value?.activeId; activeId = null; activeJob = null; if (next) activate(next); }
    else if (job.activeId === id) job.activeId = job.ids[0];
    renderPanes(); saveLayout();
  } catch (e) { session.frame.title = String(e); } finally { session.closing = false; }
}
const closeActive = document.createElement('button'); closeActive.textContent = 'Đóng pane'; closeActive.onclick = () => closePane(activeId); tabs.append(closeActive);
const zoomPane = document.createElement('button'); zoomPane.textContent = 'Phóng pane'; zoomPane.onclick = () => { const job = jobs.get(activeJob); if (job) { job.zoom = !job.zoom; renderPanes(); } }; tabs.append(zoomPane);
const detach = document.createElement('button'); detach.textContent = 'Pane sang tab mới'; tabs.append(detach);
detach.onclick = () => { const job = jobs.get(activeJob); if (!job || job.ids.length < 2) return; const id = activeId; job.ids = job.ids.filter(key => key !== id); job.activeId = job.ids[0]; const target = createJob(); target.ids.push(id); sessions.get(id).jobId = target.id; activate(id); };
function createJob(title = 'Công việc ' + (jobs.size + 1)) {
  const id = crypto.randomUUID(); const tab = document.createElement('div');
  const button = document.createElement('button'); button.textContent = title;
  const rename = document.createElement('button'); rename.textContent = 'Đổi tên'; rename.onclick = async () => { const value = await askWorkspace('Tên tab công việc', button.textContent); if (value && jobs.has(id)) { button.textContent = value; renderPanes(); saveLayout(); } };
  const close = document.createElement('button'); close.textContent = '×'; close.setAttribute('aria-label', 'Đóng tab công việc');
  const job = { id, tab, button, ids: [], activeId: null, stacked: false, ratio: 50 };
  button.onclick = () => focusPane(job.activeId);
  close.onclick = async () => { if (!await askWorkspace('Đóng mọi pane trong ' + button.textContent + '?')) return; for (const paneId of [...job.ids]) await closePane(paneId); };
  tab.append(button, rename, close); tabs.append(tab); jobs.set(id, job); return job;
}
function openPane(jobId, pending = false, connectionId = null) {
  const job = jobs.get(jobId); if (!job || job.ids.length >= 4 || sessions.size >= 32) return;
  const id = crypto.randomUUID();
  const frame = document.createElement('iframe'); frame.src = 'session.html' + (pending ? '?pending=1' : '') + '#' + id; frame.title = job.button.textContent + ' / Pane ' + (job.ids.length + 1);
  sessions.set(id, { frame, jobId, connectionId }); job.ids.push(id); job.activeId = id;
  panes.append(frame); activate(id); return id;
}
function open() { if (sessions.size >= 32) return; const job = createJob('Terminal cục bộ'); openPane(job.id); }
function restoreLayout() {
  let layout;
  try { const raw = localStorage.getItem('workspaceLayout'); if (raw === null) { open(); return; } layout = JSON.parse(raw); } catch (e) { add.title = String(e); }
  open(); const localId = activeId;
  if (layout?.version !== 1 || !Array.isArray(layout.jobs)) { renderPanes(); return; }
  for (const item of layout.jobs.slice(0, 32)) {
    if (sessions.size >= 32) break;
    if (!item || typeof item.title !== 'string' || !Array.isArray(item.panes) || !item.panes.length) continue;
    const job = createJob(item.title.slice(0, 100)); job.stacked = item.stacked === true; job.ratio = Number.isFinite(item.ratio) ? Math.max(20, Math.min(80, item.ratio)) : 50;
    for (const pane of item.panes.slice(0, 4)) openPane(job.id, true, typeof pane?.connectionId === 'string' && pane.connectionId.length <= 64 ? pane.connectionId : null);
    job.activeId = job.ids[Number.isInteger(item.active) ? item.active : 0] || job.ids[0];
  }
  activate(localId);
}
const lock = document.createElement('button'); lock.textContent = 'Khóa kho'; tabs.append(lock);
const gate = document.createElement('form'); gate.className = 'vault-gate';
const heading = document.createElement('h1'); heading.textContent = 'Teminal_rust';
const label = document.createElement('label'); label.textContent = 'Master password';
const password = document.createElement('input'); password.type = 'password'; password.maxLength = 1024; password.required = true; password.autocomplete = 'current-password'; label.append(password);
const submit = document.createElement('button'); submit.type='submit';submit.textContent = 'Mở kho';
const error = document.createElement('p'); error.setAttribute('role', 'alert');
const gateSymbol=document.createElement('div');gateSymbol.className='vault-symbol';gateSymbol.textContent='♙';gateSymbol.setAttribute('aria-hidden','true');
const gateSubtitle=document.createElement('p');
const passwordRow=document.createElement('div');passwordRow.className='vault-password-row';label.replaceChildren(passwordRow);passwordRow.append(password);
const reveal=document.createElement('button');reveal.type='button';reveal.textContent='Hiện';reveal.setAttribute('aria-label','Hiện mật khẩu');reveal.setAttribute('aria-pressed','false');reveal.onclick=()=>{const visible=password.type==='password';password.type=visible?'text':'password';reveal.textContent=visible?'Ẩn':'Hiện';reveal.setAttribute('aria-pressed',String(visible));password.focus();};passwordRow.append(reveal);
const confirmation=document.createElement('input');confirmation.type='password';confirmation.autocomplete='new-password';confirmation.placeholder='Nhập lại master password';confirmation.setAttribute('aria-label','Nhập lại master password');confirmation.maxLength=1024;
const caps=document.createElement('p');caps.textContent='Caps Lock đang bật.';caps.hidden=true;password.addEventListener('keydown',event=>{caps.hidden=!event.getModifierState('CapsLock');});password.addEventListener('keyup',event=>{caps.hidden=!event.getModifierState('CapsLock');});
const gateHint=document.createElement('p');gateHint.textContent='Master password không thể khôi phục. Quên là mất toàn bộ kho.';
let creatingVault=false,vaultModeReady=false;
async function refreshVaultMode(){vaultModeReady=false;submit.disabled=true;try{const state=await window.backendInvoke('vault_status');creatingVault=!state.exists;heading.textContent=creatingVault?'Tạo kho kết nối':'Mở kho kết nối';gateSubtitle.textContent=creatingVault?'Đặt master password để mã hóa máy chủ và credential đã lưu.':'Nhập master password để giải mã kho.';confirmation.hidden=!creatingVault;confirmation.required=creatingVault;password.autocomplete=creatingVault?'new-password':'current-password';password.placeholder=creatingVault?'Master password (tối thiểu12 byte)':'Master password';password.setAttribute('aria-label','Master password');gateHint.hidden=!creatingVault;submit.textContent=creatingVault?'Tạo kho':'Mở khóa';vaultModeReady=true;submit.disabled=false;}catch(e){error.textContent=String(e);}}
gate.append(gateSymbol,heading,gateSubtitle,label,confirmation,caps,error,submit,gateHint); document.body.append(gate);
tabs.hidden = true; panes.hidden = true;
refreshVaultMode();
gate.onsubmit = async event => {
  event.preventDefault();if(!vaultModeReady||submit.disabled)return;submit.disabled = true;gate.setAttribute('aria-busy','true');submit.textContent=creatingVault?'Đang tạo kho…':'Đang mở kho…'; error.textContent = '';
  try {
    const size=new TextEncoder().encode(password.value).length;if(size<12||size>1024)throw Error('Mật khẩu cần12–1024 byte UTF-8');
    if(creatingVault&&password.value!==confirmation.value)throw Error('Mật khẩu nhập lại không khớp');
    await window.backendInvoke(creatingVault?'vault_create':'vault_unlock', { password: password.value, ...(creatingVault?{confirmation:confirmation.value}:{}) }); password.value = confirmation.value = '';password.type='password';reveal.textContent='Hiện';reveal.setAttribute('aria-pressed','false');
    await loadSettings(); gate.hidden = true; tabs.hidden = false; panes.hidden = false; restoreLayout();
  } catch (e) { password.value = confirmation.value = ''; error.textContent = String(e);await refreshVaultMode(); } finally { submit.disabled = !vaultModeReady;submit.textContent=creatingVault?'Tạo kho':'Mở khóa';gate.setAttribute('aria-busy','false'); }
};
function showLocked() {
  shortcuts.close();
  workspaceQuestion?.close();
  dialog.close();
  for (const s of sessions.values()) s.frame.remove();
  for (const job of jobs.values()) job.tab.remove();
  sessions.clear(); jobs.clear(); activeId = activeJob = null; renderPanes(); tabs.hidden = true; panes.hidden = true; gate.hidden = false;confirmation.value=password.value='';password.type='password';refreshVaultMode(); password.focus();
}
window.__TAURI__.event.listen('vault-locked', showLocked);
lock.onclick = async () => {
  try {
    await window.backendInvoke('vault_lock');
    showLocked();
  } catch (e) { lock.title = String(e); }
};
add.onclick = open;
const change = document.createElement('button'); change.textContent = 'Đổi mật khẩu'; tabs.append(change);
const dialog = document.createElement('dialog');
const changeForm = document.createElement('form');
const newLabel = document.createElement('label'); newLabel.textContent = 'Mật khẩu mới';
const newPassword = document.createElement('input'); newPassword.type = 'password'; newPassword.minLength = 12; newPassword.required = true; newPassword.autocomplete = 'new-password'; newLabel.append(newPassword);
const repeatLabel = document.createElement('label'); repeatLabel.textContent = 'Nhập lại';
const repeat = document.createElement('input'); repeat.type = 'password'; repeat.required = true; repeat.autocomplete = 'new-password'; repeatLabel.append(repeat);
const apply = document.createElement('button'); apply.type='submit';apply.textContent = 'Đổi mật khẩu';
const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Hủy';
const message = document.createElement('p'); message.setAttribute('role', 'alert');
changeForm.append(newLabel, repeatLabel, apply, cancel, message); dialog.append(changeForm); document.body.append(dialog);
change.onclick = () => { message.textContent = ''; dialog.showModal(); };
cancel.onclick = () => dialog.close(); dialog.onclose = () => { newPassword.value = ''; repeat.value = ''; };
changeForm.onsubmit = async event => {
  event.preventDefault();
  if (newPassword.value !== repeat.value) { message.textContent = 'Mật khẩu nhập lại không khớp'; return; }
  apply.disabled = true;
  try { await window.backendInvoke('vault_change_password', { password: newPassword.value }); newPassword.value = ''; repeat.value = ''; dialog.close(); } catch (e) { message.textContent = String(e); } finally { apply.disabled = false; }
};
const idleLabel = document.createElement('label'); idleLabel.textContent = 'Tự khóa (phút)';
const idle = document.createElement('input'); idle.type = 'number'; idle.min = 1; idle.max = 240; idle.value = 15; idle.style.width = '65px'; idleLabel.append(idle); tabs.append(idleLabel);
idle.onchange = async () => { try { await window.backendInvoke('vault_idle', { minutes: Number(idle.value) }); } catch (e) { idle.title = String(e); } };
window.connectionSettings = { idleMinutes:15, persistentSession:false };
const persistentLabel=document.createElement('label'); persistentLabel.textContent='Phiên bền mặc định';
const persistentDefault=document.createElement('input'); persistentDefault.type='checkbox'; persistentLabel.append(persistentDefault); tabs.append(persistentLabel);
async function loadSettings() { window.connectionSettings=await window.backendInvoke('settings_load'); idle.value=window.connectionSettings.idleMinutes; persistentDefault.checked=window.connectionSettings.persistentSession; }
async function saveSettings() { const expected={...window.connectionSettings}; const value={idleMinutes:Number(idle.value),persistentSession:persistentDefault.checked}; try { await window.backendInvoke('settings_save',{value,expected}); window.dispatchEvent(new Event('settings-changed')); } catch(e){ idle.title=persistentDefault.title=String(e); } finally { await loadSettings().catch(e=>{ idle.title=persistentDefault.title=String(e); }); } }
idle.onchange=saveSettings; persistentDefault.onchange=saveSettings;
window.addEventListener('settings-changed',()=>loadSettings().catch(e=>{ idle.title=String(e); }));
let activityAt = 0;
window.noteActivity = () => { if (Date.now() - activityAt < 5000 || !gate.hidden) return; activityAt = Date.now(); window.backendInvoke('vault_activity').catch(() => {}); };
for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, event => { if (event.isTrusted) window.noteActivity(); }, { passive: true });
const backup = document.createElement('button'); backup.textContent = 'Backup / Khôi phục'; tabs.append(backup);
const backupDialog = document.createElement('dialog');
const backupForm = document.createElement('form');
const backupLabel = document.createElement('label'); backupLabel.textContent = 'Mật khẩu riêng của backup (ít nhất 12 ký tự)';
const backupPassword = document.createElement('input'); backupPassword.type = 'password'; backupPassword.minLength = 12; backupPassword.required = true; backupLabel.append(backupPassword);
const exportButton = document.createElement('button'); exportButton.type='submit';exportButton.textContent = 'Lưu backup mã hóa…';
const restoreButton = document.createElement('button'); restoreButton.type = 'button'; restoreButton.textContent = 'Nhập từ file (giữ cấu hình hiện tại)';
const backupClose = document.createElement('button'); backupClose.type = 'button'; backupClose.textContent = 'Đóng';
const backupMessage = document.createElement('p'); backupMessage.setAttribute('role', 'status');
backupForm.append(backupLabel, exportButton, restoreButton, backupClose, backupMessage); backupDialog.append(backupForm); document.body.append(backupDialog);
backup.onclick = () => { backupMessage.textContent = ''; backupDialog.showModal(); };
backupClose.onclick = () => backupDialog.close(); backupDialog.onclose = () => { backupPassword.value = ''; };
backupForm.onsubmit = async event => {
  event.preventDefault(); exportButton.disabled = restoreButton.disabled = true;
  try {
    const saved = await window.backendInvoke('vault_backup_file', { password: backupPassword.value });
    backupPassword.value = ''; backupMessage.textContent = saved ? 'Đã lưu backup mã hóa' : 'Đã hủy lưu backup';
  } catch (e) { backupMessage.textContent = String(e); } finally { exportButton.disabled = restoreButton.disabled = false; }
};
restoreButton.onclick = async () => {
  if (!backupForm.reportValidity()) return;
  restoreButton.disabled = exportButton.disabled = true;
  try { const added = await window.backendInvoke('vault_restore_file', { password: backupPassword.value }); backupPassword.value = ''; backupMessage.textContent = added === null ? 'Đã hủy khôi phục' : `Đã nhập ${added} mục; dữ liệu trùng được giữ nguyên`; if (added !== null) { window.dispatchEvent(new Event('connections-changed')); window.dispatchEvent(new Event('snippets-changed')); } } catch (e) { backupMessage.textContent = String(e); } finally { restoreButton.disabled = exportButton.disabled = false; }
};
window.__TAURI__.event.listen('vault-locked', () => backupDialog.close());
const shortcuts = document.createElement('dialog'); shortcuts.className='shortcuts-dialog'; shortcuts.setAttribute('aria-label','Phím tắt');
const shortcutsText = document.createElement('pre');shortcutsText.textContent='F1 / Ctrl+/ — Phím tắt\nCtrl+N — Tab SSH chờ chọn kết nối\nCtrl+Shift+N — Tab local\nCtrl+Tab / Ctrl+Shift+Tab — Tab kế/trước\nCtrl+1–9 — Chọn tab\nAlt+1–4 — Chọn pane\nCtrl+W — Đóng pane; Ctrl+Shift+W — Đóng tab có xác nhận\nCtrl+Shift+E / O — Chia trái-phải / trên-dưới\nCtrl+Shift+D — Thêm shell SSH chia sẻ\nCtrl+K / Ctrl+Shift+K — Tìm nhanh / Chọn pane\nCtrl+F — Tìm terminal; Enter / Shift+Enter — tới / lui\nCtrl+Shift+C / Ctrl+Insert — Copy\nCtrl+Shift+V / Shift+Insert — Paste\nCtrl+C — Giữ tín hiệu ngắt, không copy\nCtrl++ / Ctrl+- / Ctrl+0 — Cỡ chữ\nShift+F10 — Menu terminal; Ctrl+click — Mở URL có xác nhận\nCtrl+L — Khóa kho\nĐang composition / keyCode229: nhường phím cho IME.';
const shortcutsClose=document.createElement('button');shortcutsClose.textContent='Đóng';shortcutsClose.onclick=()=>shortcuts.close();shortcuts.append(shortcutsText,shortcutsClose);document.body.append(shortcuts);
shortcuts.onclose=()=>sessions.get(activeId)?.frame.contentWindow.dispatchEvent(new Event('terminal-focus'));
const help=document.createElement('button');help.textContent='Phím tắt (F1)';help.onclick=()=>{if(!shortcuts.open)shortcuts.showModal();};tabs.append(help);
window.handleWorkspaceKey = event => {
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||!gate.hidden)return false;
  const frame=sessions.get(activeId)?.frame, source=frame?.contentWindow;
  if(source?.terminalComposing?.())return false;
  const ctrl=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
  let action;
  if(ctrl&&key==='l')action=()=>lock.click();
  else if(document.querySelector('dialog[open]')||source?.document.querySelector('dialog[open]'))return false;
  else if(event.key==='F1'||(ctrl&&event.key==='/'))action=()=>help.click();
  else if(ctrl&&key==='n')action=()=>{if(event.shiftKey)open();else{if(sessions.size>=32)return;const job=createJob();const id=openPane(job.id,true);const pane=sessions.get(id)?.frame;pane?.addEventListener('load',()=>pane.contentWindow.dispatchEvent(new Event('terminal-connect')),{once:true});}};
  else if(ctrl&&event.key==='Tab')action=()=>{const list=[...jobs.values()];const index=list.findIndex(job=>job.id===activeJob);focusPane(list[(index+(event.shiftKey?-1:1)+list.length)%list.length]?.activeId);};
  else if(ctrl&&!event.shiftKey&&/^[1-9]$/.test(event.key))action=()=>focusPane([...jobs.values()][Number(event.key)-1]?.activeId);
  else if(event.altKey&&!ctrl&&/^[1-4]$/.test(event.key))action=()=>focusPane(jobs.get(activeJob)?.ids[Number(event.key)-1]);
  else if(ctrl&&key==='w')action=()=>{if(event.shiftKey)jobs.get(activeJob)?.tab.querySelector('[aria-label="Đóng tab công việc"]').click();else closeActive.click();};
  else if(ctrl&&event.shiftKey&&['e','o'].includes(key))action=()=>{const job=jobs.get(activeJob);if(job){job.stacked=key==='o';split.click();}};
  else if(ctrl&&event.shiftKey&&key==='d')action=()=>source?.dispatchEvent(new Event('terminal-reuse'));
  else if(ctrl&&key==='f')action=()=>source?.dispatchEvent(new Event('terminal-find'));
  else if(ctrl&&['+','=','-','0'].includes(event.key))action=()=>source?.dispatchEvent(new CustomEvent('terminal-zoom',{detail:event.key==='0'?'reset':event.key==='-'?-1:1}));
  else if(ctrl&&key==='k')action=()=>source?.dispatchEvent(new Event(event.shiftKey?'open-pane-palette':'open-palette'));
  if(!action)return false;event.preventDefault();action();return true;
};
window.addEventListener('keydown',event=>{if(window.handleWorkspaceKey(event))event.stopPropagation();},true);
