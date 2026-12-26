import { describe, expect, test } from 'vitest';
import {
  ALGEBRA_SAMPLE,
  CLASS_CSV_SAMPLE,
  READING_SAMPLE,
  buildFixPrompt,
  buildLsat1000Csv,
  cronbachAlpha,
  itemAnalysis,
  lintItem,
  longestAnswerNote,
  mark,
  normalizeMathOperators,
  optionBreakdown,
  parseClassCsv,
  parseQuizText,
  verify,
  verifyClaim,
} from '../../src/engine/index';

describe('Before-Class sample parsing and end-to-end checks', () => {
  test('AI Algebra sample surfaces wrong key, second-correct option, verified items, and skipped radical', () => {
    const questions = parseQuizText(ALGEBRA_SAMPLE.quizText);
    expect(questions).toHaveLength(6);

    const verdicts = questions.map((q) =>
      q.mathClaim && q.key.length === 1
        ? verifyClaim({
            stem: q.stem,
            relation: q.mathClaim.relation,
            given: q.mathClaim.given,
            options: q.options,
            key: q.key[0] as number,
          })
        : null,
    );

    expect(verdicts[0]).toEqual({ status: 'rejected', reason: 'second_correct_option' });
    expect(verdicts[1]).toEqual({ status: 'rejected', reason: 'key_does_not_match' });
    expect(verdicts[2]).toEqual({ status: 'verified' });
    expect(verdicts[3]).toEqual({ status: 'verified' });
    expect(verdicts[4]).toEqual({ status: 'verified' });
    expect(verdicts[5]?.status).toBe('skipped');

    const prompt = buildFixPrompt(
      questions.map((q, idx) => ({
        id: q.id,
        stem: q.stem,
        flaws: lintItem(q),
        mathVerdict: verdicts[idx] ?? null,
        mathGiven: q.mathClaim?.given ?? null,
        quotes: [],
      })),
      longestAnswerNote(questions),
    );
    expect(prompt).toContain('Q1');
    expect(prompt).toContain('Q2');
    expect(prompt).not.toContain('Q3 (');
  });

  test('Reading Passage sample surfaces folded quote, ungrounded quote, all structural flaws, and length bias', () => {
    const questions = parseQuizText(READING_SAMPLE.quizText);
    expect(questions).toHaveLength(5);

    const q1Quotes = questions[0]!.quotes.map((qt) => verify(READING_SAMPLE.passageText, qt.quote));
    expect(q1Quotes[0]?.found).toBe(true);
    if (q1Quotes[0]?.found) expect(q1Quotes[0].matchedFolded).toBe(true);

    const q2Quotes = questions[1]!.quotes.map((qt) => verify(READING_SAMPLE.passageText, qt.quote));
    expect(q2Quotes[0]?.found).toBe(false);

    const q4Quotes = questions[3]!.quotes.map((qt) => verify(READING_SAMPLE.passageText, qt.quote));
    expect(q4Quotes[0]?.found).toBe(true);
    if (q4Quotes[0]?.found) expect(q4Quotes[0].matchedFolded).toBe(false);

    expect(lintItem(questions[1]!).map((f) => f.kind)).toContain('length_cue');
    expect(lintItem(questions[2]!).map((f) => f.kind)).toEqual(
      expect.arrayContaining(['catch_all_option', 'negative_stem']),
    );
    expect(lintItem(questions[3]!).map((f) => f.kind)).toContain('template_leak');
    expect(lintItem(questions[4]!).map((f) => f.kind)).toContain('duplicate_option');

    const bias = longestAnswerNote(questions);
    expect(bias).not.toBeNull();
    expect(bias!.count).toBeGreaterThanOrEqual(3);
  });
});

