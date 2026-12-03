(async()=>{
  const core=window.__TAURI__.core,steps=[],evidence={};let doc,pane;
  const pause=ms=>new Promise(r=>setTimeout(r,ms)),assert=(v,m)=>{if(!v)throw Error(m);};
  async function wait(check,label){const until=Date.now()+15000;while(Date.now()<until){if(await check())return;await pause(50);}throw Error('Timed out: '+label);}
  try{
    const f=window.__TEMINAL_TEST_SSH;assert(f?.tmux,'real isolated tmux fixture required');
    await wait(()=>window.parent.uiDomFor(window).querySelector('.vault-gate'),'gate');const gate=window.parent.uiDomFor(window).querySelector('.vault-gate');await window.uiTestUnlock('r07-openssh-fixture-password');
    await wait(()=>window.parent.uiDomFor(window).querySelector('iframe')?.contentDocument?.getElementById('status')?.textContent==='Local','local');
    const frame=window.parent.uiDomFor(window).querySelector('iframe');pane=frame.contentWindow;doc=window.uiDomFor(frame.contentWindow);const id=new URL(frame.src).hash.slice(1);
    const text=()=>Array.from(doc.querySelectorAll('.xterm-rows')).map(r=>r.textContent).join('\n'),write=data=>core.invoke('write_terminal',{id,data});
    const button=caption=>Array.from(doc.querySelectorAll('button')).find(b=>b.textContent===caption),settled=()=>doc.querySelector('main').getAttribute('aria-busy')==='false';
    for(const[k,v]of Object.entries({host:'127.0.0.1',user:'fixture',port:f.port,keyPath:f.key,onConnect:'export R07_COUNT=$(( ${R07_COUNT:-0} + 1 ))',defaultDirectory:'/tmp'}))doc.getElementById(k).value=v;
    doc.getElementById('sharedSsh').checked=false;doc.querySelector('input[placeholder="work-1"]').value='r07-openssh';
    const originalConfirm=pane.confirm;pane.confirm=()=>true;doc.getElementById('connect').requestSubmit();pane.confirm=originalConfirm;
    await wait(()=>settled()&&doc.getElementById('status').textContent.startsWith('SSH'),'opened');
    await write("export R07_KEEP=alive; printf 'R07_PID_%s\\n' \"$$\"\r");await wait(()=>/R07_PID_\d+/.test(text()),'authenticated shell PID');const pid=text().match(/R07_PID_(\d+)/)[1];evidence.pid=pid;
    for(let n=0;n<3;n++){
      button('Kết nối lại').click();await wait(settled,'manual reconnect '+n);
      await write(`printf 'R07_READY_${n}_%s\\n' "$$"\r`);await wait(()=>text().includes(`R07_READY_${n}_${pid}`),'actual remote readiness '+n);
      await write(`printf 'R07_UTF8_${n}_%s\\n' 'Tiếng Việt 🚀'; printf 'R07_ENV_%s_COUNT_%s\\n' "$R07_KEEP" "$R07_COUNT"; printf '\\033[31mR07_RED_${n}\\033[0m\\n'; R07_EDIT='abcX\u007fY'; printf 'R07_EDIT_%s\\n' "$R07_EDIT"\r`);
      await wait(()=>text().includes(`R07_UTF8_${n}_Tiếng Việt 🚀`)&&text().includes('R07_ENV_alive_COUNT_1')&&text().includes('R07_EDIT_abcY'),'Unicode/env/backspace '+n);
      assert(Array.from(doc.querySelectorAll('.xterm-rows span')).some(s=>s.textContent.includes(`R07_RED_${n}`)&&getComputedStyle(s).color!==getComputedStyle(s.closest('.xterm-rows')).color),'real ANSI foreground');
      const oldSize=await core.invoke('smoke_pty_size',{id});button('A+').click();await wait(async()=>{const size=await core.invoke('smoke_pty_size',{id});return size[0]!==oldSize[0]||size[1]!==oldSize[1];},'font fit reaches real PTY '+n);
      await write(`printf 'R07_RESIZE_${n}_%s\\n' "$$"\r`);await wait(()=>text().includes(`R07_RESIZE_${n}_${pid}`),'resize preserves input/PID '+n);
    }
    steps.push('three manual native OpenSSH reconnects: real shell readiness, same PID/env, startup once, Unicode emoji, ANSI red, backspace, real resize');
    await write('R07_DROP_TRANSPORT\r');await wait(()=>doc.getElementById('status').textContent.includes('Nối lại lần'),'network drop retry');await wait(()=>settled()&&doc.getElementById('status').textContent.startsWith('SSH'),'auto retry settled');
    await write("printf 'R07_AUTO_%s\\n' \"$$\"\r");await wait(()=>text().includes('R07_AUTO_'+pid),'auto retry same PID');
    const sessions=await core.invoke('tmux_sessions',{id});assert(sessions.length===1&&sessions[0].name==='Teminal-r07-openssh','exact manager session');evidence.session=sessions[0];
    for(const [session,confirmed]of [[sessions[0],false],[{...sessions[0],created:'0'},true]]){let rejected=false;try{await core.invoke('tmux_terminate',{id,session,confirmed});}catch{rejected=true;}assert(rejected,'cancel/stale manager guard');}
    button('Phiên tmux').click();const manager=doc.querySelector('dialog[aria-label="Quản lý phiên tmux"]');await wait(()=>manager.querySelectorAll('section').length===1,'manager list');manager.querySelector('section button').click();await wait(()=>window.parent.uiDomFor(window).querySelector('.workspace-question')?.open,'attach approval');window.parent.uiDomFor(window).querySelector('.workspace-question form').requestSubmit();await wait(()=>!manager.open&&settled(),'manager attaches');
    await write("printf 'R07_ATTACH_%s\\n' \"$$\"\r");await wait(()=>text().includes('R07_ATTACH_'+pid),'selected manager PID');steps.push('real network drop auto reconnect and manager selected attach retain PID; cancel/stale identity rejected');
    await core.invoke('tmux_terminate',{id,session:sessions[0],confirmed:true});await wait(async()=>!(await core.invoke('terminal_running',{id})),'confirmed selected kill');
    const before=await core.invoke('smoke_shared_state');await core.invoke('vault_lock');await pause(1500);const after=await core.invoke('smoke_shared_state');assert(after.liveConnections===0&&after.connections===before.connections,'lock no delayed reconnect/socket');
    steps.push('confirmed selected tmux kill and vault lock cleanup without new connections');await core.invoke('smoke_result',{report:{ok:true,steps,evidence}});
  }catch(error){await core.invoke('smoke_result',{report:{ok:false,error:String(error),steps,evidence,text:doc?Array.from(doc.querySelectorAll('.xterm-rows')).map(r=>r.textContent).join('\n').slice(-6000):''}});}
})();
