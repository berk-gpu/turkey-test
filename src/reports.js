import { readFileSync, statSync } from 'node:fs';
import { findFiles } from './files.js';

// Reads JUnit XML (Maven, Gradle, pytest, Jest, ...) and Visual Studio .trx
// files into a Map of "Class.test" -> { failed, message }.

const ATTRS = `((?:[^>"']|"[^"]*"|'[^']*')*?)`;
const JUNIT_CASE = new RegExp(String.raw`<testcase\b${ATTRS}(?:/>|>([\s\S]*?)</testcase\s*>)`, 'g');
const TRX_RESULT = new RegExp(String.raw`<UnitTestResult\b${ATTRS}(?:/>|>([\s\S]*?)</UnitTestResult\s*>)`, 'g');
const TRX_TEST = new RegExp(String.raw`<UnitTest\b${ATTRS}>([\s\S]*?)</UnitTest\s*>`, 'g');

export function parseReport(xml) {
  // CDATA holds program output, which may itself look like XML.
  const text = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, body) => escape(body));
  const tests = new Map();
  const add = (name, failed, message) => {
    // Repeated names are parameterised tests: one failure fails the group.
    const previous = tests.get(name);
    if (!previous || (failed && !previous.failed)) tests.set(name, { failed, message });
  };

  if (/<TestRun\b/.test(text)) {
    const classes = new Map();
    for (const [, attrs, body] of text.matchAll(TRX_TEST)) {
      classes.set(attribute(attrs, 'id'), attribute(/<TestMethod\b[^>]*/.exec(body)?.[0] ?? '', 'className')?.split(',')[0]);
    }
    for (const [, attrs, body = ''] of text.matchAll(TRX_RESULT)) {
      const name = attribute(attrs, 'testName') ?? '?';
      const owner = classes.get(attribute(attrs, 'testId'));
      const failed = /^(?:Failed|Error|Timeout|Aborted)$/.test(attribute(attrs, 'outcome') ?? '');
      add(owner && !name.startsWith(owner) ? `${owner}.${name}` : name, failed, firstLine(/<Message\b[^>]*>([\s\S]*?)<\/Message>/.exec(body)?.[1]));
    }
    return tests;
  }

  for (const [, attrs, body = ''] of text.matchAll(JUNIT_CASE)) {
    const owner = attribute(attrs, 'classname');
    const name = attribute(attrs, 'name') ?? '?';
    const problem = new RegExp(String.raw`<(?:failure|error)\b${ATTRS}(?:/>|>([\s\S]*?)</(?:failure|error)\s*>)`).exec(body);
    add(owner ? `${owner}.${name}` : name, Boolean(problem), problem && firstLine(attribute(problem[1], 'message') || problem[2]));
  }
  return tests;
}

// Remembers which report files exist, so that stale ones left by an earlier
// run are not mistaken for new results.
export function snapshotReports(globs, cwd) {
  const stamps = new Map(findFiles(globs, cwd).map((file) => [file, stamp(file)]));
  return {
    readFresh() {
      const tests = new Map();
      for (const file of findFiles(globs, cwd)) {
        if (stamps.get(file) === stamp(file)) continue;
        for (const [name, result] of parseReport(readFileSync(file, 'utf8'))) {
          const previous = tests.get(name);
          if (!previous || (result.failed && !previous.failed)) tests.set(name, result);
        }
      }
      return tests;
    },
  };
}

function stamp(file) {
  const s = statSync(file, { bigint: true });
  return `${s.mtimeNs}:${s.size}:${s.ino}`;
}

function attribute(attrs, name) {
  const m = new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return m ? unescape(m[1] ?? m[2]) : undefined;
}

function firstLine(text) {
  return unescape(text ?? '').trim().split(/\r?\n/)[0].slice(0, 300) || undefined;
}

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function unescape(s) {
  const named = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  return s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (whole, hex, dec, name) => {
    if (name) return named[name.toLowerCase()];
    const point = parseInt(hex ?? dec, hex ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}
