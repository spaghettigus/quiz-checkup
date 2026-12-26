/**
 * Classical test theory item analysis: difficulty, corrected item-total discrimination,
 * suspect answer-key detection (`betterOption`), and Cronbach's alpha (Cronbach, 1951).
 *
 * Verified against published LSAT-1000 figures from Rizopoulos (2006).
 */

/** One row per student, one column per question: chosen option index, or null for a skip. */
export type Answers = readonly (readonly (number | null)[])[];

export type ItemStats = {
  /** Proportion of students answering correctly (0..1). Higher = easier. */
  readonly difficulty: number;
  /** Point-biserial correlation with rest-of-quiz total (or full total if corrected=false). */
  readonly discrimination: number | null;
  /** Option index that outperformed the marked key in popularity AND strong-student fit, if any. */
  readonly betterOption: number | null;
};

export type OptionSplit = {
  readonly option: number;
  readonly total: number;
  readonly topHalf: number;
  readonly bottomHalf: number;
  readonly correlation: number | null;
};

function isTable(rows: readonly (readonly unknown[])[]): boolean {
  if (rows.length < 2) return false;
  const first = rows[0];
  if (first === undefined || first.length < 2) return false;
  const width = first.length;
  return rows.every((row) => row.length === width);
}

/** Variance times n^2 as an exact integer. */
function spread(values: readonly number[]): number {
  let sum = 0;
  let sumSq = 0;
  for (const v of values) {
    sum += v;
    sumSq += v * v;
  }
  return values.length * sumSq - sum * sum;
}

function correlation(x: readonly number[], y: readonly number[]): number | null {
  const denom = spread(x) * spread(y);
  if (denom === 0) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] as number;
    const b = y[i] as number;
    sumX += a;
    sumY += b;
    sumXY += a * b;
  }
  const num = x.length * sumXY - sumX * sumY;
  return num / Math.sqrt(denom);
}

/** Converts choice matrix + answer key into a 1/0 scored table. Skips score 0. */
export function mark(answers: Answers, key: readonly number[]): number[][] {
  return answers.map((row, rowIndex) => {
    if (row.length !== key.length) {
      throw new RangeError(
        `Row ${rowIndex} has ${row.length} answers, expected ${key.length} to match the key.`,
      );
    }
    return row.map((chosen, col) => (chosen === key[col] ? 1 : 0));
  });
}

function findBetterOption(
  chosen: readonly (number | null)[],
  key: number,
  rest: readonly number[],
): number | null {
  const fit = (option: number): number | null =>
    correlation(
      chosen.map((choice) => (choice === option ? 1 : 0)),
      rest,
    );

  const counts = new Map<number, number>();
  for (const choice of chosen) {
    if (choice !== null) counts.set(choice, (counts.get(choice) ?? 0) + 1);
  }

  const keyCount = counts.get(key) ?? 0;
  const keyFit = fit(key);

  let best: { count: number; optionFit: number; option: number } | null = null;
  for (const [option, count] of counts.entries()) {
    const optionFit = fit(option) ?? 0.0;
    if (count > keyCount && (keyFit === null || optionFit >= keyFit)) {
      if (
        best === null ||
        count > best.count ||
        (count === best.count && optionFit > best.optionFit) ||
        (count === best.count && optionFit === best.optionFit && option < best.option)
      ) {
        best = { count, optionFit, option };
      }
    }
  }
  return best === null ? null : best.option;
}

/**
 * Computes difficulty, discrimination, and suspect-key `betterOption` for each question.
 * Returns null if there are fewer than 2 students, fewer than 2 questions, uneven rows,
 * or key length mismatch.
 */
