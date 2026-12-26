/**
 * Forgiving plain-text multiple-choice quiz parser with inline quote extraction
 * and conservative math-claim detection.
 */
import type { Relation } from './mathVerify/index';

export type DetectedMathClaim = {
  readonly relation: Relation;
  readonly given: string;
  readonly source: 'explicit' | 'detected';
};

export type ExtractedQuote = {
  readonly quote: string;
  readonly location: string;
};

export type ParsedQuestion = {
  readonly id: string;
  readonly number: number;
  readonly stem: string;
  readonly options: readonly string[];
  readonly key: readonly number[];
  readonly quotes: readonly ExtractedQuote[];
  readonly mathClaim: DetectedMathClaim | null;
};

const QUESTION_START = /^(?:Q(?:uestion)?\s*)?(\d+)[.):]\s*(.+)$/i;
const OPTION_LINE =
  /^\s*(?:[-*•]\s*)?(?:\[(x|X| )\]\s*)?(?:\(([A-Ha-h])\)|([A-Ha-h])[.):])\s*(.+)$/;
const LEADING_STAR_BEFORE_LETTER = /^\s*\*(?!\*)\s*(?:\([A-Ha-h]\)|[A-Ha-h][.):])/;
const ANSWER_LINE = /^(?:Answer|Correct(?:\s+Answer)?|Key)\s*[:\-]\s*(.+)$/i;
const CLAIM_LINE =
  /^(?:Claim|Math)\s*[:\-]\s*(value|equivalent|reduced|factored|solution)\s+(.+)$/i;

const TRAILING_TAG = /\s*(?:\((?:correct|answer|key)\)|\[(?:correct|answer|key)\]|[✓✔])\s*$/i;
const PURE_LETTER_LIST =
  /^(?:\(?[A-Ha-h]\)?[.)]?)(?:\s*(?:,|;|&|\/|\band\b)\s*\(?[A-Ha-h]\)?[.)]?)*$/i;

function stripBold(text: string): string {
  return text.replace(/\*\*([^*\n]+)\*\*/g, '$1').trim();
}

/** Normalizes typographic math operators (−, ×, ÷) to ASCII (-, *, /). */
export function normalizeMathOperators(text: string): string {
  return text
    .replace(/\u2212/g, '-')
    .replace(/\u00d7/g, '*')
    .replace(/\u00f7/g, '/');
}

function stripInlineStarMarker(rawOptionText: string): { text: string; markedByStar: boolean } {
  // Trailing single '*' preceded by whitespace (e.g. "7/8 *", "6*sqrt(2) *").
  // Per CommonMark, whitespace before '*' can never close an emphasis span, and '**' is excluded.
  if (/\s+\*(?!\*)\s*$/.test(rawOptionText)) {
    return { text: rawOptionText.replace(/\s+\*(?!\*)\s*$/, '').trim(), markedByStar: true };
  }

  // Leading single '*' (e.g. "* 7/8" or "*7/8") that is not a paired italic span like "*3x*"
  if (/^\*(?!\*)/.test(rawOptionText)) {
    const isPairedItalic = /^\*[^*\s](?:[^*\n]*[^*\s])?\*/.test(rawOptionText);
    if (!isPairedItalic) {
      return { text: rawOptionText.slice(1).trim(), markedByStar: true };
    }
  }

  return { text: rawOptionText, markedByStar: false };
}

function parseAnswerLetters(raw: string, options: readonly string[]): number[] {
  const cleaned = stripBold(raw);
  const found: number[] = [];

  // Pure single or multi-letter list: "B", "(B)", "A, C", "B and C", "A & D"
  if (PURE_LETTER_LIST.test(cleaned)) {
    const tokens = cleaned.split(/(?:[,;&/]+|\band\b|\s+)/i).filter(Boolean);
    for (const token of tokens) {
      const m = /^\(?([A-Ha-h])\)?[.)]?$/.exec(token);
      if (m?.[1]) {
        const idx = m[1].toUpperCase().charCodeAt(0) - 65;
        if (idx >= 0 && idx < options.length && !found.includes(idx)) found.push(idx);
      }
    }
    if (found.length > 0) return found;
  }

  // Leading answer letter followed by explanation: "B) x = 4", "B, a prime", "B - explanation"
  const leadLetter = /^(?:\(([A-Ha-h])\)|([A-Ha-h])(?:[.)\s,:\-]|$))/.exec(cleaned);
  if (leadLetter) {
    const letter = (leadLetter[1] ?? leadLetter[2] ?? '').toUpperCase();
    const idx = letter.charCodeAt(0) - 65;
    if (idx >= 0 && idx < options.length) return [idx];
  }

  // Fallback: exact trimmed option text match
  const lower = cleaned.toLowerCase();
  const exactIdx = options.findIndex((opt) => opt.trim().toLowerCase() === lower);
  if (exactIdx >= 0) return [exactIdx];

  return [];
}

