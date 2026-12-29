// Blanks out comments and string contents so rules only ever match real code.
// The result has exactly the same length and line breaks as the input, so an
// offset in the masked text is also an offset in the original.
//
// Code inside string interpolation ("${name.toLowerCase()}") is kept, because
// bugs hide there too.

const STYLES = {
  java: { quotes: ['"""', '"', "'"] },
  groovy: { quotes: ['"""', "'''", '"', "'"], interpolate: { '"': '${', '"""': '${' } },
  kotlin: { quotes: ['"""', '"', "'"], interpolate: { '"': '${', '"""': '${' }, raw: ['"""'], nestedComments: true },
  scala: { quotes: ['"""', '"', "'"], interpolate: { '"': '${', '"""': '${' }, raw: ['"""'], prefixed: true, nestedComments: true },
  csharp: { quotes: ['"', "'"] },
  javascript: { quotes: ['"', "'", '`'], interpolate: { '`': '${' }, regex: true },
};

const REGEX_MAY_FOLLOW = /(?:^|[=(,:;!&|?{}[+\-*%~^>]|\b(?:return|typeof|case|in|of|do|else|void|throw|new|delete|await|yield))$/;

export function mask(source, language) {
  const style = STYLES[language];
  if (!style) return source;
  const out = source.split('');
  const blank = (from, to) => {
    for (let k = from; k < to && k < out.length; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
  };
  let i = 0;

  // Reads code until the end of input or, inside interpolation, the closing brace.
  function code(insideInterpolation) {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      if (c === '/' && source[i + 1] === '/') {
        let end = source.indexOf('\n', i);
        if (end === -1) end = source.length;
        blank(i, end);
        i = end;
      } else if (c === '/' && source[i + 1] === '*') {
        const start = i;
        skipBlockComment();
        blank(start, i);
      } else if (style.regex && c === '/' && regexAllowed()) {
        const start = i;
        skipRegex();
        blank(start + 1, i - 1);
      } else if (language === 'csharp' && startsCsharpString()) {
        csharpString();
      } else if (style.quotes.includes(c)) {
        string(style.quotes.find((q) => source.startsWith(q, i)));
      } else if (insideInterpolation && c === '{') {
        depth++;
        i++;
      } else if (insideInterpolation && c === '}') {
        if (depth === 0) return;
        depth--;
        i++;
      } else {
        i++;
      }
    }
  }

  function skipBlockComment() {
    let depth = 1;
    i += 2;
    while (i < source.length && depth > 0) {
      if (source.startsWith('*/', i)) {
        depth--;
        i += 2;
      } else if (style.nestedComments && source.startsWith('/*', i)) {
        depth++;
        i += 2;
      } else {
        i++;
      }
    }
  }

  function regexAllowed() {
    if (source[i + 1] === '>') return false; // JSX: <br />
    let k = i - 1;
    while (k >= 0 && /\s/.test(source[k])) k--;
    return REGEX_MAY_FOLLOW.test(source.slice(Math.max(0, k - 10), k + 1));
  }

  function skipRegex() {
    let inClass = false;
    for (i++; i < source.length; i++) {
      const c = source[i];
      if (c === '\n') return;
      if (c === '\\') i++;
      else if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) {
        i++;
        return;
      }
    }
  }

  function string(quote) {
    // Scala: 'symbol and type variance make a lone ' ambiguous; only treat
    // it as a character literal when it closes right away.
    if (quote === "'" && language === 'scala' && !/^'(?:[^\\\n]|\\[^\n]{1,5})'/.test(source.slice(i, i + 8))) {
      i++;
      return;
    }
    const interpolation = style.prefixed && !/[A-Za-z]/.test(source[i - 1] ?? '') ? undefined : style.interpolate?.[quote];
    const raw = style.raw?.includes(quote);
    const multiline = quote.length === 3 || quote === '`';
    i += quote.length;
    let start = i;
    while (i < source.length) {
      if (!raw && source[i] === '\\') {
        i += 2;
      } else if (interpolation && source.startsWith(interpolation, i)) {
        blank(start, i);
        i += interpolation.length;
        code(true);
        start = i;
        i++;
      } else if (source.startsWith(quote, i)) {
        blank(start, i);
        i += quote.length;
        return;
      } else if (!multiline && source[i] === '\n') {
        break; // Unterminated literal: recover at the end of the line.
      } else {
        i++;
      }
    }
    blank(start, Math.min(i, source.length));
  }

  // C#: "", @"", $"", $@"", @$"", """raw""", $"""raw""", $$"""raw""".
  function startsCsharpString() {
    return /^(?:[$@]+)?"/.test(source.slice(i, i + 8));
  }

  function csharpString() {
    const prefix = /^[$@]*/.exec(source.slice(i, i + 8))[0];
    const dollars = prefix.split('$').length - 1;
    const verbatim = prefix.includes('@');
    i += prefix.length;
    const quotes = /^"+/.exec(source.slice(i, i + 32))[0].length;
    const raw = quotes >= 3;
    if (!raw && quotes === 2 && !verbatim) {
      i += 2;
      return;
    }
    const close = raw ? '"'.repeat(quotes) : '"';
    const open = '{'.repeat(Math.max(1, raw ? dollars : 1));
    i += close.length;
    let start = i;
    while (i < source.length) {
      if (!raw && !verbatim && source[i] === '\\') {
        i += 2;
      } else if (dollars && !raw && source.startsWith('{{', i)) {
        i += 2;
      } else if (dollars && source.startsWith(open, i)) {
        blank(start, i);
        i += open.length;
        code(true);
        start = i;
        i += open.length;
      } else if (verbatim && !raw && source.startsWith('""', i)) {
        i += 2;
      } else if (source.startsWith(close, i)) {
        blank(start, i);
        i += close.length;
        return;
      } else if (!raw && !verbatim && source[i] === '\n') {
        break;
      } else {
        i++;
      }
    }
    blank(start, Math.min(i, source.length));
  }

  code(false);
  return out.join('');
}

const MAX_CALL = 5000;

// Returns the text between a "(" at `open` and its matching ")", plus the
// top-level arguments. Expects masked text. Returns null when unbalanced or
// absurdly long, which keeps broken files from taking quadratic time.
export function callArguments(masked, open) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  const limit = Math.min(masked.length, open + MAX_CALL);
  for (let k = open; k < limit; k++) {
    const c = masked[k];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        if (masked.slice(start, k).trim() || args.length) args.push({ text: masked.slice(start, k).trim(), start, end: k });
        return { args, start: open + 1, end: k };
      }
    } else if (c === ',' && depth === 1) {
      args.push({ text: masked.slice(start, k).trim(), start, end: k });
      start = k + 1;
    }
  }
  return null;
}
