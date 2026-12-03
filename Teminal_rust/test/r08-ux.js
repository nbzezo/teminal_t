(async()=>{
  const core=window.__TAURI__.core,steps=[],evidence={};const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const assert=(value,message)=>{if(!value)throw new Error(message);};
  async function wait(check,label){const end=Date.now()+15000;while(Date.now()<end){if(await check())return;await pause(50);}throw new Error('Timed out: '+label);}
  const text=frame=>Array.from(window.uiDomFor(frame.contentWindow).querySelectorAll('.xterm-rows')).map(row=>row.textContent).join('\n');
  const id=frame=>new URL(frame.src).hash.slice(1);
  const frames=[];
  try{
    await wait(()=>window.parent.uiDomFor(window).querySelector('.vault-gate'),'gate');const gate=window.parent.uiDomFor(window).querySelector('.vault-gate');await window.uiTestUnlock('r08-isolated-fixture');
    await wait(()=>window.parent.uiDomFor(window).querySelector('iframe')?.contentDocument?.getElementById('status')?.textContent==='Local','local');const local=window.parent.uiDomFor(window).querySelector('iframe');frames.push(local);
    await wait(()=>typeof local.contentWindow.pasteText==='function','UX script');
    evidence.clipboard=await core.invoke('smoke_clipboard_check');
    for(const url of ['javascript:alert(1)','file:///C:/private','https://user:pass@example.com']){let rejected=false;try{await core.invoke('open_external',{url});}catch{rejected=true;}assert(rejected,'external scheme/credential rejected');}
    steps.push('native Windows clipboard self-check with original text restored or non-text clipboard skipped; unsafe external URL IPC rejected');
    await core.invoke('write_terminal',{id:id(local),data:"Write-Output ('R08_LOCAL_' + 'Tiếng Việt 🚀')\r"});await wait(()=>text(local).includes('R08_LOCAL_Tiếng Việt 🚀'),'local UTF8');
    const f=window.__TEMINAL_TEST_SSH;assert(f?.tmux,'WSL SSH fixture required');
    async function addRemote(tmuxName){
      const count=window.parent.uiDomFor(window).querySelectorAll('iframe').length;window.handleWorkspaceKey(new KeyboardEvent('keydown',{key:'n',ctrlKey:true,cancelable:true}));
      await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length===count+1,'new pending pane');const frame=Array.from(window.parent.uiDomFor(window).querySelectorAll('iframe')).at(-1);frames.push(frame);
      await wait(()=>typeof frame.contentWindow.pasteText==='function','pending UX');const doc=window.uiDomFor(frame.contentWindow);
      for(const [key,value] of [['host','127.0.0.1'],['user','fixture'],['port',f.port],['keyPath',f.key]])doc.getElementById(key).value=value;
      doc.getElementById('sharedSsh').checked=true;doc.querySelector('input[placeholder="work-1"]').value=tmuxName;doc.getElementById('connect').requestSubmit();
      await wait(()=>doc.querySelector('main').getAttribute('aria-busy')==='false'&&doc.getElementById('status').textContent.startsWith('SSH'),'remote opens');return frame;
    }
    const ssh=await addRemote('');await core.invoke('write_terminal',{id:id(ssh),data:"printf 'R08_SSH_%s\\n' 'Tiếng Việt 🚀'\r"});await wait(()=>text(ssh).includes('R08_SSH_Tiếng Việt 🚀'),'real WSL shell UTF8');
    const sample='R08 Tiếng Việt 🚀\nline2',expected=new TextEncoder().encode('\x1b[200~'+sample.replace(/\n/g,'\r')+'\x1b[201~');
    await core.invoke('write_terminal',{id:id(ssh),data:`stty raw -echo; printf '\\033[?2004hR08_RAW_%s\\n' READY; dd bs=1 count=${expected.length} 2>/dev/null | od -An -tx1 -v; stty sane; printf '\\033[?2004lR08_RAW_%s\\n' DONE\r`});
    await wait(()=>text(ssh).includes('R08_RAW_READY'),'raw reader ready');const paste=ssh.contentWindow.pasteText(sample);
    await wait(()=>window.parent.uiDomFor(window).querySelector('.workspace-question')?.open,'native multiline paste confirmation');window.parent.uiDomFor(window).querySelector('.workspace-question form').requestSubmit();await paste;
    await wait(()=>text(ssh).includes('R08_RAW_DONE'),'bracketed paste read complete');
    const hex=Array.from(expected,byte=>byte.toString(16).padStart(2,'0')).join(' ');assert(text(ssh).replace(/\s+/g,' ').includes(hex),'exact UTF8 and bracketed delimiters received by remote raw PTY');evidence.bracketedPasteHex=hex;
    steps.push('native local and real SSH WSL UTF-8; approved multiline xterm paste arrives once with exact ESC[200~/201~ delimiters and UTF-8 bytes');
    const tmux=await addRemote('r08-ime');await core.invoke('write_terminal',{id:id(tmux),data:"printf 'R08_TMUX_%s\\n' 'Tiếng Việt 🚀'\r"});await wait(()=>text(tmux).includes('R08_TMUX_Tiếng Việt 🚀'),'tmux UTF8');
    window.handleWorkspaceKey(new KeyboardEvent('keydown',{key:'F1',cancelable:true}));assert(window.parent.uiDomFor(window).querySelector('dialog[aria-label="Phím tắt"]').open,'F1 native dialog');window.parent.uiDomFor(window).querySelector('dialog[aria-label="Phím tắt"] button').click();
    const before=window.parent.uiDomFor(window).querySelectorAll('iframe').length;window.handleWorkspaceKey(new KeyboardEvent('keydown',{key:'n',ctrlKey:true,keyCode:229,cancelable:true}));assert(window.parent.uiDomFor(window).querySelectorAll('iframe').length===before,'229 does not open tab');
    const theme=window.uiDomFor(tmux.contentWindow).querySelector('[aria-label="Màu terminal"]');theme.value='light';theme.dispatchEvent(new Event('change'));await wait(()=>getComputedStyle(window.uiDomFor(tmux.contentWindow).getElementById('terminal')).backgroundColor==='rgb(250, 250, 250)','native light terminal');theme.value='dark';theme.dispatchEvent(new Event('change'));
    steps.push('native tmux UTF-8 and programmatic F1/229 guard/theme; these do not prove real IME or keyboard input');
    if(window.__R08_MANUAL){
      window.activateTerminal(id(local));
      await core.invoke('write_terminal',{id:id(local),data:"Write-Output 'https://example.com/#teminal-r08-test'\r"});
      await wait(()=>text(local).includes('https://example.com/#teminal-r08-test'),'manual URL sample');
      await core.invoke('write_terminal',{id:id(local),data:"Write-Output ('R08_TELEX_LOCAL_' + '"});
      await core.invoke('write_terminal',{id:id(ssh),data:"printf 'R08_TELEX_SSH_%s\\n' '"});
      await core.invoke('write_terminal',{id:id(tmux),data:"printf 'R08_TELEX_TMUX_%s\\n' '"});
      const panel=document.createElement('section');panel.style.cssText='padding:8px;background:#263d4b;flex-shrink:0;max-height:150px;overflow:auto';
      const heading=document.createElement('strong');heading.textContent='R08 — UniKey Telex thật: 1 Local / 2 SSH / 3 tmux. Chỉ nhập dữ liệu thử, không secret.';panel.append(heading);
      const checks={};for(const [name,label] of [['local','Telex local'],['ssh','Telex SSH'],['tmux','Telex tmux'],['clipboard','Copy/paste và phím thật'],['url','URL mở browser thật']]){const l=document.createElement('label');l.style.marginRight='12px';const c=document.createElement('input');c.type='checkbox';checks[name]=c;l.append(c,label);panel.append(l);}
      const checkClip=document.createElement('button');checkClip.textContent='Kiểm clipboard an toàn';checkClip.onclick=async()=>{evidence.clipboard=await core.invoke('smoke_clipboard_check');checkClip.textContent='Clipboard: '+evidence.clipboard.status;};panel.append(checkClip);
      const finish=document.createElement('button');finish.textContent='Hoàn tất lượt thử';panel.append(finish);document.body.prepend(panel);
      const snapshot=()=>({phase:'awaiting_user',steps,evidence,checks:Object.fromEntries(Object.entries(checks).map(([key,input])=>[key,input.checked])),frames:frames.map((frame,index)=>({kind:['local','ssh','tmux'][index],id:id(frame),title:frame.title,text:text(frame).slice(-10000)}))});
      const timer=setInterval(()=>core.invoke('smoke_ux_report',{report:snapshot()}).catch(()=>{}),1000);await core.invoke('smoke_ux_report',{report:snapshot()});
      finish.onclick=async()=>{const report=snapshot();clearInterval(timer);const markers=['R08_TELEX_LOCAL_Tiếng Việt','R08_TELEX_SSH_Tiếng Việt','R08_TELEX_TMUX_Tiếng Việt'];report.imeObserved=report.frames.map((frame,index)=>frame.text.includes(markers[index]));report.ok=Object.values(report.checks).every(Boolean)&&report.imeObserved.every(Boolean)&&evidence.clipboard.status==='passed';await core.invoke('smoke_result',{report});};
      window.activateTerminal(id(local));return;
    }
    await core.invoke('vault_lock');await core.invoke('smoke_result',{report:{ok:true,steps,evidence,ime:'NOT RUN: requires real UniKey Telex input'}});
  }catch(error){await core.invoke('smoke_result',{report:{ok:false,error:String(error),stack:error?.stack,steps,evidence,frames:frames.map(frame=>({id:id(frame),text:text(frame).slice(-7000)}))}});}
})();
