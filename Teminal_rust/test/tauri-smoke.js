(async () => {
  const core = window.__TAURI__.core;
  const steps = [];
  const sharedEvidence = [];
  const counts = state => ({connections:state.connections,authenticated:state.authenticated,channels:state.channels,liveConnections:state.liveConnections});
  const windows = navigator.platform.startsWith('Win');
  const driverTerminals = [];
  const terminalDiagnostics = {};
  const assert = (value, message) => { if (!value) throw new Error(message); };
  async function wait(check, label) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); }
    throw new Error(`Timed out: ${label}`);
  }
  async function rejects(action, label) { let rejected = false; try { await action(); } catch { rejected = true; } assert(rejected, label); }
  try {
    assert(location.hostname === 'tauri.localhost' || location.protocol === 'tauri:', 'must run under native Tauri protocol');
    await wait(() => window.parent.uiDomFor(window).querySelector('.vault-gate'), 'vault screen');
    assert(window.parent.uiDomFor(window).querySelectorAll('iframe').length === 0, 'locked screen must not spawn terminals');
    const gate = window.parent.uiDomFor(window).querySelector('.vault-gate'); await window.uiTestUnlock('native-smoke-password');
    await wait(() => gate.hidden && window.parent.uiDomFor(window).querySelector('iframe')?.contentDocument?.getElementById('status')?.textContent === 'Local', 'UI unlock and local terminal');
    steps.push('native WebView UI unlock and local terminal');
    const frames = window.parent.uiDomFor(window).querySelectorAll('iframe');
    const form = window.uiDomFor(frames[0].contentWindow).getElementById('connect');
    for (const [id, value] of [['host', 'smoke.invalid'], ['user', 'fixture'], ['name', 'Native smoke config']]) form.ownerDocument.getElementById(id).value = value;
    Array.from(form.querySelectorAll('button')).find(button => button.textContent === 'Lưu kết nối').click();
    await wait(async () => (await core.invoke('vault_load')).some(item => item.name === 'Native smoke config'), 'Rust encrypted config save');
    const initialSettings=await core.invoke('settings_load');
    await core.invoke('settings_save',{value:{idleMinutes:17,persistentSession:false},expected:initialSettings});
    await rejects(()=>core.invoke('settings_save',{value:initialSettings,expected:initialSettings}),'stale settings write rejected');
    const configPreview=await core.invoke('ssh_config_preview',{text:'Host imported\n HostName imported.test\n User alice\n Port = 2222\n IdentityFile "~/Tiếng Việt/key"\n ProxyCommand touch NEVER_RUN'});
    assert(configPreview.connections[0].port===2222 && configPreview.warnings.length===1,'native SSH config parser preview');
    assert(!(await core.invoke('vault_load')).some(c=>c.host==='imported.test'),'preview does not save or connect');
    steps.push('R02 settings save/stale guard and Rust SSH config preview without automatic save or execution');
    const paneDocument = window.uiDomFor(frames[0].contentWindow);
    await wait(() => Array.from(paneDocument.querySelectorAll('button')).some(button => button.textContent === 'Lệnh nhanh'), 'native snippet UI');
    Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Lệnh nhanh').click();
    const editor = Array.from(paneDocument.querySelectorAll('dialog')).find(dialog => dialog.textContent.includes('Lệnh nhanh trong kho mã hóa'));
    editor.querySelector('input').value = 'Native snippet';
    editor.querySelector('textarea').value = windows ? "Write-Output ('SMOKE_SNIPPET_' + 'OK')" : "printf 'SMOKE_SNIPPET_%s\\n' OK";
    editor.querySelector('form').requestSubmit();
    await wait(async () => (await core.invoke('snippets_load')).some(item => item.name === 'Native snippet'), 'Rust encrypted snippet save');
    await wait(() => Array.from(editor.querySelectorAll('button')).some(button => button.textContent === 'Chuẩn bị chạy'), 'snippet list render');
    const terminalText = () => Array.from(paneDocument.querySelectorAll('.xterm-rows')).map(node => node.textContent).join('\n');
    assert(!terminalText().includes('SMOKE_SNIPPET_OK'), 'snippet must not auto-run on save');
    Array.from(editor.querySelectorAll('button')).find(button => button.textContent === 'Chuẩn bị chạy').click();
    const preview = paneDocument.querySelector('.snippet-run');
    assert(preview.open && preview.querySelector('pre').textContent.includes('SMOKE_SNIPPET_'), 'full snippet preview must be shown');
    Array.from(preview.querySelectorAll('button')).find(button => button.textContent === 'Gửi lệnh vào terminal').click();
    await wait(() => terminalText().includes('SMOKE_SNIPPET_OK'), 'snippet reached real UI terminal');
    steps.push('encrypted snippets UI save, explicit preview/send and real terminal output');
    await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'xterm.js'; script.onload = resolve; script.onerror = reject; document.head.append(script); });
    const makeTerminal = async id => {
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-20000px;top:0;width:900px;height:600px'; document.body.append(host);
      const terminal = new window.Terminal({ cols: 100, rows: 30 }); terminal.open(host); driverTerminals.push({ terminal, host });
      terminal.onData(data => core.invoke('write_terminal', { id, data }).catch(() => {}));
      const text = () => Array.from({ length: terminal.buffer.active.length }, (_, row) => terminal.buffer.active.getLine(row)?.translateToString(true) || '').join('\n');
      terminalDiagnostics[id] = () => text().split('\n').filter(line => line.includes('NATIVE_')).slice(-8);
      const channel = new core.Channel(); channel.onmessage = bytes => terminal.write(new Uint8Array(bytes));
      await core.invoke('open_terminal', { request: { id, host: '', user: '', port: 22, keyPath: null, jumpHost: null, tunnel: null }, output: channel });
      return text;
    };
    async function makeShared(request,reuseId=null) {
      const read=await makeTerminal(request.id); await core.invoke('close_terminal',{id:request.id});
      const terminal=driverTerminals.at(-1).terminal; terminal.reset(); const output=new core.Channel(); output.onmessage=bytes=>terminal.write(new Uint8Array(bytes));
      await core.invoke('open_shared_terminal',{request:{environment:'development',rows:30,cols:100,...request},reuseId,output});
      await wait(()=>read().includes('Fixture SSH shell ready'),'shared driver shell'); return read;
    }
    const first = await makeTerminal('smoke-first'); const second = await makeTerminal('smoke-second');
    await core.invoke('write_terminal', { id: 'smoke-first', data: windows ? "Write-Output ('NATIVE_FIRST_' + 'OK')\r" : "printf 'NATIVE_FIRST_%s\\n' OK\r" });
    await core.invoke('write_terminal', { id: 'smoke-second', data: windows ? "Write-Output ('NATIVE_SECOND_' + 'OK')\r" : "printf 'NATIVE_SECOND_%s\\n' OK\r" });
    await wait(() => first().includes('NATIVE_FIRST_OK') && second().includes('NATIVE_SECOND_OK'), 'real PTY input/output');
    await core.invoke('write_terminal', { id: 'smoke-first', data: windows ? "Write-Output ('NATIVE_UTF8_' + 'Tiếng Việt 🚀')\r" : "printf 'NATIVE_UTF8_%s\\n' 'Tiếng Việt 🚀'\r" });
    await wait(() => first().includes('NATIVE_UTF8_Tiếng Việt 🚀'), 'native UTF-8 PTY input/output');
    assert(!first().includes('NATIVE_SECOND_OK') && !second().includes('NATIVE_FIRST_OK'), 'PTY sessions must stay isolated');
    await core.invoke('resize_terminal', { id: 'smoke-first', rows: 32, cols: 110 });
    await rejects(() => core.invoke('resize_terminal', { id: 'smoke-first', rows: 0, cols: 80 }), 'invalid resize must fail');
    steps.push('two real PTYs, UTF-8 input/output, isolation and resize validation');
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(button => button.textContent === 'Chia màn hình').click();
    await wait(() => window.parent.uiDomFor(window).querySelectorAll('iframe').length === 2 && Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe'))[1].contentDocument?.body?.textContent.includes('Native smoke config'), 'second tab shares encrypted configuration');
    steps.push('two WebView panes share Rust vault data');
    const splitButton = Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(button => button.textContent === 'Chia màn hình');
    await wait(() => Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe')).every(frame => !frame.hidden && frame.getBoundingClientRect().width > 0 && frame.getBoundingClientRect().width < document.body.clientWidth * 0.7), 'native side by side geometry');
    const sideSize = await core.invoke('smoke_pty_size', { id: frames[0].contentWindow.location.hash.slice(1) });
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(button => button.textContent === 'Xếp trên/dưới').click();
    await wait(() => Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe')).every(frame => frame.getBoundingClientRect().height < document.getElementById('panes').clientHeight * 0.7), 'native stacked geometry');
    const paneId = frame => frame.contentWindow.location.hash.slice(1);
    const firstPaneId = paneId(frames[0]);
    await wait(async () => { const size = await core.invoke('smoke_pty_size', { id: firstPaneId }); return size[0] > 1 && size[0] < sideSize[0]; }, 'stacked pane PTY size');
    const beforeRatio = await core.invoke('smoke_pty_size', { id: firstPaneId });
    window.parent.uiDomFor(window).querySelector('.pane-divider').dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown',bubbles:true}));
    await wait(async () => (await core.invoke('smoke_pty_size', { id: firstPaneId }))[0] > beforeRatio[0], 'divider changes real PTY rows');
    splitButton.click(); splitButton.click();
    await wait(() => window.parent.uiDomFor(window).querySelectorAll('iframe').length === 4 && [...window.parent.uiDomFor(window).querySelectorAll('iframe')].every(f => window.uiDomFor(f.contentWindow)?.getElementById('status')?.textContent === 'Local' && window.uiDomFor(f.contentWindow).querySelector('main').getAttribute('aria-busy') === 'false'), 'four real local panes');
    assert(splitButton.disabled, 'four pane maximum');
    for (const frame of window.parent.uiDomFor(window).querySelectorAll('iframe')) {
      const size = await core.invoke('smoke_pty_size', {id:paneId(frame)});
      assert(size[0] > 0 && size[1] > 0, 'each pane has a sized PTY');
    }
    const closedPaneId = paneId([...window.parent.uiDomFor(window).querySelectorAll('iframe')].at(-1));
    window.activateTerminal(closedPaneId);
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Đóng pane').click();
    await wait(async () => !await core.invoke('terminal_running', {id:closedPaneId}), 'close one real pane');
    assert(await core.invoke('terminal_running', {id:firstPaneId}), 'closing pane keeps sibling PTY');
    steps.push('R06 four independent native PTYs, both layout directions, divider changes real PTY rows, four-pane limit and sibling-safe close');
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Phóng pane').click();
    let networkSession;
    let activeTunnelProbe;
    let pendingHandshake;
    let sharedPending;
    if (window.__TEMINAL_TEST_SSH) {
      const fixture = window.__TEMINAL_TEST_SSH;
      const sharedBefore = await core.invoke('smoke_shared_state');
      for (const [id,value] of [['host','127.0.0.1'],['user','fixture'],['port',fixture.port],['keyPath',fixture.key],['jumpHost','']]) paneDocument.getElementById(id).value=value;
      paneDocument.getElementById('sharedSsh').checked=true; form.requestSubmit();
      await wait(()=>paneDocument.querySelector('main').getAttribute('aria-busy')==='false' && terminalText().includes('Fixture SSH shell ready'),'R06 shared source authenticates');
      const sharedSourceId=paneId(frames[0]);
      const afterSource=await core.invoke('smoke_shared_state');
      assert(afterSource.connections===sharedBefore.connections+1 && afterSource.authenticated===sharedBefore.authenticated+1,'R06 source uses one TCP/auth');
      Array.from(paneDocument.querySelectorAll('button')).find(b=>b.textContent==='Thêm shell dùng chung').click();
      await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length===4 && [...window.parent.uiDomFor(window).querySelectorAll('iframe')].at(-1).contentDocument?.querySelector('main')?.getAttribute('aria-busy')==='false','R06 new shared pane ready');
      const reusedFrame=[...window.parent.uiDomFor(window).querySelectorAll('iframe')].at(-1); const reusedId=paneId(reusedFrame);
      const reusedText=()=>[...window.uiDomFor(reusedFrame.contentWindow).querySelectorAll('.xterm-rows')].map(row=>row.textContent).join('\n');
      await wait(()=>reusedText().includes('Fixture SSH shell ready'),'R06 new shell channel output');
      const afterReuse=await core.invoke('smoke_shared_state');
      assert(afterReuse.connections===afterSource.connections && afterReuse.authenticated===afterSource.authenticated && afterReuse.channels===afterSource.channels+1,'R06 reuse opens channel without new TCP/auth');
      sharedEvidence.push({case:'UI key source and reused channel',before:counts(sharedBefore),source:counts(afterSource),reused:counts(afterReuse)});
      const reuseRequest={id:'r06-bad-reuse',host:'127.0.0.1',user:'fixture',port:Number(fixture.port),keyPath:fixture.key,jumpHost:'',environment:'development'};
      await rejects(()=>core.invoke('open_shared_terminal',{request:{...reuseRequest,host:'localhost'},reuseId:sharedSourceId,output:new core.Channel()}),'R06 cannot reuse transport for a different endpoint');
      await rejects(()=>core.invoke('open_shared_terminal',{request:{...reuseRequest,environment:'production',approved:false},reuseId:sharedSourceId,output:new core.Channel()}),'R06 shared shell still requires Production approval');
      await core.invoke('write_terminal',{id:sharedSourceId,data:'R06_REVOKE_HOST\r'});
      await wait(()=>terminalText().includes('R06_TRUST_REVOKED'),'R06 fixture revokes its own key');
      await rejects(()=>core.invoke('open_shared_terminal',{request:reuseRequest,reuseId:sharedSourceId,output:new core.Channel()}),'R06 changed/revoked trust invalidates reuse');
      await core.invoke('write_terminal',{id:sharedSourceId,data:'R06_RESTORE_HOST\r'});
      await wait(()=>terminalText().includes('R06_TRUST_RESTORED'),'R06 fixture restores its own known_hosts');
      await core.invoke('write_terminal',{id:sharedSourceId,data:'R06_HOLD_NEXT_PTY\r'});
      await wait(()=>terminalText().includes('R06_PTY_HOLD_READY'),'R06 server holds next PTY ACK');
      const beforePendingChannel=await core.invoke('smoke_shared_state');
      const pendingChannel=core.invoke('open_shared_terminal',{request:{...reuseRequest,id:'r06-channel-pending'},reuseId:sharedSourceId,output:new core.Channel()}).then(()=> 'accepted',()=> 'rejected');
      await wait(async()=>(await core.invoke('smoke_shared_state')).sizes.some(s=>s.channelId===beforePendingChannel.channels+1),'R06 pending PTY seen on existing transport');
      await core.invoke('close_terminal',{id:'r06-channel-pending'}); assert(await pendingChannel==='rejected','R06 close rejects pending PTY ACK');
      await wait(async()=>(await core.invoke('smoke_shared_state')).closedChannels>beforePendingChannel.closedChannels,'R06 pending channel closes at server');
      assert(await core.invoke('terminal_running',{id:sharedSourceId}) && await core.invoke('terminal_running',{id:reusedId}),'R06 cancelled pending channel preserves established siblings');
      sharedEvidence.push({case:'close during pending PTY ACK',connectionCount:(await core.invoke('smoke_shared_state')).connections,sourceSurvives:true,siblingSurvives:true});
      await core.invoke('resize_terminal',{id:reusedId,rows:27,cols:91});
      await wait(async()=>(await core.invoke('smoke_shared_state')).sizes.some(s=>s.channelId===afterReuse.channels && s.rows===27 && s.cols===91),'R06 channel resize reaches SSH server');
      sharedEvidence.push({case:'channel resize at server',channelId:afterReuse.channels,rows:27,cols:91});
      await core.invoke('write_terminal',{id:sharedSourceId,data:'R06_OWNER_ONLY\r'}); await core.invoke('write_terminal',{id:reusedId,data:'R06_CHANNEL_ONLY\r'});
      await wait(()=>terminalText().includes('R06_OWNER_ONLY') && reusedText().includes('R06_CHANNEL_ONLY'),'R06 shared channel independent echo');
      assert(!terminalText().includes('R06_CHANNEL_ONLY') && !reusedText().includes('R06_OWNER_ONLY'),'R06 output stays on its channel');
      await core.invoke('write_terminal',{id:reusedId,data:'\nR06_đỏ 🚀\r\n'});
      await wait(()=>reusedText().includes('R06_đỏ 🚀'),'R06 shared channel UTF-8 emoji echo');
      assert(!terminalText().includes('R06_đỏ 🚀'),'R06 Unicode output stays isolated');
      if (fixture.tmux) {
        const beforeTmux = await core.invoke('smoke_shared_state');
        assert((await core.invoke('tmux_sessions', {id:sharedSourceId})).length === 0, 'shared tmux list filters scaffold');
        const afterTmux = await core.invoke('smoke_shared_state');
        assert(afterTmux.connections === beforeTmux.connections && afterTmux.authenticated === beforeTmux.authenticated, 'shared tmux management reuses authenticated owner');
        steps.push('R07 shared tmux exec uses an independent channel without new TCP/auth');
      }
      await core.invoke('close_terminal',{id:sharedSourceId});
      await core.invoke('write_terminal',{id:reusedId,data:'R06_OWNER_CLOSED_OK\r'});
      await wait(()=>reusedText().includes('R06_OWNER_CLOSED_OK'),'R06 closing source channel keeps sibling transport');
      window.activateTerminal(reusedId); Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Đóng pane').click();
      await wait(async()=>!await core.invoke('terminal_running',{id:reusedId}),'R06 close last shared channel');
      await wait(async()=>(await core.invoke('smoke_shared_state')).liveConnections===sharedBefore.liveConnections,'R06 last channel disconnects owner');
      window.activateTerminal(sharedSourceId); form.requestSubmit();
      await wait(()=>paneDocument.querySelector('main').getAttribute('aria-busy')==='false' && terminalText().includes('Fixture SSH shell ready'),'R06 reopen shared source for failure');
      Array.from(paneDocument.querySelectorAll('button')).find(b=>b.textContent==='Thêm shell dùng chung').click();
      await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length===4 && [...window.parent.uiDomFor(window).querySelectorAll('iframe')].at(-1).contentDocument?.querySelector('main')?.getAttribute('aria-busy')==='false','R06 sibling for owner failure');
      const failedSibling=paneId([...window.parent.uiDomFor(window).querySelectorAll('iframe')].at(-1));
      await core.invoke('write_terminal',{id:sharedSourceId,data:'R06_DROP_TRANSPORT\r'});
      await wait(async()=>!await core.invoke('terminal_running',{id:sharedSourceId}) && !await core.invoke('terminal_running',{id:failedSibling}),'R06 owner failure ends both channels');
      window.activateTerminal(failedSibling); Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Đóng pane').click();
      await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length===3,'R06 failed sibling teardown');
      window.activateTerminal(sharedSourceId); paneDocument.getElementById('sharedSsh').checked=false; paneDocument.getElementById('local').click();
      await wait(()=>paneDocument.getElementById('status').textContent==='Local' && paneDocument.querySelector('main').getAttribute('aria-busy')==='false','R06 restore original pane to local');
      const zoomControl=Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Phóng pane'); if(zoomControl.getAttribute('aria-pressed')!=='true')zoomControl.click();
      steps.push('R06 native shared SSH: independently observed one TCP/auth and two channels; PTY resize at server, isolated output, source-close survival, final disconnect and owner-error fan-out');
      const passwordProfile={id:'smoke-password-profile',host:'127.0.0.1',user:'password-fixture',port:Number(fixture.port),keyPath:'',jumpHost:'',name:'Stored password fixture'};
      const expected=await core.invoke('vault_load');
      await core.invoke('vault_save',{connections:[...expected,passwordProfile],expected});
      const credentialExpected=await core.invoke('vault_load');
      await core.invoke('vault_credentials',{target:passwordProfile,password:'fixture-password',passphrase:'',expected:credentialExpected});
      const encryptedProfile={id:'r06-encrypted',name:'R06 encrypted',host:'127.0.0.1',user:'fixture',port:Number(fixture.port),keyPath:fixture.encryptedKey,jumpHost:''};
      const jumpProfiles=[{id:'r06-hop-one',name:'R06 hop one',host:'127.0.0.1',user:'hop-one',port:Number(fixture.jumpPort),keyPath:fixture.jumpKey,jumpHost:''},{id:'r06-hop-two',name:'R06 hop two',host:'127.0.0.1',user:'hop-two',port:Number(fixture.jumpPort2),keyPath:fixture.jumpKey2,jumpHost:''}];
      const sharedExpected=await core.invoke('vault_load');await core.invoke('vault_save',{connections:[...sharedExpected,encryptedProfile,...jumpProfiles],expected:sharedExpected});
      await core.invoke('vault_credentials',{target:encryptedProfile,password:'',passphrase:'fixture-passphrase',expected:await core.invoke('vault_load')});
      for(const [label,keyPath,user,secret] of [['wrong-password','','password-fixture','r06-wrong-password'],['wrong-passphrase',fixture.encryptedKey,'fixture','r06-wrong-passphrase']]) {
        const profile={id:'r06-'+label,name:'R06 '+label,host:'127.0.0.1',user,port:Number(fixture.port),keyPath,jumpHost:''};
        const expected=await core.invoke('vault_load');await core.invoke('vault_save',{connections:[...expected,profile],expected});
        await core.invoke('vault_credentials',{target:profile,password:keyPath?'':secret,passphrase:keyPath?secret:'',expected:await core.invoke('vault_load')});
        const before=await core.invoke('smoke_shared_state');
        await rejects(()=>makeShared({id:profile.id,host:profile.host,user,port:profile.port,keyPath,jumpHost:'',connectionId:profile.id}),'R06 shared wrong credential rejected');
        await wait(async()=>(await core.invoke('smoke_shared_state')).liveConnections===before.liveConnections,'R06 failed shared authentication closes socket');
        assert((await core.invoke('smoke_shared_state')).authenticated===before.authenticated,'R06 failed credential opens no shell');
        sharedEvidence.push({case:label,rejected:true,socketCleaned:true});
      }
      for(const [label,user,keyPath,connectionId,jumpHost,authCount] of [
        ['password','password-fixture','',passwordProfile.id,'',1],
        ['passphrase','fixture',fixture.encryptedKey,encryptedProfile.id,'',1],
        ['two-jumps','fixture',fixture.key,null,`hop-one@127.0.0.1:${fixture.jumpPort},hop-two@127.0.0.1:${fixture.jumpPort2}`,3]
      ]) {
        const request={id:'r06-auth-'+label,host:'127.0.0.1',user,port:Number(fixture.port),keyPath,connectionId,jumpHost};
        const baseline=await core.invoke('smoke_shared_state'); await makeShared(request); const established=await core.invoke('smoke_shared_state');
        assert(established.authenticated===baseline.authenticated+authCount,'R06 each intended hop authenticates exactly once');
        await makeShared({...request,id:request.id+'-child'},request.id);
        const reused=await core.invoke('smoke_shared_state');assert(reused.connections===established.connections && reused.authenticated===established.authenticated,'R06 password/passphrase/two-jump reuse does not reauthenticate');
        sharedEvidence.push({case:label,before:counts(baseline),source:counts(established),reused:counts(reused)});
        if(label==='password') {
          await core.invoke('vault_credentials',{target:passwordProfile,password:'fixture-password',passphrase:'',expected:await core.invoke('vault_load')});
          await rejects(()=>core.invoke('open_shared_terminal',{request:{environment:'development',...request,id:'r06-stale-credential'},reuseId:request.id,output:new core.Channel()}),'R06 credential version change invalidates reuse');
          assert((await core.invoke('smoke_shared_state')).connections===reused.connections,'R06 stale credential rejection does not open TCP');
          const profileList=await core.invoke('vault_load'); const originalProfile=profileList.find(profile=>profile.id===passwordProfile.id);
          await core.invoke('vault_save',{connections:profileList.map(profile=>profile.id===passwordProfile.id?{...profile,environment:'production'}:profile),expected:profileList});
          await rejects(()=>core.invoke('open_shared_terminal',{request:{environment:'development',...request,id:'r06-spoof-production'},reuseId:null,output:new core.Channel()}),'R06 saved Production policy cannot be spoofed through request environment');
          const changedList=await core.invoke('vault_load');await core.invoke('vault_save',{connections:changedList.map(profile=>profile.id===passwordProfile.id?originalProfile:profile),expected:changedList});
        }
        await core.invoke('close_terminal',{id:request.id});await core.invoke('write_terminal',{id:request.id+'-child',data:'R06_AUTH_SURVIVES\r'});await core.invoke('close_terminal',{id:request.id+'-child'});
        await wait(async()=>(await core.invoke('smoke_shared_state')).liveConnections===baseline.liveConnections,'R06 auth owner and jump chain cleanup');
      }
      steps.push('R06 shared stored password, encrypted key/passphrase and two independently keyed jumps: source auth count, reuse without TCP/auth and final chain cleanup');
      const publicProfiles=await core.invoke('vault_load');
      assert(!JSON.stringify(publicProfiles).includes('fixture-password') && publicProfiles.find(c=>c.id===passwordProfile.id).hasPassword,'vault IPC must not expose stored secret');
      const passwordText=await makeTerminal('smoke-stored-password');
      await core.invoke('close_terminal',{id:'smoke-stored-password'});
      const passwordTerminal=driverTerminals[driverTerminals.length-1].terminal;
      passwordTerminal.reset(); const passwordOutput=new core.Channel(); passwordOutput.onmessage=bytes=>passwordTerminal.write(new Uint8Array(bytes));
      await core.invoke('open_terminal',{request:{id:'smoke-stored-password',host:passwordProfile.host,user:passwordProfile.user,port:passwordProfile.port,keyPath:'',jumpHost:'',connectionId:passwordProfile.id},output:passwordOutput});
      await wait(()=>passwordText().includes('Fixture SSH shell ready'),'stored Rust credential authenticates PTY without renderer secret');
      await core.invoke('sftp_connect',{id:'smoke-stored-password',connection:{host:passwordProfile.host,user:passwordProfile.user,port:passwordProfile.port,keyPath:'',jumpHost:'',connectionId:passwordProfile.id,password:'',root:'/scope'}});
      assert((await core.invoke('sftp_list',{id:'smoke-stored-password',path:'/scope'})).items.length>0,'SFTP uses stored credential');
      const storedMetrics=await core.invoke('server_metrics',{id:'smoke-stored-password',connection:{host:passwordProfile.host,user:passwordProfile.user,port:passwordProfile.port,keyPath:'',jumpHost:'',connectionId:passwordProfile.id,password:''}});
      assert(storedMetrics.cpuPercent===20,'metrics uses stored credential');
      await rejects(()=>core.invoke('open_terminal',{request:{id:'smoke-production-denied',host:passwordProfile.host,user:passwordProfile.user,port:passwordProfile.port,environment:'production',approved:false},output:passwordOutput}),'backend rejects unapproved Production');
      await rejects(()=>core.invoke('open_terminal',{request:{id:'smoke-command-denied',host:passwordProfile.host,user:passwordProfile.user,port:passwordProfile.port,onConnect:'touch should-not-run',approved:false},output:passwordOutput}),'backend rejects unapproved startup');
      await core.invoke('close_terminal',{id:'smoke-stored-password'});
      steps.push('R02 stored Rust credential authenticates real PTY, SFTP and metrics; IPC redacts secret; unapproved Production/startup rejected');
      if (fixture.encryptedKey) {
        for (const [label, keyPath, secret, succeeds, host = '127.0.0.1', jumpHost = ''] of [
          ['encrypted-key', fixture.encryptedKey, 'fixture-passphrase', true],
          ['wrong-passphrase', fixture.encryptedKey, 'incorrect-passphrase', false],
          ['wrong-password', '', 'incorrect-password', false],
          ['jump-encrypted-key', fixture.encryptedKey, 'fixture-passphrase', true, '127.0.0.1', 'r04-jump'],
          ['target-unknown', fixture.encryptedKey, 'fixture-passphrase', false, 'r04-unknown'],
          ['target-changed', fixture.encryptedKey, 'fixture-passphrase', false, 'r04-changed'],
          ['jump-unknown', fixture.encryptedKey, 'fixture-passphrase', false, '127.0.0.1', 'r04-jump-unknown'],
          ['jump-changed', fixture.encryptedKey, 'fixture-passphrase', false, '127.0.0.1', 'r04-jump-changed'],
          ['two-jumps', fixture.encryptedKey, 'fixture-passphrase', true, '127.0.0.1', 'r04-jump,r04-jump2'],
          ['second-jump-unknown', fixture.encryptedKey, 'fixture-passphrase', false, '127.0.0.1', 'r04-jump,r04-jump2-unknown'],
          ['second-jump-changed', fixture.encryptedKey, 'fixture-passphrase', false, '127.0.0.1', 'r04-jump,r04-jump2-changed'],
        ]) {
          const id = `r04-${label}`;
          const profile = { id, host, user: keyPath ? 'fixture' : 'password-fixture', port: Number(fixture.port), keyPath, jumpHost, name: id };
          let expected = await core.invoke('vault_load');
          await core.invoke('vault_save', { connections: [...expected, profile], expected });
          expected = await core.invoke('vault_load');
          await core.invoke('vault_credentials', { target: profile, password: keyPath ? '' : secret, passphrase: keyPath ? secret : '', expected });
          const connection = { ...profile, connectionId: id, password: '' };
          delete connection.id; delete connection.name;
          await makeTerminal(id);
          await core.invoke('close_terminal', { id });
          const terminal = driverTerminals[driverTerminals.length - 1].terminal;
          terminal.reset();
          const output = new core.Channel(); let text = ''; const decoder = new TextDecoder();
          output.onmessage = bytes => { const data = new Uint8Array(bytes); text += decoder.decode(data, { stream: true }); terminal.write(data); };
          terminalDiagnostics[id] = () => text;
          await core.invoke('open_terminal', { request: { ...profile, name: undefined, connectionId: id }, output });
          if (succeeds) {
            await wait(() => text.includes('Fixture SSH shell ready'), 'R04 encrypted key PTY authentication');
            await core.invoke('sftp_connect', { id, connection: { ...connection, root: '/scope' } });
            assert((await core.invoke('sftp_list', { id, path: '/scope' })).items.length > 0, 'R04 encrypted key SFTP');
            assert((await core.invoke('server_metrics', { id, connection })).cpuPercent === 20, 'R04 encrypted key metrics');
          } else {
            await wait(() => /Permission denied|incorrect passphrase|Load key|Host key verification failed/.test(text), `R04 ${label} PTY rejected`);
            assert(!text.includes('Fixture SSH shell ready'), 'rejected auth must not open shell');
            await rejects(() => core.invoke('sftp_connect', { id, connection: { ...connection, root: '/scope' } }), `R04 ${label} SFTP rejected`);
            await rejects(() => core.invoke('server_metrics', { id, connection }), `R04 ${label} metrics rejected`);
          }
          assert(!text.includes(secret), 'R04 terminal output must not expose credential');
          assert(!JSON.stringify(await core.invoke('vault_load')).includes(secret), 'R04 vault list must not expose credential');
          await core.invoke('close_terminal', { id });
          await rejects(() => core.invoke('sftp_list', { id, path: '/scope' }), 'R04 close removes SFTP');
          steps.push(`R04 native IPC/OpenSSH ${label}: PTY, SFTP, metrics, credential redaction and close cleanup`);
        }
      }
      window.parent.uiDomFor(window).querySelector('nav>div>button').click();
      await wait(() => Array.from(paneDocument.querySelectorAll('button')).some(button => button.textContent === 'Host key'), 'R04 host key UI loaded');
      Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Host key').click();
      const hostKeys = paneDocument.querySelector('dialog[aria-label="Host key OpenSSH"]');
      hostKeys.querySelector('input[aria-label="Host cần tra cứu"]').value = 'r04-forget';
      hostKeys.querySelector('input[aria-label="Cổng host key"]').value = '22';
      hostKeys.querySelector('form').requestSubmit();
      await wait(() => hostKeys.querySelector('pre').textContent.includes('SHA256:'), 'R04 native UI displays fingerprint');
      const hostSnapshot = await core.invoke('host_keys', { host: 'r04-forget', port: 22 });
      await rejects(() => core.invoke('host_key_forget', { host: 'r04-forget', port: 22, expected: hostSnapshot.snapshot, confirmed: false }), 'R04 missing forget confirmation rejected');
      const forgetButton = Array.from(hostKeys.querySelectorAll('button')).find(button => button.textContent === 'Quên host key');
      const hostConfirm = frames[0].contentWindow.confirm;
      frames[0].contentWindow.confirm = () => false; forgetButton.click();
      assert((await core.invoke('host_keys', { host: 'r04-forget', port: 22 })).entries.length > 0, 'R04 cancel forget preserves entry');
      frames[0].contentWindow.confirm = () => true; forgetButton.click();
      await wait(() => hostKeys.querySelector('[role="status"]').textContent.includes('Bản sao:'), 'R04 forget through UI writes backup');
      frames[0].contentWindow.confirm = hostConfirm;
      assert(!(await core.invoke('host_keys', { host: 'r04-forget', port: 22 })).entries, 'R04 forgotten host no longer trusted');
      assert((await core.invoke('host_keys', { host: 'r04-keep', port: 22 })).entries.length > 0, 'R04 shared alias preserved');
      await rejects(() => core.invoke('host_key_forget', { host: 'r04-keep', port: 22, expected: hostSnapshot.snapshot, confirmed: true }), 'R04 stale snapshot cannot overwrite known_hosts');
      Array.from(hostKeys.querySelectorAll('button')).find(button => button.textContent === 'Đóng').click();
      steps.push('R04 native host key UI queries SHA256 and forgets exact alias with backup; cancel/confirm stubs, backend confirmation/stale guards and shared alias preservation');
      networkSession = frames[0].contentWindow.location.hash.slice(1);
      for (const [id, value] of [['host', 'r04-new'], ['user', 'fixture'], ['port', fixture.port], ['keyPath', fixture.key], ['jumpHost', '']]) paneDocument.getElementById(id).value = value;
      form.requestSubmit();
      await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && terminalText().includes('Are you sure you want to continue connecting') && terminalText().includes(fixture.fingerprint), 'R04 new host displays independent expected fingerprint in terminal');
      await core.invoke('write_terminal', { id: networkSession, data: 'no\r' });
      await wait(() => terminalText().includes('Host key verification failed'), 'R04 terminal rejects new host');
      assert(!(await core.invoke('host_keys', { host: 'r04-new', port: 22 })).entries, 'R04 rejecting host does not persist trust');
      form.requestSubmit();
      await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && terminalText().includes('Are you sure you want to continue connecting') && terminalText().includes(fixture.fingerprint), 'R04 new host asks again after rejection');
      await core.invoke('write_terminal', { id: networkSession, data: 'yes\r' });
      await wait(() => terminalText().includes('Fixture SSH shell ready'), 'R04 terminal accepts verified new host');
      assert((await core.invoke('host_keys', { host: 'r04-new', port: 22 })).fingerprints.includes(fixture.fingerprint), 'R04 accepted fingerprint persisted to fixture known_hosts');
      steps.push('R04 native terminal new-host fingerprint matches server key; no rejects without persistence, yes accepts and persists trust');
      for (const [id, value] of [['host', '127.0.0.1'], ['keyPath', fixture.encryptedKey]]) paneDocument.getElementById(id).value = value;
      form.requestSubmit();
      await wait(() => terminalText().includes('Enter passphrase for key'), 'R04 interactive encrypted key prompt');
      await core.invoke('write_terminal', { id: networkSession, data: 'fixture-passphrase\r' });
      await wait(() => terminalText().includes('Fixture SSH shell ready'), 'R04 interactive passphrase authenticates');
      assert(!terminalText().includes('fixture-passphrase'), 'R04 interactive passphrase not echoed');
      steps.push('R04 native terminal interactive encrypted-key passphrase authentication without echo');
      window.dispatchEvent(new Event('connections-changed'));
      for (const [name, secret, index] of [['Stored password fixture', 'fixture-password', 0], ['r04-encrypted-key', 'fixture-passphrase', 1]]) {
        const row = () => Array.from(paneDocument.querySelectorAll('section')).find(section => section.querySelector('button')?.textContent === name);
        await wait(() => row(), 'R04 saved auth profile rendered');
        Array.from(row().querySelectorAll('button')).find(button => button.textContent === 'Đổi/xóa credential đã lưu').click();
        const credentialDialog = Array.from(paneDocument.querySelectorAll('dialog')).find(dialog => dialog.open && dialog.querySelectorAll('input[type="password"]').length === 2);
        const inputs = Array.from(credentialDialog.querySelectorAll('input[type="password"]'));
        assert(inputs.every(input => !input.value), 'R04 credential form starts empty');
        inputs[index].value = secret;
        const previousConfirm = frames[0].contentWindow.confirm; frames[0].contentWindow.confirm = () => true;
        credentialDialog.querySelector('form').requestSubmit();
        await wait(() => !credentialDialog.open, 'R04 credential form saves through native IPC');
        frames[0].contentWindow.confirm = previousConfirm;
        assert(inputs.every(input => !input.value), 'R04 credential form clears fields');
        await wait(() => row(), 'R04 credential profile reload');
        row().querySelector('button').click();
        await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && terminalText().includes('Fixture SSH shell ready'), 'R04 UI saved auth profile opens SSH');
        assert(!terminalText().includes(secret), 'R04 UI saved auth does not echo secret');
      }
      steps.push('R04 native credential forms save password/passphrase, clear fields and saved profile buttons authenticate real SSH; confirmation stub only');
      for (const [id, value] of [['host', '127.0.0.1'], ['user', 'fixture'], ['port', fixture.port], ['keyPath', fixture.key], ['jumpHost', 'r04-jump,r04-jump2']]) paneDocument.getElementById(id).value = value;
      form.requestSubmit();
      await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && terminalText().includes('Fixture SSH shell ready'), 'native SSH key auth and real shell output');
      paneDocument.getElementById('keyPath').value = '';
      paneDocument.getElementById('jumpHost').value = '';
      Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Kết nối lại').click();
      await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && paneDocument.getElementById('keyPath').value === fixture.key && paneDocument.getElementById('jumpHost').value === 'r04-jump,r04-jump2' && terminalText().includes('Fixture SSH shell ready'), 'R04 native UI reconnect retains key and two jumps');
      steps.push('R04 native UI SSH through independently trusted jump; reconnect restores key and jump fields');
      networkSession = frames[0].contentWindow.location.hash.slice(1);
      Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Phóng pane').click();
      const crossFrame = window.parent.uiDomFor(window).querySelectorAll('iframe')[1];
      const crossId = paneId(crossFrame);
      const crossDocument = window.uiDomFor(crossFrame.contentWindow);
      for (const [id,value] of [['host','r04-jump'],['user','hop-one'],['port',fixture.jumpPort],['keyPath',''],['jumpHost','']]) crossDocument.getElementById(id).value=value;
      crossDocument.getElementById('connect').requestSubmit();
      const crossText = () => [...crossDocument.querySelectorAll('.xterm-rows')].map(node=>node.textContent).join('\n');
      await wait(()=>crossDocument.querySelector('main').getAttribute('aria-busy')==='false' && crossText().includes('Fixture SSH shell ready'),'R06 second pane connects distinct host key/server');
      await core.invoke('write_terminal',{id:networkSession,data:'R06_FIRST_ENDPOINT\r'});
      await core.invoke('write_terminal',{id:crossId,data:'R06_SECOND_ENDPOINT\r'});
      await wait(()=>terminalText().includes('R06_FIRST_ENDPOINT') && crossText().includes('R06_SECOND_ENDPOINT'),'R06 independent SSH outputs');
      assert(!terminalText().includes('R06_SECOND_ENDPOINT') && !crossText().includes('R06_FIRST_ENDPOINT'),'R06 outputs do not cross hosts');
      window.activateTerminal(crossId);
      Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Pane sang tab mới').click();
      assert(frames[0].hidden && !crossFrame.hidden,'R06 detach preserves active endpoint');
      Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Đóng pane').click();
      await wait(async()=>!await core.invoke('terminal_running',{id:crossId}),'R06 cross-host close cleans only its PTY');
      window.activateTerminal(networkSession);
      Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(b=>b.textContent==='Phóng pane').click();
      await core.invoke('write_terminal',{id:networkSession,data:'R06_SURVIVOR_ENDPOINT\r'});
      await wait(()=>terminalText().includes('R06_SURVIVOR_ENDPOINT'),'R06 original SSH survives detach/close of other endpoint');
      steps.push('R06 two independently keyed SSH servers in panes: output isolation, detach to tab, close preserves original SSH transport');
      await wait(() => Array.from(paneDocument.querySelectorAll('button')).some(button => button.textContent === 'SFTP'), 'native SFTP UI ready');
      Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'SFTP').click();
      const sftp = paneDocument.querySelector('.sftp-dialog');
      sftp.querySelector('input:not([type=password])').value = '/scope'; sftp.querySelector('form').requestSubmit();
      await wait(() => sftp.querySelector('table').textContent.includes('UI Tiếng Việt 🚀.txt'), 'native SFTP Unicode listing');
      assert(Array.from(sftp.querySelectorAll('button')).find(button => button.textContent === '↑ Thư mục cha').disabled, 'native root parent navigation disabled');
      await rejects(() => core.invoke('sftp_list', { id: networkSession, path: '/' }), 'native SFTP root escape rejected');
      const previousPrompt = frames[0].contentWindow.prompt; const previousConfirm = frames[0].contentWindow.confirm;
      frames[0].contentWindow.prompt = () => 'Thư mục thử 🚀';
      Array.from(sftp.querySelectorAll('button')).find(button => button.textContent === '+ Thư mục').click();
      const findRow = name => Array.from(sftp.querySelectorAll('tr')).find(row => row.cells[0]?.textContent === name);
      await wait(() => findRow('Thư mục thử 🚀'), 'native SFTP mkdir');
      frames[0].contentWindow.prompt = () => 'Đã đổi tên 🚀';
      Array.from(findRow('Thư mục thử 🚀').querySelectorAll('button')).find(button => button.textContent === 'Đổi tên').click();
      await wait(() => findRow('Đã đổi tên 🚀') && !findRow('Thư mục thử 🚀'), 'native SFTP rename');
      frames[0].contentWindow.confirm = () => true;
      Array.from(findRow('Đã đổi tên 🚀').querySelectorAll('button')).find(button => button.textContent === 'Xóa').click();
      await wait(() => !findRow('Đã đổi tên 🚀'), 'native SFTP remove');
      frames[0].contentWindow.prompt = previousPrompt; frames[0].contentWindow.confirm = previousConfirm;
      Array.from(sftp.querySelectorAll('button')).find(button => button.textContent === 'Đóng').click();
      steps.push('native UI SSH key auth, SFTP Unicode listing/mkdir/rename/remove and root guard over OpenSSH');
      await wait(() => Array.from(paneDocument.querySelectorAll('button')).some(button => button.textContent === 'Metrics'), 'native metrics UI ready');
      Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Metrics').click();
      const metrics = paneDocument.querySelector('dialog[aria-label="Số liệu máy chủ Linux"]');
      metrics.querySelector('form').requestSubmit();
      await wait(() => metrics.querySelector('dl').textContent.includes('20.0%'), 'native metrics UI over SSH fixture');
      assert(metrics.querySelector('input').value === '', 'metrics password field cleared');
      Array.from(metrics.querySelectorAll('button')).find(button => button.textContent === 'Đóng').click();
      steps.push('native metrics UI reads CPU/RAM/disk/uptime/load through separate OpenSSH exec');
      const tunnel = Array.from(paneDocument.querySelectorAll('dialog')).find(dialog => dialog.querySelector('select[aria-label="Loại tunnel"]'));
      const tunnelButton = Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Tunnel');
      const exchange = args => core.invoke('smoke_tcp_echo', args);
      const isClosed = async args => { try { await exchange(args); return false; } catch { return true; } };
      async function applyTunnel(kind) {
        const port = await core.invoke('smoke_free_port');
        tunnelButton.click();
        const select = tunnel.querySelector('select'); select.value = kind; select.dispatchEvent(new Event('change'));
        const numbers = tunnel.querySelectorAll('input[type=number]'); numbers[0].value = port; numbers[1].value = fixture.echoPort;
        tunnel.querySelector('input[type=text]').value = '127.0.0.1';
        frames[0].contentWindow.confirm = () => true; tunnel.querySelector('form').requestSubmit(); frames[0].contentWindow.confirm = previousConfirm;
        const args = { port, socksTarget: kind === 'dynamic' ? Number(fixture.echoPort) : null };
        await wait(async () => { try { return (await exchange(args)) === 'NATIVE_TUNNEL_Tiếng Việt 🚀'; } catch { return false; } }, `native ${kind} tunnel Unicode exchange`);
        await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false', 'tunnel reconnect UI settled');
        if (activeTunnelProbe) await wait(() => isClosed(activeTunnelProbe), 'previous tunnel listener cleaned after reconnect');
        activeTunnelProbe = args;
      }
      for (const kind of ['local', 'remote', 'dynamic']) await applyTunnel(kind);
      tunnelButton.click(); frames[0].contentWindow.confirm = () => true;
      Array.from(tunnel.querySelectorAll('button')).find(button => button.textContent === 'Dừng tunnel và kết nối lại').click(); frames[0].contentWindow.confirm = previousConfirm;
      await wait(() => isClosed(activeTunnelProbe), 'native UI stop tunnel cleans listener');
      activeTunnelProbe = null;
      await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && paneDocument.getElementById('status').textContent === 'SSH đang chạy (xem terminal)', 'shell reconnected after stopping tunnel');
      await applyTunnel('local');
      if (fixture.tmux) {
        paneDocument.querySelector('input[placeholder="work-1"]').value = 'native-keep';
        paneDocument.getElementById('onConnect').value = 'export TEMINAL_STARTUP_COUNT=$(( ${TEMINAL_STARTUP_COUNT:-0} + 1 ))';
        paneDocument.getElementById('defaultDirectory').value = '/tmp';
        const startupConfirm = frames[0].contentWindow.confirm; frames[0].contentWindow.confirm = () => true;
        form.requestSubmit();
        frames[0].contentWindow.confirm = startupConfirm;
        await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false', 'native tmux SSH connection settled');
        await core.invoke('write_terminal', { id: networkSession, data: "export TEMINAL_NATIVE_KEEP=kept; printf 'TMUX_FIRST_%s\\n' \"$TEMINAL_NATIVE_KEEP\"; printf 'TMUX_PID_%s\\n' \"$$\"\r" });
        await wait(() => terminalText().includes('TMUX_FIRST_kept') && /TMUX_PID_\d+/.test(terminalText()), 'native tmux real shell input/output');
        const firstPid = terminalText().match(/TMUX_PID_(\d+)/)[1];
        await core.invoke('write_terminal', { id: networkSession, data: 'R07_DROP_TRANSPORT\r' });
        await wait(() => paneDocument.getElementById('status').textContent.includes('Nối lại lần'), 'tmux network drop starts bounded retry');
        await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false' && paneDocument.getElementById('status').textContent.startsWith('SSH'), 'tmux automatic reconnect settled');
        await core.invoke('write_terminal', { id: networkSession, data: "\rprintf 'TMUX_AUTO_PID_%s\\n' \"$$\"; printf 'TMUX_AUTO_ENV_%s\\n' \"$TEMINAL_NATIVE_KEEP\"; printf 'TMUX_STARTUP_COUNT_%s\\n' \"$TEMINAL_STARTUP_COUNT\"\r" });
        await wait(() => terminalText().includes('TMUX_AUTO_PID_' + firstPid) && terminalText().includes('TMUX_AUTO_ENV_kept') && terminalText().includes('TMUX_STARTUP_COUNT_1'), 'automatic retry keeps remote shell/environment and does not replay startup');
        const tmuxSessions = await core.invoke('tmux_sessions', { id: networkSession });
        const managedSession = tmuxSessions.find(s => s.name === 'Teminal-native-keep');
        assert(managedSession && managedSession.sessionId.startsWith('$'), 'tmux list returns exact identity');
        await rejects(() => core.invoke('tmux_terminate', { id: networkSession, session: managedSession, confirmed: false }), 'tmux kill requires confirmation');
        await rejects(() => core.invoke('tmux_terminate', { id: networkSession, session: { ...managedSession, created: '0' }, confirmed: true }), 'tmux stale identity cannot kill current session');
        assert((await core.invoke('tmux_sessions', { id: networkSession })).some(s => s.sessionId === managedSession.sessionId), 'cancel/stale kill preserves selected session');
        steps.push('R07 real network loss: bounded auto reconnect preserves tmux PID/environment; list/confirmation/stale identity guards');
        terminalDiagnostics.tmuxExpectedPid = () => firstPid;
        Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'Kết nối lại').click();
        await wait(() => paneDocument.querySelector('main').getAttribute('aria-busy') === 'false', 'native tmux reconnect settled');
        await core.invoke('write_terminal', { id: networkSession, data: "printf 'TMUX_READY_%s\\n' \"$$\"\r" });
        await wait(() => terminalText().includes('TMUX_READY_' + firstPid), 'native tmux remote shell ready after process spawn');
        await core.invoke('write_terminal', { id: networkSession, data: "printf 'TMUX_REJOIN_%s\\n' \"$TEMINAL_NATIVE_KEEP\"; printf 'TMUX_REJOIN_PID_%s\\n' \"$$\"; printf 'TMUX_UNICODE_%s\\n' 'Tiếng Việt 🚀'\r" });
        await wait(() => terminalText().includes('TMUX_REJOIN_kept') && terminalText().includes('TMUX_UNICODE_Tiếng Việt 🚀') && /TMUX_REJOIN_PID_\d+/.test(terminalText()), 'native tmux reconnect preserves environment and Unicode');
        assert(terminalText().match(/TMUX_REJOIN_PID_(\d+)/)[1] === firstPid, 'tmux reconnect must retain same remote shell PID');
        await core.invoke('write_terminal', { id: networkSession, data: "printf '\\033[31mTMUX_COLOR_RED\\033[0m\\n'; TMUX_EDIT='abcX\u007fY'; printf 'TMUX_EDIT_%s_%s\\n' \"${#TMUX_EDIT}\" \"$TMUX_EDIT\"\r" });
        await wait(() => terminalText().includes('TMUX_EDIT_4_abcY') && terminalText().includes('TMUX_COLOR_RED'), 'tmux ANSI output and backspace editing');
        assert(Array.from(paneDocument.querySelectorAll('.xterm-rows span')).some(span => span.textContent.includes('TMUX_COLOR_RED') && getComputedStyle(span).color !== getComputedStyle(span.closest('.xterm-rows')).color), 'tmux ANSI red must render with a distinct foreground color');
        steps.push('native UI SSH to real WSL tmux: reconnect preserves shell PID, environment and Unicode output');
        steps.push('native tmux ANSI foreground and backspace edit preserve command text');
        await makeTerminal('r07-other-tmux'); await core.invoke('close_terminal',{id:'r07-other-tmux'});
        const otherTerminal=driverTerminals.at(-1).terminal; otherTerminal.reset();
        const otherOutput = new core.Channel(); let otherText = ''; otherOutput.onmessage = bytes => { otherText += new TextDecoder().decode(new Uint8Array(bytes)); otherTerminal.write(new Uint8Array(bytes)); };
        await core.invoke('open_terminal', {request:{id:'r07-other-tmux',host:'127.0.0.1',user:'fixture',port:Number(fixture.port),keyPath:fixture.key,tmuxName:'native-other',rows:30,cols:100},output:otherOutput});
        await wait(async () => (await core.invoke('tmux_sessions',{id:networkSession})).some(s=>s.name==='Teminal-native-other'), 'second persistent tmux session exists');
        await core.invoke('write_terminal',{id:'r07-other-tmux',data:"printf 'R07_OTHER_PID_%s\\n' \"$$\"\r"});
        await wait(()=>/R07_OTHER_PID_\d+/.test(otherText),'second session shell PID');
        const otherPid=otherText.match(/R07_OTHER_PID_(\d+)/)[1];
        await core.invoke('close_terminal',{id:'r07-other-tmux'});
        Array.from(paneDocument.querySelectorAll('button')).find(button=>button.textContent==='Phiên tmux').click();
        const tmuxDialog=Array.from(paneDocument.querySelectorAll('dialog')).find(dialog=>dialog.getAttribute('aria-label')==='Quản lý phiên tmux');
        await wait(()=>Array.from(tmuxDialog.querySelectorAll('section')).some(row=>row.textContent.includes('Teminal-native-other')),'native tmux manager list');
        const otherRow=Array.from(tmuxDialog.querySelectorAll('section')).find(row=>row.textContent.includes('Teminal-native-other'));
        otherRow.querySelector('button').click();
        await wait(()=>window.parent.uiDomFor(window).querySelector('.workspace-question')?.open,'native tmux attach confirmation');
        window.parent.uiDomFor(window).querySelector('.workspace-question form').requestSubmit();
        await wait(()=>!tmuxDialog.open && paneDocument.querySelector('main').getAttribute('aria-busy')==='false','native tmux selected attach settles');
        await core.invoke('write_terminal',{id:networkSession,data:"\rprintf 'R07_ATTACHED_PID_%s\\n' \"$$\"\r"});
        await wait(()=>terminalText().includes('R07_ATTACHED_PID_'+otherPid),'tmux manager attaches selected exact session');
        await core.invoke('tmux_terminate',{id:networkSession,session:managedSession,confirmed:true});
        const survivors=await core.invoke('tmux_sessions',{id:networkSession});
        assert(!survivors.some(s=>s.sessionId===managedSession.sessionId) && survivors.some(s=>s.name==='Teminal-native-other'),'kill exact original preserves selected sibling');
        assert(await core.invoke('terminal_running',{id:networkSession}),'unselected session remains attached');
        paneDocument.getElementById('onConnect').value=''; paneDocument.getElementById('defaultDirectory').value='';
        steps.push('R07 native manager list/confirm/attach retains selected PID; exact confirmed kill removes only original session and keeps sibling');
      }
      Array.from(paneDocument.querySelectorAll('button')).find(button => button.textContent === 'SFTP').click();
      sftp.querySelector('form').requestSubmit();
      await wait(() => sftp.querySelector('table').textContent.includes('UI Tiếng Việt 🚀.txt'), 'SFTP reconnected before auto-lock');
      Array.from(sftp.querySelectorAll('button')).find(button => button.textContent === 'Đóng').click();
      steps.push('native UI local/remote/SOCKS tunnels, Unicode traffic, reconnect listener replacement and explicit stop');
      const pendingProfile = { id: 'r04-pending-profile', host: '127.0.0.1', user: 'pending-fixture', port: Number(fixture.port), keyPath: '', jumpHost: '' };
      let pendingExpected = await core.invoke('vault_load');
      await core.invoke('vault_save', { connections: [...pendingExpected, pendingProfile], expected: pendingExpected });
      pendingExpected = await core.invoke('vault_load');
      await core.invoke('vault_credentials', { target: pendingProfile, password: 'pending-fixture-secret', passphrase: '', expected: pendingExpected });
      async function startPending(id) {
        await makeTerminal(id); await core.invoke('close_terminal', { id });
        const terminal = driverTerminals[driverTerminals.length - 1].terminal;
        const output = new core.Channel(); output.onmessage = bytes => terminal.write(new Uint8Array(bytes));
        await core.invoke('open_terminal', { request: { ...pendingProfile, id, connectionId: pendingProfile.id }, output });
        const connection = { host: pendingProfile.host, user: pendingProfile.user, port: pendingProfile.port, keyPath: '', jumpHost: '', connectionId: pendingProfile.id, password: '' };
        const state = { id, sftp: 'waiting', metrics: 'waiting' };
        state.done = Promise.all([
          core.invoke('sftp_connect', { id, connection: { ...connection, root: '/scope' } }).then(() => { state.sftp = 'accepted'; }, () => { state.sftp = 'rejected'; }),
          core.invoke('server_metrics', { id, connection }).then(() => { state.metrics = 'accepted'; }, () => { state.metrics = 'rejected'; }),
        ]);
        await wait(async () => (await core.invoke('smoke_ssh_state')).pending === 3, 'R04 fixture independently observes three pending handshakes');
        return state;
      }
      const pendingSharedClose=core.invoke('open_shared_terminal',{request:{id:'r06-close-pending',host:'127.0.0.1',user:'pending-fixture',port:Number(fixture.port),keyPath:fixture.key},reuseId:null,output:new core.Channel()}).then(()=> 'accepted',()=> 'rejected');
      await wait(async()=>(await core.invoke('smoke_ssh_state')).pending===1,'R06 pending shared auth before close');
      await core.invoke('close_terminal',{id:'r06-close-pending'});
      assert(await pendingSharedClose==='rejected','R06 close cancels shared auth');
      await wait(async()=>(await core.invoke('smoke_ssh_state')).pending===0,'R06 close disconnects pending shared auth socket');
      steps.push('R06 native close during shared authentication rejects pending open and server observes socket cleanup');
      const closing = await startPending('r04-close-handshake');
      await core.invoke('close_terminal', { id: closing.id });
      await wait(() => closing.sftp === 'rejected' && closing.metrics === 'rejected', 'R04 close cancels pending SFTP/metrics auth');
      await closing.done;
      await wait(async () => (await core.invoke('smoke_ssh_state')).pending === 0, 'R04 close disconnects all pending server sockets');
      assert(!await core.invoke('terminal_running', { id: closing.id }), 'R04 close removes pending PTY');
      pendingHandshake = await startPending('r04-lock-handshake');
      const sharedRequest={id:'r06-lock-source',host:'127.0.0.1',user:'fixture',port:Number(fixture.port),keyPath:fixture.key,jumpHost:''};
      await makeShared(sharedRequest); await makeShared({...sharedRequest,id:'r06-lock-child'},sharedRequest.id);
      sharedPending=core.invoke('open_shared_terminal',{request:{...sharedRequest,id:'r06-lock-pending',user:'pending-fixture'},reuseId:null,output:new core.Channel()}).then(()=> 'accepted',()=> 'rejected');
      await wait(async()=>(await core.invoke('smoke_ssh_state')).pending===4,'R06 pending shared authentication observed at server');
      steps.push('R04 native close during PTY/SFTP/metrics authentication cancels all operations and closes three independently observed fixture sockets');
    }
    await rejects(() => core.invoke('vault_idle', { minutes: 0 }), 'invalid idle setting must fail');
    await core.invoke('vault_idle', { minutes: 1 });
    await core.invoke('smoke_expire');
    await wait(() => !gate.hidden && window.parent.uiDomFor(window).querySelectorAll('iframe').length === 0, 'UI lock teardown');
    await rejects(() => core.invoke('vault_load'), 'vault must reject reads after lock');
    await rejects(() => core.invoke('host_keys', { host: 'r04-new', port: 22 }), 'R04 locked vault rejects host key reads');
    await rejects(() => core.invoke('host_key_forget', { host: 'r04-new', port: 22, expected: '', confirmed: true }), 'R04 locked vault rejects host key writes');
    if (pendingHandshake) {
      await wait(() => pendingHandshake.sftp === 'rejected' && pendingHandshake.metrics === 'rejected', 'R04 lock cancels pending SFTP/metrics auth');
      await pendingHandshake.done;
      await wait(async () => (await core.invoke('smoke_ssh_state')).pending === 0, 'R04 lock disconnects all pending server sockets');
      assert(!await core.invoke('terminal_running', { id: pendingHandshake.id }), 'R04 lock removes pending PTY');
      steps.push('R04 native auto-lock during PTY/SFTP/metrics authentication rejects pending operations and closes three independently observed fixture sockets');
    }
    if(sharedPending) {
      assert(await sharedPending==='rejected','R06 lock cancels pending shared authentication');
      for(const id of ['r06-lock-source','r06-lock-child','r06-lock-pending'])assert(!await core.invoke('terminal_running',{id}),'R06 lock removes shared channel/pending entry');
      await wait(async()=>(await core.invoke('smoke_shared_state')).liveConnections===0,'R06 lock disconnects all shared transports');
      steps.push('R06 native auto-lock cancels pending russh auth, closes both shared channels and disconnects every transport at independent server observer');
    }
    assert(!await core.invoke('terminal_running', { id: 'smoke-first' }), 'first PTY must stop after lock');
    assert(!await core.invoke('terminal_running', { id: 'smoke-second' }), 'second PTY must stop after lock');
    if (networkSession) {
      assert(!await core.invoke('terminal_running', { id: networkSession }), 'SSH PTY stopped on native auto-lock');
      await rejects(() => core.invoke('sftp_list', { id: networkSession, path: '/scope' }), 'SFTP stopped on native auto-lock');
      await rejects(() => core.invoke('smoke_tcp_echo', activeTunnelProbe), 'tunnel listener closed on native auto-lock');
      steps.push('native auto-lock closes SSH and SFTP after UI network operations');
    }
    steps.push('backend idle timer emits native auto-lock, rejects reads and closes all PTYs');
    await window.uiTestUnlock('native-smoke-password',{local:false});
    await wait(() => gate.hidden, 'reopen persisted vault');
    await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length>1 && [...window.parent.uiDomFor(window).querySelectorAll('iframe')].every((f,i)=>i===0?window.uiDomFor(f.contentWindow)?.getElementById('status')?.textContent==='Local':window.uiDomFor(f.contentWindow)?.getElementById('status')?.textContent.includes('Bố cục chờ')), 'R06 default Local and restored pending panes');
    for (const [i,frame] of [...window.parent.uiDomFor(window).querySelectorAll('iframe')].entries()) assert((await core.invoke('terminal_running',{id:paneId(frame)}))===(i===0),'R06 restore starts only fresh Local');
    steps.push('R06 lock/unlock opens default Local, restores prior panes pending without SSH/startup');
    assert((await core.invoke('vault_load')).some(item => item.name === 'Native smoke config'), 'encrypted configuration must survive lock/reopen');
    assert((await core.invoke('snippets_load')).some(item => item.name === 'Native snippet'), 'encrypted snippets must survive lock/reopen');
    assert((await core.invoke('settings_load')).idleMinutes===1,'latest idle setting persists across lock/reopen');
    document.querySelector('[aria-label="Cài đặt"]').click();
    const settingsDialog=document.querySelector('.settings-dialog');Array.from(settingsDialog.querySelectorAll('[role=tab]')).find(button=>button.textContent==='Bảo mật').click();
    const changeButton = Array.from(settingsDialog.querySelectorAll('button')).find(button => button.textContent === 'Đổi mật khẩu');
    changeButton.click();
    const passwordDialog = Array.from(window.parent.uiDomFor(window).querySelectorAll('dialog')).find(dialog => dialog.open && dialog.querySelector('input[autocomplete="new-password"]'));
    const passwordFields = passwordDialog.querySelectorAll('input');
    passwordFields[0].value = 'native-new-password'; passwordFields[1].value = 'mismatch-password'; passwordDialog.querySelector('form').requestSubmit();
    assert(passwordDialog.open && passwordDialog.textContent.includes('không khớp'), 'mismatched password confirmation must stay open');
    passwordFields[1].value = 'native-new-password'; passwordDialog.querySelector('form').requestSubmit();
    await wait(() => !passwordDialog.open, 'native password change UI');
    assert(Array.from(passwordFields).every(input => input.value === ''), 'password form must clear after rekey');
    settingsDialog.querySelector('footer button').click();
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(button => button.getAttribute('aria-label') === 'Khóa kho (Ctrl+L)').click();
    await wait(() => !gate.hidden && window.parent.uiDomFor(window).querySelectorAll('iframe').length === 0, 'manual UI lock');
    steps.push('vault persists across lock/reopen');
    await wait(()=>!gate.querySelector('button[type=submit]').disabled,'vault mode before negative unlock');
    gate.querySelector('input').value = 'native-smoke-password'; gate.requestSubmit();
    await wait(() => !gate.hidden && gate.querySelector('[role=alert]').textContent.length > 0 && !gate.querySelector('button[type=submit]').disabled, 'old password rejected after rekey');
    assert(window.parent.uiDomFor(window).querySelectorAll('iframe').length === 0, 'wrong password must not create a terminal');
    await window.uiTestUnlock('native-new-password',{local:false});
    await wait(() => gate.hidden, 'new password unlock');
    assert((await core.invoke('vault_load')).some(item => item.name === 'Native smoke config'), 'connections survive UI rekey');
    assert((await core.invoke('snippets_load')).some(item => item.name === 'Native snippet'), 'snippets survive UI rekey');
    assert((await core.invoke('settings_load')).idleMinutes===1,'settings survive UI rekey');
    Array.from(window.parent.uiDomFor(window).querySelectorAll('button')).find(button => button.getAttribute('aria-label') === 'Khóa kho (Ctrl+L)').click();
    await wait(() => !gate.hidden && window.parent.uiDomFor(window).querySelectorAll('iframe').length === 0, 'lock after rekey');
    steps.push('native password mismatch guard, rekey, old password rejection and new-password data persistence');
    for (const item of driverTerminals) { item.terminal.dispose(); item.host.remove(); }
    await core.invoke('smoke_result', { report: { ok: true, steps, sharedEvidence, userAgent: navigator.userAgent, origin: location.origin } });
  } catch (error) {
    const diagnostics = { gateHidden: window.parent.uiDomFor(window).querySelector('.vault-gate')?.hidden, gateText: window.parent.uiDomFor(window).querySelector('.vault-gate')?.textContent, frames: Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe')).map(frame => { try { return { src: frame.src, url: frame.contentWindow.location.href, status: window.uiDomFor(frame.contentWindow)?.getElementById('status')?.textContent, text: window.uiDomFor(frame.contentWindow)?.body.textContent.slice(0, 2000), tauri: Boolean(frame.contentWindow.__TAURI__) }; } catch (error) { return { error: String(error) }; } }) };
    diagnostics.terminalMarkers = Object.fromEntries(Object.entries(terminalDiagnostics).map(([id, read]) => [id, read()]));
    diagnostics.uiTerminals = Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe')).map(frame => Array.from(window.uiDomFor(frame.contentWindow)?.querySelectorAll('.xterm-rows') || []).map(row => row.textContent).join('\n').slice(-5000));
    await core.invoke('smoke_result', { report: { ok: false, steps, error: String(error), stack: error.stack, diagnostics, userAgent: navigator.userAgent } });
  }
})();
