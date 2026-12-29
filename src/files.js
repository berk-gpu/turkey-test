import { readdirSync } from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', '.gradle', '.idea', '.vs']);

export function* walk(directory) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name)) yield* walk(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

// Supports **, *, ? and {a,b}. Paths always use forward slashes.
export function globToRegExp(glob) {
  let out = '';
  let braces = 0;
  const pattern = glob.replace(/^\.\//, '');
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (pattern.startsWith('**/', i)) {
      out += '(?:[^/]+/)*';
      i += 2;
    } else if (pattern.startsWith('**', i)) {
      out += '.*';
      i++;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') {
      out += '(?:';
      braces++;
    } else if (c === '}' && braces) {
      out += ')';
      braces--;
    } else if (c === ',' && braces) out += '|';
    else out += c.replace(/[.+^$()[\]{}|\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

export function findFiles(globs, cwd) {
  const patterns = globs.map((g) => globToRegExp(g.split(path.sep).join('/')));
  const found = [];
  for (const file of walk(cwd)) {
    const name = path.relative(cwd, file).split(path.sep).join('/');
    if (patterns.some((re) => re.test(name))) found.push(file);
  }
  return found;
}
