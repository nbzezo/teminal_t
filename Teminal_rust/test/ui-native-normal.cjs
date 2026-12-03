// Official WebView2 process-only debugging; never connect to an existing user browser/profile.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),net=require('node:net');
const {spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),artifacts=path.join(root,'test-artifacts/ui-update');
const run=fs.mkdtempSync(path.join(artifacts,'normal-')),profile=path.join(run,'app-data'),identifier='com.local.teminal-ui-review-'+crypto.randomBytes(4).toString('hex');
const config={identifier,app:{appDirectoriesOverride:profile,windows:[{title:'UI update - isolated native review',width:1200,height:800,minWidth:700,minHeight:450}]},bundle:{active:false}};
fs.writeFileSync(path.join(run,'tauri.ui-review.conf.json'),JSON.stringify(config,null,2));
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function walk(folder){return fs.readdirSync(folder,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(folder,entry.name)):[path.join(folder,entry.name)]);}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(check,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){try{const value=await check();if(value)return value;}catch{}await pause(50);}throw Error('Timed out: '+label);}
async function main(){
 const sources=[...walk(path.join(root,'ui')),...walk(path.join(root,'src-tauri/src')),path.join(root,'src-tauri/tauri.conf.json'),path.join(root,'src-tauri/capabilities/default.json')].map(file=>({path:path.relative(root,file).replaceAll('\\','/'),sha256:hash(file)}));
 const build=spawnSync(process.execPath,[path.join(root,'node_modules/@tauri-apps/cli/tauri.js'),'build','--debug','--no-bundle','--config',path.join(run,'tauri.ui-review.conf.json'),'--','--locked','--offline'],{cwd:root,windowsHide:true,encoding:'utf8',maxBuffer:16*1024*1024,timeout:600000});
 fs.writeFileSync(path.join(run,'build.log'),(build.stdout||'')+(build.stderr||''));assert.equal(build.status,0,'normal build');
 for(const source of sources)assert.equal(hash(path.join(root,source.path)),source.sha256,'source changed during normal build: '+source.path);
 const exe=path.join(run,'teminal-ui-normal.exe');fs.copyFileSync(path.join(root,'src-tauri/target/debug/teminal_rust.exe'),exe);assert(!fs.readFileSync(exe).includes(Buffer.from('TEMINAL_SMOKE_NONCE')),'normal build excludes smoke');
 assert(profile.startsWith(run+path.sep));assert(!fs.existsSync(path.join(profile,'vault.enc')));
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));
 const webviewProfile=path.join(run,'webview-data');
 const child=spawn(exe,[],{cwd:run,windowsHide:true,env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:webviewProfile,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`},stdio:['ignore','ignore','pipe']});let childError='';child.stderr.on('data',b=>childError+=b.toString().slice(0,2000));
 let socket,sequence=0;const pending=new Map(),events=[],report={run,profile,webviewProfile,identifier,sources,executable:exe,sha256:hash(exe),nativeSmoke:false,debugScope:'isolated WebView2 only; process environment; no registry/system/browser changes',methodSource:'https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/debug-visual-studio-code',steps:[],screenshots:[],pid:child.pid};
 function send(method,params={}){const id=++sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},20000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});socket.send(JSON.stringify({id,method,params}));});}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value;}
 async function capture(name){const r=await send('Page.captureScreenshot',{format:'png'});const file=path.join(run,name+'.png');fs.writeFileSync(file,Buffer.from(r.data,'base64'));report.screenshots.push({name,file,sha256:hash(file)});}
 try{
  const target=await wait(async()=>{const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());return targets.find(t=>t.type==='page'&&/^https?:\/\/tauri\.localhost\/?$/.test(t.url));},'own tauri page',30000);
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});socket.addEventListener('message',event=>{const item=JSON.parse(event.data);if(item.id){const request=pending.get(item.id);if(request){pending.delete(item.id);if(item.error)request.reject(Error(item.error.message));else request.resolve(item.result);}}else if(item.method==='Runtime.exceptionThrown')events.push(item.params.exceptionDetails.exception?.description||item.params.exceptionDetails.text);});
  await send('Runtime.enable');await send('Page.enable');await wait(()=>evaluate('typeof submit!=="undefined"&&!submit.disabled&&!!document.querySelector(".workspace-shell")'),'real normal UI ready');
  report.userAgent=await evaluate('navigator.userAgent');assert(report.userAgent.includes('Edg/'),'actual WebView2');assert.equal(await evaluate('heading.textContent'),'Tạo kho kết nối');await capture('create');
  await evaluate("password.value='ui-native-fixture-password';confirmation.value='mismatch-fixture-password';gate.requestSubmit()");await wait(()=>evaluate('!submit.disabled&&error.textContent.includes("không khớp")'),'confirmation mismatch');assert(!fs.existsSync(path.join(profile,'vault.enc')));report.steps.push('normal UI confirmation mismatch creates no vault');
  await evaluate("password.value='ui-native-fixture-password';confirmation.value='ui-native-fixture-password';gate.requestSubmit()");await wait(()=>evaluate('gate.hidden'),'create encrypted fixture vault');assert.equal(await evaluate('sessions.size'),1);await capture('empty');
  assert(fs.existsSync(path.join(profile,'vault.enc')));report.steps.push('normal UI creates fixture vault and opens default Local without starting saved SSH');
  await wait(()=>evaluate('sessions.get(activeId)?.frame.contentWindow.paneUi?.snapshot().connected'),'real Local');
  report.terminalGeometry=[];
  for(const [width,height,fontSize]of [[1200,800,14],[1042,800,14],[700,450,20],[1200,800,14]]){
   await evaluate(`window.__TAURI__.window.getCurrentWindow().setSize(new window.__TAURI__.dpi.LogicalSize(${width},${height}))`);
   await evaluate(`localStorage.setItem('fontSize','${fontSize}');window.dispatchEvent(new Event('display-changed'))`);await pause(500);
   const measurement=await evaluate("(()=>{const d=sessions.get(activeId).frame.contentDocument;return {width:innerWidth,height:innerHeight,paneHeight:d.documentElement.clientHeight,screenBottom:d.querySelector('.xterm-screen').getBoundingClientRect().bottom,hostBottom:d.getElementById('terminal').getBoundingClientRect().bottom}})()");report.terminalGeometry.push(measurement);assert(measurement.screenBottom<=measurement.paneHeight+1,'native terminal last row clipped');assert(measurement.hostBottom<=measurement.paneHeight+1,'native terminal host overflow');
  }
  report.steps.push('normal WebView2 terminal grid fits after actual window shrink/grow and font zoom');
  await evaluate("sessions.get(activeId).frame.contentWindow.paneUi.run('search',sessions.get(activeId).frame.contentWindow.paneUi.snapshot().generation)");assert.equal(await evaluate('document.querySelector(".terminal-search-bar").hidden'),false);await evaluate('document.querySelector(".terminal-search-bar button:last-child").click()');
  await evaluate('split.click()');await wait(()=>evaluate('sessions.size===2&&[...sessions.values()].every(s=>s.frame.contentWindow.paneUi?.snapshot().connected)'),'two real PTYs');await capture('split');
  assert.equal(await evaluate('document.querySelectorAll(".server-sidebar").length'),1);report.steps.push('two real ConPTY panes, shared sidebar, global terminal search');
  if(process.env.UI_NATIVE_PICKERS==='1'){
   const backupFile=path.join(run,'UI backup Tiếng Việt.enc'),logFile=path.join(run,'UI log Tiếng Việt.log'),marker='UI_NATIVE_LOG_Tiếng Việt 🚀\r\n';
   async function picker(stage){fs.writeFileSync(path.join(artifacts,'native-picker-stage.json'),JSON.stringify({stage,run,pid:child.pid,backupFile,logFile},null,2));const completed={'backup-save':'!exportButton.disabled&&backupMessage.textContent.includes("Đã lưu")','backup-cancel':'!exportButton.disabled&&backupMessage.textContent.includes("Đã hủy")','backup-open':'!restoreButton.disabled&&backupMessage.textContent.includes("Đã nhập 0 mục")','log-save':'window.__uiLogResult===true','log-cancel':'window.__uiLogResult===false'};await wait(()=>evaluate(completed[stage]),'Windows picker '+stage,300000);}
   await evaluate('backup.click();backupPassword.value="ui-backup-fixture-password";backupForm.requestSubmit()');await picker('backup-save');await wait(()=>evaluate('!exportButton.disabled&&backupMessage.textContent.includes("Đã lưu")'),'backup saved');assert(fs.existsSync(backupFile));const savedHash=hash(backupFile);assert(!fs.readFileSync(backupFile).includes(Buffer.from('ui-native-fixture-password')));
   await evaluate('backupPassword.value="ui-backup-fixture-password";backupForm.requestSubmit()');await picker('backup-cancel');await wait(()=>evaluate('!exportButton.disabled&&backupMessage.textContent.includes("Đã hủy")'),'backup cancelled');assert.equal(hash(backupFile),savedHash);
   await evaluate('backupPassword.value="ui-backup-fixture-password";restoreButton.click()');await picker('backup-open');await wait(()=>evaluate('!restoreButton.disabled&&backupMessage.textContent.includes("Đã nhập 0 mục")'),'restore empty fixture');assert.deepEqual(await evaluate('window.backendInvoke("vault_load")'),[]);await evaluate('backupClose.click()');
   await evaluate(`window.__uiLogResult=undefined;void window.backendInvoke('terminal_log_file',{id:activeId,text:${JSON.stringify(marker)}}).then(v=>window.__uiLogResult=v)`);await picker('log-save');await wait(()=>evaluate('window.__uiLogResult===true'),'log saved');assert.equal(fs.readFileSync(logFile,'utf8'),marker);
   await evaluate("window.__uiLogResult=undefined;void window.backendInvoke('terminal_log_file',{id:activeId,text:'cancel fixture'}).then(v=>window.__uiLogResult=v)");await picker('log-cancel');await wait(()=>evaluate('window.__uiLogResult===false'),'log cancelled');assert.equal(fs.readFileSync(logFile,'utf8'),marker);
   report.pickers={status:'passed',method:'Backup UI form and log IPC in normal WebView2; actual Windows dialogs operated with Computer Use; log text is a test fixture, not captured terminal output',backupFile,backupSha256:savedHash,logFile,logSha256:hash(logFile),stages:['backup-save','backup-cancel','backup-open','log-save','log-cancel']};report.steps.push('actual Windows backup save/cancel/open and UTF8 log save/cancel');
  }
  await evaluate("document.querySelector('[aria-label=\"Cài đặt\"]').click()");await capture('settings');await evaluate("document.querySelector('.settings-dialog footer button').click();lock.click()");await wait(()=>evaluate('!gate.hidden&&!submit.disabled'),'normal vault lock');assert.equal(await evaluate('confirmation.hidden'),true);assert.equal(await evaluate('sessions.size'),0);report.steps.push('normal settings and lock clear real sessions; reopen UI never creates');
  await capture('locked');assert.deepEqual(events,[]);report.status='passed';
  report.closeMethod='Tauri destroy after vault lock, existing capability; close confirmation covered by renderer fixture';
  await evaluate("window.__TAURI__.window.getCurrentWindow().destroy()").catch(error=>report.closeResult=String(error));
  await wait(()=>child.exitCode!==null,'normal window exit',10000);
 }catch(error){report.status='failed';report.error=String(error);await capture('failure').catch(()=>{});process.exitCode=1;}finally{
  if(child.exitCode===null){child.kill();await new Promise(r=>child.once('close',r));}
  socket?.close();for(const request of pending.values())request.reject(Error('test closed'));pending.clear();report.exitCode=child.exitCode;report.consoleErrors=events;report.stderr=childError;report.closed=true;fs.writeFileSync(path.join(run,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(artifacts,'native-normal-current.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,error:report.error,run,closed:report.closed}));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
