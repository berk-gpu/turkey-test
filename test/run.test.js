import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { defuse } from '../src/output.js';
import { cacheSign, decide, recheck } from '../src/run.js';

const suite = (tests) => new Map(Object.entries(tests).map(([name, failed]) => [name, { failed }]));
const verdict = (a, b) => decide(a, b).verdict;

test('decides from exit codes', () => {
  assert.equal(verdict({ code: 0 }, { code: 0 }), 'pass');
  assert.equal(verdict({ code: 0 }, { code: 1 }), 'fail');
  assert.equal(verdict({ code: 1 }, { code: 1 }), 'inconclusive');
});

test('never passes when the Turkish run did not really run', () => {
  assert.equal(verdict({ code: 0 }, { code: 0, cached: '> Task :test UP-TO-DATE' }), 'inconclusive');
  assert.equal(verdict({ code: 0, tests: suite({ a: false }) }, { code: 0, tests: suite({}) }), 'inconclusive');
  assert.equal(verdict({ code: 0, tests: suite({}) }, { code: 0, tests: suite({}) }), 'inconclusive');
  assert.equal(verdict({ code: 0, tests: suite({ a: false }) }, { code: 1, tests: suite({}) }), 'fail');
});

test('compares test by test', () => {
  const result = decide({ code: 1, tests: suite({ a: true, b: false }) }, { code: 1, tests: suite({ a: true, b: true }) });
  assert.equal(result.verdict, 'fail');
  assert.deepEqual(result.failures.map((f) => f.name), ['b']);
  assert.equal(verdict({ code: 1, tests: suite({ a: true, b: false }) }, { code: 1, tests: suite({ a: true, b: false }) }), 'pass');
  assert.equal(verdict({ code: 1, tests: suite({ a: true }) }, { code: 1, tests: suite({ a: true }) }), 'inconclusive');
  assert.equal(verdict({ code: 0, tests: suite({ a: false }) }, { code: 1, tests: suite({ a: false }) }), 'fail');
  assert.equal(verdict({ code: 1, tests: suite({ a: false }) }, { code: 1, tests: suite({ a: false }) }), 'inconclusive');
});

test('recognises cached test runs', () => {
  for (const line of [
    '> Task :test UP-TO-DATE',
    '> Task :app:testDebugUnitTest FROM-CACHE',
    'ok  \texample.com/a\t(cached)',
    'web:test: cache hit, replaying logs 0123',
    '\u001b[32m> Task :integrationTest UP-TO-DATE\u001b[0m',
  ]) assert.ok(cacheSign(line), line);
  for (const line of ['> Task :compileTestJava UP-TO-DATE', '> Task :testClasses UP-TO-DATE', '> Task :test', 'ok  \texample.com/a\t0.1s']) {
    assert.ok(!cacheSign(line), line);
  }
});

test('does not blame Turkish for failures that English repeats', () => {
  const fail = { verdict: 'fail', reason: '', failures: [{ name: 'a' }, { name: 'b' }] };
  assert.equal(recheck(fail, { code: 0, tests: suite({ a: false, b: false }) }).failures.length, 2);
  assert.deepEqual(recheck(fail, { code: 1, tests: suite({ a: true, b: false }) }).failures.map((f) => f.name), ['b']);
  assert.equal(recheck(fail, { code: 1, tests: suite({ a: true, b: true }) }).verdict, 'inconclusive');
  assert.equal(recheck({ ...fail, failures: [] }, { code: 1 }).verdict, 'inconclusive');
  assert.equal(recheck({ ...fail, failures: [] }, { code: 0 }).verdict, 'fail');
});

