import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { globToRegExp, walk } from './files.js';
import { mask } from './mask.js';
import { RULES } from './rules.js';

const LANGUAGES = {
  '.java': 'java',
  '.kt': 'kotlin',
  '.kts': 'kotlin',
  '.scala': 'scala',
  '.groovy': 'groovy',
  '.gradle': 'groovy',
  '.cs': 'csharp',
  '.js': 'javascript',
  '.cjs': 'javascript',
  '.mjs': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'javascript',
  '.cts': 'javascript',
  '.mts': 'javascript',
  '.tsx': 'javascript',
  '.sh': 'shell',
  '.bash': 'shell',
  '.zsh': 'shell',
  '.ksh': 'shell',
};

const MAX_BYTES = 1_000_000;
const IGNORE_MARK = 'turkey-test-ignore';

export function languageOf(file, firstLine = '') {
  const byExtension = LANGUAGES[path.extname(file).toLowerCase()];
  if (byExtension) return byExtension;
  if (path.extname(file) === '' && /^#!.*\b(?:ba|z|k|da)?sh\b/.test(firstLine)) return 'shell';
  return undefined;
}

export function scanSource(text, language, { numbers = false } = {}) {
  const code = language === 'shell' ? maskShellComments(text) : mask(text, language);
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  const lines = text.split(/\r?\n/);
  const safeFrom = language === 'shell' ? shellSafeFrom(code) : Infinity;

  const findings = [];
  const seen = new Set();
  for (const rule of RULES) {
    if (!rule.languages.includes(language) || (rule.kind === 'numbers' && !numbers)) continue;
    for (const match of rule.find({ text, code, language })) {
      // Point at the method name rather than at the dot or the line before it.
      const offset = match.index + match[0].search(/[^\s.?:]/);
      if (offset >= safeFrom) continue;
      const line = lineIndex(lineStarts, offset);
      const key = `${rule.id}:${offset}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (lines[line].includes(IGNORE_MARK) || lines[line - 1]?.includes(IGNORE_MARK)) continue;
      if (language === 'shell' && commandIsSafe(code, offset)) continue;
      findings.push({
        rule: rule.id,
        line: line + 1,
        column: offset - lineStarts[line] + 1,
        message: rule.message,
        fix: rule.fix(language),
        source: lines[line].trim(),
      });
    }
  }
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}

export function scanPaths(paths, { exclude = [], numbers = false, cwd = process.cwd() } = {}) {
  const excluded = exclude.map(globToRegExp);
  const findings = [];
  let scanned = 0;
  for (const file of listFiles(paths, cwd)) {
    const name = path.relative(cwd, file).split(path.sep).join('/');
    if (/\.min\.[cm]?js$/.test(name) || excluded.some((re) => re.test(name))) continue;
    const extension = path.extname(file).toLowerCase();
    if (extension !== '' && !LANGUAGES[extension]) continue;
    let text;
    try {
      if (statSync(file).size > MAX_BYTES) continue;
      text = readFileSync(file, 'utf8');
    } catch {
      continue; // Broken symlink, or removed while scanning.
    }
    const language = languageOf(file, text.slice(0, 80).split('\n')[0]);
    if (!language) continue;
    scanned++;
    for (const finding of scanSource(text, language, { numbers })) findings.push({ file: name, ...finding });
  }
  return { scanned, findings };
}

// Prefers git so that ignored build output is never scanned.
function* listFiles(paths, cwd) {
  const seen = new Set();
  for (const given of paths) {
    const full = path.resolve(cwd, given);
    const stat = statSync(full, { throwIfNoEntry: false });
    if (!stat) throw new Error(`No such file or directory: ${given}`);
    const files = stat.isFile() ? [full] : (gitFiles(full) ?? walk(full));
    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);
      yield file;
    }
  }
}

function gitFiles(directory) {
  try {
    const output = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: directory,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const files = output.split('\0').filter(Boolean);
    return files.length ? files.map((f) => path.join(directory, f)) : undefined;
  } catch {
    return undefined;
  }
}

function lineIndex(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

// Shell strings are kept, since "${x,,}" and grep patterns live inside them.
function maskShellComments(text) {
  return text.replace(/^([^\n]*)$/gm, (line) => {
    let quote = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '\\' && quote !== "'") i++;
      else if (quote) quote = c === quote ? '' : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '#' && (i === 0 || /[\s;]/.test(line[i - 1]))) return line.slice(0, i) + ' '.repeat(line.length - i);
    }
    return line;
  });
}

const SAFE_LOCALE = String.raw`(?:LC_ALL|LC_CTYPE)=["']?(?:C|POSIX|en_US)(?:\.[\w-]+)?["']?`;

// Everything after an unindented "export LC_ALL=C" is safe.
function shellSafeFrom(code) {
  const m = new RegExp(String.raw`^(?:export\s+(?:\w+=\S*\s+)*)?${SAFE_LOCALE}\s*(?:;|$|&&)`, 'm').exec(code);
  return m ? m.index : Infinity;
}

// "LC_ALL=C grep -i ..." is safe, but only for that one command.
function commandIsSafe(code, offset) {
  const before = code.slice(code.lastIndexOf('\n', offset - 1) + 1, offset);
  const command = before.split(/\|\|?|&&|;|\$\(|`/).pop();
  return new RegExp(String.raw`(?:^|\s)${SAFE_LOCALE}\s`).test(command);
}
