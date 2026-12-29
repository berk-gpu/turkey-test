import { spawn, spawnSync } from 'node:child_process';
import { prepareLocale, probeRuntimes } from './locale.js';
import { snapshotReports } from './reports.js';

// Build tools that skip unchanged tests do not notice that the locale changed,
// so the second run would "pass" without running anything.
const CACHE_SIGNS = [
  /^> Task (?:\S*:)?(?:test|\w*Test) (?:UP-TO-DATE|FROM-CACHE)\s*$/,
  /^ok\s+\S+\s+\(cached\)/,
  /\bcache hit, (?:replaying|suppressing) (?:logs|output)/,
  /\[(?:local cache|remote cache|existing outputs match the cache, left as is)\]/,
];

export async function runTurkeyTest({ command, reports = [], cwd = process.cwd(), env = process.env, log = () => {}, output = process.stdout }) {
  const locale = await prepareLocale(env);
  try {
    const runtimes = await probeRuntimes(locale.turkish);
    const active = runtimes.filter((r) => r.active).map((r) => r.name);
    const inactive = runtimes.filter((r) => !r.active).map((r) => r.name);
    log(`Turkish locale active in: ${active.join(', ') || 'nothing this tool can check'}`);
    if (inactive.length) log(`Turkish locale NOT active in: ${inactive.join(', ')} (bugs there will be missed)`);

    const execute = async (which, title) => {
      log(`\n--- ${title} ---`);
      const before = reports.length ? snapshotReports(reports, cwd) : undefined;
      const result = await execCommand(command, { cwd, env: locale[which], output });
      return { ...result, tests: before?.readFresh() };
    };
    const baseline = await execute('baseline', 'Run 1 of 2: US English');
    const turkish = await execute('turkish', 'Run 2 of 2: Turkish');
    let result = decide(baseline, turkish);
    if (result.verdict === 'fail') {
      result = recheck(result, await execute('baseline', 'Run 3: US English again, to rule out tests that fail at random or on every second run'));
    }
    if (result.verdict === 'pass' && runtimes.length && !active.length) {
      Object.assign(result, { verdict: 'inconclusive', reason: 'no runtime on this machine switched to Turkish. Run "turkey-test doctor" for details.' });
    }
    return { ...result, runtimes, baseline, turkish };
  } finally {
    locale.cleanup();
  }
}

// Turns two results into a verdict. "inconclusive" is deliberately not a pass:
// a check that did not really run must never look green.
export function decide(baseline, turkish) {
  const inconclusive = (reason) => ({ verdict: 'inconclusive', reason, failures: [] });
  const fail = (reason, failures = []) => ({ verdict: 'fail', reason, failures });

  if (turkish.cached) {
    return inconclusive(`the Turkish run reused cached test results ("${turkish.cached}"). Turn the cache off, e.g. "gradle test --rerun" or "turbo run test --force".`);
  }

  if (baseline.tests && turkish.tests) {
    if (baseline.tests.size === 0) return inconclusive('no new test report matched the given pattern after the first run.');
    if (turkish.tests.size === 0) {
      return baseline.code === 0 && turkish.code !== 0
        ? fail('the Turkish run crashed before writing a test report.')
        : inconclusive('the Turkish run wrote no test report, so its tests probably did not run. Turn off test caching.');
    }
    const failures = [...turkish.tests]
      .filter(([name, result]) => result.failed && !baseline.tests.get(name)?.failed)
      .map(([name, result]) => ({ name, message: result.message }));
    if (failures.length) return fail(`${count(failures.length, 'test fails', 'tests fail')} only under the Turkish locale.`, failures);
    if (baseline.code === 0 && turkish.code !== 0) return fail('the command fails only under the Turkish locale, though no single test does.');
    const alreadyFailing = [...baseline.tests.values()].filter((t) => t.failed).length;
    if (alreadyFailing === baseline.tests.size) return inconclusive('every test already fails in US English.');
    if (baseline.code !== 0 && !alreadyFailing) return inconclusive('the command already fails in US English, outside of the tests.');
    const missing = [...baseline.tests.keys()].filter((name) => !turkish.tests.has(name)).length;
    const notes = [];
    if (alreadyFailing) notes.push(`${count(alreadyFailing, 'test fails', 'tests fail')} in both runs`);
    if (missing) notes.push(`${count(missing, 'test has', 'tests have')} no result with the same name in the Turkish run`);
    return { verdict: 'pass', reason: `no Turkish-only failures in ${count(turkish.tests.size, 'test', 'tests')}${notes.length ? ` (${notes.join('; ')})` : ''}.`, failures: [] };
  }

  if (baseline.code !== 0) return inconclusive('the command already fails in US English. Fix that first, or pass --report to compare test by test.');
  if (turkish.code !== 0) return fail('the command passes in US English and fails in Turkish.');
  return { verdict: 'pass', reason: 'the command passes under both locales.', failures: [] };
}

// A Turkish-only failure must not also happen when English simply runs again.
export function recheck(result, again) {
  if (again.cached || (again.tests && !again.tests.size && again.code === 0)) return result;
  if (result.failures.length && again.tests?.size) {
    const failures = result.failures.filter(({ name }) => !again.tests.get(name)?.failed);
    const dropped = result.failures.length - failures.length;
    if (!dropped) return result;
    if (failures.length) {
      return { ...result, failures, reason: `${count(failures.length, 'test fails', 'tests fail')} only under the Turkish locale (${dropped} more failed in English too when run again).` };
    }
  } else if (again.code === 0) {
    return result;
  }
  return { verdict: 'inconclusive', reason: 'the failure also happens when the command runs a second time in US English, so it is not about Turkish. The tests may be flaky or leave files behind.', failures: [] };
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// `command` is either a shell command line (string) or an argument list.
function execCommand(command, { cwd, env, output }) {
  return new Promise((resolve, reject) => {
    const options = { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] };
    let child;
    if (process.platform === 'win32') {
      const line = Array.isArray(command) ? command.map((a) => (/[\s"]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a)).join(' ') : command;
      child = spawn(line, { ...options, shell: true });
    } else if (Array.isArray(command)) {
      child = spawn(command[0], command.slice(1), options);
    } else {
      const bash = spawnSync('bash', ['-c', ':'], { stdio: 'ignore' }).status === 0;
      child = bash ? spawn('bash', ['-eo', 'pipefail', '-c', command], options) : spawn('sh', ['-ec', command], options);
    }

    let cached;
    for (const stream of [child.stdout, child.stderr]) {
      let rest = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        output.write(chunk);
        const lines = (rest + chunk).split('\n');
        rest = lines.pop().slice(-10_000);
        for (const line of lines) cached ??= cacheSign(line);
      });
      stream.on('end', () => (cached ??= cacheSign(rest)));
    }
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code: code ?? 1, signal, cached }));
  });
}

export function cacheSign(line) {
  const plain = line.replace(/\u001b\[[0-9;]*m/g, '').trimEnd();
  return CACHE_SIGNS.some((re) => re.test(plain)) ? plain.trim() : undefined;
}
