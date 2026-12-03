// Test driver initializes only an isolated fixture; subsequent UI input comes from Computer Use.
(async () => {
  const core=window.__TAURI__.core;
  async function wait(check,label){ const deadline=Date.now()+20000; while(Date.now()<deadline){if(await check())return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+label); }
  try {
    await wait(()=>window.parent.uiDomFor(window).querySelector('.vault-gate'),'gate');
    const gate=window.parent.uiDomFor(window).querySelector('.vault-gate'); await window.uiTestUnlock('r06-workspace-fixture-password');
    await wait(()=>gate.hidden && window.parent.uiDomFor(window).querySelector('iframe')?.contentDocument?.getElementById('status'),'unlock');
    await core.invoke('vault_idle',{minutes:240});
    if(window.__R06_STAGE==='initial') {
      window.parent.uiDomFor(window).querySelector('[aria-label="Chia màn hình"]')?.click();
      await wait(()=>window.parent.uiDomFor(window).querySelectorAll('iframe').length===2,'two local panes');
      await wait(()=>[...window.parent.uiDomFor(window).querySelectorAll('iframe')].every(f=>window.uiDomFor(f.contentWindow)?.querySelector('main')?.getAttribute('aria-busy')==='false'),'PTYs ready');
    }
    const current=window.__TAURI__.window.getCurrentWindow();
    async function observe(){
      const panes=[];
      for(const frame of window.parent.uiDomFor(window).querySelectorAll('iframe')) {
        const id=frame.contentWindow.location.hash.slice(1); const running=await core.invoke('terminal_running',{id});
        panes.push({id,src:frame.src,hidden:frame.hidden,rect:frame.getBoundingClientRect().toJSON(),running,size:running?await core.invoke('smoke_pty_size',{id}):null,status:window.uiDomFor(frame.contentWindow)?.getElementById('status')?.textContent});
      }
      await core.invoke('smoke_workspace_report',{report:{time:new Date().toISOString(),stage:window.__R06_STAGE,layout:JSON.parse(localStorage.getItem('workspaceLayout')),savedWindow:JSON.parse(localStorage.getItem('workspaceWindow')),window:{size:await current.innerSize(),position:await current.outerPosition(),scale:await current.scaleFactor(),maximized:await current.isMaximized(),monitors:await window.__TAURI__.window.availableMonitors()},panes,warning:window.parent.uiDomFor(window).querySelector('nav>button')?.title||''}});
    }
    await observe(); let observing=false;
    setInterval(async()=>{if(observing)return; observing=true; try{await observe();}catch{}finally{observing=false;}},400);
  } catch(error) { await core.invoke('smoke_workspace_report',{report:{error:String(error),stage:window.__R06_STAGE}}); }
})();
