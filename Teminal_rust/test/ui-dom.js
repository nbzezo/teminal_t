// Query the actual pane DOM and its workspace-hosted dialogs without touching production selectors.
window.uiDomFor = function uiDomFor(target) {
  const doc=target.document;
  if(target===window)return doc;
  const id=target.location.hash.slice(1);
  const dialogs=()=>[...document.querySelectorAll('dialog[data-pane-owner]')].filter(d=>d.dataset.paneOwner===id);
  const all=selector=>[...doc.querySelectorAll(selector),...dialogs().flatMap(d=>[...(d.matches(selector)?[d]:[]),...d.querySelectorAll(selector)])];
  return new Proxy(doc,{get(object,key){if(key==='querySelector')return selector=>all(selector)[0]||null;if(key==='querySelectorAll')return all;if(key==='getElementById')return id=>all('[id]').find(n=>n.id===id)||null;if(key==='activeElement'&&dialogs().some(d=>d.open&&d.contains(document.activeElement)))return document.activeElement;const value=Reflect.get(object,key,object);return typeof value==='function'?value.bind(object):value;}});
};
window.uiTestUnlock = async function uiTestUnlock(password,{local=true}={}) {
  const delay=ms=>new Promise(r=>setTimeout(r,ms)),gate=document.querySelector('.vault-gate');
  for(let i=0;i<200&&gate.querySelector('button[type=submit],button:not([type])')?.disabled;i++)await delay(25);
  gate.querySelector('input').value=password;
  const confirmation=gate.querySelector('[aria-label="Nhập lại master password"]');
  if(confirmation&&!confirmation.hidden)confirmation.value=password;
  gate.requestSubmit();
  for(let i=0;i<300&&!gate.hidden;i++)await delay(25);
  if(!gate.hidden)throw Error('UI unlock failed: '+gate.querySelector('[role=alert]')?.textContent);
  if(local&&!document.querySelector('iframe'))document.querySelector('[aria-label="Terminal local (Ctrl+Shift+N)"]').click();
};
