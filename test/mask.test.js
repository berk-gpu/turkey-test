import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callArguments, mask } from '../src/mask.js';

const hidden = (source, language) => !mask(source, language).includes('X()');

test('keeps length and line breaks', () => {
  const source = 'a /* X()\r\n X() */ b "X()" // X()\n c';
  const masked = mask(source, 'java');
  assert.equal(masked.length, source.length);
  assert.deepEqual([...masked.matchAll(/\r?\n/g)].map((m) => m.index), [...source.matchAll(/\r?\n/g)].map((m) => m.index));
  assert.ok(!masked.includes('X'));
});

const cases = [
  ['java', 'String s = "a\\"X()";', true],
  ['java', "char c = '\"'; X();", false],
  ['java', 'var s = """\n X() "quoted" \n"""; f();', true],
  ['kotlin', 'val s = "X() ${a.X()} "', false],
  ['kotlin', 'val s = "X() $a"', true],
  ['kotlin', '/* a /* b */ X() */', true],
  ['scala', 'val s = "${X()}"', true],
  ['scala', 'val s = s"${X()}"', false],
  ['scala', "val s = 'symbol; X()", false],
  ['csharp', 'var s = @"C:\\"; X();', false],
  ['csharp', 'var s = @"a "" X()";', true],
  ['csharp', 'var s = $"{{X()}}";', true],
  ['csharp', 'var s = $"a {X()} b";', false],
  ['csharp', 'var s = $$"""{X()}""";', true],
  ['csharp', 'var s = $$"""{{X()}}""";', false],
  ['csharp', 'var s = ""; X();', false],
  ['javascript', 'const s = `X()`', true],
  ['javascript', 'const s = `${`${X()}`}`', false],
  ['javascript', 'const r = /["\'`]/; X()', false],
  ['javascript', 'const n = a / b; X(); c / d', false],
  ['javascript', 'const r = /[/"]X()/', true],
  ['javascript', '<b>hi</b>; X()', false],
  ['javascript', '<Row {...props} />; X()', false],
  ["javascript", "<p>Don't</p>\nX()", false],
];
for (const [language, source, expected] of cases) {
  test(`${language}: ${expected ? 'hides' : 'keeps'} X() in ${JSON.stringify(source)}`, () => assert.equal(hidden(source, language), expected));
}

test('an unterminated literal never hides the lines after it', () => {
  assert.ok(!hidden('var a = "oops\nX();', 'java'));
});

test('splits call arguments at the top level only', () => {
  const code = 'f(a, g(b, c), [d, e])';
  assert.deepEqual(callArguments(code, 1).args.map((a) => a.text), ['a', 'g(b, c)', '[d, e]']);
  assert.equal(callArguments('f()', 1).args.length, 0);
  assert.equal(callArguments('f(a', 1), null);
});
