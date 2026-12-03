class SessionLog {
  constructor(limit = 4 * 1024 * 1024) { this.limit = limit; this.text = ''; this.size = 0; this.recording = false; this.full = false; this.decoder = new TextDecoder(); }
  start() { this.text = ''; this.size = 0; this.full = false; this.decoder = new TextDecoder(); this.recording = true; }
  addText(value) {
    const length = new TextEncoder().encode(value).length;
    if (this.size + length > this.limit) { this.recording = false; this.full = true; this.decoder = new TextDecoder(); return; }
    this.text += value; this.size += length;
  }
  append(bytes) { if (this.recording) this.addText(this.decoder.decode(new Uint8Array(bytes), { stream: true })); }
  stop() { if (this.recording) this.addText(this.decoder.decode()); this.recording = false; }
}
if (typeof module !== 'undefined') module.exports = SessionLog;
if (typeof document !== 'undefined') {
  window.sessionLog = new SessionLog();
  const record = document.createElement('button'); record.textContent = 'Ghi log'; record.setAttribute('aria-pressed', 'false');
  const saveLog = document.createElement('button'); saveLog.textContent = 'Lưu log…';
  const logStatus = document.createElement('span'); logStatus.setAttribute('role', 'status');
  let saving = false;
  let previousRecording = false;
  function refresh() { record.textContent = window.sessionLog.recording ? 'Dừng log' : 'Ghi log'; record.setAttribute('aria-pressed', String(window.sessionLog.recording)); record.disabled = saving; saveLog.disabled = saving || window.sessionLog.size === 0; if (window.sessionLog.recording) logStatus.textContent = `Đang ghi ${window.sessionLog.size} byte`; else if (window.sessionLog.full && logStatus.textContent.startsWith('Đang ghi')) logStatus.textContent = 'Log đã dừng: đạt giới hạn 4 MiB'; if(previousRecording!==window.sessionLog.recording){previousRecording=window.sessionLog.recording;window.parent.dispatchEvent(new Event('pane-state'));} }
  record.onclick = () => {
    if (window.sessionLog.recording) window.sessionLog.stop();
    else if (confirm('Ghi output terminal trong RAM, tối đa 4 MiB. Output có thể chứa mật khẩu hoặc thông tin nhạy cảm. Bắt đầu sẽ xóa bản log trong RAM trước đó. Tiếp tục?')) window.sessionLog.start();
    logStatus.textContent = ''; refresh();
  };
  saveLog.onclick = async () => {
    if (!confirm('Lưu output ra file văn bản không mã hóa (có thể chứa thông tin nhạy cảm và mã ANSI). Tiếp tục?')) return;
    window.sessionLog.stop(); saving = true; refresh();
    try { const saved = await invoke('terminal_log_file', { text: window.sessionLog.text }); logStatus.textContent = saved ? 'Đã lưu log' : 'Đã hủy lưu log'; }
    catch (e) { logStatus.textContent = String(e); } finally { saving = false; refresh(); }
  };
  tools.append(record, saveLog, logStatus); refresh();
  const timer = setInterval(refresh, 1000);
  window.addEventListener('terminal-opening', () => { window.sessionLog.stop(); logStatus.textContent = window.sessionLog.size ? 'Log cũ đã dừng; chưa ghi phiên mới' : ''; refresh(); });
  window.addEventListener('unload', () => clearInterval(timer));
}
