import { useEffect, useRef, useState } from 'react';
import type {
  ClaimResult,
  Flaw,
  ParsedQuestion,
  QuoteCheckSummary,
  Relation,
} from '../../engine/index';
import DiceSvg from './DiceSvg';

export interface ClaimOverride {
  relation: Relation;
  given: string;
}

interface Props {
  question: ParsedQuestion;
  flaws: readonly Flaw[];
  mathVerdict: ClaimResult | null;
  activeClaim: ClaimOverride | null;
  quotes: readonly QuoteCheckSummary[];
  defaultOpen: boolean;
  onClaimChange: (override: ClaimOverride | null) => void;
}

const RELATIONS: readonly { value: Relation; label: string }[] = [
  { value: 'value', label: 'Numeric value' },
  { value: 'reduced', label: 'Reduced fraction' },
  { value: 'equivalent', label: 'Equivalent expression' },
  { value: 'factored', label: 'Completely factored' },
  { value: 'solution', label: 'Equation solution' },
];

const FLAW_LABEL: Record<Flaw['kind'], string> = {
  malformed: 'Malformed',
  duplicate_option: 'Duplicate choice',
  length_cue: 'Length cue',
  catch_all_option: 'Catch-all choice',
  negative_stem: 'Unemphasized negative',
  template_leak: 'Unfilled placeholder',
};

const SKIP_REASON_LABEL: Record<string, string> = {
  key_skipped: 'Skipped — unsupported math',
  option_skipped: 'Skipped — check option by hand',
  given_not_in_stem: 'Skipped — claim not in stem',
};

function mathBadge(verdict: ClaimResult): { cls: string; text: string } {
  if (verdict.status === 'verified') {
    return { cls: 'qc-chip qc-chip-correct', text: 'Math verified' };
  }
  if (verdict.status === 'rejected') {
    return {
      cls: 'qc-chip qc-chip-destructive',
      text:
        verdict.reason === 'second_correct_option' ? 'Second correct option' : 'Wrong answer key',
    };
  }
  return {
    cls: 'qc-chip qc-chip-blue',
    text: SKIP_REASON_LABEL[verdict.reason] ?? 'Skipped — review by hand',
  };
}

