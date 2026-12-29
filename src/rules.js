import { callArguments } from './mask.js';

// Every rule here describes behaviour that was measured, not assumed.
// See docs/affected-languages.md and scripts/measure.sh.
//
// A rule's find() yields offsets into the file. `text` is the source as
// written; `code` is the same text with comments and strings blanked out.

const JVM = ['java', 'kotlin', 'scala', 'groovy'];

function* matches(regex, code) {
  for (const m of code.matchAll(regex)) yield m;
}

export const RULES = [
  {
    id: 'jvm-case',
    languages: JVM,
    kind: 'casing',
    message: 'Uses the default locale: on a Turkish system "TITLE" becomes "tıtle" and "title" becomes "TİTLE".',
    fix: (language) => (language === 'kotlin' ? 'Use lowercase() / uppercase(), which ignore the locale.' : 'Pass Locale.ROOT.'),
    *find({ code, language }) {
      yield* matches(/(?:\.|\?\.|::)\s*(?:toLowerCase|toUpperCase)\s*\(\s*\)/g, code);
      yield* matches(/\bString\s*::\s*(?:toLowerCase|toUpperCase)\b(?!\s*\()/g, code);
      if (language === 'kotlin') yield* matches(/\.\s*(?:de)?capitalize\s*\(\s*\)/g, code);
      // Scala may drop the parentheses.
      if (language === 'scala') yield* matches(/\.\s*(?:toLowerCase|toUpperCase)\b(?!\s*\()/g, code);
    },
  },
  {
    id: 'jvm-format-upper',
    languages: JVM,
    kind: 'casing',
    message: '%S upper-cases with the default locale: "title" becomes "TİTLE" on a Turkish system.',
    fix: () => 'Use String.format(Locale.ROOT, ...).',
    *find({ code, text }) {
      for (const m of matches(/\bString\s*\.\s*format\s*\(/g, code)) {
        const call = callArguments(code, m.index + m[0].length - 1);
        if (!call?.args.length) continue;
        const first = call.args[0];
        const literal = text.slice(first.start, first.end).trim();
        if (literal.startsWith('"') && /%(?:\d+\$)?-?\d*(?:\.\d+)?S/.test(literal)) yield m;
      }
    },
  },
  {
    id: 'dotnet-case',
    languages: ['csharp'],
    kind: 'casing',
    message: 'Uses the current culture: on a Turkish system "TITLE" becomes "tıtle" and "title" becomes "TİTLE".',
    fix: () => 'Use ToLowerInvariant() / ToUpperInvariant(), or compare with StringComparison.OrdinalIgnoreCase.',
    *find({ code }) {
      yield* matches(/\.\s*(?:ToLower|ToUpper)\s*\(\s*\)/g, code);
      for (const m of matches(/\b[cC]har\s*\.\s*(?:ToLower|ToUpper)\s*\(/g, code)) {
        if (callArguments(code, m.index + m[0].length - 1)?.args.length === 1) yield m;
      }
    },
  },
  {
    id: 'dotnet-compare',
    languages: ['csharp'],
    kind: 'casing',
    message: 'Case-insensitive comparison in the current culture: "TITLE" does not equal "title" on a Turkish system.',
    fix: () => 'Use StringComparison.OrdinalIgnoreCase unless you are sorting text for display.',
    *find({ code }) {
      yield* matches(/\bString(?:Comparison|Comparer)\s*\.\s*CurrentCultureIgnoreCase\b/g, code);
      for (const m of matches(/\b[sS]tring\s*\.\s*Compare\s*\(/g, code)) {
        const args = callArguments(code, m.index + m[0].length - 1)?.args;
        if (args?.length === 3 && /^(?:ignoreCase\s*:\s*)?true$/.test(args[2].text)) yield m;
      }
    },
  },
  {
    id: 'dotnet-regex',
    languages: ['csharp'],
    kind: 'casing',
    message: 'RegexOptions.IgnoreCase follows the current culture: /^title$/ does not match "TITLE" on a Turkish system.',
    fix: () => 'Add RegexOptions.CultureInvariant.',
    *find({ code }) {
      for (const m of matches(/\bRegexOptions\s*\.\s*IgnoreCase\b/g, code)) {
        // Look at the statement around it only.
        const before = code.slice(Math.max(0, m.index - 1000), m.index).split(/[;{}]/).pop();
        const after = code.slice(m.index, m.index + 1000).split(';')[0];
        if (!(before + after).includes('CultureInvariant')) yield m;
      }
    },
  },
  {
    id: 'dotnet-parse',
    languages: ['csharp'],
    kind: 'numbers',
    message: 'Parses with the current culture: double.Parse("1.5") returns 15 on a Turkish system.',
    fix: () => 'Pass CultureInfo.InvariantCulture for data that is not typed by the user.',
    *find({ code }) {
      for (const m of matches(/\b(?:double|float|decimal|Double|Single|Decimal)\s*\.\s*Parse\s*\(/g, code)) {
        if (callArguments(code, m.index + m[0].length - 1)?.args.length === 1) yield m;
      }
    },
  },
  {
    id: 'js-locale-compare',
    languages: ['javascript'],
    kind: 'casing',
    message: 'Case-insensitive comparison in the default locale: "TITLE" does not equal "title" on a Turkish system.',
    fix: () => "Pass a fixed locale such as 'en', or compare toLowerCase() values.",
    *find({ code, text }) {
      const insensitive = /\bsensitivity\s*:\s*(['"`])(?:base|accent)\1/;
      const defaultLocale = (arg) => arg !== undefined && /^(?:undefined|\[\s*\]|void 0)$/.test(arg.text);
      for (const m of matches(/\.\s*localeCompare\s*\(/g, code)) {
        const args = callArguments(code, m.index + m[0].length - 1)?.args;
        if (args?.length === 3 && defaultLocale(args[1]) && insensitive.test(text.slice(args[2].start, args[2].end))) yield m;
      }
      for (const m of matches(/\bIntl\s*\.\s*Collator\s*\(/g, code)) {
        const args = callArguments(code, m.index + m[0].length - 1)?.args;
        if (args?.length === 2 && defaultLocale(args[0]) && insensitive.test(text.slice(args[1].start, args[1].end))) yield m;
      }
    },
  },
  {
    id: 'shell-case',
    languages: ['shell'],
    kind: 'casing',
    message: 'Case conversion follows the locale: "TITLE" becomes "tıtle" or "tItle" on a Turkish system.',
    fix: () => 'Run it with LC_ALL=C, or put "export LC_ALL=C" at the top of the script.',
    *find({ code }) {
      yield* matches(/\$\{!?[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]\n]*\])?(?:,,?|\^\^?)[^}\n]*\}/g, code);
      yield* matches(/\b(?:declare|typeset|local)\s+-[A-Za-z]*[lu][A-Za-z]*\s/g, code);
      yield* matches(/\btr\s+(?:-\w+\s+)*(['"]?)\[:(?:upper|lower):\]\1\s+(['"]?)\[:(?:upper|lower):\]\2/g, code);
      yield* matches(/\b(?:tolower|toupper)\s*\(/g, code);
    },
  },
  {
    id: 'shell-match',
    languages: ['shell'],
    kind: 'casing',
    message: 'Case-insensitive matching follows the locale: "title" does not match "TITLE" on a Turkish system.',
    fix: () => 'Run it with LC_ALL=C, or put "export LC_ALL=C" at the top of the script.',
    *find({ code }) {
      yield* matches(/\bshopt\s+-s\s+(?:\w+\s+)*(?:nocasematch|nocaseglob)\b/g, code);
      // Only patterns that contain the letter i can go wrong.
      const grep = /\b[ef]?grep((?:\s+-{1,2}[A-Za-z][\w-]*(?:=\S+)?)+)\s+(?:--\s+)?("(?:[^"\\\n]|\\.)*"|'[^'\n]*'|[^\s|;&<>()]+)/g;
      for (const m of matches(grep, code)) {
        const ignoresCase = m[1].split(/\s+/).some((o) => o === '--ignore-case' || /^-[A-Za-z]*i[A-Za-z]*$/.test(o));
        const pattern = m[2].replace(/\[:\w+:\]/g, '').replace(/\$\{[^}]*\}|\$\w+|\$\([^)]*\)/g, '');
        if (ignoresCase && /i/i.test(pattern)) yield m;
      }
    },
  },
  {
    id: 'shell-printf',
    languages: ['shell'],
    kind: 'numbers',
    message: 'bash printf expects a decimal comma on a Turkish system: printf "%.1f" 1.5 fails and prints 1,0.',
    fix: () => 'Run it with LC_ALL=C.',
    *find({ code }) {
      yield* matches(/(?<![\w.$-])printf\s+(?:-v\s+\S+\s+)?(["'])(?:(?!\1)[^\n])*%[-+ 0#]*\d*(?:\.\d+)?[fFeEgG](?:(?!\1)[^\n])*\1/g, code);
    },
  },
];
