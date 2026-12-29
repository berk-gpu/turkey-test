#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { prepareLocale, probeRuntimes } from './locale.js';
import { annotateRun, annotateScan, defuse, EXIT, formatRun, formatScan } from './output.js';
import { runTurkeyTest } from './run.js';
import { scanPaths } from './scan.js';

const HELP = `turkey-test: find the bugs that only appear on Turkish computers

Usage
  turkey-test run [--report <glob>]... -- <test command>
      Run the command in US English, then in Turkish, and report what differs.
      With --report (JUnit XML or .trx) it names the exact tests.

  turkey-test scan [path]... [--exclude <glob>]... [--numbers] [--format text|json|github]
      Look for case conversions that depend on the system language.
      --numbers also reports decimal comma problems.

  turkey-test doctor
      Show which runtimes on this machine really switch to Turkish.

Exit codes: 0 nothing found, 1 problems found, 2 could not tell (or bad usage)

Examples
  turkey-test run --report '**/surefire-reports/*.xml' -- mvn test
  turkey-test run --report '**/test-results/**/*.xml' -- ./gradlew test --rerun
  turkey-test run -- "npm test && ./smoke.sh"
  turkey-test scan src --exclude '**/generated/**'
`;

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP);
    return command ? 0 : 2;
  }
  if (command === '--version' || command === '-v') {
    console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return 0;
  }
  if (rest.slice(0, rest.includes('--') ? rest.indexOf('--') : undefined).some((a) => a === '--help' || a === '-h')) {
    console.log(HELP);
    return 0;
  }
  if (command === 'run') return run(rest);
  if (command === 'scan') return scan(rest);
  if (command === 'doctor') return doctor();
  throw new Error(`Unknown command "${command}". Try "turkey-test --help".`);
}

async function run(argv) {
  const split = argv.indexOf('--');
  const { values } = parseArgs({ args: split === -1 ? argv : argv.slice(0, split), options: { report: { type: 'string', multiple: true } } });
  const command = split === -1 ? [] : argv.slice(split + 1);
  if (!command.length) throw new Error('Put the test command after "--", e.g. turkey-test run -- npm test');
  const result = await runTurkeyTest({
    command: command.length === 1 ? command[0] : command,
    reports: values.report,
    log: (line) => console.log(line),
  });
  const inGitHub = process.env.GITHUB_ACTIONS === 'true';
  console.log(`\n${inGitHub ? defuse(formatRun(result)) : formatRun(result)}`);
  if (inGitHub) console.log(annotateRun(result).join('\n'));
  return EXIT[result.verdict];
}

function scan(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { exclude: { type: 'string', multiple: true }, numbers: { type: 'boolean' }, format: { type: 'string', default: 'text' } },
  });
  const formats = {
    text: formatScan,
    json: (result) => JSON.stringify(result, null, 2),
    github: (result) => [...annotateScan(result), defuse(formatScan(result))].join('\n'),
  };
  if (!Object.hasOwn(formats, values.format)) throw new Error(`Unknown format "${values.format}". Use text, json or github.`);
  const result = scanPaths(positionals.length ? positionals : ['.'], values);
  console.log(formats[values.format](result));
  return result.findings.length ? 1 : 0;
}

async function doctor() {
  const locale = await prepareLocale();
  try {
    const runtimes = await probeRuntimes(locale.turkish);
    for (const { name, active } of runtimes) console.log(`${active ? 'ok     ' : 'NOT OK '} ${name}`);
    if (!locale.native) {
      console.log('\nNo tr_TR.UTF-8 locale here, and it could not be built. Shell, awk, grep and C programs will stay in English.');
      if (process.platform === 'linux') console.log('On Debian and Ubuntu: apt-get install locales. Alpine (musl) has no Turkish locale.');
    }
    return runtimes.length && runtimes.every((r) => r.active) ? 0 : 1;
  } finally {
    locale.cleanup();
  }
}

// Exit normally on Ctrl-C so that the temporary locale folder is removed.
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(`turkey-test: ${error.message}`);
    process.exitCode = 2;
  },
);
