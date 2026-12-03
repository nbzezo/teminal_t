let snippets = [];
let snippetsSnapshot = '[]';
let editingSnippet = null;
let editingSnippetSnapshot = '[]';
const snippetsButton = document.createElement('button'); snippetsButton.textContent = 'Lệnh nhanh'; tools.append(snippetsButton);
const snippetsDialog = document.createElement('dialog'); snippetsDialog.className = 'snippets-dialog';
snippetsDialog.setAttribute('aria-label', 'Quản lý lệnh nhanh');
const snippetsHeading = document.createElement('h2'); snippetsHeading.textContent = 'Lệnh nhanh trong kho mã hóa';
const snippetsForm = document.createElement('form');
const snippetNameLabel = document.createElement('label'); snippetNameLabel.textContent = 'Tên';
const snippetName = document.createElement('input'); snippetName.required = true; snippetName.maxLength = 120; snippetNameLabel.append(snippetName);
const snippetGroupLabel=document.createElement('label');snippetGroupLabel.textContent='Nhóm';const snippetGroup=document.createElement('input');snippetGroup.maxLength=120;snippetGroupLabel.append(snippetGroup);
const snippetSearch=document.createElement('input');snippetSearch.placeholder='Tìm tên, nhóm hoặc nội dung lệnh';snippetSearch.setAttribute('aria-label','Tìm lệnh nhanh');snippetSearch.oninput=renderSnippets;
const snippetCommandLabel = document.createElement('label'); snippetCommandLabel.textContent = 'Lệnh (biến: ${TEN_BIEN}; dùng $HOME nếu muốn shell tự thay biến)';
const snippetCommand = document.createElement('textarea'); snippetCommand.required = true; snippetCommand.maxLength = 65536; snippetCommand.rows = 6; snippetCommand.spellcheck = false; snippetCommandLabel.append(snippetCommand);
const snippetSave = document.createElement('button'); snippetSave.type='submit';snippetSave.textContent = 'Lưu lệnh nhanh';
const snippetNew = document.createElement('button'); snippetNew.type = 'button'; snippetNew.textContent = 'Mới';
const snippetMessage = document.createElement('p'); snippetMessage.setAttribute('role', 'status');
const snippetList = document.createElement('div'); snippetList.className = 'snippet-list';
const snippetsClose = document.createElement('button'); snippetsClose.textContent = 'Đóng'; snippetsClose.onclick = () => snippetsDialog.close();
snippetsForm.append(snippetNameLabel, snippetGroupLabel, snippetCommandLabel, snippetSave, snippetNew);
snippetsDialog.append(snippetsHeading, snippetsForm, snippetMessage, snippetSearch, snippetList, snippetsClose); document.body.append(snippetsDialog);
async function loadSnippets() { try { snippets = await invoke('snippets_load'); snippetsSnapshot = JSON.stringify(snippets); renderSnippets(); } catch (e) { snippetMessage.textContent = String(e); } }
async function persistSnippets(next, expected) {
  try { await invoke('snippets_save', { snippets: next, expected: JSON.parse(expected) }); await loadSnippets(); window.parent.dispatchEvent(new Event('snippets-changed')); return true; }
  catch (e) { snippetMessage.textContent = `${e}. Chọn Sửa lại để dùng bản mới; nội dung đang soạn vẫn được giữ.`; await loadSnippets(); return false; }
}
function resetSnippet() { editingSnippet = null; snippetsForm.reset(); snippetMessage.textContent = ''; }
snippetNew.onclick = resetSnippet;
snippetsForm.onsubmit = async event => {
  event.preventDefault(); snippetSave.disabled = true;
  try {
    const item = { id: editingSnippet?.id || crypto.randomUUID(), name: snippetName.value.trim(), command: snippetCommand.value.replace(/\r\n?/g, '\n'), group: snippetGroup.value.trim() };
    const next = [item, ...snippets.filter(old => old.id !== item.id)];
    if (await persistSnippets(next, editingSnippet ? editingSnippetSnapshot : snippetsSnapshot)) resetSnippet();
  } finally { snippetSave.disabled = false; }
};
function renderSnippets() {
  snippetList.replaceChildren();
  for (const item of snippets) {
    if(!SnippetTools.fold(`${item.name} ${item.group||''} ${item.command}`).includes(SnippetTools.fold(snippetSearch.value)))continue;
    const row = document.createElement('section'); const title = document.createElement('strong'); title.textContent = (item.group?item.group+' / ':'')+item.name;
    const run = document.createElement('button'); run.textContent = 'Chuẩn bị chạy'; run.onclick = () => { snippetsDialog.close(); prepareSnippet(item); };
    const edit = document.createElement('button'); edit.textContent = 'Sửa'; edit.onclick = () => { editingSnippet = item; editingSnippetSnapshot = snippetsSnapshot; snippetName.value = item.name; snippetGroup.value=item.group||''; snippetCommand.value = item.command; snippetName.focus(); };
    const remove = document.createElement('button'); remove.textContent = 'Xóa'; remove.onclick = async () => { if (confirm('Xóa lệnh nhanh ' + item.name + '?')) await persistSnippets(snippets.filter(old => old.id !== item.id), snippetsSnapshot); };
    row.append(title, run, edit, remove); snippetList.append(row);
  }
}
snippetsButton.onclick = () => { loadSnippets(); snippetsDialog.showModal(); };
window.parent.addEventListener('snippets-changed', loadSnippets);
window.addEventListener('unload', () => window.parent.removeEventListener('snippets-changed', loadSnippets));
loadSnippets();

