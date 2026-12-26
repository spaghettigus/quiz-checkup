/**
 * Static CSS & CSP guardrails:
 * 1. Fails on inline style="" or style={{...}} attributes in Astro / React / Svelte files
 *    so Astro's strict SHA-256 CSP never breaks.
 * 2. Fails on Tailwind utility tokens (every class must use qc-* Pure CSS naming).
 * 3. Fails on raw hex literals inside component/page/CSS files outside tokens.css.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');

const TAILWIND_TOKEN =
  /^(?:flex|grid|block|inline-flex|hidden|relative|absolute|fixed|sticky|w-full|h-full|(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap)-\d+|(?:bg|text|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d+)?|rounded-(?:none|sm|md|lg|xl|2xl|full)|text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl)|font-(?:normal|medium|semibold|bold))$/;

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
      for (const match of line.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]+)"|'([^']+)')/g)) {
        const tokens = (match[1] ?? match[2] ?? '').trim().split(/\s+/).filter(Boolean);
        for (const token of tokens) {
          if (TAILWIND_TOKEN.test(token)) {
            errors.push(`${loc}: forbidden Tailwind class "${token}" (use qc-* Pure CSS)`);
          }
        }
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

console.log('CSS/CSP guardrails passed (0 inline styles, 0 Tailwind classes, 0 off-token hex).');
