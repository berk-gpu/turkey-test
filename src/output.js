export const EXIT = { pass: 0, fail: 1, inconclusive: 2 };

const LABEL = { pass: 'PASS', fail: 'FAIL', inconclusive: 'INCONCLUSIVE' };

export function formatRun(result) {
  const lines = [`${LABEL[result.verdict]}: ${result.reason}`];
  for (const { name, message } of result.failures) lines.push(`  - ${name}${message ? `\n      ${message}` : ''}`);
  return lines.join('\n');
}

export function formatScan({ scanned, findings }) {
  const lines = [];
  for (const f of findings) {
    lines.push(`${f.file}:${f.line}:${f.column}  ${f.rule}`, `    ${f.source.slice(0, 160)}`, `    ${f.message} ${f.fix}`, '');
  }
  lines.push(`${findings.length} possible Turkish-I ${findings.length === 1 ? 'problem' : 'problems'} in ${scanned} scanned ${scanned === 1 ? 'file' : 'files'}.`);
  return lines.join('\n');
}

// Source lines and test messages are untrusted. Without this, a line starting
// with "::" would be run as a workflow command.
export const defuse = (s) => s.replace(/^(\s*):(?=:)/gm, '$1:\u200b').replaceAll('##[', '##\u200b[');

const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

// https://docs.github.com/actions/reference/workflow-commands-for-github-actions
export function annotation(level, message, { file, line, column, title } = {}) {
  const properties = Object.entries({ file, line, col: column, title })
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${escapeProperty(value)}`)
    .join(',');
  return `::${level}${properties ? ` ${properties}` : ''}::${escapeData(message)}`;
}

export function annotateScan({ findings }, level = 'warning') {
  return findings.map((f) => annotation(level, `${f.message} ${f.fix}`, { file: f.file, line: f.line, column: f.column, title: `Turkish I (${f.rule})` }));
}

export function annotateRun(result) {
  if (result.verdict === 'pass') return [];
  const lines = [annotation('error', `Turkey test: ${result.reason}`)];
  for (const { name, message } of result.failures) lines.push(annotation('error', message ?? 'Fails only under the Turkish locale.', { title: `Turkish only: ${name}` }));
  return lines;
}

const cell = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function summarise({ run, scan }) {
  const lines = ['## Turkey test', ''];
  if (run) {
    lines.push(`**${LABEL[run.verdict]}:** ${cell(run.reason)}`, '');
    if (run.failures.length) {
      lines.push('| Fails only in Turkish | Message |', '| --- | --- |');
      for (const f of run.failures.slice(0, 50)) lines.push(`| ${cell(f.name)} | ${cell(f.message ?? '')} |`);
      if (run.failures.length > 50) lines.push('', `...and ${run.failures.length - 50} more.`);
      lines.push('');
    }
  }
  if (scan) {
    lines.push(`**Scan:** ${scan.findings.length} possible problems in ${scan.scanned} files.`, '');
    if (scan.findings.length) {
      lines.push('| Place | Rule | Fix |', '| --- | --- | --- |');
      for (const f of scan.findings.slice(0, 50)) lines.push(`| ${cell(f.file)}:${f.line} | ${f.rule} | ${cell(f.fix)} |`);
      if (scan.findings.length > 50) lines.push('', `...and ${scan.findings.length - 50} more.`);
      lines.push('');
    }
  }
  return lines.join('\n');
}
