let composing = false;
window.terminalComposing = () => composing;
window.addEventListener('compositionstart', () => { composing = true; }, true);
window.addEventListener('compositionend', () => { composing = false; }, true);
const windowsClipboard = navigator.platform.startsWith('Win');
const clipboardClear = document.createElement('select'); clipboardClear.setAttribute('aria-label', 'Tự xóa clipboard');
for (const [value, text] of [['0','Clipboard: không tự xóa'],['15','Clipboard: xóa sau15s'],['30','Clipboard: xóa sau30s'],['60','Clipboard: xóa sau60s']]) { const option=document.createElement('option');option.value=value;option.textContent=text;clipboardClear.append(option); }
clipboardClear.value=['0','15','30','60'].includes(localStorage.getItem('clipboardClearSeconds'))?localStorage.getItem('clipboardClearSeconds'):'0';
clipboardClear.disabled=!windowsClipboard;clipboardClear.title=windowsClipboard?'Chỉ xóa bản copy này nếu clipboard chưa được thay đổi; không xóa lịch sử của trình quản lý clipboard.':'Tự xóa nguyên tử hiện chỉ hỗ trợ Windows; copy/paste dùng clipboard WebView.';
const syncClipboardOption=()=>{const value=localStorage.getItem('clipboardClearSeconds');clipboardClear.value=['15','30','60'].includes(value)?value:'0';};
clipboardClear.onchange=()=>{localStorage.setItem('clipboardClearSeconds',clipboardClear.value);window.parent.dispatchEvent(new Event('clipboard-settings-changed'));};tools.append(clipboardClear);
window.parent.addEventListener('clipboard-settings-changed',syncClipboardOption);
const onClipboardStorage=event=>{if(event.key==='clipboardClearSeconds'||event.key===null)syncClipboardOption();};window.addEventListener('storage',onClipboardStorage);
window.addEventListener('unload',()=>{window.parent.removeEventListener('clipboard-settings-changed',syncClipboardOption);window.removeEventListener('storage',onClipboardStorage);});
async function copySelection(quiet=false) {
  const text=term.getSelection();if(!text){if(!quiet)fail('Chọn nội dung terminal trước khi copy');return;}
  try { if(windowsClipboard) await invoke('clipboard_write',{text,clearAfter:Number(clipboardClear.value)});else await navigator.clipboard.writeText(text);status.textContent='Đã copy nội dung đã chọn'; }catch(e){fail(e);}
}
let copyOnSelectTimer;
term.onSelectionChange(()=>{clearTimeout(copyOnSelectTimer);if(localStorage.getItem('copyOnSelect')!=='1'||composing||!term.hasSelection())return;copyOnSelectTimer=setTimeout(()=>{if(term.hasSelection())copySelection(true);},250);});
async function pasteText(text) {
  if(!connected||opening||paneLocked||composing||window.parent.isActiveTerminal?.(sessionId)===false)return;
  if(typeof text!=='string'||new TextEncoder().encode(text).length>1024*1024||text.includes('\0')){fail('Clipboard quá1 MiB hoặc chứa NUL');return;}
  const current=generation;
  if(/[\r\n\x00-\x08\x0b-\x1f\x7f]/.test(text) && !await window.parent.confirmWorkspace('Dán nhiều dòng/ký tự điều khiển có thể thực thi lệnh. Chỉ dán nội dung bạn tin tưởng?'))return;
  if(current!==generation||!connected||opening||paneLocked||window.parent.isActiveTerminal?.(sessionId)===false)return;
  term.paste(text);term.focus();
}
async function pasteClipboard() {
  if(!connected||opening||paneLocked||composing)return;
  const current=generation;
  try {const text=windowsClipboard?await invoke('clipboard_read'):await navigator.clipboard.readText();if(current===generation)await pasteText(text);}catch(e){fail(e);}
}
for(const [caption,action] of [['Copy',copySelection],['Paste',pasteClipboard]]){const button=document.createElement('button');button.textContent=caption;button.onclick=()=>action();tools.append(button);}
const terminalHost=document.getElementById('terminal');
terminalHost.addEventListener('paste',event=>{event.preventDefault();event.stopImmediatePropagation();pasteText(event.clipboardData?.getData('text/plain')||'').catch(fail);},true);
const terminalMenu=document.createElement('div');terminalMenu.className='terminal-context';terminalMenu.setAttribute('role','menu');terminalMenu.hidden=true;
const contextCopy=document.createElement('button');contextCopy.textContent='Sao chép';contextCopy.setAttribute('role','menuitem');
const contextPaste=document.createElement('button');contextPaste.textContent='Dán';contextPaste.setAttribute('role','menuitem');
const contextAll=document.createElement('button');contextAll.textContent='Chọn tất cả';contextAll.setAttribute('role','menuitem');
terminalMenu.append(contextCopy,contextPaste,contextAll);document.body.append(terminalMenu);
function closeTerminalMenu(focus=false){terminalMenu.hidden=true;if(focus)term.focus();}
contextCopy.onclick=()=>{closeTerminalMenu();copySelection();};contextPaste.onclick=()=>{closeTerminalMenu();pasteClipboard();};contextAll.onclick=()=>{closeTerminalMenu(true);term.selectAll();};
function showTerminalMenu(x,y){if(composing)return;terminalMenu.hidden=false;contextCopy.disabled=!term.hasSelection();contextPaste.disabled=!connected||opening;terminalMenu.style.left=Math.max(0,Math.min(x,innerWidth-terminalMenu.offsetWidth))+'px';terminalMenu.style.top=Math.max(0,Math.min(y,innerHeight-terminalMenu.offsetHeight))+'px';(contextCopy.disabled?contextPaste:contextCopy).focus();}
terminalHost.addEventListener('contextmenu',event=>{event.preventDefault();showTerminalMenu(event.clientX,event.clientY);});
document.addEventListener('pointerdown',event=>{if(!terminalMenu.contains(event.target))closeTerminalMenu();});
terminalMenu.onkeydown=event=>{if(composing||event.isComposing||event.keyCode===229)return;if(event.key==='Escape'){event.preventDefault();closeTerminalMenu(true);}if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const items=[...terminalMenu.querySelectorAll('button:not(:disabled)')];let index=items.indexOf(document.activeElement);index=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[index]?.focus();}};
const terminalLinks={provideLinks(row,callback){
  const buffer=term.buffer.active,positions=[];let first=row-1,text='',scanned=0;
  while(first>0&&buffer.getLine(first)?.isWrapped&&scanned++<20)first--;
  if(buffer.getLine(first)?.isWrapped)return callback([]);
  let y=first;
  for(;y<first+20;y++){
    const line=buffer.getLine(y);if(!line)break;
    for(let x=0;x<line.length;x++){const cell=line.getCell(x);if(!cell||cell.getWidth()===0)continue;const chars=cell.getChars()||' ';for(let unit=0;unit<chars.length;unit++)positions.push({x:x+1,y:y+1});text+=chars;}
    if(!buffer.getLine(y+1)?.isWrapped)break;
  }
  if(buffer.getLine(y+1)?.isWrapped)return callback([]);
  const links=[];
  for(const match of text.matchAll(/https?:\/\/[^\s<>"'\x00-\x1f]+/g)){
    let value=match[0].replace(/[.,;!]+$/,'');
    for(const [close,open] of [[')', '('],[']','['],['}','{']])while(value.endsWith(close)&&value.split(close).length>value.split(open).length)value=value.slice(0,-1);
    if(value.length>4096)continue;
    try{const url=new URL(value);if(url.username||url.password)continue;}catch{continue;}
    const start=positions[match.index],end=positions[match.index+value.length-1];if(!start||!end||row<start.y||row>end.y)continue;
    links.push({text:value,range:{start,end},activate:async event=>{if(!event.ctrlKey&&!event.metaKey)return;const current=generation;if(await window.parent.confirmWorkspace('Mở liên kết trong trình duyệt hệ thống?\n'+value)&&current===generation&&!paneLocked)invoke('open_external',{url:value}).catch(fail);}});
  }
  callback(links);
}};
const linkProvider=term.registerLinkProvider(terminalLinks);
function terminalKey(event){
  if(composing||event.isComposing||event.keyCode===229)return true;
  if(event.type!=='keydown')return true;
  if(window.parent.handleWorkspaceKey?.(event))return false;
  const ctrl=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
  if(ctrl&&key==='f'){event.preventDefault();window.dispatchEvent(new Event('terminal-find'));return false;}
  if((ctrl&&event.shiftKey&&key==='c')||(ctrl&&event.key==='Insert')){event.preventDefault();copySelection();return false;}
  if((ctrl&&event.shiftKey&&key==='v')||(event.shiftKey&&event.key==='Insert')){event.preventDefault();pasteClipboard();return false;}
  if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();showTerminalMenu(terminalHost.offsetLeft+20,terminalHost.offsetTop+20);return false;}
  if(ctrl&&['+','=','-','0'].includes(event.key)){event.preventDefault();zoom(event.key==='0'?14-fontSize:event.key==='-'?-1:1);return false;}
  return true;
}
term.attachCustomKeyEventHandler(terminalKey);
window.addEventListener('keydown',event=>{if(composing||event.isComposing||event.keyCode===229)return;if(window.parent.handleWorkspaceKey?.(event))event.stopImmediatePropagation();},true);
window.addEventListener('terminal-connect',()=>{document.getElementById('host').focus();});
window.addEventListener('terminal-reuse',()=>reuseButton.click());
window.addEventListener('terminal-zoom',event=>zoom(event.detail==='reset'?14-fontSize:event.detail));
window.addEventListener('terminal-focus',()=>{if(!document.querySelector('dialog[open]')&&!window.parent.document.querySelector('dialog[open]')&&!composing)term.focus();});
document.addEventListener('close',()=>{if(!document.querySelector('dialog[open]')&&!window.parent.document.querySelector('dialog[open]')&&!composing&&window.parent.isActiveTerminal?.(sessionId)!==false)term.focus();},true);
window.addEventListener('terminal-opening',()=>closeTerminalMenu());
window.addEventListener('unload',()=>linkProvider.dispose());
