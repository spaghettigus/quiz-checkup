/**
 * Structural multiple-choice item flaws (Haladyna, Downing, & Rodriguez, 2002)
 * plus a whole-quiz longest-answer bias check.
 *
 * Every check reports findings and never blocks: the teacher decides what to revise.
 */

export type FlawKind =
  | 'malformed'
  | 'duplicate_option'
  | 'length_cue'
  | 'catch_all_option'
  | 'negative_stem'
  | 'template_leak';

export type McqItem = {
  readonly id: string;
  readonly stem: string;
  readonly options: readonly string[];
  /** Indices of the options marked correct. */
  readonly key: readonly number[];
};

export type Flaw = {
  readonly kind: FlawKind;
  readonly note: string;
};

export type LintOptions = {
  readonly ratio?: number;
  readonly minGap?: number;
};

export type LongestAnswerSummary = {
  readonly count: number;
  readonly total: number;
  readonly itemIds: readonly string[];
  readonly note: string;
};

const CATCH_ALL = new Set([
  'all of the above',
  'none of the above',
  'all of these',
  'none of these',
]);

const NEGATIVE_WORD = /(?<!\w)(?:not|except)(?!\w)/gi;
const PLACEHOLDER = /\{\{[^{}]*\}\}/;

/** Below five items, a streak of longest answers happens too often by chance. */
export const MIN_QUIZ_FOR_LENGTH_BIAS = 5;

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function malformationReason(item: McqItem): string {
  if (item.options.length < 2) return 'The item has fewer than two options.';
  if (item.options.some((opt) => opt.trim().length === 0)) return 'An option is blank.';
  if (item.key.length === 0) return 'No answer key is marked.';
  if (
    item.key.some((index) => !Number.isInteger(index) || index < 0 || index >= item.options.length)
  ) {
    return 'A key index is outside the options list.';
  }
  return '';
}

function isCatchAll(option: string): boolean {
  const text = option.trim().toLowerCase().replace(/\.$/, '');
  return CATCH_ALL.has(text);
}

/**
 * Reports every structural flaw that applies in deterministic FlawKind order.
 * A malformed item is reported alone.
 */
export function lintItem(item: McqItem, opts: LintOptions = {}): Flaw[] {
  const ratio = opts.ratio ?? 1.5;
  const minGap = opts.minGap ?? 10;
  if (!(ratio > 0) || minGap < 0) {
    throw new RangeError('ratio must be positive and minGap must not be negative');
  }

  const malformed = malformationReason(item);
  if (malformed) return [{ kind: 'malformed', note: malformed }];

  const flaws: Flaw[] = [];

  const firstSeen = new Map<string, number>();
  const repeats: number[] = [];
  for (const [index, option] of item.options.entries()) {
    const folded = option.trim().toLowerCase();
    if (firstSeen.has(folded)) repeats.push(index);
    else firstSeen.set(folded, index);
  }
  if (repeats.length > 0) {
    const labels = repeats.map((i) => String.fromCharCode(65 + i)).join(', ');
    flaws.push({
      kind: 'duplicate_option',
      note: `Option ${labels} repeats an earlier option.`,
    });
  }

  const correct = [...new Set(item.key)].sort((a, b) => a - b);
  const others = item.options.filter((_, i) => !correct.includes(i)).map((o) => o.trim());

  if (correct.length === 1 && others.length >= 2) {
    const keyIndex = correct[0] as number;
    const keyLen = codePointLength((item.options[keyIndex] as string).trim());
    const mean = others.reduce((sum, o) => sum + codePointLength(o), 0) / others.length;
    if (keyLen > ratio * mean && keyLen - mean > minGap) {
      flaws.push({
        kind: 'length_cue',
        note: `The correct option has ${keyLen} characters; the others average ${mean.toFixed(1)}.`,
      });
    }
  }

  const catchAllIndex = item.options.findIndex(isCatchAll);
  if (catchAllIndex >= 0) {
    const letter = String.fromCharCode(65 + catchAllIndex);
    flaws.push({
      kind: 'catch_all_option',
      note: `Option ${letter} uses a catch-all phrase ("${(item.options[catchAllIndex] as string).trim()}").`,
    });
  }

  let hasUnemphasizedNegative = false;
  NEGATIVE_WORD.lastIndex = 0;
  for (const match of item.stem.matchAll(NEGATIVE_WORD)) {
    const word = match[0];
    if (word !== word.toUpperCase()) {
      hasUnemphasizedNegative = true;
      break;
    }
  }
  if (hasUnemphasizedNegative) {
    flaws.push({
      kind: 'negative_stem',
      note: 'The stem contains "not" or "except" without ALL CAPS emphasis.',
    });
  }

  if ([item.stem, ...item.options].some((text) => PLACEHOLDER.test(text))) {
    flaws.push({
      kind: 'template_leak',
      note: 'An unfilled {{placeholder}} appears in the stem or options.',
    });
  }

  return flaws;
}

function answerIsUniquelyLongest(item: McqItem): boolean {
  const uniqueKey = [...new Set(item.key)];
  if (uniqueKey.length !== 1 || item.options.length < 2) return false;
  const keyIndex = uniqueKey[0] as number;
  if (keyIndex < 0 || keyIndex >= item.options.length) return false;
  const keyLen = codePointLength((item.options[keyIndex] as string).trim());
  const atLeastAsLong = item.options.filter((opt) => codePointLength(opt.trim()) >= keyLen).length;
  return atLeastAsLong === 1;
}

/**
 * Flags a whole quiz when at least half of five or more single-key multiple-choice items
 * have the right answer as the uniquely longest choice.
 */
export function longestAnswerNote(items: readonly McqItem[]): LongestAnswerSummary | null {
  const eligible = items.filter((item) => {
    if (item.options.length < 2 || item.options.some((opt) => opt.trim().length === 0)) {
      return false;
    }
    const uniqueKey = [...new Set(item.key)];
    if (uniqueKey.length !== 1) return false;
    const keyIndex = uniqueKey[0] as number;
    return Number.isInteger(keyIndex) && keyIndex >= 0 && keyIndex < item.options.length;
  });
  if (eligible.length < MIN_QUIZ_FOR_LENGTH_BIAS) return null;

  const flagged = eligible.filter(answerIsUniquelyLongest);
  if (flagged.length * 2 < eligible.length) return null;

  const itemIds = flagged.map((q) => q.id);
  return {
    count: flagged.length,
    total: eligible.length,
    itemIds,
    note:
      `In ${flagged.length} of ${eligible.length} multiple-choice questions the marked answer is ` +
      `the longest option, so a student can score well by picking the longest choice. ` +
      `Even out option lengths on ${itemIds.join(', ')}.`,
  };
}