export default function QuestionReportCard({
  question,
  flaws,
  mathVerdict,
  activeClaim,
  quotes,
  defaultOpen,
  onClaimChange,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [editingClaim, setEditingClaim] = useState(false);
  const prevDefaultOpen = useRef(defaultOpen);

  useEffect(() => {
    if (defaultOpen && !prevDefaultOpen.current) {
      setOpen(true);
    }
    prevDefaultOpen.current = defaultOpen;
  }, [defaultOpen]);

  const hasBlocking =
    mathVerdict?.status === 'rejected' ||
    flaws.some((f) => f.kind === 'malformed') ||
    quotes.some((q) => !q.found);
  const hasWarning = flaws.some((f) => f.kind !== 'malformed');

  const cardClass = hasBlocking
    ? 'qc-card-family-destructive qc-q-card'
    : hasWarning
      ? 'qc-card-family-tertiary qc-q-card'
      : 'qc-card-lifted qc-q-card';

  const maxLen = Math.max(1, ...question.options.map((opt) => Array.from(opt.trim()).length));

  return (
    <article className={cardClass} data-testid={`question-card-${question.id}`}>
      <button
        type="button"
        className="qc-q-summary qc-focus-ring"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <div className="qc-q-summary-main">
          <div className="qc-q-title-row">
            <span className="qc-q-num">{question.id}</span>
            <span className="qc-q-stem">{question.stem}</span>
          </div>

          <div className="qc-chip-row">
            {mathVerdict && (
              <span className={mathBadge(mathVerdict).cls}>{mathBadge(mathVerdict).text}</span>
            )}
            {flaws.map((f, idx) => (
              <span
                key={`flaw-${idx}`}
                className={
                  f.kind === 'malformed'
                    ? 'qc-chip qc-chip-destructive'
                    : 'qc-chip qc-chip-tertiary'
                }
              >
                {FLAW_LABEL[f.kind]}
              </span>
            ))}
            {quotes.map((qt, idx) => (
              <span
                key={`qt-${idx}`}
                className={
                  !qt.found
                    ? 'qc-chip qc-chip-destructive'
                    : qt.matchedFolded
                      ? 'qc-chip qc-chip-blue'
                      : 'qc-chip qc-chip-correct'
                }
              >
                {!qt.found
                  ? 'Quote not in passage'
                  : qt.matchedFolded
                    ? 'Quote grounded (folded)'
                    : 'Quote exact'}
              </span>
            ))}
            {!mathVerdict && flaws.length === 0 && quotes.length === 0 && (
              <span className="qc-chip qc-chip-correct">No flaws found</span>
            )}
          </div>
        </div>

        <DiceSvg
          type="d4"
          direction={open ? 'down' : 'right'}
          family={hasBlocking ? 'destructive' : hasWarning ? 'tertiary' : 'canvas'}
          size={20}
        />
      </button>

      {open && (
        <div className="qc-q-detail">
          <ul className="qc-option-list">
            {question.options.map((opt, idx) => {
              const isKey = question.key.includes(idx);
              const charLen = Array.from(opt.trim()).length;
              const barPct = Math.max(4, Math.round((charLen / maxLen) * 100));
              const letter = String.fromCharCode(65 + idx);
              const isWrongKey =
                isKey &&
                mathVerdict?.status === 'rejected' &&
                mathVerdict.reason === 'key_does_not_match';

              return (
                <li
                  key={`opt-${idx}`}
                  className={
                    isWrongKey
                      ? 'qc-option-row qc-option-row-suspect'
                      : isKey
                        ? 'qc-option-row qc-option-row-key'
                        : 'qc-option-row'
                  }
                >
                  <div className="qc-option-top">
                    <span className="qc-option-text">
                      <strong className="qc-mono">{letter})</strong> {opt}
                      {isKey && (
                        <>
                          {' '}
                          <span
                            className={
                              isWrongKey ? 'qc-chip qc-chip-destructive' : 'qc-chip qc-chip-correct'
                            }
                          >
                            {isWrongKey ? 'Marked key (mismatch)' : 'Marked key'}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="qc-option-meta">{charLen} chars</span>
                  </div>
                  <svg
                    className="qc-bar-svg"
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect x="0" y="0" width="100" height="8" className="qc-bar-track" />
                    <rect
                      x="0"
                      y="0"
                      width={barPct}
                      height="8"
                      className={
                        isWrongKey
                          ? 'qc-bar-fill-danger'
                          : isKey
                            ? 'qc-bar-fill-key'
                            : 'qc-bar-fill-other'
                      }
                    />
                  </svg>
                </li>
              );
            })}
          </ul>

          {(flaws.length > 0 ||
            mathVerdict?.status === 'rejected' ||
            mathVerdict?.status === 'skipped' ||
            quotes.some((q) => !q.found)) && (
            <ul className="qc-findings-list">
              {mathVerdict?.status === 'rejected' && (
                <li>
                  <strong>Math check rejected:</strong>{' '}
                  {mathVerdict.reason === 'key_does_not_match'
                    ? `The marked key does not satisfy "${activeClaim?.given ?? ''}" (${activeClaim?.relation}).`
                    : `Another option also satisfies "${activeClaim?.given ?? ''}" (${activeClaim?.relation}).`}
                </li>
              )}
              {mathVerdict?.status === 'skipped' && (
                <li>
                  <strong>{SKIP_REASON_LABEL[mathVerdict.reason] ?? 'Math check skipped'}:</strong>{' '}
                  Unsupported syntax (such as square roots, units, or non-numeric choices) is left
                  for human review rather than marked wrong.
                </li>
              )}
              {flaws.map((f, idx) => (
                <li key={`note-${idx}`}>
                  <strong>{FLAW_LABEL[f.kind]}:</strong> {f.note}
                </li>
              ))}
              {quotes
                .filter((q) => !q.found)
                .map((q, idx) => (
                  <li key={`qmiss-${idx}`}>
                    <strong>Ungrounded quotation ({q.location}):</strong> “{q.quote}” does not
                    appear in the source passage.
                  </li>
                ))}
            </ul>
          )}

          <div className="qc-claim-box">
            <div className="qc-field-header">
              <span className="qc-label">
                Math claim{' '}
                {activeClaim ? (
                  <code className="qc-mono">
                    {activeClaim.relation}: {activeClaim.given}
                  </code>
                ) : (
                  <span className="qc-hint">(none detected)</span>
                )}
              </span>
              <button
                type="button"
                className="qc-btn qc-btn-subtle qc-focus-ring"
                onClick={() => {
                  if (editingClaim) {
                    if (activeClaim && activeClaim.given.trim() === '') {
                      onClaimChange(null);
                    }
                    setEditingClaim(false);
                  } else {
                    if (!activeClaim) {
                      onClaimChange({ relation: 'value', given: '' });
                    }
                    setEditingClaim(true);
                  }
                }}
              >
                {editingClaim ? 'Done' : activeClaim ? 'Edit claim' : 'Add math claim'}
              </button>
            </div>

            {editingClaim && (
              <div className="qc-claim-grid">
                <select
                  aria-label={`Math relation for ${question.id}`}
                  className="qc-select"
                  value={activeClaim?.relation ?? 'value'}
                  onChange={(e) =>
                    onClaimChange({
                      relation: e.target.value as Relation,
                      given: activeClaim?.given ?? '',
                    })
                  }
                >
                  {RELATIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label={`Given expression for ${question.id}`}
                  className="qc-input qc-input-mono"
                  placeholder="e.g. 3/4 + 1/8 or 2x + 5 = 13"
                  value={activeClaim?.given ?? ''}
                  onChange={(e) =>
                    onClaimChange({
                      relation: activeClaim?.relation ?? 'value',
                      given: e.target.value,
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
