const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {cleanupProfile}=require('./smoke-profile.cjs');
const manifest = path.join(__dirname, '../src-tauri/Cargo.toml');
const reportPath = path.join(__dirname, process.env.TEMINAL_MANUAL_R08==='1' ? '../test-artifacts/r08-manual-app.json' : '../test-artifacts/tauri-smoke.json');
const nonce = randomUUID();
const build = spawn('cargo', ['build', '--offline', '--manifest-path', manifest, '--features', 'native-smoke', '--message-format=json'], { stdio: ['ignore', 'pipe', 'inherit'] });
let buffer = ''; let executable;
build.stdout.on('data', bytes => { buffer += bytes; const lines = buffer.split('\n'); buffer = lines.pop(); for (const line of lines) { try { const artifact = JSON.parse(line); if (artifact.reason === 'compiler-artifact' && artifact.target.name === 'teminal_rust' && artifact.executable) executable = artifact.executable; if (artifact.reason === 'compiler-message' && artifact.message.level === 'error') console.error(artifact.message.rendered); } catch {} } });
build.on('error', error => { console.error(error); process.exitCode = 1; });
build.on('close', code => {
  if (code !== 0 || !executable) { console.error('Native smoke build failed'); process.exitCode = 1; return; }
  const automaticProfile=!['TEMINAL_MANUAL_SFTP','TEMINAL_MANUAL_WORKSPACE','TEMINAL_MANUAL_R08'].some(name=>process.env[name]==='1');
  const profile=automaticProfile?fs.mkdtempSync(path.join(os.tmpdir(),'.tmpTeminal')):null;
  if(profile)fs.writeFileSync(path.join(profile,'.teminal-native-smoke-profile'),nonce);
  const child = spawn(executable, [], { stdio: 'inherit', windowsHide: true, env: { ...process.env, TEMINAL_SMOKE_NONCE: nonce, ...(profile?{TEMINAL_SMOKE_PROFILE:profile}:{}) } });
  if(process.env.TEMINAL_TEST_R10_ONLY==='1'&&process.platform==='win32'){
    const samples=[];let pending='';
    const script=`$taskRoot=${child.pid}; while(Get-Process -Id $taskRoot -ErrorAction SilentlyContinue){ $taskAll=Get-CimInstance Win32_Process; $taskIds=@($taskRoot); do { $taskNext=@($taskAll | Where-Object { $taskIds -contains $_.ParentProcessId -and $taskIds -notcontains $_.ProcessId } | ForEach-Object ProcessId); $taskIds+=$taskNext } while($taskNext.Count); $taskProcesses=@(Get-Process -Id $taskIds -ErrorAction SilentlyContinue); [pscustomobject]@{atUtc=(Get-Date).ToUniversalTime().ToString('o');processes=$taskProcesses.Count;workingSetBytes=($taskProcesses | Measure-Object WorkingSet64 -Sum).Sum;cpuSeconds=($taskProcesses | Measure-Object CPU -Sum).Sum} | ConvertTo-Json -Compress; Start-Sleep -Milliseconds 500 }`;
    const monitor=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['ignore','pipe','pipe']});let monitorError='';
    monitor.stdout.on('data',bytes=>{pending+=bytes;const lines=pending.split('\n');pending=lines.pop();for(const line of lines){try{samples.push(JSON.parse(line));}catch{}}});monitor.stderr.on('data',bytes=>monitorError+=bytes.toString().slice(0,2000));
    monitor.on('error',error=>{monitorError=String(error);});monitor.on('close',code=>fs.writeFileSync(path.join(__dirname,'../test-artifacts/r10-resources.json'),JSON.stringify({nonce,appPid:child.pid,method:'500ms PowerShell/CIM sampling of native app and descendants; sum working sets includes shared pages, not private memory',exitCode:code,error:monitorError,samples,peakWorkingSetBytes:Math.max(0,...samples.map(row=>row.workingSetBytes||0))},null,2)));
  }
  const timeout = setTimeout(() => { console.error('Native smoke process timed out'); child.kill(); }, process.env.TEMINAL_MANUAL_R08==='1'?1900000:150000);
  child.on('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1; });
  child.on('close', async exit => {
    clearTimeout(timeout);
    let report; try { report = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch (error) { console.error('Missing native report:', error.message); }
    if(profile){
      let cleanup;try{cleanup=await cleanupProfile({nonce,automaticProfile:true,profile},nonce);}catch(error){cleanup={removed:false,error:String(error)};process.exitCode=1;}
      if(report?.nonce===nonce){report.profileCleanup=cleanup;fs.writeFileSync(reportPath,JSON.stringify(report,null,2));}
    }
    if (exit !== 0 || report?.nonce !== nonce || report?.status !== 'passed') { console.error('Native smoke failed:', report); process.exitCode = 1; return; }
    console.log(JSON.stringify(report, null, 2));
  });
});
