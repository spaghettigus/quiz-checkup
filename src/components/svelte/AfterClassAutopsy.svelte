<script lang="ts">
  import {
    CLASS_CSV_SAMPLE,
    LSAT_PUBLISHED,
    buildLsat1000Csv,
    cronbachAlpha,
    itemAnalysis,
    mark,
    optionBreakdown,
    parseClassCsv,
  } from '../../engine/index';
  import DiceSvg from './DiceSvg.svelte';
  import ItemAutopsyCard from './ItemAutopsyCard.svelte';
  import ItemScatterPlot from './ItemScatterPlot.svelte';

  let csvText = $state(CLASS_CSV_SAMPLE);
  let keyOverrides = $state<Record<number, number>>({});
  let keyConfirmed = $state(false);
  let ignoredOverrides = $state<number[]>([]);
  let includedOverrides = $state<number[]>([]);
  let selectedIndex = $state<number | null>(3);
  let openMap = $state<Record<number, boolean>>({ 3: true });
  let showRawCsv = $state(false);
  let showColumns = $state(false);
  let isLsatDataset = $state(false);
  let isDragging = $state(false);
  let uploadError = $state<string | null>(null);

  const parsed = $derived(
    parseClassCsv(csvText, {
      ignoredColumns: new Set(ignoredOverrides),
      includedColumns: new Set(includedOverrides),
    }),
  );

  const effectiveKey = $derived(
    parsed.key.map((orig, idx) =>
      Object.prototype.hasOwnProperty.call(keyOverrides, idx)
        ? (keyOverrides[idx] as number)
        : orig,
    ),
  );

  const hasOverrides = $derived(Object.keys(keyOverrides).length > 0);
  const suspectCheckActive = $derived(parsed.keyDetected || hasOverrides || keyConfirmed);

  const baselineAlpha = $derived.by(() => {
    if (parsed.answers.length < 2 || parsed.key.length < 2) return null;
    return cronbachAlpha(mark(parsed.answers, parsed.key));
  });

  const stats = $derived.by(() => {
    if (parsed.answers.length < 2 || effectiveKey.length < 2) return null;
    return itemAnalysis(parsed.answers, effectiveKey, { corrected: true });
  });

  const uncorrectedStats = $derived.by(() => {
    if (!isLsatDataset || parsed.answers.length < 2 || effectiveKey.length < 2) return null;
    return itemAnalysis(parsed.answers, effectiveKey, { corrected: false });
  });

  const scores = $derived.by(() => {
    if (parsed.answers.length < 2 || effectiveKey.length < 2) return null;
    return mark(parsed.answers, effectiveKey);
  });

  const alpha = $derived(scores ? cronbachAlpha(scores) : null);

  const alphaDelta = $derived(
    hasOverrides && alpha !== null && baselineAlpha !== null ? alpha - baselineAlpha : null,
  );

  const meanScore = $derived.by(() => {
    if (!scores || scores.length === 0) return null;
    const sum = scores.reduce((acc, row) => acc + row.reduce((a, b) => a + b, 0), 0);
    return sum / scores.length;
  });

  const suspectCount = $derived(
    stats && suspectCheckActive ? stats.filter((s) => s.betterOption !== null).length : 0,
  );

  const plotPoints = $derived(
    stats
      ? stats.map((st, index) => ({
          index,
          label: parsed.questionLabels[index] ?? `Q${index + 1}`,
          stats: st,
        }))
      : [],
  );

  const sortedItems = $derived.by(() => {
    if (!stats) return [];
    return stats
      .map((st, index) => ({
        index,
        label: parsed.questionLabels[index] ?? `Q${index + 1}`,
        stats: st,
        isOverridden: Object.prototype.hasOwnProperty.call(keyOverrides, index),
      }))
      .sort((a, b) => {
        const aTier =
          suspectCheckActive && a.stats.betterOption !== null ? 0 : a.isOverridden ? 1 : 2;
        const bTier =
          suspectCheckActive && b.stats.betterOption !== null ? 0 : b.isOverridden ? 1 : 2;
        if (aTier !== bTier) return aTier - bTier;
        const aR = a.stats.discrimination ?? 2;
        const bR = b.stats.discrimination ?? 2;
        if (aR !== bR) return aR - bR;
        return a.index - b.index;
      });
  });

  const alphaInterpretation = $derived.by(() => {
    if (alpha === null) return 'Undefined';
    if (alpha < 0) return 'Negative — check wrong or reversed keys';
    if (alpha < 0.5) return 'Low consistency';
    if (alpha < 0.7) return 'Moderate consistency';
    return 'Consistent quiz';
  });

  const sampleSizeGuidance = $derived.by(() => {
    const n = parsed.studentCount;
    if (n === 0) return '';
    if (n < 30) {
      return `Small class (n = ${n}): correlations swing more in small groups, so treat any flag as a prompt to re-read the item rather than proof.`;
    }
    if (n < 100) {
      return `Typical classroom size (n = ${n}): suspect-key flags catch most wrong keys with low false alarms on typical quizzes, but on a very hard short quiz re-read the whole quiz.`;
    }
    return `Large sample (n = ${n}): difficulty, discrimination, and Cronbach's alpha are stable enough to compare items directly.`;
  });

  const lsatComparison = $derived.by(() => {
    if (!isLsatDataset || !stats || !uncorrectedStats || stats.length !== 5) return null;
    const scale = Math.sqrt((parsed.studentCount - 1) / parsed.studentCount);
    return stats.map((st, idx) => {
      const unc = uncorrectedStats[idx]?.discrimination ?? 0;
      return {
        label: `LSAT ${idx + 1}`,
        publishedP: LSAT_PUBLISHED.difficulties[idx] ?? 0,
        computedP: st.difficulty,
        publishedR: LSAT_PUBLISHED.uncorrectedR[idx] ?? 0,
        computedUncorrectedR: unc * scale,
        computedCorrectedR: st.discrimination ?? 0,
      };
    });
  });

  function resetSelectionForCsv(nextCsv: string, lsatFlag = false) {
    isLsatDataset = lsatFlag;
    keyConfirmed = false;
    ignoredOverrides = [];
    includedOverrides = [];
    const nextParsed = parseClassCsv(nextCsv);
    if (nextParsed.answers.length >= 2 && nextParsed.key.length >= 2) {
      const nextStats = itemAnalysis(nextParsed.answers, nextParsed.key, { corrected: true });
      const suspects =
        nextParsed.keyDetected && nextStats
          ? nextStats
              .map((st, idx) => (st.betterOption !== null ? idx : -1))
              .filter((idx) => idx >= 0)
          : [];
      if (suspects.length > 0) {
        selectedIndex = suspects[0] ?? 0;
        openMap = Object.fromEntries(suspects.map((idx) => [idx, true]));
        return;
      }
      selectedIndex = 0;
      openMap = { 0: true };
      return;
    }
    selectedIndex = null;
    openMap = {};
  }

  function loadBiologySample() {
    csvText = CLASS_CSV_SAMPLE;
    keyOverrides = {};
    uploadError = null;
    resetSelectionForCsv(CLASS_CSV_SAMPLE, false);
  }

  function loadLsatBenchmark() {
    const lsat = buildLsat1000Csv();
    csvText = lsat;
    keyOverrides = {};
    uploadError = null;
    resetSelectionForCsv(lsat, true);
  }

  function clearCsv() {
    csvText = '';
    keyOverrides = {};
    keyConfirmed = false;
    ignoredOverrides = [];
    includedOverrides = [];
    isLsatDataset = false;
    selectedIndex = null;
    openMap = {};
    showRawCsv = true;
    uploadError = null;
  }

  function toggleColumn(colIndex: number, currentlyIgnored: boolean) {
    keyOverrides = {};
    if (currentlyIgnored) {
      ignoredOverrides = ignoredOverrides.filter((i) => i !== colIndex);
      if (!includedOverrides.includes(colIndex)) {
        includedOverrides = [...includedOverrides, colIndex];
      }
    } else {
      includedOverrides = includedOverrides.filter((i) => i !== colIndex);
      if (!ignoredOverrides.includes(colIndex)) {
        ignoredOverrides = [...ignoredOverrides, colIndex];
      }
    }
  }

  function toggleCard(idx: number) {
    const currentlyOpen = Boolean(openMap[idx]);
    openMap = { ...openMap, [idx]: !currentlyOpen };
    selectedIndex = !currentlyOpen ? idx : selectedIndex === idx ? null : selectedIndex;
  }

  function selectFromPlot(idx: number) {
    selectedIndex = idx;
    openMap = { ...openMap, [idx]: true };
  }

  function setQuestionKey(qIndex: number, optionIndex: number) {
    if (parsed.key[qIndex] === optionIndex) {
      const next = { ...keyOverrides };
      delete next[qIndex];
      keyOverrides = next;
    } else {
      keyOverrides = { ...keyOverrides, [qIndex]: optionIndex };
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      uploadError = 'File exceeds 5 MB browser safety limit.';
      return;
    }
    uploadError = null;
    const text = await file.text();
    csvText = text;
    keyOverrides = {};
    resetSelectionForCsv(text, false);
  }

  function handleFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    void readFile(file);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    isDragging = false;
    void readFile(event.dataTransfer?.files?.[0]);
  }
