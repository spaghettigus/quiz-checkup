/**
 * Builds a structured, paste-ready repair prompt from deterministic Before-Class findings.
 * Gives teachers the repair loop in any chat assistant with zero custom-server setup.
 */
import type { ClaimResult } from './mathVerify/index';
import type { Flaw, LongestAnswerSummary } from './itemFlaws';

export type QuoteCheckSummary = {
  readonly quote: string;
  readonly location: string;
  readonly found: boolean;
  readonly matchedFolded: boolean;
};

export type QuestionAuditSummary = {
  readonly id: string;
  readonly stem: string;
  readonly flaws: readonly Flaw[];
  readonly mathVerdict: ClaimResult | null;
  readonly mathGiven: string | null;
  readonly quotes: readonly QuoteCheckSummary[];
};

export function buildFixPrompt(
  questions: readonly QuestionAuditSummary[],
  lengthBias: LongestAnswerSummary | null,
): string {
  const issues: string[] = [];

  for (const q of questions) {
    const qNotes: string[] = [];

    if (q.mathVerdict?.status === 'rejected') {
      if (q.mathVerdict.reason === 'key_does_not_match') {
        qNotes.push(
          `Math key is wrong for "${q.mathGiven ?? q.stem}". Recompute the exact answer and mark the correct option.`,
        );
      } else if (q.mathVerdict.reason === 'second_correct_option') {
        qNotes.push(
          `Two options are both mathematically correct for "${q.mathGiven ?? q.stem}". Replace the duplicate-value distractor so only the marked key is right.`,
        );
      }
    }

    for (const flaw of q.flaws) {
      qNotes.push(`[${flaw.kind}] ${flaw.note}`);
    }

    for (const quote of q.quotes) {
      if (!quote.found) {
        qNotes.push(
          `Ungrounded quotation in ${quote.location}: "${quote.quote}" does not appear in the source passage. Replace it with an exact quotation from the passage or paraphrase without quotation marks.`,
        );
      }
    }

    if (qNotes.length > 0) {
      issues.push(
        `${q.id} ("${q.stem.slice(0, 72)}${q.stem.length > 72 ? '...' : ''}"):\n${qNotes.map((n) => `  - ${n}`).join('\n')}`,
      );
    }
  }

  if (lengthBias !== null) {
    issues.push(`Whole-quiz length balance:\n  - ${lengthBias.note}`);
  }

  if (issues.length === 0) {
    return 'No automated fixes needed. Every parsed item passed structural, math, and quotation checks (review any skipped math items by hand).';
  }

  return [
    'Revise only the quiz items listed below to fix these verified defects. Keep already-clean questions unchanged and preserve the answer-key format:',
    '',
    ...issues,
    '',
    'After editing, keep all options plausible and similar in length, use ALL CAPS for any negative stem word ("NOT" or "EXCEPT"), and verify that any quoted text matches the source passage verbatim.',
  ].join('\n');
}
