/**
 * Static CSS & CSP guardrails:
 * 1. Fails on inline style attributes or Svelte style:* directives so strict SHA-256 CSP holds.
 * 2. Fails on raw hex color literals outside src/styles/tokens.css so palette tokens stay centralized.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');

const INLINE_STYLE = /\bstyle\s*=\s*(?:"[^"]*"|'[^']*'|\{)|\bstyle:[a-zA-Z0-9_-]+/;
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/;

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

const errors = [];

for (const file of walk(SRC)) {
  const rel = relative(ROOT, file);
  if (!/\.(?:astro|tsx|svelte|css)$/.test(rel)) continue;
  const raw = readFileSync(file, 'utf8');
  const content = rel.endsWith('.css') ? stripCssComments(raw) : raw;
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const loc = `${rel}:${idx + 1}`;
    if (!rel.endsWith('.css')) {
      if (INLINE_STYLE.test(line)) {
        errors.push(`${loc}: inline style attribute breaks strict SHA-256 CSP`);
      }
      if (
        RAW_HEX.test(line) &&
        !/<meta\s+name="theme-color"/.test(line) &&
        !line.trimStart().startsWith('//') &&
        !line.trimStart().startsWith('*')
      ) {
        errors.push(`${loc}: raw hex color outside tokens.css (${RAW_HEX.exec(line)?.[0]})`);
      }
    } else if (rel !== 'src/styles/tokens.css') {
      const stripped = line.replace(/linear-gradient\(#000 0 0\)/g, '').replace(/0 0 #0000/g, '');
      if (RAW_HEX.test(stripped)) {
        errors.push(`${loc}: raw hex color outside tokens.css (${RAW_HEX.exec(stripped)?.[0]})`);
      }
    }
  });
}

if (errors.length > 0) {
  console.error('CSS/CSP guardrail failures:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log('CSS/CSP guardrails passed (0 inline styles, 0 off-token hex).');
