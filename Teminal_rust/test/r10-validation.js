(async()=>{
  const core=window.__TAURI__.core,steps=[],evidence={};const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const assert=(value,label)=>{if(!value)throw new Error(label);};
  async function wait(check,label){const end=Date.now()+20000;while(Date.now()<end){if(await check())return;await pause(10);}throw new Error('Timed out: '+label);}
  async function rejects(action,label){let failed=false;try{await action();}catch{failed=true;}assert(failed,label);}
  const streams=new Map();
  try{
    await wait(()=>window.parent.uiDomFor(window).querySelector('.vault-gate'),'gate');const gate=window.parent.uiDomFor(window).querySelector('.vault-gate');await window.uiTestUnlock('r10-isolated-fixture-password');
    await wait(()=>gate.hidden&&window.parent.uiDomFor(window).querySelector('iframe')?.contentDocument?.getElementById('status')?.textContent==='Local','unlocked local');
    evidence.prepareToUnlockedLocalMs=await core.invoke('smoke_elapsed');
    const localId=new URL(window.parent.uiDomFor(window).querySelector('iframe').src).hash.slice(1);
    const localDoc=window.parent.uiDomFor(window).querySelector('iframe').contentDocument,localText=()=>Array.from(localDoc.querySelectorAll('.xterm-rows')).map(row=>row.textContent).join('\n');
    let renderLag=0,renderLast=performance.now();const renderTimer=setInterval(()=>{const now=performance.now();renderLag=Math.max(renderLag,now-renderLast-20);renderLast=now;},20),renderStart=performance.now();
    try{await core.invoke('write_terminal',{id:localId,data:"1..2000 | ForEach-Object { [Console]::WriteLine(('R10 row {0} Tiếng Việt 🚀' -f $_)) }; [Console]::WriteLine(('R10_RENDER_'+'DONE'))\r"});await wait(()=>localText().includes('R10_RENDER_DONE'),'2000 local rows rendered');}finally{clearInterval(renderTimer);}
    evidence.localRender={rows:2000,durationMs:performance.now()-renderStart,maxRendererTimerDelayMs:renderLag,method:'warm Windows PowerShell Console.WriteLine via real ConPTY and visible xterm; marker observed in DOM'};
    const original=await core.invoke('vault_load');
    const candidates=['a','b'].map(suffix=>[...original,{id:'r10-'+suffix,name:'writer '+suffix,host:'r10-'+suffix+'.invalid',user:'fixture',port:22}]);
    const saves=await Promise.allSettled(candidates.map(connections=>core.invoke('vault_save',{connections,expected:original})));
    assert(saves.filter(value=>value.status==='fulfilled').length===1,'exactly one concurrent vault CAS winner');
    const saved=await core.invoke('vault_load');assert(saved.length===original.length+1,'no lost merged state or duplicate');await core.invoke('vault_save',{connections:original,expected:saved});
    const snippets=await core.invoke('snippets_load');const writes=await Promise.allSettled(['a','b'].map(suffix=>core.invoke('snippets_save',{snippets:[{id:'r10-'+suffix,name:suffix,group:'R10',command:'echo '+suffix}],expected:snippets})));
    assert(writes.filter(value=>value.status==='fulfilled').length===1,'exactly one concurrent snippet CAS winner');await core.invoke('snippets_save',{snippets,expected:await core.invoke('snippets_load')});
    steps.push('real concurrent IPC vault/snippet compare-and-save: one winner, stale writer rejected and fixture data restored');
    const f=window.__TEMINAL_TEST_SSH;assert(f,'SSH fixture');const request=id=>({id,host:'127.0.0.1',user:'fixture',port:Number(f.port),keyPath:f.key,rows:30,cols:100});
    for(const bad of [{host:'-oProxyCommand=bad'},{user:'user;touch bad'},{keyPath:'bad\nkey'},{jumpHost:'bad;touch bad'},{tmuxName:'bad;touch bad'},{rows:0},{cols:1001},{id:'../bad'}]){
      const output=new core.Channel();await rejects(()=>core.invoke('open_terminal',{request:{...request('r10-invalid'),...bad},output}),'invalid request rejected '+Object.keys(bad));
    }
    await rejects(()=>core.invoke('write_terminal',{id:localId,data:'x'.repeat(1024*1024+1)}),'input1MiB cap');
    await rejects(()=>core.invoke('diagnostics_event',{scope:'password=fixture-secret',outcome:'error'}),'diagnostic free text rejected');
    steps.push('native IPC rejects host/user/key/jump/tmux option or control injection, invalid id/size, oversized input and non-enum diagnostic data');
    let localLog=exportLog(localId,'R10 local log Tiếng Việt 🚀');await localLog.ready;assert((await localLog.done).value==='R10 local log Tiếng Việt 🚀','regular local log accepted');
    localLog=exportLog(localId,'STALE LOCAL LOG');await localLog.ready;await core.invoke('close_terminal',{id:localId});const localOutput=new core.Channel();await core.invoke('open_terminal',{request:{id:localId,host:'',user:'',port:22},output:localOutput});assert(!(await localLog.done).ok,'regular same-ID replacement rejects old export');
    await core.invoke('close_terminal',{id:localId});
    async function open(id,reuseId){const decoder=new TextDecoder();const stream={text:'',bytes:0};streams.set(id,stream);const output=new core.Channel();output.onmessage=bytes=>{stream.bytes+=bytes.length;stream.text+=decoder.decode(new Uint8Array(bytes),{stream:true});};await core.invoke('open_shared_terminal',{request:request(id),reuseId:reuseId||null,output});await wait(()=>stream.text.includes('Fixture SSH shell ready'),'shell '+id);return stream;}
    const first=await open('r10-one'),second=await open('r10-two','r10-one');first.text='';second.text='';first.bytes=0;second.bytes=0;
    let lag=0,last=performance.now();const lagTimer=setInterval(()=>{const now=performance.now();lag=Math.max(lag,now-last-20);last=now;},20);
    const start=performance.now();let expectedA='',expectedB='';
    try{for(let index=0;index<32;index++){
      const a='R10_A_'+index+' '+('Tiếng Việt 🚀 '.repeat(4000))+' END_A_'+index+'\r\n',b='R10_B_'+index+' '+('Độc lập 🚀 '.repeat(4000))+' END_B_'+index+'\r\n';expectedA+=a;expectedB+=b;
      await Promise.all([core.invoke('write_terminal',{id:'r10-one',data:a}),core.invoke('write_terminal',{id:'r10-two',data:b})]);await wait(()=>first.text.length===expectedA.length&&second.text.length===expectedB.length,'concurrent echo '+index);
    }}finally{clearInterval(lagTimer);}
    assert(first.text===expectedA&&second.text===expectedB,'exact UTF8 output isolated with no missing/duplicate bytes');
    const duration=performance.now()-start;evidence.echo={bytes:first.bytes+second.bytes,durationMs:duration,mibPerSecond:(first.bytes+second.bytes)/1024**2/(duration/1000),maxRendererTimerDelayMs:lag,rounds:32,channels:2};
    first.text='';second.text='';
    await Promise.all(Array.from({length:30},(_,index)=>open('r10-limit-'+index,'r10-one')));
    const extra=new core.Channel();await rejects(()=>core.invoke('open_shared_terminal',{request:request('r10-overflow'),reuseId:'r10-one',output:extra}),'shared33rd rejected');await rejects(()=>core.invoke('open_terminal',{request:request('r10-overflow'),output:extra}),'regular respects combined32 cap');await rejects(()=>core.invoke('open_shared_terminal',{request:request('r10-one'),reuseId:'r10-two',output:extra}),'duplicate id rejected');
    const limit=await core.invoke('smoke_shared_state');assert(limit.connections===1&&limit.authenticated===1&&limit.liveConnections===1,'32 panes use one owner/auth');evidence.sessionLimit=limit;
    await Promise.all(Array.from({length:30},(_,index)=>core.invoke('close_terminal',{id:'r10-limit-'+index})));await wait(async()=>(await core.invoke('smoke_shared_state')).closedChannels>=30,'30 channel cleanup');
    steps.push('two native shared channels exact concurrent UTF8 roundtrip under load;32 live panes,33rd/duplicate refused before new connection; sibling-safe cleanup');
    const sftpConnection={host:'127.0.0.1',user:'fixture',port:Number(f.port),keyPath:f.key,jumpHost:'',password:'',root:'/scope',connectionId:null};
    await rejects(()=>core.invoke('sftp_connect',{id:'r10-one',connection:{...sftpConnection,host:'wrong.invalid'}}),'SFTP owner endpoint mismatch rejected');
    await core.invoke('sftp_connect',{id:'r10-one',connection:sftpConnection});assert((await core.invoke('sftp_list',{id:'r10-one',path:'/scope'})).items.length>0,'shared pane can use separate SFTP transport');await core.invoke('sftp_disconnect',{id:'r10-one'});assert(await core.invoke('terminal_running',{id:'r10-one'}),'SFTP disconnect preserves shared shell');
    steps.push('shared pane separate OpenSSH SFTP connects/lists/disconnects without closing shell; mismatched endpoint rejected before transport');
    const Terminal=window.parent.uiDomFor(window).querySelector('iframe').contentWindow.Terminal,host=document.createElement('div');host.style.cssText='position:fixed;left:-10000px;width:900px;height:500px';document.body.append(host);
    const driver=new Terminal({cols:100,rows:30});driver.open(host);let blockedText='';const blockedDecoder=new TextDecoder(),blockedOutput=new core.Channel();blockedOutput.onmessage=bytes=>{driver.write(new Uint8Array(bytes));blockedText+=blockedDecoder.decode(new Uint8Array(bytes),{stream:true});};driver.onData(data=>core.invoke('write_terminal',{id:'r10-blocked',data}).catch(()=>{}));
    await core.invoke('open_terminal',{request:request('r10-blocked'),output:blockedOutput});await wait(()=>blockedText.includes('Fixture SSH shell ready'),'regular SSH ready');await core.invoke('write_terminal',{id:'r10-blocked',data:'R10_PAUSE_INPUT\r'});await wait(()=>blockedText.includes('R10_INPUT_PAUSED'),'server stopped reading');
    const stalledAt=performance.now();let settled=0;const stalled=Array.from({length:8},()=>core.invoke('write_terminal',{id:'r10-blocked',data:'x'.repeat(1024*1024)}).then(()=>{settled++;return 'ok';},error=>{settled++;return String(error);}));await pause(300);assert(settled<8,'PTY write is genuinely backpressured');
    const siblingStart=performance.now();await core.invoke('write_terminal',{id:'r10-two',data:'R10_SIBLING_ALIVE\r'});await wait(()=>second.text.includes('R10_SIBLING_ALIVE'),'sibling during blocked PTY');evidence.blockedPty={siblingRoundtripMs:performance.now()-siblingStart,pendingWrites:8-settled};
    const results=await Promise.race([Promise.all(stalled),pause(8000).then(()=>{throw new Error('blocked PTY timeout failed');})]);evidence.blockedPty.timeoutElapsedMs=performance.now()-stalledAt;assert(results.some(value=>value.includes('PTY không nhận input')),'explicit five-second timeout, not silent success or unrelated exit');assert(!await core.invoke('terminal_running',{id:'r10-blocked'}),'timeout stops stalled owner');assert(await core.invoke('terminal_running',{id:'r10-two'}),'timeout preserves sibling');
    steps.push('real OpenSSH PTY backpressure: paused peer stalls writes, sibling remains responsive,5s timeout stops only stalled session');
    function exportLog(id,text){let resolve;const ready=new Promise(r=>resolve=r),captured=new core.Channel();captured.onmessage=()=>resolve();const done=core.invoke('smoke_log_export',{id,text,captured}).then(value=>({ok:true,value}),error=>({ok:false,error:String(error)}));return{ready,done};}
    let exported=exportLog('r10-one','R10 shared log Tiếng Việt 🚀');await exported.ready;assert((await exported.done).value==='R10 shared log Tiếng Việt 🚀','shared log accepted');
    exported=exportLog('r10-one','STALE LOG MUST NOT WRITE');await exported.ready;await core.invoke('close_terminal',{id:'r10-one'});await open('r10-one','r10-two');assert(!(await exported.done).ok,'same-id replacement rejects old export');
    assert(await core.invoke('terminal_running',{id:'r10-two'}),'other pane alive after export owner close');
    blockedText='';driver.reset();const lockOutput=new core.Channel(),lockDecoder=new TextDecoder();lockOutput.onmessage=bytes=>{driver.write(new Uint8Array(bytes));blockedText+=lockDecoder.decode(new Uint8Array(bytes),{stream:true});};await core.invoke('open_terminal',{request:request('r10-blocked'),output:lockOutput});await wait(()=>blockedText.includes('Fixture SSH shell ready'),'second regular SSH ready');await core.invoke('write_terminal',{id:'r10-blocked',data:'R10_PAUSE_INPUT\r'});await wait(()=>blockedText.includes('R10_INPUT_PAUSED'),'second peer paused');
    let lockSettled=0;const lockWrites=Array.from({length:8},()=>core.invoke('write_terminal',{id:'r10-blocked',data:'x'.repeat(1024*1024)}).then(()=>{lockSettled++;},()=>{lockSettled++;}));await pause(300);assert(lockSettled<8,'writes genuinely pending before lock');
    exported=exportLog('r10-two','LOCKED LOG MUST NOT WRITE');await exported.ready;const lockAt=performance.now();await Promise.race([core.invoke('vault_lock'),pause(2000).then(()=>{throw new Error('vault lock stalled behind PTY');})]);evidence.lockDuringBlockedPtyMs=performance.now()-lockAt;assert(!(await exported.done).ok,'lock rejects delayed export');await Promise.race([Promise.all(lockWrites),pause(3000).then(()=>{throw new Error('writes survived lock');})]);driver.dispose();host.remove();
    await wait(async()=>(await core.invoke('smoke_shared_state')).liveConnections===0,'all transports closed');const closed=await core.invoke('smoke_shared_state');await pause(1200);assert((await core.invoke('smoke_shared_state')).connections===closed.connections,'no reconnect after lock');
    steps.push('production log export helper accepts shared owner, rejects same-ID replacement and vault lock after simulated picker delay; no real picker claimed');
    await core.invoke('smoke_result',{report:{ok:true,steps,evidence}});
  }catch(error){await core.invoke('smoke_result',{report:{ok:false,error:String(error),stack:error?.stack,steps,evidence,streams:[...streams].map(([id,s])=>({id,bytes:s.bytes,tail:s.text.slice(-150)}))}});}
})();
