import { describe, expect, test } from 'vitest';
import { lintItem, longestAnswerNote, type McqItem } from '../../src/engine/index';

describe('itemFlaws: lintItem', () => {
  test('clean item reports zero flaws', () => {
    const item: McqItem = {
      id: 'Q1',
      stem: 'Which organelle synthesizes ATP during aerobic respiration?',
      options: ['Mitochondria', 'Chloroplasts', 'Ribosomes', 'Lysosomes'],
      key: [0],
    };
    expect(lintItem(item)).toEqual([]);
  });

  test('malformed item is reported alone without running secondary checks', () => {
    const item: McqItem = {
      id: 'Q1',
      stem: 'Which is not {{placeholder}}?',
      options: ['All of the above', ''],
      key: [0],
    };
    const flaws = lintItem(item);
    expect(flaws).toHaveLength(1);
    expect(flaws[0]?.kind).toBe('malformed');
  });

  test('catches duplicate options case-insensitively after trimming', () => {
    const flaws = lintItem({
      id: 'Q1',
      stem: 'Pick the prime number.',
      options: ['  Seven ', 'Four', 'seven', 'Nine'],
      key: [0],
    });
    expect(flaws.map((f) => f.kind)).toEqual(['duplicate_option']);
  });

  test('length_cue requires BOTH ratio and minGap (does not flag Yes/No or uniformly long choices)', () => {
    expect(
      lintItem({
        id: 'short',
        stem: 'Is zero even?',
        options: ['Yes, it is', 'No', 'Neither'],
        key: [0],
      }),
    ).toEqual([]);

    expect(
      lintItem({
        id: 'flagged',
        stem: 'Why did contour plowing help?',
        options: [
          'It slowed runoff across sloped fields so scarce rainwater soaked into the soil',
          'It raised wind speeds',
          'It drained rivers',
          'It cooled clouds',
        ],
        key: [0],
      }).map((f) => f.kind),
    ).toEqual(['length_cue']);
  });

  test('catches catch-all options with or without trailing period', () => {
    for (const phrase of [
      'All of the above',
      'None of the above.',
      'all of these',
      'NONE OF THESE.',
    ]) {
      const flaws = lintItem({
        id: 'Q1',
        stem: 'Which rock type forms from magma?',
        options: ['Igneous', 'Sedimentary', 'Metamorphic', phrase],
        key: [0],
      });
      expect(flaws.map((f) => f.kind)).toContain('catch_all_option');
    }
  });

  test('negative_stem allows ALL CAPS NOT/EXCEPT and flags lowercase', () => {
    expect(
      lintItem({
        id: 'caps',
        stem: 'Which of the following is NOT a noble gas?',
        options: ['Helium', 'Neon', 'Oxygen', 'Argon'],
        key: [2],
      }),
    ).toEqual([]);

    expect(
      lintItem({
        id: 'lower',
        stem: 'All of the following except one are mammals:',
        options: ['Whale', 'Bat', 'Shark', 'Otter'],
        key: [2],
      }).map((f) => f.kind),
    ).toEqual(['negative_stem']);
  });

  test('catches unfilled {{placeholder}} in stem or options', () => {
    const flaws = lintItem({
      id: 'Q1',
      stem: 'What happened in {{year}}?',
      options: ['Treaty signed', 'Border closed', 'Port built', 'Bridge opened'],
      key: [0],
    });
    expect(flaws.map((f) => f.kind)).toEqual(['template_leak']);
  });
});

describe('itemFlaws: longestAnswerNote', () => {
  const makeItem = (id: string, keyLongest: boolean): McqItem => ({
    id,
    stem: `Question ${id}`,
    options: keyLongest
      ? ['A distinctly longer correct answer option', 'Short A', 'Short B', 'Short C']
      : ['Short key', 'A distinctly longer distractor option', 'Short B', 'Short C'],
    key: [0],
  });

  test('returns null below five questions', () => {
    expect(
      longestAnswerNote([
        makeItem('Q1', true),
        makeItem('Q2', true),
        makeItem('Q3', true),
        makeItem('Q4', true),
      ]),
    ).toBeNull();
  });

  test('flags when at least half of five or more items have the key uniquely longest', () => {
    const items = [
      makeItem('Q1', true),
      makeItem('Q2', true),
      makeItem('Q3', true),
      makeItem('Q4', false),
      makeItem('Q5', false),
    ];
    const summary = longestAnswerNote(items);
    expect(summary).not.toBeNull();
    expect(summary?.count).toBe(3);
    expect(summary?.total).toBe(5);
    expect(summary?.itemIds).toEqual(['Q1', 'Q2', 'Q3']);
  });

  test('returns null when fewer than half have the key uniquely longest', () => {
    const items = [
      makeItem('Q1', true),
      makeItem('Q2', true),
      makeItem('Q3', false),
      makeItem('Q4', false),
      makeItem('Q5', false),
    ];
    expect(longestAnswerNote(items)).toBeNull();
  });
});
