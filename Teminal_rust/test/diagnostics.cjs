const assert=require('node:assert/strict');const tools=require('../ui/diagnostic-tools.js');
const secret='R09-secret-never-display';
for(const error of [`password=${secret}`,`{"password":"${secret}"}`,`Bearer ${secret}`,`https://user:${secret}@example.com`, `arbitrary ${secret}`,`-----BEGIN OPENSSH PRIVATE KEY-----\n${secret}\n-----END OPENSSH PRIVATE KEY-----`]){
  const result=tools.safeError(error,{request:{password:secret}});assert(!result.includes(secret),result);
}
assert(!tools.safeError('failed C:\\Users\\private-user\\.ssh\\id_private').includes('private-user'));
assert(!tools.safeError('failed /home/private-user/.ssh/id').includes('private-user'));
assert(tools.safeError('Remote backup /scope/.teminal-backup remains').includes('/scope/.teminal-backup'));
assert.equal(tools.scope('server_metrics'),'metrics');assert.equal(tools.scope('unknown_'+secret),'other');
assert(tools.safeError('x'.repeat(10000)).length<=2000);
console.log('Diagnostic helpers passed: known credentials/JSON/Bearer/private-key/home path redaction, recovery path retained and fixed scopes');
