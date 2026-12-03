// One fresh interactive Codex CLI session, selected from the durable handoff.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function nextTask(handoff) {
  const matches = [...handoff.matchAll(/^NEXT_TASK:[ \t]*(\S+)[ \t]*$/gm)];
  if (matches.length !== 1) throw new Error('HANDOFF must contain exactly one NEXT_TASK line');
  const task = matches[0][1];
  if (task === 'NONE') return null;
  if (!/^R(?:0[1-9]|1[0-3])$/.test(task)) throw new Error('NEXT_TASK must be R01–R13 or NONE');
  return task;
}

function launchSpec(root, handoff, roadmap) {
  const task = nextTask(handoff);
  if (task === null) return null;
  if (!new RegExp(`^## ${task}(?:\\s|$)`, 'm').test(roadmap)) throw new Error(`ROADMAP has no section for ${task}`);
  if (!path.isAbsolute(root) || root.includes('"')) throw new Error('Workspace must be an absolute path without quotes');
  const prompt = `Continue Teminal_rust. First read AGENTS.md, Teminal_rust/HANDOFF.md and task ${task} in Teminal_rust/ROADMAP.md. Verify current state, then work ONLY on ${task}. Follow the latest user instructions and preserve existing changes. Update the task notes, Teminal_rust/docs/handoffs/${task}.md, HANDOFF.md and PROGRESS.md before ending. Do not implement a second major task in this session. Do not commit, push or bypass approvals. Report in Vietnamese.`;
  return {
    task,
    cwd: root,
    executable: 'codex.exe',
    args: ['-C', root, '--sandbox', 'workspace-write', '--ask-for-approval', 'on-request', prompt],
    freshSession: true,
    prompt,
  };
}

function main(argv = process.argv.slice(2)) {
  if (argv.some(arg => arg !== '--print') || argv.length > 1) throw new Error('Usage: node Teminal_rust/tools/start-next-session.cjs [--print]');
  const root = path.resolve(__dirname, '../..');
  const spec = launchSpec(root, fs.readFileSync(path.join(root, 'Teminal_rust/HANDOFF.md'), 'utf8'), fs.readFileSync(path.join(root, 'Teminal_rust/ROADMAP.md'), 'utf8'));
  if (argv.includes('--print')) { console.log(JSON.stringify(spec ?? { task: 'NONE', launch: false }, null, 2)); return; }
  if (!spec) { console.log('NEXT_TASK is NONE. No session opened.'); return; }
  if (process.platform !== 'win32') throw new Error('This window launcher targets Windows; use --print and start Codex manually on other platforms');
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$sessionCli = Get-Command codex.exe -ErrorAction Stop
$sessionArguments = @('-C', ('"' + $env:TEMINAL_SESSION_ROOT + '"'), '--sandbox', 'workspace-write', '--ask-for-approval', 'on-request', ('"' + $env:TEMINAL_SESSION_PROMPT + '"'))
$sessionProcess = Start-Process -FilePath $sessionCli.Source -ArgumentList $sessionArguments -WorkingDirectory $env:TEMINAL_SESSION_ROOT -WindowStyle Normal -PassThru
[PSCustomObject]@{task=$env:TEMINAL_SESSION_TASK;processId=$sessionProcess.Id;processName=$sessionProcess.ProcessName} | ConvertTo-Json -Compress
`;
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, TEMINAL_SESSION_ROOT: spec.cwd, TEMINAL_SESSION_PROMPT: spec.prompt, TEMINAL_SESSION_TASK: spec.task },
  });
}

module.exports = { nextTask, launchSpec };
if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