const snippetRunDialog = document.createElement('dialog'); snippetRunDialog.className = 'snippet-run';
snippetRunDialog.setAttribute('aria-label', 'Xác nhận gửi lệnh nhanh');
const snippetRunTarget = document.createElement('h2');
const snippetRunHint = document.createElement('p'); snippetRunHint.textContent = 'Gửi nguyên văn và nhấn Enter vào terminal hiện tại, với toàn bộ quyền của phiên. Chỉ gửi khi đang ở shell, không ở prompt đăng nhập hoặc trình soạn thảo. Giá trị biến được chèn nguyên văn; hãy kiểm tra kỹ lệnh cuối cùng.';
const snippetRunPreview = document.createElement('pre');
snippetRunPreview.tabIndex = 0; snippetRunPreview.setAttribute('aria-label', 'Lệnh cuối cùng sẽ gửi');
const snippetRunWarning = document.createElement('p'); snippetRunWarning.setAttribute('role', 'alert');
const snippetRunSend = document.createElement('button'); snippetRunSend.type='button';snippetRunSend.className='suggested';snippetRunSend.textContent = 'Gửi lệnh vào terminal';
const snippetRunCancel = document.createElement('button'); snippetRunCancel.textContent = 'Hủy'; snippetRunCancel.onclick = () => snippetRunDialog.close();
snippetRunDialog.append(snippetRunTarget, snippetRunHint, snippetRunPreview, snippetRunWarning, snippetRunSend, snippetRunCancel); document.body.append(snippetRunDialog);
let snippetRunGeneration = 0;
let snippetRunCommand = '';
const snippetVariableDialog=document.createElement('dialog');snippetVariableDialog.className='snippet-variable';snippetVariableDialog.setAttribute('aria-label','Điền biến lệnh nhanh');
const snippetVariableForm=document.createElement('form'),snippetVariableTitle=document.createElement('h2'),snippetVariableLabel=document.createElement('label'),snippetVariableInput=document.createElement('input'),snippetVariableHint=document.createElement('p'),snippetVariableContinue=document.createElement('button'),snippetVariableCancel=document.createElement('button');
snippetVariableTitle.textContent='Lệnh nhanh';snippetVariableInput.maxLength=65536;snippetVariableHint.textContent='Giá trị được chèn nguyên văn. Lệnh cuối cùng sẽ được xem trước và xác nhận trước khi gửi.';snippetVariableContinue.textContent='Tiếp tục';snippetVariableCancel.textContent='Hủy';snippetVariableCancel.type='button';snippetVariableCancel.onclick=()=>snippetVariableDialog.close();snippetVariableLabel.append(snippetVariableInput);snippetVariableForm.append(snippetVariableTitle,snippetVariableLabel,snippetVariableHint,snippetVariableCancel,snippetVariableContinue);snippetVariableDialog.append(snippetVariableForm);document.body.append(snippetVariableDialog);
snippetVariableContinue.type='submit';
let snippetVariableResolve=null,snippetVariableValue=null;
snippetVariableForm.onsubmit=event=>{event.preventDefault();if(!snippetVariableInput.reportValidity())return;snippetVariableValue=snippetVariableInput.value;snippetVariableDialog.close();};
snippetVariableDialog.onclose=()=>{const resolve=snippetVariableResolve,value=snippetVariableValue;snippetVariableResolve=null;snippetVariableValue=null;snippetVariableInput.value='';resolve?.(value);};
function askSnippetVariable(name){snippetVariableValue=null;snippetVariableLabel.firstChild?.nodeType===Node.TEXT_NODE&&snippetVariableLabel.firstChild.remove();snippetVariableLabel.prepend(document.createTextNode('Giá trị cho ${'+name+'}'));snippetVariableInput.setAttribute('aria-label','Giá trị biến '+name);return new Promise(resolve=>{snippetVariableResolve=resolve;snippetVariableDialog.showModal();snippetVariableInput.focus();});}
async function prepareSnippet(item) {
  if (!connected || opening) { fail('Chưa có terminal sẵn sàng'); return; }
  const targetGeneration=generation;
  try {
    const values = Object.create(null);
    for (const name of SnippetTools.variables(item.command)) { const value = await askSnippetVariable(name); if (value === null) return;if(targetGeneration!==generation||paneLocked||window.parent.isActiveTerminal?.(sessionId)===false){fail('Phiên đã đổi; hãy chuẩn bị lại lệnh.');return;} values[name] = value; }
    if(targetGeneration!==generation||paneLocked||window.parent.isActiveTerminal?.(sessionId)===false)return;
    snippetRunCommand = SnippetTools.expand(item.command, values);
    snippetRunGeneration = generation;
    snippetRunTarget.textContent = `${item.name} → ${currentConnection.host ? `${currentConnection.user || '(tài khoản SSH mặc định)'}@${currentConnection.host}:${currentConnection.port}` : 'Terminal local'}`;
    snippetRunPreview.textContent = snippetRunCommand;
    snippetRunWarning.textContent = /\b(rm|mkfs|format|dd|shutdown|reboot|Remove-Item|diskpart)\b/i.test(snippetRunCommand) ? 'Cảnh báo: lệnh có thao tác có thể phá hủy dữ liệu.' : '';
    snippetRunDialog.showModal();
    snippetRunPreview.focus();
  } catch (e) { fail(e); }
}
snippetRunSend.onclick = async () => {
  if (!connected || opening || generation !== snippetRunGeneration || window.parent.paneCanOpen?.(sessionId)===false || window.parent.isActiveTerminal?.(sessionId)===false) { snippetRunWarning.textContent = 'Phiên đã đổi hoặc kết thúc. Hủy và chuẩn bị lại lệnh.'; return; }
  snippetRunSend.disabled = true;
  try { await invoke('write_terminal', { data: snippetRunCommand.replace(/\n/g, '\r') + '\r' }); snippetRunDialog.close(); term.focus(); }
  catch (e) { snippetRunWarning.textContent = String(e); }
  finally { snippetRunSend.disabled = false; }
};
snippetRunDialog.onclose = () => { snippetRunCommand = ''; snippetRunPreview.textContent = ''; };
window.addEventListener('terminal-opening',()=>{snippetVariableDialog.close();snippetRunDialog.close();});
window.parent.__TAURI__.event.listen('vault-locked',()=>{snippetRunDialog.close();snippetsDialog.close();snippetCommand.value='';snippetName.value='';snippetGroup.value='';snippets=[];snippetList.replaceChildren();});

