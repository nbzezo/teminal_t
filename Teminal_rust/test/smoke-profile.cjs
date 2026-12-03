const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const marker='.teminal-native-smoke-profile';
async function cleanupProfile(report,nonce){
  if(report?.nonce!==nonce||report.automaticProfile!==true)throw Error('Profile cleanup requires matching automatic run');
  const supplied=path.resolve(report.profile),root=path.resolve(os.tmpdir());
  if(path.dirname(path.toNamespacedPath(supplied)).toLowerCase()!==path.toNamespacedPath(root).toLowerCase()||!/^\.tmp[A-Za-z0-9]+$/.test(path.basename(supplied)))throw Error('Profile is outside isolated temporary root');
  const target=path.join(root,path.basename(supplied));
  if(!fs.existsSync(target))return{path:target,removed:true,alreadyAbsent:true};
  const stat=fs.lstatSync(target);if(!stat.isDirectory()||stat.isSymbolicLink()||fs.readFileSync(path.join(target,marker),'utf8')!==nonce)throw Error('Profile marker mismatch');
  await fs.promises.rm(target,{recursive:true,force:false,maxRetries:30,retryDelay:100});
  if(fs.existsSync(target))throw Error('Profile survived cleanup');
  return{path:target,removed:true,alreadyAbsent:false};
}
module.exports={cleanupProfile};
if(require.main===module){
  (async()=>{
  const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');const target=fs.mkdtempSync(path.join(os.tmpdir(),'.tmpR10')),nonce=randomUUID();
  fs.writeFileSync(path.join(target,marker),nonce);fs.writeFileSync(path.join(target,'fixture-vault.enc'),'fixture only');
  const report={nonce,automaticProfile:true,profile:path.toNamespacedPath(target)};await assert.rejects(()=>cleanupProfile(report,'wrong'));await assert.rejects(()=>cleanupProfile({...report,nonce:'other'},'other'));await assert.rejects(()=>cleanupProfile({...report,automaticProfile:false},nonce));await assert.rejects(()=>cleanupProfile({...report,profile:process.cwd()},nonce));assert(fs.existsSync(target));assert((await cleanupProfile(report,nonce)).removed);assert(!fs.existsSync(target));assert((await cleanupProfile(report,nonce)).alreadyAbsent);
  console.log('Smoke profile cleanup passed: automatic nonce+marker+root guards, exact temporary directory removed and absent path idempotent');
  })().catch(error=>{console.error(error);process.exitCode=1;});
}