describe('After-Class CSV parser and PII stripping', () => {
  test('Biology CSV strips PII columns, detects KEY row, flags Q4 suspect key C, and improves alpha when fixed', () => {
    const parsed = parseClassCsv(CLASS_CSV_SAMPLE);
    expect(parsed.strippedColumns).toEqual(['Timestamp', 'Student Name', 'Email Address']);
    expect(parsed.keyDetected).toBe(true);
    expect(parsed.studentCount).toBe(30);
    expect(parsed.questionLabels).toHaveLength(10);

    const beforeStats = itemAnalysis(parsed.answers, parsed.key)!;
    const q4 = beforeStats[3]!;
    expect(q4.betterOption).not.toBeNull();
    expect(parsed.optionLabels[3]![q4.betterOption!]).toBe('C');

    const alphaBefore = cronbachAlpha(mark(parsed.answers, parsed.key))!;
    const fixedKey = parsed.key.map((k, idx) => (idx === 3 ? q4.betterOption! : k));
    const afterStats = itemAnalysis(parsed.answers, fixedKey)!;
    const alphaAfter = cronbachAlpha(mark(parsed.answers, fixedKey))!;

    expect(afterStats[3]!.betterOption).toBeNull();
    expect(alphaAfter).toBeGreaterThan(alphaBefore + 0.1);
  });

  test('LSAT-1000 CSV generator matches published Rizopoulos (2006) difficulties', () => {
    const parsed = parseClassCsv(buildLsat1000Csv());
    expect(parsed.strippedColumns).toEqual(['Respondent']);
    expect(parsed.studentCount).toBe(1000);
    expect(parsed.keyDetected).toBe(true);
    const stats = itemAnalysis(parsed.answers, parsed.key)!;
    expect(stats.map((s) => Number(s.difficulty.toFixed(3)))).toEqual([
      0.924, 0.709, 0.553, 0.763, 0.87,
    ]);
  });

  test('strips underscore LMS PII headers and detects KEY row past column 3', () => {
    const csv = [
      'timestamp,email_address,score,sis_user_id,student_name,Q1,Q2',
      '2026-10-14,t@example.edu,2,0,KEY,A,B',
      '2026-10-14,a@example.edu,2,101,Ada,A,B',
      '2026-10-14,b@example.edu,0,102,Ben,C,D',
    ].join('\n');
    const parsed = parseClassCsv(csv);
    expect(parsed.strippedColumns).toEqual([
      'timestamp',
      'email_address',
      'score',
      'sis_user_id',
      'student_name',
    ]);
    expect(parsed.keyDetected).toBe(true);
    expect(parsed.questionLabels).toEqual(['Q1', 'Q2']);
    expect(parsed.studentCount).toBe(2);
    expect(parsed.key.map((k, i) => parsed.optionLabels[i]![k])).toEqual(['A', 'B']);
  });

  test('preserves blank leading TSV column and quoted commas inside TSV headers', () => {
    const tsv = [
      '\t"Cells, part 1"\t"Mitosis, phase 2"',
      'KEY\tA\tB',
      'Ada\tA\tB',
      'Ben\tC\tB',
    ].join('\n');
    const parsed = parseClassCsv(tsv);
    expect(parsed.keyDetected).toBe(true);
    expect(parsed.questionLabels).toEqual(['Cells, part 1', 'Mitosis, phase 2']);
    expect(parsed.studentCount).toBe(2);
  });

  test('handles mid-cell double quotes, unclosed quote warnings, and modal fallback', () => {
    const withInches = [
      'Name,Pipe Size,Nail Size',
      'Ada,5" pipe,3" nail',
      'Ben,5" pipe,2" nail',
      'Cal,4" pipe,3" nail',
    ].join('\n');
    const parsed = parseClassCsv(withInches);
    expect(parsed.studentCount).toBe(3);
    expect(parsed.keyDetected).toBe(false);
    expect(parsed.warnings.some((w) => w.includes('No KEY row found'))).toBe(true);
    expect(parsed.optionLabels[0]).toContain('5" pipe');

    const unclosed = 'Name,Q1,Q2\nAda,"A,B\nBen,C,D\nCal,A,B';
    const warnParsed = parseClassCsv(unclosed);
    expect(warnParsed.warnings.some((w) => w.toLowerCase().includes('unclosed'))).toBe(true);
  });

  test('handles Google Forms [Score]/[Feedback], Canvas Student Analysis extras, and broad PII variants', () => {
    const googleForms = [
      'Timestamp,Email Address,Score,First and Last Name,Q1: Cell walls,Q1: Cell walls [Score],Q1: Cell walls [Feedback],Q2: ATP,Q2: ATP [Score],Q2: ATP [Feedback]',
      '2026-10-14,teacher@example.edu,2 / 2,KEY,A,1,,C,1,',
      '2026-10-14,maya@example.edu,2 / 2,Maya Lin,A,1,,C,1,',
      '2026-10-14,noah@example.edu,1 / 2,Noah Brooks,B,0,Try again,C,1,',
    ].join('\n');
    const gf = parseClassCsv(googleForms);
    expect(gf.keyDetected).toBe(true);
    expect(gf.questionLabels).toEqual(['Q1: Cell walls', 'Q2: ATP']);
    expect(gf.studentCount).toBe(2);

    const canvasExport = [
      'name,id,sis_id,section,section_id,section_sis_id,submitted,attempt,101: Mitosis,1,102: Osmosis,1,n correct,n incorrect,score',
      'KEY,0,0,Sec 1,10,S1,2026-10-14,1,A,1,D,1,2,0,2',
      'Ada Lovelace,1,S101,Sec 1,10,S1,2026-10-14,1,A,1,D,1,2,0,2',
      'Grace Hopper,2,S102,Sec 1,10,S1,2026-10-14,1,B,0,D,1,1,1,1',
    ].join('\n');
    const cv = parseClassCsv(canvasExport);
    expect(cv.keyDetected).toBe(true);
    expect(cv.questionLabels).toEqual(['101: Mitosis', '102: Osmosis']);
    expect(cv.studentCount).toBe(2);

    const nameVariants = [
      '"Name (First, Last)",Student Name:,Custom Tag,Q1,Q2',
      'KEY,KEY,meta,A,B',
      'Ada,Ada,x,A,B',
      'Ben,Ben,y,C,D',
    ].join('\n');
    const nv = parseClassCsv(nameVariants, { ignoredColumns: new Set([2]) });
    expect(nv.strippedColumns).toEqual(['Name (First, Last)', 'Student Name:', 'Custom Tag']);
    expect(nv.questionLabels).toEqual(['Q1', 'Q2']);
  });
});

