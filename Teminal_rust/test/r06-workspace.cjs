const fs=require('node:fs'); const path=require('node:path'); const crypto=require('node:crypto'); const {spawn}=require('node:child_process');
const artifacts=path.resolve(__dirname,'../test-artifacts'); fs.mkdirSync(artifacts,{recursive:true});
const manifestPath=path.join(artifacts,'r06-workspace-current.json');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const restart=process.argv.includes('--restart');
if(process.argv.slice(2).some(arg=>arg!=='--restart') || process.argv.length>3)throw Error('Usage: node r06-workspace.cjs [--restart]');
let manifest;
if(restart){
  manifest=JSON.parse(fs.readFileSync(manifestPath));
  if(!fs.realpathSync(manifest.profile).startsWith(artifacts+path.sep))throw Error('Profile outside artifacts');
  if(hash(manifest.executable)!==manifest.sha256)throw Error('Executable changed before restart');
  try{process.kill(manifest.pid,0);throw Error('Previous workspace process still alive');}catch(error){if(error.code!=='ESRCH')throw error;}
  launch();
}else{
  const run=fs.mkdtempSync(path.join(artifacts,'r06-workspace-')); const profile=path.join(run,'profile'); fs.mkdirSync(profile);
  manifest={run,profile,status:'BUILDING',nonce:crypto.randomUUID()};
  const build=spawn('cargo',['build','--locked','--offline','--manifest-path',path.join(__dirname,'../src-tauri/Cargo.toml'),'--features','native-smoke','--message-format=json'],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  let buffer=''; let executable;
  build.stdout.on('data',bytes=>{buffer+=bytes;const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines){try{const value=JSON.parse(line);if(value.reason==='compiler-artifact'&&value.target.name==='teminal_rust'&&value.executable)executable=value.executable;if(value.reason==='compiler-message'&&value.message.level==='error')console.error(value.message.rendered);}catch{}}});
  build.on('error',error=>{console.error(error);process.exitCode=1;});
  build.on('close',code=>{if(code||!executable){process.exitCode=code||1;return;}manifest.executable=path.join(run,'teminal-r06-workspace.exe');fs.copyFileSync(executable,manifest.executable);manifest.sha256=hash(manifest.executable);launch();});
}
function save(){fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2));fs.writeFileSync(path.join(manifest.run,'manifest.json'),JSON.stringify(manifest,null,2));}
function launch(){
  manifest.stage=restart?'restart':'initial'; manifest.nonce=crypto.randomUUID();
  const child=spawn(manifest.executable,[],{windowsHide:true,stdio:'inherit',env:{...process.env,TEMINAL_SMOKE_NONCE:manifest.nonce,TEMINAL_MANUAL_WORKSPACE:'1',TEMINAL_WORKSPACE_PROFILE:manifest.profile,TEMINAL_WORKSPACE_STAGE:manifest.stage}});
  manifest.pid=child.pid;manifest.status='RUNNING';save();console.log(JSON.stringify(manifest,null,2));
  child.on('error',error=>{manifest.status='FAILED';manifest.error=String(error);save();process.exitCode=1;});
  child.on('exit',code=>{manifest.status='CLOSED';manifest.exitCode=code; const observer=path.join(manifest.run,'observer.json');if(fs.existsSync(observer))fs.copyFileSync(observer,path.join(manifest.run,manifest.stage+'-final.json'));save();process.exitCode=code||0;});
}
