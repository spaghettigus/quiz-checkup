import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  check,
  resolve,
  sha256Hex,
  verify,
  verifyClaim,
  type Limits,
  type Relation,
  type Target,
} from '../../src/engine/index';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type VectorCase = { id: string; op: string; input: JsonObject; expected: JsonObject };

function loadVectors(name: string): VectorCase[] {
  const path = fileURLToPath(new URL(`../vectors/${name}.json`, import.meta.url));
  const raw = JSON.parse(readFileSync(path, 'utf8')) as { cases: VectorCase[] };
  return raw.cases;
}

const LIMIT_KEYS: Record<string, keyof Limits> = {
  max_input_chars: 'maxInputChars',
  max_depth: 'maxDepth',
  max_exponent: 'maxExponent',
  max_number_bits: 'maxNumberBits',
  max_variables: 'maxVariables',
  max_degree: 'maxDegree',
  max_terms: 'maxTerms',
};

function parseLimits(value: Json | undefined): Partial<Limits> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: { -readonly [K in keyof Limits]?: number } = {};
  for (const [key, val] of Object.entries(value)) {
    const mapped = LIMIT_KEYS[key];
    if (!mapped || typeof val !== 'number') throw new Error(`Bad limit ${key}`);
    out[mapped] = val;
  }
  return out;
}

describe('pure-TS sha256Hex matches Node crypto', () => {
  test.each([
    '',
    'abc',
    'The quick brown fox jumps over the lazy dog',
    'a'.repeat(55),
    'a'.repeat(56),
    'a'.repeat(64),
    'a'.repeat(500),
    '“black blizzards” — café 🎲🌍',
  ])('hashes %j identically', (text) => {
    const expected = createHash('sha256').update(text, 'utf8').digest('hex');
    expect(sha256Hex(text)).toBe(expected);
  });
});

describe('vectors: math_verify', () => {
  const cases = loadVectors('math_verify');

  test('loads non-empty unique vector set', () => {
    expect(cases.length).toBeGreaterThan(100);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  test.each(cases.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const i = c.input;
    if (c.op === 'check') {
      const actual = check(
        i['relation'] as Relation,
        i['given'] as string,
        i['option'] as string,
        parseLimits(i['limits']),
      );
      expect(actual).toEqual(c.expected);
    } else if (c.op === 'verify_claim') {
      const stem = i['stem'];
      const actual = verifyClaim({
        ...(typeof stem === 'string' ? { stem } : {}),
        relation: i['relation'] as Relation,
        given: i['given'] as string,
        options: i['options'] as string[],
        key: i['key'] as number,
        limits: parseLimits(i['limits']),
      });
      expect(actual).toEqual(c.expected);
    } else {
      throw new Error(`Unknown math_verify op: ${c.op}`);
    }
  });
});

describe('vectors: grounding', () => {
  const cases = loadVectors('grounding');

  test('loads non-empty unique vector set', () => {
    expect(cases.length).toBeGreaterThan(30);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  test.each(cases.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const i = c.input;
    if (c.op === 'verify') {
      const r = verify(i['source'] as string, i['quote'] as string);
      const actual = !r.found
        ? { found: false }
        : {
            found: true,
            start: r.start,
            end: r.end,
            slice: r.slice,
            matched_folded: r.matchedFolded,
            occurrences: r.occurrences,
          };
      expect(actual).toEqual(c.expected);
    } else if (c.op === 'resolve') {
      const targets: Target[] = (i['targets'] as JsonObject[]).map((t) =>
        t['occurrence'] === undefined
          ? { quote: t['quote'] as string }
          : { quote: t['quote'] as string, occurrence: t['occurrence'] as number },
      );
      const limitsRaw = (i['limits'] ?? {}) as JsonObject;
      const r = resolve(i['source'] as string, targets, {
        ...(typeof limitsRaw['max_words'] === 'number' ? { maxWords: limitsRaw['max_words'] } : {}),
        ...(typeof limitsRaw['max_targets'] === 'number'
          ? { maxTargets: limitsRaw['max_targets'] }
          : {}),
      });
      const actual = {
        content_hash: r.contentHash,
        anchors: r.anchors.map((a) => ({
          target: a.target,
          start: a.start,
          end: a.end,
          slice: a.slice,
          matched_folded: a.matchedFolded,
        })),
        dropped: r.dropped.map((d) => ({ target: d.target, reason: d.reason })),
      };
      expect(actual).toEqual(c.expected);
    } else {
      throw new Error(`Unknown grounding op: ${c.op}`);
    }
  });
});