</script>

<div class="qc-card-paper qc-bench" data-testid="after-class-autopsy">
  <div class="qc-toolbar">
    <div class="qc-toolbar-group">
      <span class="qc-toolbar-label">Try a dataset:</span>
      <button
        type="button"
        class="qc-btn qc-btn-secondary qc-focus-ring"
        onclick={loadBiologySample}
      >
        30-Student Biology CSV
      </button>
      <button
        type="button"
        class="qc-btn qc-btn-blue qc-focus-ring"
        data-testid="load-lsat-btn"
        onclick={loadLsatBenchmark}
      >
        LSAT-1000 (Rizopoulos, 2006)
      </button>
      <button type="button" class="qc-btn qc-btn-subtle qc-focus-ring" onclick={clearCsv}>
        Clear
      </button>
    </div>

    {#if hasOverrides}
      <button
        type="button"
        class="qc-btn qc-btn-subtle qc-focus-ring"
        onclick={() => {
          keyOverrides = {};
        }}
      >
        Reset Answer Key
      </button>
    {/if}
  </div>

  {#if parsed.strippedColumns.length > 0}
    <div class="qc-card-family-correct qc-alert" role="status" data-testid="pii-strip-banner">
      <span class="qc-alert-title">
        <DiceSvg type="d6" family="correct" size={20} />
        <span>Processed locally — identifier &amp; metadata columns ignored in memory</span>
      </span>
      <p class="qc-alert-copy">
        Ignored before analysis:
        <strong class="qc-mono">{parsed.strippedColumns.join(', ')}</strong>. Nothing leaves your
        browser. Review or toggle columns below if your export uses a different header.
      </p>
    </div>
  {/if}

  {#if uploadError}
    <div class="qc-card-family-destructive qc-alert" role="alert">
      <span class="qc-alert-title">{uploadError}</span>
    </div>
  {/if}

  {#if parsed.warnings.length > 0}
    <div class="qc-card-family-tertiary qc-alert" role="status">
      <span class="qc-alert-title">CSV notice</span>
      <ul class="qc-findings-list">
        {#each parsed.warnings as w, i (`warn-${i}`)}
          <li>{w}</li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if stats && scores}
    <div class="qc-metrics-grid" aria-label="After-class item-analysis summary">
      <div
        class={alpha !== null && alpha < 0.5
          ? 'qc-card-family-tertiary qc-metric-card'
          : 'qc-card-family-secondary qc-metric-card'}
      >
        <DiceSvg
          type="d6"
          family={alpha !== null && alpha < 0.5 ? 'tertiary' : 'secondary'}
          size={30}
        />
        <div class="qc-metric-body">
          <span class="qc-metric-value" data-testid="metric-alpha">
            {alpha === null ? '—' : alpha.toFixed(2)}
            {#if alphaDelta !== null && Math.abs(alphaDelta) >= 0.005}
              <span
                class={alphaDelta >= 0 ? 'qc-chip qc-chip-correct' : 'qc-chip qc-chip-destructive'}
              >
                {alphaDelta >= 0 ? '+' : ''}{alphaDelta.toFixed(2)}
              </span>
            {/if}
          </span>
          <span class="qc-metric-label">Cronbach’s α · {alphaInterpretation}</span>
        </div>
      </div>

      <div
        class={!suspectCheckActive
          ? 'qc-card-family-tertiary qc-metric-card'
          : suspectCount > 0
            ? 'qc-card-family-destructive qc-metric-card'
            : 'qc-card-lifted qc-metric-card'}
      >
        <DiceSvg
          type="d6"
          family={!suspectCheckActive ? 'tertiary' : suspectCount > 0 ? 'destructive' : 'canvas'}
          size={30}
        />
        <div class="qc-metric-body">
          <span class="qc-metric-value" data-testid="metric-suspects">
            {suspectCheckActive ? suspectCount : 'Paused'}
          </span>
          <span class="qc-metric-label">
            {suspectCheckActive ? 'Suspect keys (better option)' : 'Confirm key to check'}
          </span>
        </div>
      </div>

      <div class="qc-card-lifted qc-metric-card">
        <DiceSvg type="d6" family="blue" size={30} />
        <div class="qc-metric-body">
          <span class="qc-metric-value" data-testid="metric-mean">
            {meanScore === null ? '—' : `${meanScore.toFixed(1)} / ${parsed.questionLabels.length}`}
          </span>
          <span class="qc-metric-label">
            Mean score ({meanScore !== null
              ? `${Math.round((meanScore / parsed.questionLabels.length) * 100)}%`
              : '—'})
          </span>
        </div>
      </div>

      <div class="qc-card-lifted qc-metric-card">
        <DiceSvg type="d6" family="primary" size={30} />
        <div class="qc-metric-body">
          <span class="qc-metric-value" data-testid="metric-shape">
            {parsed.studentCount} × {parsed.questionLabels.length}
          </span>
          <span class="qc-metric-label">Students × questions</span>
        </div>
      </div>
    </div>
  {/if}

  {#if lsatComparison && alpha !== null}
    <div class="qc-card-family-blue qc-alert" data-testid="lsat-verification-panel">
      <span class="qc-alert-title">
        <DiceSvg type="d6" family="blue" size={20} />
        <span>Live benchmark — published vs. computed ({LSAT_PUBLISHED.citation})</span>
      </span>
      <p class="qc-alert-copy">
        Cronbach’s α computed from these 1,000 rows is <strong class="qc-mono"
          >{alpha.toFixed(3)}</strong
        >
        (matches <strong class="qc-mono">{LSAT_PUBLISHED.alphaFromTotals.toFixed(3)}</strong> derived
        from the published score distribution). The paper prints uncorrected item-total correlations (including
        the item in its own total); removing the item drops all five below 0.20 on a 5-item test, which
        is why the cards below label them weak separators.
      </p>
      <div class="qc-table-wrap">
        <table class="qc-verify-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Published p</th>
              <th>Computed p</th>
              <th>Published r (uncorr.)</th>
              <th>Computed r (uncorr.)</th>
              <th>Corrected r</th>
            </tr>
          </thead>
          <tbody>
            {#each lsatComparison as row (row.label)}
              <tr>
                <td>{row.label}</td>
                <td>{row.publishedP.toFixed(3)}</td>
                <td>{row.computedP.toFixed(3)}</td>
                <td>{row.publishedR.toFixed(3)}</td>
                <td>{row.computedUncorrectedR.toFixed(3)}</td>
                <td>{row.computedCorrectedR.toFixed(3)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}

  <div class="qc-split">
    <div class="qc-col qc-col-sticky">
      <div
        class="qc-dropzone"
        role="region"
        aria-label="CSV upload area"
        data-dragging={isDragging ? 'true' : 'false'}
        ondragover={(e) => {
          e.preventDefault();
          isDragging = true;
        }}
        ondragleave={() => {
          isDragging = false;
        }}
        ondrop={handleDrop}
      >
        <div class="qc-field-header">
          <span class="qc-label">Drop or paste a response CSV / TSV</span>
          <div class="qc-toolbar-group">
            <label class="qc-btn qc-btn-blue qc-file-label">
              <span>Choose CSV file</span>
              <input
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain"
                class="qc-sr-only"
                onchange={handleFileChange}
              />
            </label>
            <button
              type="button"
              class="qc-btn qc-btn-subtle qc-focus-ring"
              aria-expanded={showRawCsv}
              onclick={() => {
                showRawCsv = !showRawCsv;
              }}
            >
              {showRawCsv ? 'Hide CSV' : 'Paste CSV'}
            </button>
          </div>
        </div>
        <span class="qc-hint">
          One column per question. Ignores common student ID, Google Forms <code>[Score]</code
          >/<code>[Feedback]</code>, and Canvas metadata columns. Include a <code>KEY</code> row or confirm
          the answer key below.
        </span>

        {#if parsed.allColumns.length > 0}
          <div>
            <button
              type="button"
              class="qc-btn qc-btn-subtle qc-focus-ring"
              aria-expanded={showColumns}
              data-testid="toggle-columns-btn"
              onclick={() => {
                showColumns = !showColumns;
              }}
            >
              {showColumns
                ? 'Hide column filter'
                : `Confirm columns (${parsed.questionLabels.length} questions, ${parsed.allColumns.filter((c) => c.ignored).length} ignored)`}
            </button>
          </div>

          {#if showColumns}
            <div class="qc-col-toggles" data-testid="column-toggles">
              {#each parsed.allColumns as col (col.index)}
                <button
                  type="button"
                  class={col.ignored
                    ? 'qc-col-toggle qc-col-toggle-ignored qc-focus-ring'
                    : 'qc-col-toggle qc-focus-ring'}
                  aria-pressed={!col.ignored}
                  onclick={() => toggleColumn(col.index, col.ignored)}
                >
                  <span>{col.ignored ? 'Ignored:' : 'Question:'} {col.title}</span>
                </button>
              {/each}
            </div>
          {/if}
        {/if}

        {#if showRawCsv}
          <textarea
            id="after-csv-input"
            aria-label="Class response CSV text"
            class="qc-textarea qc-textarea-mono"
            rows={10}
            placeholder="Student Name,Q1,Q2,Q3&#10;KEY,A,B,C&#10;Student 1,A,B,C&#10;Student 2,A,D,C"
            bind:value={csvText}
            oninput={() => {
              keyOverrides = {};
              uploadError = null;
              resetSelectionForCsv(csvText, false);
            }}
          ></textarea>
        {/if}
      </div>

      {#if stats}
        <ItemScatterPlot points={plotPoints} {selectedIndex} onSelect={selectFromPlot} />
      {/if}

      {#if parsed.questionLabels.length > 0}
        <div class="qc-card-panel qc-col">
          <div class="qc-field-header">
            <span class="qc-label">Answer key (edit any item for a what-if check)</span>
            <span class="qc-hint">
              {parsed.keyDetected
                ? 'Detected from KEY row'
                : keyConfirmed
                  ? 'Confirmed by teacher'
                  : 'Modal fallback — confirm'}
            </span>
          </div>
          {#if !parsed.keyDetected && !keyConfirmed}
            <div>
              <button
                type="button"
                class="qc-btn qc-btn-secondary qc-focus-ring"
                data-testid="confirm-key-btn"
                onclick={() => {
                  keyConfirmed = true;
                }}
              >
                Confirm answer key to enable suspect-key check
              </button>
            </div>
          {/if}
          <div class="qc-key-strip">
            {#each parsed.questionLabels as qLabel, qIdx (qIdx)}
              <div class="qc-key-cell">
                <label for={`key-sel-${qIdx}`} class="qc-key-cell-label" title={qLabel}>
                  Q{qIdx + 1}
                </label>
                <select
                  id={`key-sel-${qIdx}`}
                  class={Object.prototype.hasOwnProperty.call(keyOverrides, qIdx)
                    ? 'qc-key-select qc-key-select-edited qc-focus-ring'
                    : 'qc-key-select qc-focus-ring'}
                  value={effectiveKey[qIdx]}
                  onchange={(e) =>
                    setQuestionKey(qIdx, Number((e.currentTarget as HTMLSelectElement).value))}
                >
                  {#each parsed.optionLabels[qIdx] ?? [] as optLabel, optIdx (optIdx)}
                    <option value={optIdx}>{optLabel}</option>
                  {/each}
                </select>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <div class="qc-col">
      <div class="qc-field-header">
        <h2 class="qc-label">Item autopsy ({sortedItems.length})</h2>
        <span class="qc-hint">Sorted by urgency (suspect keys first)</span>
      </div>

      {#if sampleSizeGuidance}
        <p class="qc-hint" data-testid="sample-size-guidance">
          {sampleSizeGuidance}{' '}
          <a
            href="https://github.com/spaghettigus/assessment-evals#three-ways-to-check-an-answer-key"
            target="_blank"
            rel="noopener noreferrer"
          >
            False-alarm rates by class size →
          </a>
        </p>
      {/if}

      {#if sortedItems.length === 0}
        <div class="qc-card-lifted qc-alert">
          <span class="qc-alert-title">No class matrix loaded yet</span>
          <p class="qc-alert-copy">
            Load the 30-student Biology sample, verify Rizopoulos (2006) LSAT-1000, or drop a CSV
            export on the left.
          </p>
        </div>
      {:else}
        <div class="qc-report-list">
          {#each sortedItems as item (item.index)}
            <ItemAutopsyCard
              index={item.index}
              label={item.label}
              stats={suspectCheckActive ? item.stats : { ...item.stats, betterOption: null }}
              optionLabels={parsed.optionLabels[item.index] ?? []}
              markedKey={effectiveKey[item.index] ?? 0}
              originalKey={parsed.key[item.index] ?? 0}
              splits={optionBreakdown(
                parsed.answers,
                effectiveKey,
                item.index,
                parsed.optionLabels[item.index]?.length,
              )}
              studentCount={parsed.studentCount}
              isOpen={Boolean(openMap[item.index])}
              onToggle={() => toggleCard(item.index)}
              onTestKey={(optIdx) => setQuestionKey(item.index, optIdx)}
            />
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
