// Renderer test (mock IPC) for the Electron parity follow-up: grouped/sorted server list,
// favourites/tags/colour, per-profile timeout/keepalive, jump host choices, keyboard and
// context-menu navigation, "open as pane in this tab", usage tracking, terminal background
// and copy-on-select. Run: node node_modules/electron/cli.js Teminal_rust/test/ui-parity.cjs
const {app,BrowserWindow,nativeTheme}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const artifacts=path.resolve(__dirname,'../test-artifacts/ui-parity-followup');fs.mkdirSync(artifacts,{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(artifacts,'renderer-')));nativeTheme.themeSource='dark';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(check,label){for(let i=0;i<200;i++){try{if(await check())return;}catch{}await pause(50);}throw Error('Timed out: '+label);}
app.whenReady().then(async()=>{
  const errors=[],win=new BrowserWindow({show:false,width:1400,height:900,webPreferences:{preload:path.join(__dirname,'ui-preload.cjs'),contextIsolation:false,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
  win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message+' @'+e.sourceId+':'+e.lineNumber);});
  const run=c=>win.webContents.executeJavaScript(c,true);
  const paneFrame=id=>win.webContents.mainFrame.frames.find(f=>f.url.includes(id));
  const names=()=>run('[...document.querySelectorAll(".server-row>button>strong")].map(n=>n.textContent)');
  try{
    await win.loadFile(path.join(__dirname,'../ui/index.html'));await wait(()=>run('!submit.disabled'),'gate ready');
    await run("password.value='fixture-password';gate.requestSubmit()");await wait(()=>run('gate.hidden&&!document.querySelector(".workspace-shell").hidden'),'unlocked');
    const localId=await run('activeId');await wait(()=>paneFrame(localId)?.executeJavaScript('typeof connected!=="undefined"&&connected&&!!window.paneUi'),'local ready');
    await run(`testFixture.connections.splice(0,testFixture.connections.length,
      {id:'a',name:'Alpha',group:'Prod',host:'a.test',user:'u',port:22,tags:'web, api',color:'#c7162b'},
      {id:'b',name:'Beta',group:'Prod',host:'b.test',user:'u',port:2222,favorite:1},
      {id:'c',name:'Gamma',host:'c.test',user:'u',port:22},
      {id:'d',name:'Delta',group:'Prod',host:'d.test',user:'u',port:22,lastUsedAt:5,useCount:3});
      window.dispatchEvent(new Event('connections-changed'))`);
    await wait(async()=>(await names()).length===4,'seeded list');
    assert.deepEqual(await run('[...document.querySelectorAll(".server-group-title")].map(n=>n.textContent)'),['Prod','Khác'],'groups, ungrouped last');
    assert.deepEqual(await names(),['★Beta','Delta','Alpha','Gamma'],'favourite, then recent, then name');
    assert.equal(await run('getComputedStyle(document.querySelectorAll(".server-row")[2]).borderLeftColor'),'rgb(199, 22, 43)','colour marker');
    assert.deepEqual(await run('[...document.querySelectorAll(".server-row")[2].querySelectorAll(".server-tag")].map(n=>n.textContent)'),['web','api']);
    assert.match(await run('document.querySelectorAll(".server-row>button")[1].title'),/Đã dùng 3 lần/);
    await run("{const s=document.querySelector('.server-sidebar>input');s.value='API';s.dispatchEvent(new Event('input'))}");
    assert.deepEqual(await names(),['Alpha'],'tags are searchable');
    await run("{const s=document.querySelector('.server-sidebar>input');s.value='';s.dispatchEvent(new Event('input'))}");
    // Keyboard: search -> list -> arrows -> context menu key -> Escape returns focus.
    const key=(k,extra='')=>`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',bubbles:true,cancelable:true${extra}}))`;
    await run("document.querySelector('.server-sidebar>input').focus()");await run(key('ArrowDown'));
    assert.equal(await run('document.activeElement.querySelector("strong")?.textContent'),'★Beta');
    await run(key('ArrowDown'));await run(key('ArrowDown'));assert.equal(await run('document.activeElement.querySelector("strong")?.textContent'),'Alpha');
    assert.equal(await run('[...document.querySelectorAll(".server-row>button")].filter(b=>b.tabIndex===0).length'),1,'roving tabindex');
    await run(key('ContextMenu'));await wait(()=>run('!document.querySelector(".server-context").hidden'),'context menu by keyboard');
    assert.deepEqual(await run('[...document.querySelectorAll(".server-context button")].map(b=>b.textContent)'),['Kết nối','Mở thành pane trong tab này','Đánh dấu yêu thích','Sửa','Sao chép','Credential…','Xóa']);
    assert.equal(await run('document.activeElement.textContent'),'Kết nối');await run(key('ArrowDown'));assert.equal(await run('document.activeElement.textContent'),'Mở thành pane trong tab này');
    await run(key('Escape'));assert.equal(await run('document.querySelector(".server-context").hidden'),true);
    assert.equal(await run('document.activeElement.querySelector("strong")?.textContent'),'Alpha','focus returns to row');
    // Favourite toggle through the mouse context menu.
    await run("{const b=document.querySelectorAll('.server-row>button')[2];const r=b.getBoundingClientRect();b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+5,clientY:r.top+5}))}");
    await run("[...document.querySelectorAll('.server-context button')].find(b=>b.textContent==='Đánh dấu yêu thích').click()");
    await wait(async()=>(await names())[0]==='★Alpha','favourite saved');
    assert.equal(await run("testFixture.connections.find(c=>c.id==='a').favorite"),1);
    assert.deepEqual(await names(),['★Alpha','★Beta','Delta','Gamma'],'two favourites sort by name');
    // Edit dialog: new fields round-trip, jump host suggestions exclude the edited profile.
    await run("{const b=[...document.querySelectorAll('.server-row>button')].find(b=>b.textContent.includes('Alpha'));const r=b.getBoundingClientRect();b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left,clientY:r.top}))}");
    await run("[...document.querySelectorAll('.server-context button')].find(b=>b.textContent==='Sửa').click()");await wait(()=>run('document.querySelector(".connection-dialog").open'),'edit dialog');
    assert.equal(await run('document.getElementById("connection-tags").value'),'web, api');assert.equal(await run('document.getElementById("connection-color").value'),'#c7162b');assert.equal(await run('document.getElementById("connection-favorite").checked'),true);
    assert.deepEqual(await run('[...document.getElementById("connection-jump-choices").options].map(o=>o.value)'),['u@b.test:2222','u@d.test','u@c.test']);
    await run(`document.getElementById('connection-tags').value=' web ,, prod, ';document.getElementById('connection-connectTimeout').value='20';document.getElementById('connection-keepaliveInterval').value='0';document.getElementById('connection-jumpHost').value='u@b.test:2222';document.getElementById('connection-favorite').checked=false;
      [...document.querySelector('.connection-dialog').querySelectorAll('button')].find(b=>b.textContent==='Lưu kết nối').click()`);
    await wait(()=>run('!document.querySelector(".connection-dialog").open'),'saved edit');
    const saved=await run("JSON.parse(JSON.stringify(testFixture.connections.find(c=>c.id==='a')))");
    assert.equal(saved.tags,'web, prod');assert.equal(saved.connectTimeout,20);assert.equal(saved.keepaliveInterval,0);assert.equal(saved.jumpHost,'u@b.test:2222');assert.equal('favorite' in saved,false);assert.equal(saved.color,'#c7162b');
    // Clearing the numeric fields removes them instead of saving 0.
    await run("[...document.querySelectorAll('.server-row>button')].find(b=>b.textContent.includes('Alpha')).parentElement.querySelector('details').open=true");
    await run("[...document.querySelectorAll('.server-row')].find(r=>r.textContent.includes('Alpha')).querySelector('.workspace-menu button:nth-child(4)').click()");
    await wait(()=>run('document.querySelector(".connection-dialog").open'),'edit again');assert.equal(await run('document.getElementById("connection-connectTimeout").value'),'20');
    await run("document.getElementById('connection-connectTimeout').value='';[...document.querySelector('.connection-dialog').querySelectorAll('button')].find(b=>b.textContent==='Lưu kết nối').click()");
    await wait(()=>run("!document.querySelector('.connection-dialog').open&&!('connectTimeout' in testFixture.connections.find(c=>c.id==='a'))"),'timeout cleared');
    // Open Gamma as a pane inside the current Local tab and record usage.
    await run(`activate(${JSON.stringify(localId)})`);const jobsBefore=await run('jobs.size');
    await run("{const b=[...document.querySelectorAll('.server-row>button')].find(b=>b.textContent.includes('Gamma'));const r=b.getBoundingClientRect();b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left,clientY:r.top}))}");
    await run("[...document.querySelectorAll('.server-context button')].find(b=>b.textContent==='Mở thành pane trong tab này').click()");
    await wait(()=>run('sessions.size===2&&sessions.get(activeId)?.frame.contentWindow.paneUi?.snapshot().host==="c.test"&&sessions.get(activeId).frame.contentWindow.paneUi.snapshot().connected'),'pane in same tab');
    assert.equal(await run('jobs.size'),jobsBefore,'no new tab');assert.equal(await run(`jobs.get(sessions.get(${JSON.stringify(localId)}).jobId).ids.length`),2);
    await wait(()=>run("(testFixture.markUsed||[]).includes('c')&&testFixture.connections.find(c=>c.id==='c').useCount===1"),'usage recorded');
    await wait(async()=>(await names()).indexOf('Gamma')===0||(await run('[...document.querySelectorAll(".server-row>button")].find(b=>b.textContent.includes("Gamma")).title')).includes('Đã dùng 1 lần'),'list refreshed with usage');
    await win.webContents.capturePage().then(i=>fs.writeFileSync(path.join(artifacts,'server-list.png'),i.toPNG()));
    // Terminal settings: background colour applies to open panes, reset restores the theme; copy-on-select.
    await run("document.querySelector('[aria-label=\"Cài đặt\"]').click()");await wait(()=>run('document.querySelector(".settings-dialog").open'),'settings');
    await run("[...document.querySelectorAll('.settings-dialog [role=tab]')].find(t=>t.textContent==='Terminal').click()");
    await run("{const i=document.querySelector('[aria-label=\"Màu nền terminal\"]');i.value='#123456';i.dispatchEvent(new Event('input'))}");
    const local=paneFrame(localId);await wait(()=>local.executeJavaScript('term.options.theme.background==="#123456"'),'background applied');
    await run("[...document.querySelectorAll('.settings-dialog button')].find(b=>b.textContent==='Theo bảng màu').click()");await wait(()=>local.executeJavaScript('term.options.theme.background==="#300a24"'),'background reset');
    assert.equal(await run('localStorage.getItem("terminalBackground")'),null);
    await run("{const c=[...document.querySelectorAll('.settings-dialog label')].find(l=>l.textContent.includes('Copy khi bôi đen')).querySelector('input');c.checked=true;c.dispatchEvent(new Event('change'))}");
    assert.equal(await run('localStorage.getItem("copyOnSelect")'),'1');await run("document.querySelector('.settings-dialog footer button').click()");
    await local.executeJavaScript("window.__copied=null;navigator.clipboard.writeText=async t=>{window.__copied=t};new Promise(r=>term.write('\\r\\nselect-me\\r\\n',r))");
    await local.executeJavaScript("term.selectAll()");await wait(()=>local.executeJavaScript('typeof window.__copied==="string"&&window.__copied.includes("select-me")'),'copy on select');
    await run("localStorage.removeItem('copyOnSelect')");await local.executeJavaScript("window.__copied=null;term.clearSelection();term.selectAll()");await pause(500);
    assert.equal(await local.executeJavaScript('window.__copied'),null,'disabled copy-on-select does not copy');
    // Ctrl+Shift+K palette lists saved servers as new panes.
    // Pane dialogs are adopted into the workspace document and only open for the active pane.
    await run(`activate(${JSON.stringify(localId)})`);
    await local.executeJavaScript("window.dispatchEvent(new Event('open-pane-palette'))");await wait(()=>run('document.querySelector(".palette-dialog")?.open'),'pane palette');
    const paneChoices=await run('[...document.querySelectorAll(".palette-dialog [role=option]")].map(b=>b.textContent)');
    assert.ok(paneChoices.some(t=>t.startsWith('Pane mới: Beta')),'saved servers offered as new panes');
    assert.ok(!paneChoices.some(t=>t.startsWith('Kết nối:')||t.startsWith('Lệnh:')),'pane mode stays scoped');
    await run("document.querySelector('.palette-dialog').close()");
    assert.deepEqual(errors,[]);
    console.log('UI parity PASS: groups/sort/favourite/colour/tags/search, keyboard+context menu, edit timeout/keepalive/jump choices, pane in current tab, usage tracking, terminal background, copy-on-select, pane palette');
    app.exit(0);
  }catch(e){console.error(e);console.error(errors);await win.webContents.capturePage().then(i=>fs.writeFileSync(path.join(artifacts,'failure.png'),i.toPNG()));app.exit(1);}
});