/** Extracts quoted prose snippets (>= 2 words or >= 12 chars) for source grounding checks. */
export function extractQuotes(stem: string, options: readonly string[]): ExtractedQuote[] {
  const results: ExtractedQuote[] = [];
  const seen = new Set<string>();
  const pattern = /(?:"([^"\n]{8,})"|\u201c([^\u201d\n]{8,})\u201d)/g;

  const scan = (text: string, location: string): void => {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const candidate = (match[1] ?? match[2] ?? '').trim();
      const words = candidate.split(/\s+/).filter(Boolean);
      if (words.length < 2 && candidate.length < 12) continue;
      const dedupeKey = `${location}::${candidate}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        results.push({ quote: candidate, location });
      }
    }
  };

  scan(stem, 'Stem');
  options.forEach((opt, i) => scan(opt, `Option ${String.fromCharCode(65 + i)}`));
  return results;
}

const MATH_EXPR_CORE = /[0-9a-zA-Z()^*/+\-. ]+/g;

function normalizeMathSnippet(raw: string): string {
  return normalizeMathOperators(raw)
    .trim()
    .replace(/[?.!,;:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMathFragment(stem: string, wantEquation: boolean): string | null {
  const cleaned = normalizeMathOperators(stem);

  if (wantEquation) {
    const eq = /([0-9a-z()^*/+\-. ]+\s*=\s*[0-9a-z()^*/+\-. ]+)/i.exec(cleaned);
    if (!eq?.[1]) return null;
    const candidate = normalizeMathSnippet(eq[1]);
    const trimmedLhs = candidate.replace(/^(?:[a-z]{2,}\s+)+/i, '').trim();
    const parts = trimmedLhs.split('=').map((p) => p.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const rhs = parts[1].replace(/\s+[a-z]{2,}.*$/i, '').trim();
    if (!rhs) return null;
    const eqCandidate = `${parts[0]} = ${rhs}`;
    if (!/[0-9a-z]/i.test(parts[0]) || !/[0-9a-z]/i.test(rhs)) return null;
    if (/[A-Z]/.test(eqCandidate)) return null;
    return eqCandidate;
  }

  const afterColon = /:\s*([^\n?]+)$/.exec(cleaned);
  if (afterColon?.[1]) {
    const direct = normalizeMathSnippet(afterColon[1]);
    if (/^[0-9a-z()^*/+\-. ]+$/.test(direct) && /[0-9+\-*/^]/.test(direct)) {
      return direct;
    }
  }

  let best: string | null = null;
  MATH_EXPR_CORE.lastIndex = 0;
  for (const match of cleaned.matchAll(MATH_EXPR_CORE)) {
    let candidate = normalizeMathSnippet(match[0]);
    candidate = candidate
      .replace(/^(?:[a-z]{2,}\s+)+/i, '')
      .replace(/(?:\s+[a-z]{2,})+$/i, '')
      .trim();
    if (!candidate) continue;
    if (!/[+\-*/^]/.test(candidate)) continue;
    if (/[A-Z]/.test(candidate)) continue;
    if (/\b[a-z]{2,}\b/.test(candidate)) continue;
    if (best === null || candidate.length > best.length) best = candidate;
  }
  return best;
}

/**
 * Conservatively detects a math verification claim from a stem and options.
 * Returns null for non-math or word-problem stems so non-math items stay clean.
 */
export function detectMathClaim(
  stem: string,
  options: readonly string[],
): DetectedMathClaim | null {
  const lower = stem.toLowerCase();

  const hasRadical = /\bsqrt\b|√/.test(lower);
  if (hasRadical) {
    const rad = /(sqrt\([^)]+\)|√\d+)/i.exec(stem);
    if (rad?.[1]) {
      return { relation: 'equivalent', given: rad[1], source: 'detected' };
    }
  }

  if (/\b(?:solve|solution|solutions|root|roots)\b/.test(lower) && stem.includes('=')) {
    const eq = extractMathFragment(stem, true);
    if (eq) return { relation: 'solution', given: eq, source: 'detected' };
  }

  if (/\bfactor\b/.test(lower)) {
    const expr = extractMathFragment(stem, false);
    if (expr && /[a-z]/.test(expr)) {
      return { relation: 'factored', given: expr, source: 'detected' };
    }
  }

  if (/\b(?:simplest form|lowest terms|reduce)\b/.test(lower)) {
    const expr = extractMathFragment(stem, false);
    if (expr && !/[a-z]/.test(expr)) {
      return { relation: 'reduced', given: expr, source: 'detected' };
    }
  }

  if (/\b(?:expand|simplify|equivalent)\b/.test(lower)) {
    const expr = extractMathFragment(stem, false);
    if (expr) {
      const relation: Relation = /[a-z]/.test(expr) ? 'equivalent' : 'value';
      return { relation, given: expr, source: 'detected' };
    }
  }

  const expr = extractMathFragment(stem, false);
  if (expr) {
    const looksNumericOptions = options.some((o) => {
      const normalized = normalizeMathOperators(o.trim());
      return (
        /[0-9=^/+]/.test(normalized) &&
        /^[0-9a-z()^*/+\-. =±]+$/i.test(normalized) &&
        !/\b[a-z]{2,}\b/i.test(normalized)
      );
    });
    if (looksNumericOptions) {
      const relation: Relation = /[a-z]/.test(expr) ? 'equivalent' : 'value';
      return { relation, given: expr, source: 'detected' };
    }
  }

  return null;
}

/**
 * Parses pasted plain-text multiple-choice questions into structured items.
 */
export function parseQuizText(input: string): ParsedQuestion[] {
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  type RawBlock = {
    number: number;
    stemLines: string[];
    options: string[];
    inlineKeys: number[];
    answerRaw: string | null;
    explicitClaim: DetectedMathClaim | null;
  };
  const rawBlocks: RawBlock[] = [];

  let current: RawBlock | null = null;
  let lastFlushed: RawBlock | null = null;

  const flush = (): void => {
    if (current && (current.stemLines.length > 0 || current.options.length > 0)) {
      rawBlocks.push(current);
      lastFlushed = current;
    }
    current = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (current && current.options.length > 0) flush();
      continue;
    }

    const unbolded = stripBold(trimmed);
    const metaTarget = current ?? lastFlushed;

    const claimMatch = CLAIM_LINE.exec(unbolded);
    if (claimMatch && metaTarget) {
      const rel = claimMatch[1]?.toLowerCase() as Relation;
      const given = (claimMatch[2] ?? '').trim();
      if (given) {
        metaTarget.explicitClaim = { relation: rel, given, source: 'explicit' };
      }
      continue;
    }

    const ansMatch = ANSWER_LINE.exec(unbolded);
    if (ansMatch && metaTarget) {
      metaTarget.answerRaw = (ansMatch[1] ?? '').trim();
      continue;
    }

    const optionInput = rawLine.replace(
      /^(\s*(?:[-*•]\s*)?(?:\[(?:x|X| )\]\s*)?)\*\*(\([A-Ha-h]\)|[A-Ha-h][.):])\*\*/,
      '$1$2',
    );
    const optMatch = OPTION_LINE.exec(optionInput);
    if (optMatch && current) {
      const checked = optMatch[1]?.toLowerCase() === 'x';
      const leadingStar = LEADING_STAR_BEFORE_LETTER.test(optionInput);
      let text = (optMatch[4] ?? '').trim();
      let isKey = checked || leadingStar;

      if (TRAILING_TAG.test(text)) {
        isKey = true;
        text = text.replace(TRAILING_TAG, '').trim();
      }
      const starResult = stripInlineStarMarker(text);
      if (starResult.markedByStar) {
        isKey = true;
        text = starResult.text;
      }
      text = stripBold(text);

      const idx = current.options.length;
      current.options.push(text);
      if (isKey) current.inlineKeys.push(idx);
      continue;
    }

    const qMatch = QUESTION_START.exec(unbolded);
    if (qMatch) {
      flush();
      lastFlushed = null;
      const num = Number.parseInt(qMatch[1] ?? '0', 10);
      current = {
        number: Number.isFinite(num) && num > 0 ? num : rawBlocks.length + 1,
        stemLines: [stripBold(qMatch[2] ?? '')],
        options: [],
        inlineKeys: [],
        answerRaw: null,
        explicitClaim: null,
      };
      continue;
    }

    // Continuation line of stem, or start of an unnumbered question block
    if (!current) {
      lastFlushed = null;
      current = {
        number: rawBlocks.length + 1,
        stemLines: [unbolded],
        options: [],
        inlineKeys: [],
        answerRaw: null,
        explicitClaim: null,
      };
    } else if (current.options.length === 0) {
      current.stemLines.push(unbolded);
    } else {
      const last = current.options.length - 1;
      current.options[last] = `${current.options[last]} ${unbolded}`.trim();
    }
  }
  flush();

  return rawBlocks.map((block, index) => {
    const stem = block.stemLines.join(' ').trim();
    const key =
      block.answerRaw !== null
        ? parseAnswerLetters(block.answerRaw, block.options)
        : block.inlineKeys;
    const number = index + 1;
    const mathClaim = block.explicitClaim ?? detectMathClaim(stem, block.options);
    return {
      id: `Q${number}`,
      number,
      stem,
      options: block.options,
      key,
      quotes: extractQuotes(stem, block.options),
      mathClaim,
    };
  });
}
