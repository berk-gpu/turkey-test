import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOCALES = { baseline: ['en_US', 'en', 'US'], turkish: ['tr_TR', 'tr', 'TR'] };

// Works out how to switch a child process to US English or Turkish.
//
// On Linux the tr_TR locale is usually not installed, and programs then fall
// back to English without a word, which would make every test pass. If it is
// missing we compile it into a temporary folder. No root needed.
export async function prepareLocale(env = process.env) {
  let localeDirectory;
  let native = process.platform !== 'win32';
  if (native && !installed('tr_TR')) {
    localeDirectory = process.platform === 'linux' ? await compileLocales(env) : undefined;
    native = Boolean(localeDirectory);
  }

  function environment(which) {
    const [locale, language, region] = LOCALES[which];
    const result = {
      ...env,
      LANG: `${locale}.UTF-8`,
      LC_ALL: `${locale}.UTF-8`,
      // Keep tool messages in English: translated output would make tests
      // differ for reasons that have nothing to do with letter case.
      LANGUAGE: 'en',
      DOTNET_CLI_UI_LANGUAGE: 'en',
      JAVA_TOOL_OPTIONS: `${env.JAVA_TOOL_OPTIONS ?? ''} -Duser.language=${language} -Duser.country=${region}`.trim(),
      TURKEY_TEST_RUN: which,
    };
    // glibc ignores its normal locale archive once LOCPATH is set, so both
    // runs get the same value to keep the comparison fair.
    if (localeDirectory) result.LOCPATH = [localeDirectory, env.LOCPATH, '/usr/lib/locale'].filter(Boolean).join(':');
    return result;
  }

  const cleanup = () => {
    if (localeDirectory) rmSync(localeDirectory, { recursive: true, force: true });
    process.off('exit', cleanup);
  };
  process.on('exit', cleanup);

  return {
    native,
    baseline: environment('baseline'),
    turkish: environment('turkish'),
    cleanup,
  };
}

function installed(name) {
  try {
    return new RegExp(`^${name}\\.utf-?8$`, 'im').test(execFileSync('locale', ['-a'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    return false;
  }
}

async function compileLocales(env) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'turkey-test-'));
  const compile = (name) =>
    new Promise((resolve) => {
      // localedef exits with 1 for mere warnings; what counts is the output.
      execFile('localedef', ['-i', name, '-f', 'UTF-8', path.join(directory, `${name}.UTF-8`)], { env }, () => resolve());
    });
  await Promise.all([compile('tr_TR'), compile('en_US')]);
  if (existsSync(path.join(directory, 'tr_TR.UTF-8', 'LC_CTYPE'))) return directory;
  rmSync(directory, { recursive: true, force: true });
  return undefined;
}

const PROBES = [
  { name: 'C library (shell, awk, grep, C/C++)', command: 'locale', args: ['-k', 'decimal_point'], active: /decimal_point="?,/ },
  { name: 'Java', command: 'java', args: ['-XshowSettings:properties', '-version'], active: /user\.language = tr\b/ },
  { name: 'Node.js', command: 'node', args: ['-p', 'Intl.DateTimeFormat().resolvedOptions().locale'], active: /^tr\b/m },
  // .NET reads LC_ALL itself, except on Windows or in invariant mode.
  { name: '.NET', command: 'dotnet', args: ['--version'], active: /^\d/, unless: (env) => process.platform === 'win32' || /^(?:1|true)$/i.test(env.DOTNET_SYSTEM_GLOBALIZATION_INVARIANT ?? '') },
];

// Asks each installed runtime whether it really switched to Turkish.
export async function probeRuntimes(env) {
  const results = await Promise.all(
    PROBES.map(
      ({ name, command, args, active, unless }) =>
        new Promise((resolve) => {
          execFile(command, args, { env, timeout: 20_000 }, (error, stdout, stderr) => {
            if (error?.code === 'ENOENT') resolve(undefined);
            else resolve({ name, active: active.test(stdout + stderr) && !unless?.(env) });
          });
        }),
    ),
  );
  return results.filter(Boolean);
}
