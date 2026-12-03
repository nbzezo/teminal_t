const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { nextTask, launchSpec } = require('../tools/start-next-session.cjs');

assert.equal(nextTask('CURRENT_TASK: R00\nNEXT_TASK: R01\n'), 'R01');
assert.equal(nextTask('NEXT_TASK: NONE\r\n'), null);
for (const invalid of ['', 'NEXT_TASK: R00', 'NEXT_TASK: R14', 'NEXT_TASK: ../file', 'NEXT_TASK: R01\nNEXT_TASK: R02']) assert.throws(() => nextTask(invalid));
const root = path.resolve(__dirname, '../..');
const spec = launchSpec(root, 'NEXT_TASK: R01', '## R01 — First task\n');
assert.equal(spec.task, 'R01');
assert.equal(spec.cwd, root);
assert.equal(spec.freshSession, true);
assert.deepEqual(spec.args.slice(0, 6), ['-C', root, '--sandbox', 'workspace-write', '--ask-for-approval', 'on-request']);
assert.ok(spec.prompt.includes('work ONLY on R01'));
assert.ok(spec.prompt.includes('docs/handoffs/R01.md'));
for (const option of ['resume', 'fork', '--dangerously-bypass-approvals-and-sandbox', '--approve-for-me', '--model']) assert.ok(!spec.args.includes(option));
assert.throws(() => launchSpec(root, 'NEXT_TASK: R02', '## R01 — First task\n'));
assert.equal(launchSpec(root, 'NEXT_TASK: NONE', ''), null);
assert.throws(() => launchSpec('relative-path', 'NEXT_TASK: R01', '## R01 — Task\n'));
const launcher = path.join(__dirname, '../tools/start-next-session.cjs');
const preview = JSON.parse(execFileSync(process.execPath, [launcher, '--print'], { encoding: 'utf8' }));
assert.equal(preview.task, nextTask(fs.readFileSync(path.join(root, 'Teminal_rust/HANDOFF.md'), 'utf8')) ?? 'NONE');
const invalidOption = spawnSync(process.execPath, [launcher, '--resume'], { encoding: 'utf8' });
assert.equal(invalidOption.status, 1);
assert.ok(invalidOption.stderr.includes('Usage:'));
if (process.platform === 'win32') {
  const source = fs.readFileSync(launcher, 'utf8');
  const marker = 'const script = String.raw' + String.fromCharCode(96);
  const begin = source.indexOf(marker) + marker.length;
  const end = source.indexOf(String.fromCharCode(96) + ';', begin);
  assert.ok(begin >= marker.length && end > begin);
  const parseOnly = String.raw`
$ErrorActionPreference = 'Stop'
$parseTokens = $null
$parseErrors = $null
[void][System.Management.Automation.Language.Parser]::ParseInput($env:TEMINAL_PARSE_ONLY, [ref]$parseTokens, [ref]$parseErrors)
if ($parseErrors.Count -gt 0) { $parseErrors | ForEach-Object { $_.Message }; exit 1 }
Write-Output PS_PARSE_OK
`;
  const output = execFileSync(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', parseOnly], { encoding: 'utf8', env: { ...process.env, TEMINAL_PARSE_ONLY: source.slice(begin, end) } });
  assert.ok(output.includes('PS_PARSE_OK'));
}
console.log('Session launcher passed: next-task selection, invalid input rejection, scope and approval flags; no agent spawned');
