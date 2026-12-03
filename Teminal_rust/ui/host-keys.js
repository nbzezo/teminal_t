(() => {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Host key OpenSSH');
  const hint = document.createElement('p');
  hint.textContent = 'Tra cứu known_hosts mặc định theo host/cổng đã lưu, không tự resolve alias SSH config. File tùy chỉnh trong SSH config không được quản lý ở đây. Đóng các SSH client khác trước khi quên; bản sao được giữ cạnh file gốc.';
  const form = document.createElement('form');
  const host = document.createElement('input'); host.required = true; host.setAttribute('aria-label', 'Host cần tra cứu');
  const port = document.createElement('input'); port.type = 'number'; port.min = '1'; port.max = '65535'; port.required = true; port.setAttribute('aria-label', 'Cổng host key');
  const query = document.createElement('button'); query.textContent = 'Tra fingerprint';
  const result = document.createElement('pre'); result.style.whiteSpace = 'pre-wrap';
  const message = document.createElement('p'); message.setAttribute('role', 'status');
  const forget = document.createElement('button'); forget.type = 'button'; forget.textContent = 'Quên host key'; forget.disabled = true;
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Đóng';
  form.append(host, port, query); dialog.append(hint, form, result, message, forget, close); document.body.append(dialog);
  let listing = null;
  const invalidate = () => { listing = null; forget.disabled = true; result.textContent = ''; };
  host.oninput = port.oninput = invalidate;
  const button = document.createElement('button'); button.textContent = 'Host key'; tools.append(button);
  button.onclick = () => { host.value = document.getElementById('host').value.trim(); port.value = document.getElementById('port').value || '22'; invalidate(); message.textContent = ''; dialog.showModal(); host.focus(); };
  close.onclick = () => dialog.close();
  dialog.onclose = () => { invalidate(); message.textContent = ''; };
  form.onsubmit = async event => {
    event.preventDefault(); if (query.disabled) return;
    invalidate(); message.textContent = ''; query.disabled = true;
    const target = { host: host.value.trim(), port: Number(port.value) };
    try {
      const data = await invoke('host_keys', target);
      if (!dialog.open || target.host !== host.value.trim() || target.port !== Number(port.value)) return;
      listing = { ...target, ...data };
      result.textContent = data.file + '\n' + (data.fingerprints || 'Chưa có host key cho endpoint này.') + '\n' + data.entries;
      forget.disabled = !data.entries;
    } catch (error) { message.textContent = String(error); } finally { query.disabled = false; }
  };
  forget.onclick = async () => {
    if (!listing || forget.disabled) return;
    const selected = listing;
    if (!confirm(`Quên host key của ${selected.host}:${selected.port}?\n${selected.fingerprints}\n${selected.file}\nĐã đóng SSH client khác? Lần kết nối tới phải xác minh fingerprint lại.`)) return;
    forget.disabled = query.disabled = true;
    try {
      const backup = await invoke('host_key_forget', { host: selected.host, port: selected.port, expected: selected.snapshot, confirmed: true });
      invalidate(); message.textContent = 'Đã quên host key. Bản sao: ' + backup;
    } catch (error) { invalidate(); message.textContent = String(error); } finally { query.disabled = false; }
  };
})();
