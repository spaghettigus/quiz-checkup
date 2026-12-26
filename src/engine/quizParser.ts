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

const PURE_EXPR = /^[0-9a-z()^*/+\-. ]+$/;
const UNSUPPORTED_STEM_SIGNAL =
  /[|<>≤≥≠%]|\b(?:if|when|given|where|suppose|let|abs|sin|cos|tan|log|ln|mod|percent|probability|mean|median|mode|slope|area|perimeter|volume|radius|diameter|circumference|degrees?|radians?|cm|mm|km|kg|mg|lbs?|ft|mph|meters?|feet|inches|seconds?|minutes?|hours?|dollars?)\b/i;
const FUNCTION_CALL_NOTATION = /\b[fghp]\s*\([^)]+\)/i;

function normalizeMathSnippet(raw: string): string {
  return normalizeMathOperators(raw)
    .trim()
    .replace(/[?.!,;:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPureMathExpression(text: string): boolean {
  const s = normalizeMathSnippet(text);
  if (!s || !PURE_EXPR.test(s)) return false;
  if (/[A-Z]/.test(s)) return false;
  if (/\b[a-z]{2,}\b/.test(s)) return false;
  if (!/[0-9]/.test(s) && !/[+\-*/^]/.test(s)) return false;
  return /[+\-*/^]/.test(s);
}

function isPureEquation(text: string): string | null {
  const cleaned = normalizeMathSnippet(text);
  const parts = cleaned.split('=');
  if (parts.length !== 2) return null;
  const lhs = normalizeMathSnippet(parts[0] ?? '');
  const rhs = normalizeMathSnippet(parts[1] ?? '');
  if (!lhs || !rhs) return null;
  if (!PURE_EXPR.test(lhs) || !PURE_EXPR.test(rhs)) return null;
  if (/[A-Z]/.test(lhs) || /[A-Z]/.test(rhs)) return null;
  if (/\b[a-z]{2,}\b/.test(lhs) || /\b[a-z]{2,}\b/.test(rhs)) return null;
  if (!/[0-9a-z]/.test(lhs) || !/[0-9a-z]/.test(rhs)) return null;
  return `${lhs} = ${rhs}`;
}

/**
 * Conservatively detects a math verification claim only when the entire stem is accounted for.
 * Any conditional clause ("If x = 4..."), function notation ("f(3)"), absolute value ("|3 - 8|"),
 * unit, or word problem returns null so a valid answer key is never falsely marked wrong.
 */
export function detectMathClaim(
  stem: string,
  options: readonly string[],
): DetectedMathClaim | null {
  const trimmed = stem.trim();
  if (!trimmed) return null;
  const cleaned = normalizeMathOperators(trimmed);
  const lower = cleaned.toLowerCase();

  // Explicit radical prompts still surface as Skipped so the user sees why roots aren't checked.
  if (/\bsqrt\b|√/.test(lower)) {
    const rad = /(sqrt\([^)]+\)|√\d+)/i.exec(trimmed);
    if (rad?.[1]) {
      return { relation: 'equivalent', given: rad[1], source: 'detected' };
    }
    return null;
  }

  if (UNSUPPORTED_STEM_SIGNAL.test(cleaned) || FUNCTION_CALL_NOTATION.test(cleaned)) {
    return null;
  }

  // 1. Equations: "Solve [the [linear|quadratic] equation] [for x] [: ] <lhs = rhs>"
  if (cleaned.includes('=')) {
    const bareQuestion = cleaned.replace(/=\s*\?+$/, '').trim();
    if (bareQuestion !== cleaned && !bareQuestion.includes('=')) {
      const exprOnly = bareQuestion
        .replace(/^(?:(?:evaluate|compute|calculate|simplify|what\s+is)\s*[:\-]?\s*)/i, '')
        .trim();
      if (isPureMathExpression(exprOnly)) {
        const relation: Relation = /[a-z]/.test(exprOnly) ? 'equivalent' : 'value';
        return { relation, given: normalizeMathSnippet(exprOnly), source: 'detected' };
      }
      return null;
    }

    const eqRemainder = cleaned
      .replace(
        /^(?:solve(?:\s+the(?:\s+(?:linear|quadratic|algebraic))?\s+equation)?(?:\s+for\s+[a-z])?|find\s+(?:the\s+)?(?:all\s+)?(?:solution|solutions|root|roots|value\s+of\s+[a-z])\s+(?:of|to|for))\s*[:\-]?\s*/i,
        '',
      )
      .replace(/\s+for\s+[a-z]\s*[.?]?$/i, '')
      .trim();
    const eq = isPureEquation(eqRemainder);
    if (
      eq &&
      (/\b(?:solve|solution|solutions|root|roots)\b/.test(lower) ||
        eqRemainder === cleaned.replace(/[.?]+$/, '').trim())
    ) {
      return { relation: 'solution', given: eq, source: 'detected' };
    }
    return null;
  }

  // 2. Factoring: "Factor [completely] [: ] <poly>"
  const factorMatch =
    /^(?:factor(?:\s+completely)?(?:\s+the\s+(?:expression|polynomial|quadratic))?)\s*[:\-]?\s*(.+)$/i.exec(
      cleaned,
    );
  if (factorMatch?.[1]) {
    const body = normalizeMathSnippet(factorMatch[1].replace(/\s+completely\s*[.?]?$/i, ''));
    if (isPureMathExpression(body) && /[a-z]/.test(body)) {
      return { relation: 'factored', given: body, source: 'detected' };
    }
    return null;
  }

  // 3. Reduced fractions: "Reduce / Simplify / Express <expr> in simplest form / lowest terms"
  if (/\b(?:simplest\s+form|lowest\s+terms|reduce)\b/i.test(lower)) {
    const body = normalizeMathSnippet(
      cleaned
        .replace(/^(?:reduce|simplify|write|express)(?:\s+the\s+fraction)?\s*[:\-]?\s*/i, '')
        .replace(/\s*(?:to|in)\s+(?:simplest\s+form|lowest\s+terms)\s*[.?]?$/i, '')
        .replace(/^(?:in\s+)?(?:simplest\s+form|lowest\s+terms)\s*[:\-]\s*/i, ''),
    );
    if (isPureMathExpression(body) && !/[a-z]/.test(body)) {
      return { relation: 'reduced', given: body, source: 'detected' };
    }
    return null;
  }

  // 4. Evaluate / Compute / Expand / Simplify: entire remainder must be a single pure expression
  const directPrompt =
    /^(?:evaluate|compute|calculate|expand\s+and\s+simplify|expand|simplify|what\s+is(?:\s+the\s+value\s+of)?|find(?:\s+the\s+value\s+of)?|which\s+expression\s+is\s+equivalent\s+to)\s*[:\-]?\s*(.+)$/i.exec(
      cleaned,
    );
  if (directPrompt?.[1]) {
    const body = normalizeMathSnippet(directPrompt[1]);
    if (isPureMathExpression(body)) {
      const relation: Relation = /[a-z]/.test(body) ? 'equivalent' : 'value';
      return { relation, given: body, source: 'detected' };
    }
    return null;
  }

  // 5. Bare expression stem (e.g. "3/4 + 1/8" with numeric options)
  const bare = normalizeMathSnippet(cleaned);
  if (isPureMathExpression(bare)) {
    const looksNumericOptions = options.some((o) => {
      const normalized = normalizeMathOperators(o.trim());
      return (
        /[0-9=^/+]/.test(normalized) &&
        /^[0-9a-z()^*/+\-. =±]+$/i.test(normalized) &&
        !/\b[a-z]{2,}\b/i.test(normalized)
      );
    });
    if (looksNumericOptions) {
      const relation: Relation = /[a-z]/.test(bare) ? 'equivalent' : 'value';
      return { relation, given: bare, source: 'detected' };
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
