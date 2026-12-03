const sftpButton = document.createElement('button'); sftpButton.textContent = 'SFTP'; tools.append(sftpButton);
const sftpDialog = document.createElement('dialog'); sftpDialog.className = 'sftp-dialog';
const sftpHeading = document.createElement('h2'); sftpHeading.textContent = 'Quản lý file SFTP';
const sftpHint = document.createElement('p'); sftpHint.textContent = 'Dùng OpenSSH và kiểm tra host key nghiêm ngặt. Với máy mới, xác nhận host key trong terminal trước. Để trống dùng credential đã lưu khớp cấu hình hoặc key/agent; giá trị nhập chỉ dùng lần này.';
const sftpForm = document.createElement('form');
const sftpPasswordLabel = document.createElement('label'); sftpPasswordLabel.textContent = 'Mật khẩu/passphrase (để trống nếu dùng key/agent)';
const sftpPassword = document.createElement('input'); sftpPassword.type = 'password'; sftpPassword.autocomplete = 'off'; sftpPasswordLabel.append(sftpPassword);
const sftpRootLabel = document.createElement('label'); sftpRootLabel.textContent = 'SFTP root';
const sftpRootInput = document.createElement('input'); sftpRootInput.value = '/'; sftpRootInput.required = true; sftpRootLabel.append(sftpRootInput);
const sftpConnect = document.createElement('button'); sftpConnect.type='submit';sftpConnect.textContent = 'Kết nối SFTP';
sftpForm.append(sftpPasswordLabel, sftpRootLabel, sftpConnect);
const sftpBar = document.createElement('div'); sftpBar.className = 'sftp-bar';
const sftpPath = document.createElement('strong');
const sftpUp = document.createElement('button'); sftpUp.textContent = '↑ Thư mục cha';
const sftpReload = document.createElement('button'); sftpReload.textContent = 'Làm mới';
const sftpMkdir = document.createElement('button'); sftpMkdir.textContent = '+ Thư mục';
const sftpSort = document.createElement('select'); sftpSort.setAttribute('aria-label', 'Sắp xếp file');
const sftpUpload = document.createElement('button'); sftpUpload.textContent = 'Upload file…';
const sftpOverwriteLabel = document.createElement('label'); sftpOverwriteLabel.className = 'sftp-overwrite';
const sftpOverwrite = document.createElement('input'); sftpOverwrite.type = 'checkbox'; sftpOverwriteLabel.append(sftpOverwrite, document.createTextNode('Cho phép ghi đè file remote'));
for (const [value, text] of [['name', 'Tên'], ['size', 'Kích thước'], ['modified', 'Mới nhất']]) { const option = document.createElement('option'); option.value = value; option.textContent = text; sftpSort.append(option); }
sftpBar.append(sftpUp, sftpReload, sftpMkdir, sftpSort, sftpUpload);
const sftpTransfers = document.createElement('div'); sftpTransfers.className = 'sftp-transfers'; sftpTransfers.setAttribute('aria-label', 'Tiến độ truyền file');
const sftpTable = document.createElement('table');
const sftpMessage = document.createElement('p'); sftpMessage.setAttribute('role', 'status');
const sftpClose = document.createElement('button'); sftpClose.textContent = 'Đóng'; sftpClose.onclick = () => sftpDialog.close();
sftpDialog.append(sftpHeading, sftpHint, sftpForm, sftpPath, sftpBar, sftpOverwriteLabel, sftpTable, sftpTransfers, sftpMessage, sftpClose); document.body.append(sftpDialog);
let sftpListing = null;
async function sftpLoad(path) {
  try { sftpListing = await invoke('sftp_list', { path }); sftpRender(); sftpMessage.textContent = ''; } catch (e) { sftpMessage.textContent = String(e); }
}
function sftpRender() {
  sftpTable.replaceChildren(); if (!sftpListing) return;
  sftpPath.textContent = sftpListing.path; sftpUp.disabled = sftpListing.path === sftpListing.root;
  const head = document.createElement('tr'); for (const text of ['Tên', 'Loại', 'Byte', 'Sửa đổi', 'Thao tác']) { const th = document.createElement('th'); th.textContent = text; head.append(th); } sftpTable.append(head);
  const items = [...sftpListing.items].sort((a, b) => Number(b.directory) - Number(a.directory) || (sftpSort.value === 'name' ? a.name.localeCompare(b.name) : sftpSort.value === 'size' ? b.size - a.size : b.modified - a.modified));
  for (const item of items) {
    const path = `${sftpListing.path.replace(/\/$/, '')}/${item.name}`;
    const row = document.createElement('tr'); const name = document.createElement('td');
    if (item.directory || item.symlink) { const open = document.createElement('button'); open.textContent = item.name; open.onclick = () => sftpLoad(path); name.append(open); } else name.textContent = item.name;
    row.append(name);
    for (const text of [item.directory ? 'Thư mục' : item.symlink ? 'Symlink' : 'File', String(item.size), new Date(item.modified * 1000).toLocaleString()]) { const td = document.createElement('td'); td.textContent = text; row.append(td); }
    const actions = document.createElement('td');
    if (!item.directory) { const download = document.createElement('button'); download.textContent = 'Tải về…'; download.onclick = () => sftpTransfer('sftp_download', { path }); actions.append(download); }
    for (const [caption, operation] of [['Đổi tên', 'rename'], ['Quyền', 'chmod'], ['Xóa', 'remove']]) {
      const button = document.createElement('button'); button.textContent = caption;
      button.onclick = async () => {
        const args = { operation, path, filename: null, mode: null };
        if (operation === 'rename') { args.filename = prompt('Tên mới', item.name); if (args.filename === null) return; }
        if (operation === 'chmod') { const value = prompt('Quyền bát phân (vd 644)', (item.mode & 0o7777).toString(8)); if (value === null) return; if (!/^[0-7]{3,4}$/.test(value)) { sftpMessage.textContent = 'Permission không hợp lệ'; return; } args.mode = parseInt(value, 8); }
        if (operation === 'remove' && !confirm(`Xóa ${path}? Thư mục chỉ xóa khi rỗng.`)) return;
        button.disabled = true;
        try { await invoke('sftp_change', args); await sftpLoad(sftpListing.path); } catch (e) { sftpMessage.textContent = String(e); } finally { button.disabled = false; }
      };
      actions.append(button);
    }
    row.append(actions); sftpTable.append(row);
  }
}
sftpButton.onclick = () => { if (!currentConnection.host || !connected) { fail('Cần phiên SSH đang chạy'); return; } sftpDialog.showModal(); if (sftpListing) sftpLoad(sftpListing.path); };
sftpDialog.onclose = () => { sftpPassword.value = ''; };
sftpForm.onsubmit = async event => {
  event.preventDefault(); sftpConnect.disabled = true; sftpMessage.textContent = 'Đang kết nối…';
  const password = sftpPassword.value; sftpPassword.value = '';
  try { const root = await invoke('sftp_connect', { connection: { host: currentConnection.host, user: currentConnection.user, port: currentConnection.port, keyPath: currentConnection.keyPath, jumpHost: currentConnection.jumpHost, connectionId: currentConnection.profile?.connectionId || null, password, root: sftpRootInput.value.trim() } }); await sftpLoad(root); } catch (e) { sftpMessage.textContent = String(e); } finally { sftpConnect.disabled = false; }
};
sftpUp.onclick = () => { if (sftpListing) sftpLoad(sftpListing.path.slice(0, sftpListing.path.lastIndexOf('/')) || '/'); };
sftpReload.onclick = () => { if (sftpListing) sftpLoad(sftpListing.path); };
sftpSort.onchange = sftpRender;
sftpMkdir.onclick = async () => { if (!sftpListing) return; const filename = prompt('Tên thư mục mới'); if (filename === null) return; try { await invoke('sftp_change', { operation: 'mkdir', path: sftpListing.path, filename, mode: null }); await sftpLoad(sftpListing.path); } catch (e) { sftpMessage.textContent = String(e); } };
async function sftpTransfer(command, args) {
  if (!sftpListing) { sftpMessage.textContent = 'Kết nối SFTP trước'; return; }
  const transferId = crypto.randomUUID(); const row = document.createElement('div'); row.className = 'sftp-transfer';
  let finished = false;
  const caption = document.createElement('span'); caption.setAttribute('role', 'status'); caption.textContent = 'Chọn file trong hộp thoại hệ thống…';
  const meter = document.createElement('progress'); meter.setAttribute('aria-label', 'Tiến độ file');
  const cancel = document.createElement('button'); cancel.textContent = 'Hủy truyền';
  cancel.onclick = async () => { try { await invoke('sftp_cancel', { transferId }); if (!finished) { caption.textContent = 'Đang hủy…'; cancel.disabled = true; } } catch (e) { if (!finished) caption.textContent = String(e); } };
  row.append(caption, meter, cancel); sftpTransfers.append(row);
  const progress = new Channel(); progress.onmessage = event => { if (finished) return; caption.textContent = `${event.filename}: ${event.transferred.toLocaleString()} / ${event.total.toLocaleString()} byte`; if (event.total > 0) { meter.max = event.total; meter.value = event.transferred; } };
  try {
    const result = await invoke(command, { ...args, transferId, progress });
    const outcomes = Array.isArray(result) ? result : [result];
    caption.textContent = outcomes.map(item => item.warning || `Hoàn tất ${item.path} (${item.bytes.toLocaleString()} byte)`).join('; '); meter.max = 1; meter.value = 1;
    if (sftpListing) await sftpLoad(sftpListing.path);
  } catch (e) { caption.textContent = String(e); meter.max = 1; meter.value = 0; }
  finally { finished = true; cancel.textContent = 'Ẩn'; cancel.disabled = false; cancel.onclick = () => row.remove(); }
}
sftpUpload.onclick = () => { if (sftpListing) sftpTransfer('sftp_upload', { directory: sftpListing.path, overwrite: sftpOverwrite.checked }); else sftpMessage.textContent = 'Kết nối SFTP trước'; };
window.addEventListener('terminal-opening', () => { sftpListing = null; sftpTable.replaceChildren(); sftpPath.textContent = ''; sftpPassword.value = ''; sftpDialog.close(); });
