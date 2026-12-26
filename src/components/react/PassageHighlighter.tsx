import type { ReactNode } from 'react';
import { verify } from '../../engine/index';

export interface PassageQuoteRef {
  readonly questionId: string;
  readonly location: string;
  readonly quote: string;
}

interface Props {
  passage: string;
  quotes: readonly PassageQuoteRef[];
}

interface HighlightSpan {
  start: number;
  end: number;
  matchedFolded: boolean;
  label: string;
}

function stripUnpairedSurrogates(text: string): string {
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
}

export default function PassageHighlighter({ passage, quotes }: Props) {
  const safePassage = stripUnpairedSurrogates(passage);
  const points = Array.from(safePassage);
  const rawSpans: HighlightSpan[] = [];
  const missing: PassageQuoteRef[] = [];

  for (const ref of quotes) {
    const res = verify(safePassage, stripUnpairedSurrogates(ref.quote));
    if (res.found) {
      rawSpans.push({
        start: res.start,
        end: res.end,
        matchedFolded: res.matchedFolded,
        label: `${ref.questionId} (${ref.location}) — ${res.matchedFolded ? 'matched after typography folding' : 'exact match'}`,
      });
    } else {
      missing.push(ref);
    }
  }

  rawSpans.sort((a, b) => a.start - b.start || a.end - b.end);
  const renderedSpans: HighlightSpan[] = [];
  let cursor = 0;
  for (const span of rawSpans) {
    const prev = renderedSpans[renderedSpans.length - 1];
    if (prev && span.start === prev.start && span.end === prev.end) {
      prev.label = `${prev.label}; ${span.label}`;
      continue;
    }
    const start = Math.max(span.start, cursor);
    if (start >= span.end) {
      if (prev) prev.label = `${prev.label}; ${span.label}`;
      continue;
    }
    renderedSpans.push({ ...span, start });
    cursor = span.end;
  }

  const segments: ReactNode[] = [];
  let pos = 0;
  renderedSpans.forEach((span, idx) => {
    if (span.start > pos) {
      segments.push(points.slice(pos, span.start).join(''));
    }
    const text = points.slice(span.start, span.end).join('');
    segments.push(
      <mark
        key={`hl-${idx}`}
        className={span.matchedFolded ? 'qc-hl-folded' : 'qc-hl-exact'}
        title={span.label}
      >
        {text}
      </mark>,
    );
    pos = span.end;
  });
  if (pos < points.length) {
    segments.push(points.slice(pos).join(''));
  }

  return (
    <div className="qc-card-panel qc-col" data-testid="passage-highlighter">
      <div className="qc-field-header">
        <span className="qc-label">Passage quotation grounding</span>
        <div className="qc-chip-row">
          <span className="qc-chip qc-chip-correct">
            {rawSpans.filter((s) => !s.matchedFolded).length} exact
          </span>
          <span className="qc-chip qc-chip-blue">
            {rawSpans.filter((s) => s.matchedFolded).length} folded
          </span>
          {missing.length > 0 && (
            <span className="qc-chip qc-chip-destructive">{missing.length} not found</span>
          )}
        </div>
      </div>

      <div className="qc-passage-view">{segments}</div>

      {missing.length > 0 && (
        <div className="qc-card-family-destructive qc-alert">
          <span className="qc-alert-title">Ungrounded quotes not found in passage</span>
          <ul className="qc-findings-list">
            {missing.map((m, i) => (
              <li key={`miss-${i}`}>
                <strong className="qc-mono">{m.questionId}</strong> ({m.location}): “{m.quote}”
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
