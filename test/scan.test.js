import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { languageOf, scanPaths, scanSource } from '../src/scan.js';

const rules = (source, language, options) => scanSource(source, language, options).map((f) => f.rule);

const bad = [
  ['java', 'a.toLowerCase();', 'jvm-case'],
  ['java', 'a\n  .toUpperCase( );', 'jvm-case'],
  ['java', 'list.stream().map(String::toLowerCase);', 'jvm-case'],
  ['java', 'String.format("%s %-10S", a, b);', 'jvm-format-upper'],
  ['kotlin', 'a?.toLowerCase()', 'jvm-case'],
  ['kotlin', '"${a.toUpperCase()}"', 'jvm-case'],
  ['kotlin', 'a.capitalize()', 'jvm-case'],
  ['scala', 'a.toLowerCase == b', 'jvm-case'],
  ['groovy', 'a.toLowerCase()', 'jvm-case'],
  ['csharp', 'a.ToLower();', 'dotnet-case'],
  ['csharp', '$"{a.ToUpper()}"', 'dotnet-case'],
  ['csharp', 'char.ToLower(f(a, b));', 'dotnet-case'],
  ['csharp', 'a.Equals(b, StringComparison.CurrentCultureIgnoreCase);', 'dotnet-compare'],
  ['csharp', 'string.Compare(a, b, true);', 'dotnet-compare'],
  ['csharp', 'new Regex(p, RegexOptions.IgnoreCase | RegexOptions.Compiled);', 'dotnet-regex'],
  ['javascript', "a.localeCompare(b, undefined, { sensitivity: 'base' })", 'js-locale-compare'],
  ['javascript', 'a.localeCompare(b, [], { numeric: true, sensitivity: "accent" })', 'js-locale-compare'],
  ['javascript', "new Intl.Collator(undefined, { sensitivity: 'base' })", 'js-locale-compare'],
  ['shell', 'x="${name,,}"', 'shell-case'],
  ['shell', 'x=${names[0]^^}', 'shell-case'],
  ['shell', 'declare -l x=A', 'shell-case'],
  ['shell', "echo $a | tr '[:upper:]' '[:lower:]'", 'shell-case'],
  ['shell', "awk '{print tolower($0)}'", 'shell-case'],
  ['shell', 'grep -qi title file', 'shell-match'],
  ['shell', "grep -E -i 'fail|error' file", 'shell-match'],
  ['shell', 'shopt -s nocasematch', 'shell-match'],
];
for (const [language, source, rule] of bad) {
  test(`${language}: reports ${JSON.stringify(source)}`, () => assert.deepEqual(rules(source, language), [rule]));
}

const good = [
  ['java', 'a.toLowerCase(Locale.ROOT);'],
  ['java', 'Character.toLowerCase(c);'],
  ['java', '// a.toLowerCase()'],
  ['java', 'log("a.toLowerCase()");'],
  ['java', 'String.format(Locale.ROOT, "%S", a);'],
  ['java', 'String.format("%s 100%% Sure", a);'],
  ['kotlin', 'a.lowercase()'],
  ['scala', 'a.toLowerCase(Locale.ROOT)'],
  ['csharp', 'a.ToLowerInvariant();'],
  ['csharp', 'a.ToLower(CultureInfo.InvariantCulture);'],
  ['csharp', 'char.ToLower(c, CultureInfo.InvariantCulture);'],
  ['csharp', 'string.Compare(a, b, StringComparison.OrdinalIgnoreCase);'],
  ['csharp', 'new Regex(p, RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);'],
  ['javascript', 'a.toLowerCase()'],
  ['javascript', "a.localeCompare(b, 'en', { sensitivity: 'base' })"],
  ['javascript', 'a.localeCompare(b, undefined, { numeric: true })'],
  ['shell', '# grep -i title'],
  ['shell', 'grep -i "$pattern" file'],
  ['shell', 'grep -i error file'],
  ['shell', 'grep title file'],
  ['shell', 'LC_ALL=C grep -i title file'],
  ['shell', 'export LC_ALL=C\ngrep -i title file'],
  ['shell', 'echo "${name:-x,y}"'],
];
for (const [language, source] of good) {
  test(`${language}: accepts ${JSON.stringify(source)}`, () => assert.deepEqual(rules(source, language), []));
}

test('LC_ALL=C protects one command only', () => {
  assert.deepEqual(rules('LC_ALL=C sort f | grep -i title', 'shell'), ['shell-match']);
});

test('number rules are opt-in', () => {
  assert.deepEqual(rules('double.Parse(s);', 'csharp'), []);
  assert.deepEqual(rules('double.Parse(s);', 'csharp', { numbers: true }), ['dotnet-parse']);
  assert.deepEqual(rules('double.Parse(s, CultureInfo.InvariantCulture);', 'csharp', { numbers: true }), []);
  assert.deepEqual(rules('printf "%.2f\\n" "$x"', 'shell', { numbers: true }), ['shell-printf']);
});

test('reports the exact position and honours ignore comments', () => {
  const [finding] = scanSource('int x;\n  a.toLowerCase();', 'java');
  assert.deepEqual([finding.line, finding.column], [2, 5]);
  assert.deepEqual(rules('a.toLowerCase(); // turkey-test-ignore: shown to the user', 'java'), []);
  assert.deepEqual(rules('// turkey-test-ignore\na.toLowerCase();', 'java'), []);
});

test('detects languages', () => {
  assert.equal(languageOf('A.KT'), 'kotlin');
  assert.equal(languageOf('install', '#!/usr/bin/env bash'), 'shell');
  assert.equal(languageOf('install', '#!/usr/bin/env python3'), undefined);
});

test('scans directories, honours --exclude and rejects missing paths', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'scan-'));
  mkdirSync(path.join(cwd, 'src/generated'), { recursive: true });
  mkdirSync(path.join(cwd, 'node_modules'));
  for (const f of ['src/A.java', 'src/generated/B.java', 'node_modules/C.java']) writeFileSync(path.join(cwd, f), 'a.toLowerCase();');
  const files = (options) => scanPaths(['.'], { cwd, ...options }).findings.map((f) => f.file).sort();
  assert.deepEqual(files(), ['src/A.java', 'src/generated/B.java']);
  assert.deepEqual(files({ exclude: ['**/generated/**'] }), ['src/A.java']);
  assert.throws(() => scanPaths(['nope'], { cwd }), /No such file/);
});
