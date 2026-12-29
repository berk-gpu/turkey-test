import { appendFileSync } from 'node:fs';
import { annotateRun, annotateScan, annotation, defuse, formatRun, formatScan, summarise } from './output.js';
import { runTurkeyTest } from './run.js';
import { scanPaths } from './scan.js';

const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
const list = (name) => input(name).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

function flag(name) {
  const value = input(name).toLowerCase();
  if (value === 'true') return true;
  if (value === 'false' || value === '') return false;
  throw new Error(`Input "${name}" must be true or false, not "${value}".`);
}

async function main() {
  const command = input('run');
  const scanInput = input('scan').toLowerCase() || 'warn';
  if (!['warn', 'fail', 'off'].includes(scanInput)) throw new Error(`Input "scan" must be warn, fail or off, not "${scanInput}".`);
  if (!command && scanInput === 'off') throw new Error('Nothing to do: give a "run" command or turn "scan" on.');
  const cwd = input('working-directory') || process.cwd();
  const numbers = flag('numbers');
  let failed = false;
  let scan;
  let run;

  if (scanInput !== 'off') {
    // Annotations need paths relative to the repository, so scan from its root.
    const paths = list('paths');
    scan = scanPaths(paths.length ? paths : [cwd], { exclude: list('exclude'), numbers });
    console.log(annotateScan(scan, scanInput === 'fail' ? 'error' : 'warning').join('\n'));
    console.log(`::group::Scan: ${scan.findings.length} possible problems\n${defuse(formatScan(scan))}\n::endgroup::`);
    failed ||= scanInput === 'fail' && scan.findings.length > 0;
  }

  if (command) {
    run = await runTurkeyTest({ command, reports: list('report'), cwd, log: (line) => console.log(line) });
    console.log(`\n${defuse(formatRun(run))}`);
    console.log(annotateRun(run).join('\n'));
    failed ||= run.verdict !== 'pass';
  }

  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summarise({ run, scan })}\n`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${run?.verdict ?? 'skipped'}\nfindings=${scan?.findings.length ?? 0}\n`);
  }
  process.exitCode = failed ? 1 : 0;
}

process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));

main().catch((error) => {
  console.log(annotation('error', `Turkey test: ${error.message}`));
  process.exitCode = 1;
});
