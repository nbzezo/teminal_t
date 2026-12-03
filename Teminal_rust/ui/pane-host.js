(() => {
  document.body.classList.add('pane-mode');
  document.body.classList.toggle('workspace-split',!!window.frameElement?.parentElement?.classList.contains('split'));
  document.body.classList.toggle('workspace-active',!!window.frameElement?.classList.contains('active-pane'));
  const snapshot=()=>({id:sessionId,generation,connected,opening,host:currentConnection.host,shared:!!currentConnection.shared,title:document.getElementById('title').textContent,status:status.textContent,recording:!!window.sessionLog?.recording,composing:!!window.terminalComposing?.()});
  function click(caption){const b=[...tools.querySelectorAll('button')].find(b=>b.textContent===caption);if(!b)throw Error('Công cụ đang tải; hãy thử lại');b.click();}
  window.paneUi={snapshot,async run(action,expected,...args){if(expected!==generation||paneLocked||!window.parent.paneCanOpen(sessionId)||(action!=='connect'&&window.parent.isActiveTerminal?.(sessionId)===false))throw Error('Phiên đã thay đổi hoặc đã đóng');switch(action){
    case 'connect':{const c=args[0];await loadSaved();if(expected!==generation||paneLocked||!window.parent.paneCanOpen(sessionId))throw Error('Pane đã đổi');fillConnection(c);sharedChoice.checked=!!c.shared;return open(c.host,c.user,c.port,c.tmuxName,{...c,connectionId:c.id||null});}
    case 'local':return open();
    case 'copy':return copySelection();
    case 'paste':return pasteClipboard();
    case 'search':return window.dispatchEvent(new Event('terminal-find'));
    case 'snippet':return prepareSnippet(args[0]);
    case 'snippets':return click('Lệnh nhanh');
    case 'metrics':return click('Metrics');
    case 'tmux':return click('Phiên tmux');
    case 'sftp':return click('SFTP');
    case 'tunnel':return tunnelButton.click();
    case 'reuse':return reuseButton.click();
    case 'reconnect':return click('Kết nối lại');
    case 'log':return click(window.sessionLog?.recording?'Dừng log':'Ghi log');
    case 'save-log':return click('Lưu log…');
    case 'import':return importButton.click();
    default:throw Error('Thao tác terminal không hợp lệ');
  }}};
  const dialogs=new Set();
  function watch(dialog){if(dialogs.has(dialog))return;dialogs.add(dialog);dialog.showModal=()=>window.parent.showPaneDialog?.(dialog,sessionId,generation);}
  for(const dialog of document.querySelectorAll('dialog'))watch(dialog);
  const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1){if(node.tagName==='DIALOG')watch(node);for(const d of node.querySelectorAll('dialog'))watch(d);}});observer.observe(document.body,{childList:true,subtree:true});
  const notify=()=>window.parent.dispatchEvent(new Event('pane-state'));
  const statusObserver=new MutationObserver(notify);statusObserver.observe(document.querySelector('header'),{childList:true,subtree:true,characterData:true});
  window.addEventListener('terminal-opening',()=>{for(const dialog of dialogs)if(dialog.open)dialog.close();notify();});
  window.addEventListener('unload',()=>{observer.disconnect();statusObserver.disconnect();for(const dialog of dialogs){if(dialog.open)dialog.close();dialog.remove();}});
  window.parent.dispatchEvent(new Event('pane-state'));
})();
