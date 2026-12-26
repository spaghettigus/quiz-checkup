import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALGEBRA_SAMPLE,
  BEFORE_SAMPLES,
  buildFixPrompt,
  lintItem,
  longestAnswerNote,
  normalizeMathOperators,
  parseQuizText,
  verify,
  verifyClaim,
  type ClaimResult,
  type QuoteCheckSummary,
} from '../../engine/index';
import DiceSvg from './DiceSvg';
import PassageHighlighter, { type PassageQuoteRef } from './PassageHighlighter';
import QuestionReportCard, { type ClaimOverride } from './QuestionReportCard';

function stripUnpairedSurrogates(text: string): string {
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
}

export default function BeforeClassBench() {
  const [quizText, setQuizText] = useState(ALGEBRA_SAMPLE.quizText);
  const [passageText, setPassageText] = useState(ALGEBRA_SAMPLE.passageText);
  const [showPassageBox, setShowPassageBox] = useState(false);
  const [claimOverrides, setClaimOverrides] = useState<Record<string, ClaimOverride | null>>({});
  const [sampleVersion, setSampleVersion] = useState(0);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const questions = useMemo(() => parseQuizText(quizText), [quizText]);

  const audits = useMemo(() => {
    const hasPassage = passageText.trim().length > 0;

    return questions.map((q) => {
      const flaws = lintItem(q);
      const overridePresent = Object.prototype.hasOwnProperty.call(claimOverrides, q.id);
      const activeClaim: ClaimOverride | null = overridePresent
        ? (claimOverrides[q.id] ?? null)
        : q.mathClaim
          ? { relation: q.mathClaim.relation, given: q.mathClaim.given }
          : null;

      let mathVerdict: ClaimResult | null = null;
      if (
        activeClaim &&
        activeClaim.given.trim().length > 0 &&
        q.key.length === 1 &&
        q.options.length >= 2
      ) {
        const keyIndex = q.key[0] as number;
        if (keyIndex >= 0 && keyIndex < q.options.length) {
          mathVerdict = verifyClaim({
            stem: normalizeMathOperators(q.stem),
            relation: activeClaim.relation,
            given: normalizeMathOperators(activeClaim.given),
            options: q.options.map(normalizeMathOperators),
            key: keyIndex,
          });
        }
      }

      const safePassage = hasPassage ? stripUnpairedSurrogates(passageText) : '';
      const quotes: QuoteCheckSummary[] = hasPassage
        ? q.quotes.map((qt) => {
            const res = verify(safePassage, stripUnpairedSurrogates(qt.quote));
            return {
              quote: qt.quote,
              location: qt.location,
              found: res.found,
              matchedFolded: res.found ? res.matchedFolded : false,
            };
          })
        : [];

      return { question: q, flaws, activeClaim, mathVerdict, quotes };
    });
  }, [questions, passageText, claimOverrides]);

  const lengthBias = useMemo(() => longestAnswerNote(questions), [questions]);

  const metrics = useMemo(() => {
    let blocking = 0;
    let warnings = 0;
    let verifiedMath = 0;
    let skippedMath = 0;

    for (const a of audits) {
      if (a.mathVerdict?.status === 'rejected') blocking++;
      if (a.mathVerdict?.status === 'verified') verifiedMath++;
      if (a.mathVerdict?.status === 'skipped') skippedMath++;
      for (const f of a.flaws) {
        if (f.kind === 'malformed') blocking++;
        else warnings++;
      }
      for (const qt of a.quotes) {
        if (!qt.found) blocking++;
      }
    }
    if (lengthBias) warnings++;
    return {
      total: audits.length,
      blocking,
      warnings,
      verifiedMath,
      skippedMath,
    };
  }, [audits, lengthBias]);

  const passageQuoteRefs = useMemo<PassageQuoteRef[]>(() => {
    const refs: PassageQuoteRef[] = [];
    for (const q of questions) {
      for (const qt of q.quotes) {
        refs.push({ questionId: q.id, location: qt.location, quote: qt.quote });
      }
    }
    return refs;
  }, [questions]);

  const fixPrompt = useMemo(
    () =>
      buildFixPrompt(
        audits.map((a) => ({
          id: a.question.id,
          stem: a.question.stem,
          flaws: a.flaws,
          mathVerdict: a.mathVerdict,
          mathGiven: a.activeClaim?.given ?? null,
          quotes: a.quotes,
        })),
        lengthBias,
      ),
    [audits, lengthBias],
  );

  const loadSample = (sampleId: string) => {
    const sample = BEFORE_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;
    setQuizText(sample.quizText);
    setPassageText(sample.passageText);
    setShowPassageBox(sample.passageText.length > 0);
    setClaimOverrides({});
    setSampleVersion((v) => v + 1);
    setCopyStatus('idle');
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(fixPrompt);
      setCopyStatus('copied');
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyStatus('idle');
        copyTimerRef.current = null;
      }, 2500);
    } catch {
      setCopyStatus('failed');
      setShowPromptPreview(true);
    }
  };

  const totalActionable = metrics.blocking + metrics.warnings;

  return (
    <div className="qc-card-paper qc-bench" data-testid="before-class-bench">
      <div className="qc-toolbar">
        <div className="qc-toolbar-group">
          <span className="qc-toolbar-label">Try a sample:</span>
          <button
            type="button"
            className="qc-btn qc-btn-primary qc-focus-ring"
            onClick={() => loadSample('algebra')}
          >
            AI Algebra Quiz
          </button>
          <button
            type="button"
            className="qc-btn qc-btn-secondary qc-focus-ring"
            onClick={() => loadSample('reading')}
          >
            Reading Passage + Quiz
          </button>
          <button
            type="button"
            className="qc-btn qc-btn-subtle qc-focus-ring"
            onClick={() => {
              setQuizText('');
              setPassageText('');
              setShowPassageBox(false);
              setClaimOverrides({});
              setSampleVersion((v) => v + 1);
              setCopyStatus('idle');
            }}
          >
            Clear
          </button>
        </div>

        <div className="qc-toolbar-group">
          <button
            type="button"
            className="qc-btn qc-btn-brand qc-focus-ring"
            onClick={handleCopyPrompt}
            disabled={questions.length === 0}
            data-testid="copy-fix-prompt"
          >
            {copyStatus === 'copied'
              ? 'Copied fix prompt'
              : totalActionable > 0
                ? `Copy Fix Prompt (${totalActionable})`
                : 'Copy Check Summary'}
          </button>
          <button
            type="button"
            className="qc-btn qc-btn-subtle qc-focus-ring"
            aria-expanded={showPromptPreview}
            onClick={() => setShowPromptPreview((v) => !v)}
            disabled={questions.length === 0}
          >
            {showPromptPreview ? 'Hide prompt' : 'Preview prompt'}
          </button>
        </div>
      </div>

      {showPromptPreview && (
        <div className="qc-card-panel qc-col" data-testid="fix-prompt-preview">
          <div className="qc-field-header">
            <span className="qc-label">Paste back into ChatGPT, Gemini, or Claude</span>
            {copyStatus === 'failed' && (
              <span className="qc-chip qc-chip-tertiary">Clipboard blocked — copy below</span>
            )}
          </div>
          <pre className="qc-fix-pre">{fixPrompt}</pre>
        </div>
      )}

      <div className="qc-metrics-grid" aria-label="Before-class check summary">
        <div className="qc-card-lifted qc-metric-card">
          <DiceSvg type="d6" family="blue" size={30} />
          <div className="qc-metric-body">
            <span className="qc-metric-value" data-testid="metric-parsed">
              {metrics.total}
            </span>
            <span className="qc-metric-label">Questions parsed</span>
          </div>
        </div>
        <div
          className={
            metrics.blocking > 0
              ? 'qc-card-family-destructive qc-metric-card'
              : 'qc-card-lifted qc-metric-card'
          }
        >
          <DiceSvg type="d6" family={metrics.blocking > 0 ? 'destructive' : 'canvas'} size={30} />
          <div className="qc-metric-body">
            <span className="qc-metric-value" data-testid="metric-blocking">
              {metrics.blocking}
            </span>
            <span className="qc-metric-label">Blocking defects</span>
          </div>
        </div>
        <div
          className={
            metrics.warnings > 0
              ? 'qc-card-family-tertiary qc-metric-card'
              : 'qc-card-lifted qc-metric-card'
          }
        >
          <DiceSvg type="d6" family={metrics.warnings > 0 ? 'tertiary' : 'canvas'} size={30} />
          <div className="qc-metric-body">
            <span className="qc-metric-value" data-testid="metric-warnings">
              {metrics.warnings}
            </span>
            <span className="qc-metric-label">Item-writing flags</span>
          </div>
        </div>
        <div
          className={
            metrics.verifiedMath > 0
              ? 'qc-card-family-correct qc-metric-card'
              : 'qc-card-lifted qc-metric-card'
          }
        >
          <DiceSvg type="d6" family={metrics.verifiedMath > 0 ? 'correct' : 'canvas'} size={30} />
          <div className="qc-metric-body">
            <span className="qc-metric-value" data-testid="metric-verified">
              {metrics.verifiedMath}
            </span>
            <span className="qc-metric-label" data-testid="metric-verified-label">
              {metrics.skippedMath > 0
                ? `Math verified · ${metrics.skippedMath} skipped`
                : 'Math verified'}
            </span>
          </div>
        </div>
      </div>

      {lengthBias && (
        <div
          className="qc-card-family-tertiary qc-alert"
          role="status"
          data-testid="length-bias-alert"
        >
          <span className="qc-alert-title">
            <DiceSvg type="d6" family="tertiary" size={20} />
            <span>Whole-quiz longest-answer bias</span>
          </span>
          <p className="qc-alert-copy">{lengthBias.note}</p>
        </div>
      )}

      <div className="qc-split">
        <div className="qc-col qc-col-sticky">
          <div className="qc-card-panel qc-col">
            <div className="qc-field">
              <div className="qc-field-header">
                <label htmlFor="before-quiz-input" className="qc-label">
                  Draft quiz (plain text)
                </label>
                <span className="qc-hint">Mark key with * or Answer: B</span>
              </div>
              <textarea
                id="before-quiz-input"
                className="qc-textarea"
                rows={20}
                placeholder="1. Evaluate 3/4 + 1/8.&#10;A) 7/8 *&#10;B) 5/8&#10;C) 4/12&#10;D) 1/2"
                value={quizText}
                onChange={(e) => {
                  setQuizText(e.target.value);
                }}
              />
            </div>

            {!showPassageBox ? (
              <div>
                <button
                  type="button"
                  className="qc-btn qc-btn-blue qc-focus-ring"
                  onClick={() => setShowPassageBox(true)}
                >
                  + Add source passage for quote check
                </button>
              </div>
            ) : (
              <div className="qc-field">
                <div className="qc-field-header">
                  <label htmlFor="before-passage-input" className="qc-label">
                    Source passage (optional)
                  </label>
                  <button
                    type="button"
                    className="qc-btn qc-btn-subtle qc-focus-ring"
                    onClick={() => {
                      setPassageText('');
                      setShowPassageBox(false);
                    }}
                  >
                    Remove passage
                  </button>
                </div>
                <textarea
                  id="before-passage-input"
                  className="qc-textarea"
                  rows={8}
                  placeholder="Paste the reading passage here to verify any quoted phrases inside your questions..."
                  value={passageText}
                  onChange={(e) => setPassageText(e.target.value)}
                />
              </div>
            )}
          </div>

          {passageText.trim().length > 0 && (
            <PassageHighlighter passage={passageText} quotes={passageQuoteRefs} />
          )}
        </div>

        <div className="qc-col">
          <div className="qc-field-header">
            <h2 className="qc-label">Per-question report ({audits.length})</h2>
            <span className="qc-hint">Tap a card to inspect lengths and math claims</span>
          </div>

          {audits.length === 0 ? (
            <div className="qc-card-lifted qc-alert">
              <span className="qc-alert-title">No questions parsed yet</span>
              <p className="qc-alert-copy">
                Paste a numbered multiple-choice quiz on the left or pick one of the samples above.
              </p>
            </div>
          ) : (
            <div className="qc-report-list">
              {audits.map((a) => (
                <QuestionReportCard
                  key={`${sampleVersion}-${a.question.id}`}
                  question={a.question}
                  flaws={a.flaws}
                  mathVerdict={a.mathVerdict}
                  activeClaim={a.activeClaim}
                  quotes={a.quotes}
                  defaultOpen={
                    a.mathVerdict?.status === 'rejected' || a.quotes.some((qt) => !qt.found)
                  }
                  onClaimChange={(override) =>
                    setClaimOverrides((prev) => ({ ...prev, [a.question.id]: override }))
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