test('untrusted output cannot issue workflow commands', () => {
  assert.doesNotMatch(defuse('ok\n  ::stop-commands::x\n##[error]y'), /^\s*::|##\[/m);
});

const src = (name) => fileURLToPath(new URL(`../src/${name}`, import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [src('cli.js'), ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } });

const compare = `process.exit('TITLE'.localeCompare('title', undefined, { sensitivity: 'base' }) === 0 ? 0 : 1)`;

// On Windows, Node.js takes the locale from the system and ignores LC_ALL.
const windows = process.platform === 'win32' && 'Node.js ignores LC_ALL on Windows';

test('end to end: finds a real Turkish-only failure in Node.js', { skip: windows }, () => {
  const bad = cli('run', '--', process.execPath, '-e', compare);
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /passes in US English and fails in Turkish/);
  const good = cli('run', '--', process.execPath, '-e', compare.replace('undefined', "'en'"));
  assert.equal(good.status, 0, good.stdout + good.stderr);
});

test('end to end: finds a real Turkish-only failure in the shell', { skip: process.platform !== 'linux' && 'needs glibc' }, () => {
  const bad = cli('run', '--', 'echo TITLE | grep -qi title');
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  const good = cli('run', '--', 'echo TITLE | LC_ALL=C grep -qi title');
  assert.equal(good.status, 0, good.stdout + good.stderr);
});

test('end to end: reads reports', { skip: windows }, () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'run-'));
  const script = path.join(cwd, 'suite.mjs');
  writeFileSync(script, `import { writeFileSync } from 'node:fs';
const bad = 'I'.localeCompare('i', undefined, { sensitivity: 'base' }) !== 0;
writeFileSync('r.xml', '<testcase classname="Search" name="ignores case">' + (bad ? '<failure message="no match"/>' : '') + '</testcase>');
process.exit(bad ? 1 : 0);`);
  const result = spawnSync(process.execPath, [src('cli.js'), 'run', '--report', 'r.xml', '--', process.execPath, script], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /- Search\.ignores case\s+no match/);
});

test('end to end: a command that breaks on its second run is not a Turkish bug', () => {
  const marker = path.join(mkdtempSync(path.join(os.tmpdir(), 'twice-')), 'marker');
  const result = cli('run', '--', process.execPath, '-e', `require('fs').mkdirSync(${JSON.stringify(marker)})`);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /not about Turkish|no runtime on this machine/);
});

test('bad usage exits with 2', () => {
  assert.equal(cli('run').status, 2);
  assert.equal(cli('nope').status, 2);
  assert.equal(cli('scan', '--format', 'xml').status, 2);
  assert.equal(cli('scan', 'missing-directory').status, 2);
  assert.equal(cli('run', '--', process.execPath, '-e', 'process.exit(3)').status, 2);
});

function action(inputs) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'action-'));
  writeFileSync(path.join(cwd, 'A.java'), 'a.toLowerCase();');
  const files = { GITHUB_OUTPUT: path.join(cwd, 'output'), GITHUB_STEP_SUMMARY: path.join(cwd, 'summary') };
  const env = { ...process.env, ...files };
  for (const [name, value] of Object.entries(inputs)) env[`INPUT_${name.toUpperCase()}`] = value;
  const result = spawnSync(process.execPath, [src('action.js')], { cwd, encoding: 'utf8', env });
  const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
  return { ...result, output: read(files.GITHUB_OUTPUT), summary: read(files.GITHUB_STEP_SUMMARY) };
}

test('action: scan warns by default and fails on request', () => {
  const warn = action({});
  assert.equal(warn.status, 0, warn.stdout);
  assert.match(warn.stdout, /^::warning file=A\.java,line=1,col=3,title=Turkish I \(jvm-case\)::/m);
  assert.match(warn.output, /verdict=skipped\nfindings=1/);
  assert.match(warn.summary, /A\.java:1/);
  assert.equal(action({ scan: 'fail' }).status, 1);
});

test('action: rejects bad input', () => {
  assert.equal(action({ scan: 'off' }).status, 1);
  assert.equal(action({ scan: 'maybe' }).status, 1);
});

test('action: fails on Turkish-only failures', { skip: windows }, () => {
  const run = action({ scan: 'off', run: `"${process.execPath}" -e "${compare}"` });
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stdout, /^::error::Turkey test: the command passes in US English/m);
  assert.match(run.output, /verdict=fail/);
});
