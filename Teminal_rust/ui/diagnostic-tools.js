(function(root){
  const scope=command=>command.startsWith('sftp_')?'sftp':command.startsWith('vault_')||command.startsWith('settings_')?'vault':command.includes('metrics')?'metrics':command.startsWith('snippets_')?'snippets':['open_terminal','open_shared_terminal','close_terminal'].includes(command)?'session':command.startsWith('clipboard_')||command==='open_external'?'desktop':'other';
  function safeError(error,args={}){
    let text=String(error).replace(/^(?:Error: )+/,'').slice(0,65536);const values=[],seen=new WeakSet();
    function secrets(value,depth=0){if(!value||typeof value!=='object'||depth>5||seen.has(value))return;seen.add(value);for(const [key,item]of Object.entries(value)){if(/^(password|passphrase|token|secret|authorization|api[_-]?key|keyPath|key_path)$/i.test(key)&&typeof item==='string'&&item)values.push(item);else if(typeof item==='object')secrets(item,depth+1);}}
    secrets(args);for(const value of values.sort((a,b)=>b.length-a.length))text=text.split(value).join('[redacted]');
    return text.replace(/-----BEGIN[^\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END[^\r\n]*PRIVATE KEY-----|$)/gi,'[private key redacted]')
      .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/_.=-]+/gi,'$1 [redacted]')
      .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi,'$1[redacted]@')
      .replace(/["']?\b(password|passphrase|token|secret|api[_-]?key|authorization|key[_-]?path|identityfile)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;]+)/gi,'$1=[redacted]')
      .replace(/[A-Za-z]:[\\/]Users[\\/][^\r\n"']+/gi,'[home path]')
      .replace(/\/(?:home|Users)\/[^\s"']+/g,'[home path]').slice(0,2000);
  }
  const value=Object.freeze({scope,safeError});root.DiagnosticTools=value;if(typeof module!=='undefined')module.exports=value;
})(globalThis);
