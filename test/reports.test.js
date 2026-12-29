import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { globToRegExp } from '../src/files.js';
import { parseReport, snapshotReports } from '../src/reports.js';

test('parses JUnit XML', () => {
  const tests = parseReport(`<?xml version="1.0"?><testsuite>
    <testcase name="ok" classname="A"/>
    <testcase name="a &gt; b" classname="A"><failure message="expected &lt;title&gt;">trace</failure></testcase>
    <testcase name="err" classname="A"><error><![CDATA[boom
      at x]]></error></testcase>
    <testcase name="noise" classname="A"><system-out><![CDATA[<failure>not real</failure>]]></system-out></testcase>
    <testcase name="skipped" classname="A"><skipped/></testcase></testsuite>`);
  assert.deepEqual(Object.fromEntries([...tests].map(([k, v]) => [k, v.failed ? v.message : false])), {
    'A.ok': false,
    'A.a > b': 'expected <title>',
    'A.err': 'boom',
    'A.noise': false,
    'A.skipped': false,
  });
});

test('parses .trx', () => {
  const tests = parseReport(`<TestRun><Results>
    <UnitTestResult testId="1" testName="Lower" outcome="Failed"><Output><ErrorInfo><Message>Expected: title</Message></ErrorInfo></Output></UnitTestResult>
    <UnitTestResult testId="2" testName="N.C.Ok" outcome="Passed" /></Results>
    <TestDefinitions><UnitTest name="Lower" id="1"><TestMethod className="N.C, asm" name="Lower" /></UnitTest>
    <UnitTest name="N.C.Ok" id="2"><TestMethod className="N.C" name="Ok" /></UnitTest></TestDefinitions></TestRun>`);
  assert.deepEqual([...tests], [
    ['N.C.Lower', { failed: true, message: 'Expected: title' }],
    ['N.C.Ok', { failed: false, message: undefined }],
  ]);
});

test('one failing repetition fails the whole test', () => {
  const tests = parseReport('<testcase name="p" classname="A"><failure message="x"/></testcase><testcase name="p" classname="A"/>');
  assert.equal(tests.get('A.p').failed, true);
});

test('ignores reports left over from an earlier run', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'reports-'));
  writeFileSync(path.join(cwd, 'old.xml'), '<testcase name="old"/>');
  const snapshot = snapshotReports(['*.xml'], cwd);
  assert.equal(snapshot.readFresh().size, 0);
  writeFileSync(path.join(cwd, 'new.xml'), '<testcase name="new"/>');
  assert.deepEqual([...snapshot.readFresh().keys()], ['new']);
});

test('globs', () => {
  const match = (glob, name) => globToRegExp(glob).test(name);
  assert.ok(match('**/surefire-reports/*.xml', 'target/surefire-reports/TEST-A.xml'));
  assert.ok(match('**/*.xml', 'a.xml'));
  assert.ok(match('build/**', 'build/a/b.xml'));
  assert.ok(match('*.{xml,trx}', 'a.trx'));
  assert.ok(!match('*.xml', 'a/b.xml'));
  assert.ok(!match('a.xml', 'abxml'));
});
