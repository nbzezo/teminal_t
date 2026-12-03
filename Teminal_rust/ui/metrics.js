const metricsButton = document.createElement('button'); metricsButton.textContent = 'Metrics'; tools.append(metricsButton);
const metricsDialog = document.createElement('dialog'); metricsDialog.setAttribute('aria-label', 'Số liệu máy chủ Linux');
const metricsForm = document.createElement('form');
const metricsHint = document.createElement('p'); metricsHint.textContent = 'Đo Linux chỉ đọc, không ghi vào terminal. Shared dùng owner đã xác thực; OpenSSH dùng SSH riêng với host key đã tin. Tự cập nhật chỉ dùng credential đã lưu/key/agent, không giữ mật khẩu nhập tay.';
const metricsLabel = document.createElement('label'); metricsLabel.textContent = 'Mật khẩu/passphrase (để trống nếu dùng key/agent)';
const metricsPassword = document.createElement('input'); metricsPassword.type = 'password'; metricsPassword.maxLength = 4096; metricsPassword.autocomplete = 'off'; metricsLabel.append(metricsPassword);
const metricsSubmit = document.createElement('button'); metricsSubmit.type='submit';metricsSubmit.textContent = 'Đo số liệu';
const metricsClose = document.createElement('button'); metricsClose.type = 'button'; metricsClose.textContent = 'Đóng';
const metricsStatus = document.createElement('p'); metricsStatus.setAttribute('role', 'status');
const metricsResults = document.createElement('dl');
const metricsAutoLabel=document.createElement('label');metricsAutoLabel.textContent='Tự cập nhật10 giây';const metricsAuto=document.createElement('input');metricsAuto.type='checkbox';metricsAuto.setAttribute('aria-label','Tự cập nhật metrics10 giây');metricsAutoLabel.append(metricsAuto);
metricsForm.append(metricsHint, metricsLabel, metricsAutoLabel, metricsSubmit, metricsClose, metricsStatus, metricsResults); metricsDialog.append(metricsForm); document.body.append(metricsDialog);
let metricsTimer=null,metricsRun=null,metricsEpoch=0,metricsCancellation=Promise.resolve();
const metricsTargetValid=()=>metricsDialog.open&&!paneLocked&&connected&&!opening&&window.parent.paneCanOpen?.(sessionId)!==false&&window.parent.paneVisible?.(sessionId)!==false;
const metricsVisible=()=>!document.hidden&&metricsTargetValid();
function clearMetricsTimer(){if(metricsTimer!==null)clearTimeout(metricsTimer);metricsTimer=null;}
function stopMetrics(){metricsEpoch++;clearMetricsTimer();metricsPassword.value='';if(metricsRun){metricsStatus.textContent='Đã hủy lần đo đang chờ.';metricsCancellation=metricsCancellation.then(()=>invoke('metrics_cancel')).catch(()=>{});}}
function scheduleMetrics(){clearMetricsTimer();if(metricsAuto.checked&&metricsVisible())metricsTimer=setTimeout(()=>{metricsTimer=null;measureMetrics();},10000);}
async function measureMetrics(password='',manual=false){
  if(metricsRun||!(manual?metricsTargetValid():metricsVisible()))return;
  clearMetricsTimer();const run={generation,epoch:metricsEpoch};metricsRun=run;
  const valid=()=>metricsRun===run&&run.generation===generation&&run.epoch===metricsEpoch&&metricsTargetValid();
  const connection = { host: currentConnection.host, user: currentConnection.user, port: currentConnection.port, keyPath: currentConnection.keyPath, jumpHost: currentConnection.jumpHost, connectionId: currentConnection.profile?.connectionId || null, password };
  metricsSubmit.disabled = true; metricsResults.replaceChildren(); metricsStatus.textContent = 'Đang đo…';
  try {
    await metricsCancellation;
    if(!valid())return;
    const value = await invoke('server_metrics', { connection });
    if (!valid()) return;
    const gib = bytes => `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
    for (const [name, text] of [['CPU', `${value.cpuPercent.toFixed(1)}%`], ['RAM dùng / tổng', `${gib(value.memoryUsed)} / ${gib(value.memoryTotal)}`], ['Disk / dùng / tổng', `${gib(value.diskUsed)} / ${gib(value.diskTotal)}`], ['Uptime', `${Math.floor(value.uptimeSeconds / 86400)} ngày ${Math.floor(value.uptimeSeconds % 86400 / 3600)} giờ ${Math.floor(value.uptimeSeconds % 3600 / 60)} phút`], ['Load 1 / 5 / 15 phút', value.loadAverage.join(' / ')]]) {
      const term = document.createElement('dt'); term.textContent = name; const detail = document.createElement('dd'); detail.textContent = text; metricsResults.append(term, detail);
    }
    metricsStatus.textContent = `Đã đo lúc ${new Date().toLocaleTimeString()}.${metricsAuto.checked?' Lần tới sau10 giây.':''}`;
  } catch (e) { if (valid()) {metricsAuto.checked=false;metricsStatus.textContent = String(e)+' — tự cập nhật đã dừng.';} }
  finally { if(metricsRun===run){metricsRun=null;metricsSubmit.disabled=false;scheduleMetrics();} }
}
metricsButton.onclick = () => { if (!connected || !currentConnection.host) { fail('Mở phiên SSH tới máy chủ Linux trước'); return; }metricsPassword.value='';metricsPassword.disabled=!!currentConnection.shared;metricsDialog.showModal(); };
metricsClose.onclick=()=>metricsDialog.close();
metricsDialog.onclose=()=>{metricsAuto.checked=false;stopMetrics();metricsResults.replaceChildren();metricsStatus.textContent='';};
metricsForm.onsubmit=event=>{event.preventDefault();if(metricsRun)return;const password=metricsPassword.value;metricsPassword.value='';if(password)metricsAuto.checked=false;measureMetrics(password,true);};
metricsAuto.onchange=()=>{stopMetrics();if(metricsAuto.checked&&metricsVisible())measureMetrics();else if(!metricsAuto.checked)metricsStatus.textContent='Tự cập nhật đã tắt; dữ liệu cũ không được tự làm mới.';};
function metricsVisibility(){if(!metricsVisible())stopMetrics();else if(metricsAuto.checked&&!metricsRun)measureMetrics();}
document.addEventListener('visibilitychange',metricsVisibility);window.addEventListener('terminal-visibility',metricsVisibility);
window.addEventListener('unload',()=>{metricsAuto.checked=false;stopMetrics();document.removeEventListener('visibilitychange',metricsVisibility);});
window.parent.__TAURI__.event.listen('vault-locked',()=>metricsDialog.close());
window.addEventListener('terminal-opening', () => { metricsDialog.close(); metricsResults.replaceChildren(); metricsStatus.textContent = ''; });
