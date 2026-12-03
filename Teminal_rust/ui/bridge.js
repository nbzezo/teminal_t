(() => {
  const raw=window.__TAURI__.core.invoke;
  let enabled=false;
  const quiet=new Set(['write_terminal','resize_terminal','terminal_running','terminal_retryable','vault_activity','diagnostics_set','diagnostics_event','diagnostics_read']);
  const changed=()=>window.dispatchEvent(new Event('diagnostics-changed'));
  window.diagnosticsEnabled=()=>enabled;
  window.setDiagnostics=async value=>{enabled=await raw('diagnostics_set',{enabled:value});changed();return enabled;};
  async function trace(command,outcome){if(!enabled||quiet.has(command))return;try{await raw('diagnostics_event',{scope:DiagnosticTools.scope(command),outcome});}catch{enabled=false;changed();}}
  window.backendInvoke=async(command,args={})=>{
    try{const value=await raw(command,args);await trace(command,'ok');if(command==='vault_lock'){enabled=false;changed();}return value;}
    catch(error){await trace(command,/hủy|cancel/i.test(String(error))?'cancelled':'error');throw new Error(DiagnosticTools.safeError(error,args));}
  };
  window.__TAURI__.event.listen('vault-locked',()=>{enabled=false;changed();});
})();
