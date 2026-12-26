/**
 * "Break it on purpose" mutation check:
 * Plants one fault at a time across every verification module and confirms Vitest fails on each.
 * Every modified file is verified by SHA-256 checksum on restore.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const MUTANTS = [
  {
    name: 'mathVerify: allow second correct option',
    file: 'src/engine/mathVerify/index.ts',
    find: "if (!incomplete) return { status: 'rejected', reason: 'second_correct_option' };",
    replace: 'if (!incomplete) continue; // MUTANT: ignore second correct option',
  },
  {
    name: 'mathVerify: skip stem containment check',
    file: 'src/engine/mathVerify/index.ts',
    find: 'if (stem !== undefined && !stripWhitespace(stem).includes(stripWhitespace(given))) {',
    replace:
      'if (false && stem !== undefined && !stripWhitespace(stem).includes(stripWhitespace(given))) {',
  },
  {
    name: 'grounding: disable typography folding fallback',
    file: 'src/engine/grounding.ts',
    find: 'if (exactMatches.length > 0) return exactMatches;',
    replace: 'return exactMatches; // MUTANT: skip folded pass',
  },
  {
    name: 'grounding: disable word-edge boundary guard',
    file: 'src/engine/grounding.ts',
    find: '.filter((m) => this.hasWordEdges(m.start, m.end));',
    replace: '; // MUTANT: drop word-edge check',
  },
  {
    name: 'itemFlaws: drop length_cue minGap guard',
    file: 'src/engine/itemFlaws.ts',
    find: 'if (keyLen > ratio * mean && keyLen - mean > minGap) {',
    replace: 'if (keyLen > ratio * mean) {',
  },
  {
    name: 'itemAnalysis: leave item inside rest-total when corrected=true',
    file: 'src/engine/itemAnalysis.ts',
    find: 'const rest = totals.map((total, idx) => total - (marks[idx] as number));',
    replace: 'const rest = totals.slice(); // MUTANT: uncorrected total',
  },
  {
    name: 'itemAnalysis: drop strong-student fit check on betterOption',
    file: 'src/engine/itemAnalysis.ts',
    find: 'if (count > keyCount && (keyFit === null || optionFit >= keyFit)) {',
    replace: 'if (count > keyCount) {',
  },
  {
    name: 'csvParser: fail to strip student PII columns',
    file: 'src/engine/csvParser.ts',
    find: 'if (isPiiOrMetaHeader(title)) {',
    replace: 'if (false && isPiiOrMetaHeader(title)) {',
  },
];

const hash = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

const escaped = [];

for (const mutant of MUTANTS) {
  const fullPath = join(ROOT, mutant.file);
  const original = readFileSync(fullPath, 'utf8');
  const originalHash = hash(original);

  if (!original.includes(mutant.find)) {
    console.error(`SETUP ERROR: target string not found for "${mutant.name}" in ${mutant.file}`);
    process.exit(2);
  }

  const mutated = original.replace(mutant.find, mutant.replace);
  if (mutated === original) {
    console.error(`SETUP ERROR: mutation was a no-op for "${mutant.name}"`);
    process.exit(2);
  }

  let caught = false;
  try {
    writeFileSync(fullPath, mutated, 'utf8');
    execFileSync('npx', ['vitest', 'run', '--bail', '1'], {
      cwd: ROOT,
      stdio: 'pipe',
    });
    caught = false;
  } catch {
    caught = true;
  } finally {
    writeFileSync(fullPath, original, 'utf8');
    const restoredHash = hash(readFileSync(fullPath, 'utf8'));
    if (restoredHash !== originalHash) {
      console.error(`FATAL: failed to restore ${mutant.file}`);
      process.exit(2);
    }
  }

  if (caught) {
    console.log(`  CAUGHT: ${mutant.name}`);
  } else {
    console.error(`  MISSED: ${mutant.name}`);
    escaped.push(mutant.name);
  }
}

if (escaped.length > 0) {
  console.error(`\n${escaped.length} mutant(s) survived:\n  - ${escaped.join('\n  - ')}`);
  process.exit(1);
}

console.log(`\nAll ${MUTANTS.length}/${MUTANTS.length} planted faults were caught.`);