const paletteButton = document.createElement('button'); paletteButton.textContent = 'Tìm nhanh (Ctrl+K)'; tools.append(paletteButton);
const paletteDialog = document.createElement('dialog'); paletteDialog.className = 'palette-dialog';
paletteDialog.setAttribute('aria-label', 'Bảng tìm nhanh');
const paletteInput = document.createElement('input'); paletteInput.placeholder = 'Kết nối, lệnh nhanh, tab…'; paletteInput.setAttribute('aria-label', 'Tìm nhanh'); paletteInput.setAttribute('role', 'combobox'); paletteInput.setAttribute('aria-autocomplete', 'list');
const paletteResults = document.createElement('div'); paletteResults.id = 'palette-' + sessionId; paletteResults.setAttribute('role', 'listbox'); paletteResults.setAttribute('aria-label', 'Kết quả tìm nhanh'); paletteInput.setAttribute('aria-controls', paletteResults.id);
const paletteClose = document.createElement('button'); paletteClose.textContent = 'Đóng'; paletteClose.onclick = () => paletteDialog.close();
paletteDialog.append(paletteInput, paletteResults, paletteClose); document.body.append(paletteDialog);
let paletteIndex = 0;
let paletteMode = 'all';
function selectPalette(index) { const buttons = Array.from(paletteResults.querySelectorAll('button')); if (!buttons.length) { paletteInput.removeAttribute('aria-activedescendant'); return; } paletteIndex = (index + buttons.length) % buttons.length; buttons.forEach((button, i) => button.setAttribute('aria-selected', String(i === paletteIndex))); paletteInput.setAttribute('aria-activedescendant', buttons[paletteIndex].id); buttons[paletteIndex].scrollIntoView({ block: 'nearest' }); }
function renderPalette() {
  const choices = [
    { title: 'Terminal cục bộ', action: () => window.parent.openWorkspaceLocal() },
    ...saved.map(c => ({ title: `Kết nối: ${c.group || ''} ${c.name || c.host} · ${c.user}@${c.host}:${c.port}`, action: () => window.parent.openWorkspaceConnection(c) })),
    ...snippets.map(item => ({ title: `Lệnh: ${item.group?item.group+' / ':''}${item.name}`, search:item.command, action: () => prepareSnippet(item) })),
    ...(window.parent.terminalTabs?.() || []).map(tab => ({ title: `Tab: ${tab.title}`, action: () => window.parent.activateTerminal(tab.id) })),
    ...(paletteMode === 'pane' && window.parent.openWorkspacePane ? saved.map(c => ({ title: `Pane mới: ${c.name || c.host} · ${c.user}@${c.host}:${c.port}`, search: [c.group, c.tags].join(' '), pane: true, action: () => window.parent.openWorkspacePane(c) })) : []),
  ].filter(item => (paletteMode !== 'pane' || item.pane || item.title.startsWith('Tab: ')) && SnippetTools.fold(item.title+' '+(item.search||'')).includes(SnippetTools.fold(paletteInput.value))).slice(0, 100);
  paletteResults.replaceChildren();
  choices.forEach((item, i) => { const button = document.createElement('button'); button.id = paletteResults.id + '-' + i; button.setAttribute('role', 'option'); button.tabIndex = -1; button.textContent = item.title; button.onclick = () => { paletteDialog.close(); item.action(); }; paletteResults.append(button); }); selectPalette(0);
}
function openPalette(mode) { paletteMode = mode === 'pane' ? 'pane' : 'all'; paletteInput.value = ''; renderPalette(); paletteInput.setAttribute('aria-expanded', 'true'); if (!paletteDialog.open) paletteDialog.showModal(); paletteInput.focus(); selectPalette(0); }
paletteDialog.onclose = () => paletteInput.setAttribute('aria-expanded', 'false');
paletteInput.oninput = renderPalette;
paletteInput.onkeydown = event => { if (window.terminalComposing?.() || event.isComposing || event.keyCode === 229) return; if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); selectPalette(paletteIndex + (event.key === 'ArrowDown' ? 1 : -1)); } if (event.key === 'Enter') { event.preventDefault(); paletteResults.querySelectorAll('button')[paletteIndex]?.click(); } };
paletteButton.onclick = openPalette; window.addEventListener('open-palette', openPalette);
window.addEventListener('open-pane-palette', () => openPalette('pane'));
