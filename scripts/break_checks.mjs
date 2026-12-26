/**
 * Mutation check ("break it on purpose"):
 * 1. Verifies the unmodified Vitest suite passes first (baseline).
 * 2. Plants one deliberate fault at a time across every engine module and confirms Vitest fails.
 * 3. Restores every modified file with SHA-256 verification, including on SIGINT/SIGTERM.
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
    find: 'const autoIgnored = isPiiOrMetaHeader(title) || autoBlank;',
    replace: 'const autoIgnored = autoBlank; // MUTANT: keep PII columns',
  },
  {
    name: 'quizParser: drop unsupported-stem guard on conditional/abs stems',
    file: 'src/engine/quizParser.ts',
    find: 'if (UNSUPPORTED_STEM_SIGNAL.test(cleaned) || FUNCTION_CALL_NOTATION.test(cleaned)) {',
    replace: 'if (false && UNSUPPORTED_STEM_SIGNAL.test(cleaned)) {',
  },
];

const hash = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

let activeBackup = null;
function restoreActive() {
  if (!activeBackup) return;
  const { fullPath, original, originalHash } = activeBackup;
  activeBackup = null;
  writeFileSync(fullPath, original, 'utf8');
  if (hash(readFileSync(fullPath, 'utf8')) !== originalHash) {
    console.error(`FATAL: failed to restore ${fullPath}`);
    process.exit(2);
  }
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    restoreActive();
    process.exit(130);
  });
}

// 1. Baseline check: unmodified suite MUST pass before mutating anything.
try {
  execFileSync('npx', ['vitest', 'run'], { cwd: ROOT, stdio: 'pipe' });
} catch (err) {
  console.error('BASELINE FAILED: unmodified test suite must pass before planting faults.');
  if (err && typeof err === 'object' && 'stdout' in err) {
    process.stderr.write(String(err.stdout));
  }
  process.exit(2);
}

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
    activeBackup = { fullPath, original, originalHash };
    writeFileSync(fullPath, mutated, 'utf8');
    execFileSync('npx', ['vitest', 'run', '--bail', '1'], {
      cwd: ROOT,
      stdio: 'pipe',
    });
    caught = false;
  } catch {
    caught = true;
  } finally {
    restoreActive();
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

console.log(
  `\nBaseline passed. All ${MUTANTS.length}/${MUTANTS.length} planted faults were caught.`,
);
