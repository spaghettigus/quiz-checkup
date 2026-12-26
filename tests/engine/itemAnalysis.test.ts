import { describe, expect, test } from 'vitest';
import {
  cronbachAlpha,
  itemAnalysis,
  mark,
  optionBreakdown,
  type ItemStats,
} from '../../src/engine/index';

// Published 5-item, 1,000-student LSAT table from Rizopoulos (2006, pp. 5-6)
const LSAT_PATTERNS: Record<string, number> = {
  '00000': 3,
  '00001': 6,
  '00010': 2,
  '00011': 11,
  '00100': 1,
  '00101': 1,
  '00110': 3,
  '00111': 4,
  '01000': 1,
  '01001': 8,
  '01011': 16,
  '01101': 3,
  '01110': 2,
  '01111': 15,
  '10000': 10,
  '10001': 29,
  '10010': 14,
  '10011': 81,
  '10100': 3,
  '10101': 28,
  '10110': 15,
  '10111': 80,
  '11000': 16,
  '11001': 56,
  '11010': 21,
  '11011': 173,
  '11100': 11,
  '11101': 61,
  '11110': 28,
  '11111': 298,
};

const LSAT_SCORES: number[][] = [];
for (const [pattern, count] of Object.entries(LSAT_PATTERNS)) {
  const row = pattern.split('').map(Number);
  for (let i = 0; i < count; i++) LSAT_SCORES.push(row);
}
const LSAT_KEY = [1, 1, 1, 1, 1];
const PRINTED_DIFFICULTY = [0.924, 0.709, 0.553, 0.763, 0.87];
const PRINTED_TOTALS = [3, 20, 85, 237, 357, 298];
const PRINTED_CORRELATION = [0.362, 0.566, 0.618, 0.534, 0.435];

const RIGHT = [0, 0] as const;
const WRONG = [1, 1] as const;

function firstQuestion(
  ...rows: readonly (readonly [number | null, readonly number[]])[]
): ItemStats {
  const items = itemAnalysis(
    rows.map(([choice, rest]) => [choice, ...rest]),
    [0, 0, 0],
  );
  if (!items?.[0]) throw new Error('Expected itemAnalysis result');
  return items[0];
}

describe('itemAnalysis against Rizopoulos (2006) LSAT-1000', () => {
  test('difficulty and total score distribution match published figures', () => {
    const items = itemAnalysis(LSAT_SCORES, LSAT_KEY);
    expect(items).not.toBeNull();
    expect(items!.map((item) => Number(item.difficulty.toFixed(3)))).toEqual(PRINTED_DIFFICULTY);
    expect(items!.every((item) => item.betterOption === null)).toBe(true);

    const totals = LSAT_SCORES.map((row) => row.reduce((a, b) => a + b, 0));
    const counts = Array.from({ length: 6 }, (_, s) => totals.filter((t) => t === s).length);
    expect(counts).toEqual(PRINTED_TOTALS);
  });

  test('uncorrected discrimination matches published correlations', () => {
    const items = itemAnalysis(LSAT_SCORES, LSAT_KEY, { corrected: false });
    expect(items).not.toBeNull();
    const n = LSAT_SCORES.length;
    const adjusted = items!.map((item) =>
      Number(((item.discrimination ?? 0) * Math.sqrt((n - 1) / n)).toFixed(3)),
    );
    expect(adjusted).toEqual(PRINTED_CORRELATION);
  });

  test('Cronbach alpha matches calculation from published totals and difficulties', () => {
    const n = PRINTED_TOTALS.reduce((a, b) => a + b, 0);
    const mean = PRINTED_TOTALS.reduce((sum, c, score) => sum + score * c, 0) / n;
    const totalVar = PRINTED_TOTALS.reduce((sum, c, score) => sum + c * (score - mean) ** 2, 0) / n;
    const itemVarSum = PRINTED_DIFFICULTY.reduce((sum, p) => sum + p * (1 - p), 0);
    const expected = (5 / 4) * (1 - itemVarSum / totalVar);
    expect(cronbachAlpha(LSAT_SCORES)).toBeCloseTo(expected, 10);
  });

  test('corrected discrimination removes item-in-total inflation', () => {
    const corrected = itemAnalysis(LSAT_SCORES, LSAT_KEY)!;
    const uncorrected = itemAnalysis(LSAT_SCORES, LSAT_KEY, { corrected: false })!;
    for (let i = 0; i < corrected.length; i++) {
      expect(corrected[i]!.discrimination!).toBeLessThan(0.2);
      expect(uncorrected[i]!.discrimination!).toBeGreaterThan(0.2);
    }
  });
});

describe('itemAnalysis betterOption and edge rules', () => {
  test('strong students agreeing on another option flags that option', () => {
    const res = firstQuestion([2, RIGHT], [2, RIGHT], [2, RIGHT], [0, WRONG], [1, WRONG]);
    expect(res.betterOption).toBe(2);
  });

  test('popular distractor chosen only by weaker students is NOT flagged', () => {
    const res = firstQuestion([0, RIGHT], [0, RIGHT], [3, WRONG], [3, WRONG], [3, WRONG]);
    expect(res.betterOption).toBeNull();
  });

  test('option no more popular than the key is not flagged', () => {
    const res = firstQuestion([2, RIGHT], [2, RIGHT], [0, WRONG], [0, WRONG]);
    expect(res.discrimination).toBeCloseTo(-1, 10);
    expect(res.betterOption).toBeNull();
  });

  test('skip is marked wrong and never reported as betterOption', () => {
    const res = firstQuestion([null, RIGHT], [null, RIGHT], [null, RIGHT], [0, WRONG]);
    expect(res.difficulty).toBe(0.25);
    expect(res.betterOption).toBeNull();
  });

  test('tie-breakers: popularity -> correlation -> lowest index', () => {
    const byPop = firstQuestion(
      [1, RIGHT],
      [1, RIGHT],
      [1, WRONG],
      [3, RIGHT],
      [3, RIGHT],
      [0, WRONG],
    );
    expect(byPop.betterOption).toBe(1);

    const byCorr = firstQuestion([1, RIGHT], [1, WRONG], [3, RIGHT], [3, RIGHT], [0, WRONG]);
    expect(byCorr.betterOption).toBe(3);

    const byIndex = firstQuestion([2, RIGHT], [2, WRONG], [1, RIGHT], [1, WRONG], [0, WRONG]);
    expect(byIndex.betterOption).toBe(1);
  });

  test('alpha handles multi-point scales and goes negative when an item is reversed', () => {
    const answers = [
      [1, 2, 1],
      [2, 2, 3],
      [4, 3, 4],
      [5, 5, 4],
    ];
    expect(cronbachAlpha(answers)).toBeCloseTo(1.5 * (1 - 5.5 / 14.5), 10);
    const reversed = answers.map(([first, ...rest]) => [6 - (first as number), ...rest]);
    expect(cronbachAlpha(reversed)!).toBeLessThan(0);
  });

  test('mark rejects mismatched key length and optionBreakdown splits top/bottom halves', () => {
    expect(() => mark([[0, 1]], [0])).toThrow(RangeError);
    const splits = optionBreakdown(
      [
        [2, 0, 0],
        [2, 0, 0],
        [0, 1, 1],
        [1, 1, 1],
      ],
      [0, 0, 0],
      0,
      3,
    );
    expect(splits.find((s) => s.option === 2)?.topHalf).toBe(2);
    expect(splits.find((s) => s.option === 2)?.bottomHalf).toBe(0);
  });
});