describe('Quiz parser, math edge cases, and item-analysis degenerate inputs', () => {
  test('parses multi-key "and", bolded keys, blank line before Answer/Claim, *A), and ignores bold/italic false keys', () => {
    const text = `1. Select the two prime numbers.
A) 4
B) 5
C) 7
D) 9

Answer: B and C

2. Which answer is bolded?
A) Alpha
B) Beta
Answer: **B**

3. Explain the cause.
*A) The primary cause is **erosion**
B) It depends on *3x*
C) Wind

4. Which number is prime?
A) 4
B) 7
Answer: B, a prime`;
    const qs = parseQuizText(text);
    expect(qs).toHaveLength(4);
    expect(qs[0]!.key).toEqual([1, 2]);
    expect(qs[1]!.key).toEqual([1]);
    expect(qs[2]!.key).toEqual([0]);
    expect(qs[2]!.options[0]).toBe('The primary cause is erosion');
    expect(qs[2]!.options[1]).toBe('It depends on *3x*');
    expect(qs[3]!.key).toEqual([1]);
  });

  test('normalizes Unicode math operators and avoids false math claims on prose year ranges', () => {
    const quiz = `1. Solve for x: 2x − 4 = 10
A) x = 7 *
B) x = 3

2. Did enrollment rise between 2020-2024?
A) True *
B) False`;
    const qs = parseQuizText(quiz);
    expect(qs).toHaveLength(2);
    expect(qs[0]!.mathClaim).toEqual({
      relation: 'solution',
      given: '2x - 4 = 10',
      source: 'detected',
    });
    const verdict = verifyClaim({
      stem: normalizeMathOperators(qs[0]!.stem),
      relation: qs[0]!.mathClaim!.relation,
      given: normalizeMathOperators(qs[0]!.mathClaim!.given),
      options: qs[0]!.options.map(normalizeMathOperators),
      key: 0,
    });
    expect(verdict).toEqual({ status: 'verified' });
    expect(qs[1]!.mathClaim).toBeNull();
  });

  test('skips conditional, function-notation, absolute-value, and word-problem stems instead of falsely rejecting valid keys', () => {
    const tricky = `1. If x = 4, what is 2x + 3?
A) 11 *
B) 9

2. If f(x) = x^2 + 1, what is f(3)?
A) 10 *
B) 7

3. Evaluate |3 - 8|.
A) 5 *
B) -5

4. A train travels 2x + 5 miles in 3 hours. Find 2x + 5.
A) 11 *
B) 9

5. Evaluate f(x + 1).
A) 10 *
B) 5`;
    const qs = parseQuizText(tricky);
    expect(qs).toHaveLength(5);
    for (const q of qs) {
      expect(q.mathClaim).toBeNull();
    }
  });

  test('optionBreakdown upper/lower split is invariant to student row order', () => {
    const answers = [
      [0, 0, 0],
      [0, 1, 0],
      [1, 0, 1],
      [1, 1, 0],
      [2, 1, 1],
      [2, 1, 1],
    ];
    const reversed = [...answers].reverse();
    const key = [0, 0, 0];
    expect(optionBreakdown(answers, key, 0, 3)).toEqual(optionBreakdown(reversed, key, 0, 3));
  });

  test('guards intermediate polynomial power growth, clean fixPrompt, and degenerate itemAnalysis', () => {
    const huge = verifyClaim({
      relation: 'equivalent',
      given: '(1000000000000000000000000000000*x + 1000000000000000000000000000000*y)^16',
      options: ['x', 'y'],
      key: 0,
    });
    expect(huge.status).toBe('skipped');

    expect(buildFixPrompt([], null)).toContain('No automated fixes needed');
    expect(itemAnalysis([[0, 1]], [0, 1])).toBeNull();
    expect(itemAnalysis([[0], [1]], [0])).toBeNull();
    expect(itemAnalysis([[0, 1], [0]], [0, 1])).toBeNull();
    expect(
      cronbachAlpha([
        [1, 1],
        [1, 1],
      ]),
    ).toBeNull();

    const dupKeyBias = longestAnswerNote(
      Array.from({ length: 5 }, (_, i) => ({
        id: `Q${i + 1}`,
        stem: 'Pick one',
        options: ['a', 'much longer correct answer'],
        key: [1, 1],
      })),
    );
    expect(dupKeyBias).not.toBeNull();
    expect(dupKeyBias!.count).toBe(5);
  });
});
