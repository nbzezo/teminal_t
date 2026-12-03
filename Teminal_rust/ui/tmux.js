const tmuxButton = document.createElement('button'); tmuxButton.textContent = 'Phiên tmux'; tools.append(tmuxButton);
const tmuxDialog = document.createElement('dialog'); tmuxDialog.setAttribute('aria-label', 'Quản lý phiên tmux');
const tmuxDescription = document.createElement('p'); tmuxDescription.textContent = 'Chỉ hiện phiên Teminal-* trên endpoint của pane này. Đóng pane/khóa kho chỉ detach, không kết thúc tmux. Thiếu tmux: cài tmux trên remote hoặc mở SSH thường bằng tên tmux trống và tắt phiên bền.';
const tmuxStatus = document.createElement('p'); tmuxStatus.setAttribute('role', 'status');
const tmuxRows = document.createElement('div');
const tmuxRefresh = document.createElement('button'); tmuxRefresh.textContent = 'Tải lại';
const tmuxClose = document.createElement('button'); tmuxClose.textContent = 'Đóng'; tmuxClose.onclick = () => tmuxDialog.close();
tmuxDialog.append(tmuxDescription, tmuxRefresh, tmuxRows, tmuxStatus, tmuxClose); document.body.append(tmuxDialog);
async function refreshTmux() {
  const current = generation; tmuxRefresh.disabled = true; tmuxRows.replaceChildren(); tmuxStatus.textContent = 'Đang tải…';
  try {
    const sessions = await invoke('tmux_sessions');
    if (current !== generation || !tmuxDialog.open) return;
    tmuxStatus.textContent = sessions.length ? `${sessions.length} phiên — ${currentConnection.user}@${currentConnection.host}:${currentConnection.port}` : 'Không có phiên Teminal-*';
    for (const session of sessions) {
      const row = document.createElement('section'); const name = document.createElement('span'); name.textContent = `${session.name} (${session.sessionId})`;
      const attach = document.createElement('button'); attach.textContent = 'Nối lại';
      attach.onclick = async () => {
        const c = currentConnection;
        if (!await window.parent.confirmWorkspace(`Nối pane này tới ${session.name} (${session.sessionId}) trên ${c.user}@${c.host}:${c.port}? Shell hiện tại sẽ ngắt; không chạy lại lệnh khởi động.`) || current !== generation || !tmuxDialog.open) return;
        retry.stop(); retryEpisode = false; document.getElementById('keyPath').value = c.keyPath; document.getElementById('jumpHost').value = c.jumpHost; sharedChoice.checked = c.shared;
        tmuxDialog.close(); await open(c.host, c.user, c.port, session.name.slice(8), { ...c.profile, onConnect: '' }, null, true, () => !paneLocked, session);
      };
      const kill = document.createElement('button'); kill.textContent = 'Kết thúc';
      kill.onclick = async () => {
        const c = currentConnection;
        if (!await window.parent.confirmWorkspace(`Kết thúc vĩnh viễn ${session.name} (${session.sessionId}) trên ${c.user}@${c.host}:${c.port}? Các tác vụ trong phiên sẽ dừng.`) || current !== generation || !tmuxDialog.open) return;
        kill.disabled = true;
        try { await invoke('tmux_terminate', { session, confirmed: true }); if (current === generation) await refreshTmux(); }
        catch (e) { if (current === generation) tmuxStatus.textContent = String(e); }
        finally { kill.disabled = false; }
      };
      row.append(name, attach, kill); tmuxRows.append(row);
    }
  } catch (e) { if (current === generation) tmuxStatus.textContent = String(e); }
  finally { tmuxRefresh.disabled = false; }
}
tmuxButton.onclick = () => { if (!connected || !currentConnection.host) { fail('Mở phiên SSH trước khi quản lý tmux'); return; } tmuxDialog.showModal(); refreshTmux(); };
tmuxRefresh.onclick = refreshTmux;
window.addEventListener('terminal-opening', () => { tmuxDialog.close(); tmuxRows.replaceChildren(); });
window.parent.__TAURI__.event.listen('vault-locked', () => { tmuxDialog.close(); tmuxRows.replaceChildren(); });