export function itemAnalysis(
  answers: Answers,
  key: readonly number[],
  options: { readonly corrected?: boolean } = {},
): ItemStats[] | null {
  const corrected = options.corrected ?? true;
  if (!isTable(answers) || (answers[0] as readonly (number | null)[]).length !== key.length) {
    return null;
  }

  const scores = mark(answers, key);
  const totals = scores.map((row) => row.reduce((sum, v) => sum + v, 0));

  return key.map((right, question) => {
    const chosen = answers.map((row) => row[question] ?? null);
    const marks = scores.map((row) => row[question] as number);
    const rest = totals.map((total, idx) => total - (marks[idx] as number));
    const rightCount = marks.reduce((sum, v) => sum + v, 0);
    return {
      difficulty: rightCount / marks.length,
      discrimination: correlation(marks, corrected ? rest : totals),
      betterOption: findBetterOption(chosen, right, rest),
    };
  });
}

/**
 * Computes Cronbach's alpha internal consistency for an integer score table (0/1 quizzes
 * or multi-point survey scales). Returns null when undefined.
 */
export function cronbachAlpha(scores: readonly (readonly number[])[]): number | null {
  if (!isTable(scores)) return null;
  const totals = scores.map((row) => row.reduce((sum, v) => sum + v, 0));
  const totalSpread = spread(totals);
  if (totalSpread === 0) return null;

  const k = (scores[0] as readonly number[]).length;
  let itemSpreadSum = 0;
  for (let col = 0; col < k; col++) {
    itemSpreadSum += spread(scores.map((row) => row[col] as number));
  }
  return (k * (totalSpread - itemSpreadSum)) / ((k - 1) * totalSpread);
}

/**
 * Per-option pick breakdown split between the stronger half and weaker half of the class
 * (ranked by rest-of-quiz score) so an educator can see why a distractor or suspect key stood out.
 */
export function optionBreakdown(
  answers: Answers,
  key: readonly number[],
  questionIndex: number,
  optionCount?: number,
): OptionSplit[] {
  if (
    !isTable(answers) ||
    (answers[0] as readonly (number | null)[]).length !== key.length ||
    questionIndex < 0 ||
    questionIndex >= key.length
  ) {
    return [];
  }
  const scores = mark(answers, key);
  const totals = scores.map((row) => row.reduce((sum, v) => sum + v, 0));
  const chosen = answers.map((row) => row[questionIndex] ?? null);
  const rest = totals.map((total, idx) => total - (scores[idx]?.[questionIndex] ?? 0));

  // Choose a score cutoff between distinct rest-of-quiz totals closest to n/2 without
  // splitting tied students across halves, so results never depend on CSV row order.
  const distinctDesc = [...new Set(rest)].sort((a, b) => b - a);
  let cutoff = distinctDesc[0] ?? 0;
  if (distinctDesc.length > 1) {
    const target = rest.length / 2;
    let bestDiff = Infinity;
    let running = 0;
    for (let i = 0; i < distinctDesc.length - 1; i++) {
      const scoreVal = distinctDesc[i] as number;
      running += rest.filter((r) => r === scoreVal).length;
      const diff = Math.abs(running - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        cutoff = scoreVal;
      }
    }
  }
  const topSet = new Set(
    rest.map((score, idx) => (score >= cutoff ? idx : -1)).filter((idx) => idx >= 0),
  );

  let maxOpt = Math.max(key[questionIndex] ?? 0, (optionCount ?? 0) - 1);
  for (const c of chosen) {
    if (c !== null && c > maxOpt) maxOpt = c;
  }

  const splits: OptionSplit[] = [];
  for (let option = 0; option <= maxOpt; option++) {
    let total = 0;
    let topHalf = 0;
    let bottomHalf = 0;
    for (let i = 0; i < chosen.length; i++) {
      if (chosen[i] === option) {
        total++;
        if (topSet.has(i)) topHalf++;
        else bottomHalf++;
      }
    }
    const corr = correlation(
      chosen.map((c) => (c === option ? 1 : 0)),
      rest,
    );
    splits.push({ option, total, topHalf, bottomHalf, correlation: corr });
  }
  return splits;
}
