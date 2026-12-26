<script lang="ts">
  import type { ItemStats, OptionSplit } from '../../engine/index';
  import DiceSvg from './DiceSvg.svelte';

  interface Props {
    index: number;
    label: string;
    stats: ItemStats;
    optionLabels: readonly string[];
    markedKey: number;
    originalKey: number;
    splits: readonly OptionSplit[];
    studentCount: number;
    isOpen: boolean;
    onToggle: () => void;
    onTestKey: (optionIndex: number) => void;
  }

  let {
    index,
    label,
    stats,
    optionLabels,
    markedKey,
    originalKey,
    splits,
    studentCount,
    isOpen,
    onToggle,
    onTestKey,
  }: Props = $props();

  const isKeyOverridden = $derived(markedKey !== originalKey);
  const markedLabel = $derived(optionLabels[markedKey] ?? String(markedKey));
  const originalLabel = $derived(optionLabels[originalKey] ?? String(originalKey));
  const betterLabel = $derived(
    stats.betterOption !== null
      ? (optionLabels[stats.betterOption] ?? String(stats.betterOption))
      : null,
  );

  const cardClass = $derived(
    stats.betterOption !== null
      ? 'qc-card-family-destructive qc-q-card'
      : isKeyOverridden
        ? 'qc-card-family-secondary qc-q-card'
        : stats.discrimination !== null && stats.discrimination < 0.15
          ? 'qc-card-family-tertiary qc-q-card'
          : 'qc-card-lifted qc-q-card',
  );

  const statusChip = $derived.by(() => {
    if (stats.betterOption !== null) {
      return { cls: 'qc-chip qc-chip-destructive', text: `Suspect key → check ${betterLabel}` };
    }
    if (stats.discrimination === null) {
      return { cls: 'qc-chip', text: stats.difficulty >= 0.99 ? 'All correct' : 'No variance' };
    }
    if (stats.discrimination < 0) {
      return { cls: 'qc-chip qc-chip-tertiary', text: 'Negative discrimination' };
    }
    if (stats.discrimination < 0.2) {
      return { cls: 'qc-chip qc-chip-tertiary', text: 'Weak separator' };
    }
    if (stats.difficulty > 0.85) {
      return { cls: 'qc-chip qc-chip-blue', text: 'Very easy' };
    }
    return { cls: 'qc-chip qc-chip-correct', text: 'Good separator' };
  });

  const displayLabel = $derived.by(() => {
    const trimmed = label.trim();
    const prefix = new RegExp(`^Q?${index + 1}(?:[:.)\\s-]+)(.+)$`, 'i');
    const match = prefix.exec(trimmed);
    return match?.[1]?.trim() || trimmed;
  });

  const maxHalfCount = $derived(Math.max(1, Math.ceil(studentCount / 2)));

  const optionRows = $derived(
    splits.map((sp) => ({
      sp,
      optLabel: optionLabels[sp.option] ?? String(sp.option),
      isKey: sp.option === markedKey,
      isBetter: sp.option === stats.betterOption,
      topPct: Math.round((sp.topHalf / maxHalfCount) * 100),
      botPct: Math.round((sp.bottomHalf / maxHalfCount) * 100),
    })),
  );
</script>

<article class={cardClass} data-testid={`autopsy-card-${index}`}>
  <button
    type="button"
    class="qc-q-summary qc-focus-ring"
    aria-expanded={isOpen}
    onclick={onToggle}
  >
    <div class="qc-q-summary-main">
      <div class="qc-q-title-row">
        <span class="qc-q-num">Q{index + 1}</span>
        <span class="qc-q-stem">{displayLabel}</span>
      </div>

      <div class="qc-chip-row">
        <span class={statusChip.cls}>{statusChip.text}</span>
        <span class="qc-chip qc-mono">p = {Math.round(stats.difficulty * 100)}%</span>
        <span class="qc-chip qc-mono">
          r = {stats.discrimination === null
            ? '—'
            : `${stats.discrimination >= 0 ? '+' : ''}${stats.discrimination.toFixed(2)}`}
        </span>
        <span class="qc-chip qc-mono">Key: {markedLabel}</span>
        {#if isKeyOverridden}
          <span class="qc-chip qc-chip-secondary">What-if (was {originalLabel})</span>
        {/if}
      </div>
    </div>

    <DiceSvg
      type="d4"
      direction={isOpen ? 'down' : 'right'}
      family={stats.betterOption !== null
        ? 'destructive'
        : isKeyOverridden
          ? 'secondary'
          : 'canvas'}
      size={20}
    />
  </button>

  {#if isOpen}
    <div class="qc-q-detail">
      {#if stats.betterOption !== null && betterLabel !== null}
        <div class="qc-card-family-destructive qc-alert">
          <span class="qc-alert-title">
            Re-read answer key: Option {betterLabel} outperformed marked key {markedLabel}
          </span>
          <p class="qc-alert-copy">
            More students chose <strong>{betterLabel}</strong> than <strong>{markedLabel}</strong>,
            and choosing <strong>{betterLabel}</strong> tracked at least as strongly with higher rest-of-quiz
            scores. This can mean a wrong key, two right answers, or a shared misconception.
          </p>
          <div>
            <button
              type="button"
              class="qc-btn qc-btn-destructive qc-focus-ring"
              data-testid={`test-key-${index}`}
              onclick={() => onTestKey(stats.betterOption!)}
            >
              Test Option {betterLabel} as key
            </button>
          </div>
        </div>
      {/if}

      {#if isKeyOverridden}
        <div class="qc-card-family-secondary qc-alert">
          <span class="qc-alert-title">
            What-if preview active: testing {markedLabel} instead of {originalLabel}
          </span>
          <div>
            <button
              type="button"
              class="qc-btn qc-btn-secondary qc-focus-ring"
              data-testid={`restore-key-${index}`}
              onclick={() => onTestKey(originalKey)}
            >
              Restore original key ({originalLabel})
            </button>
          </div>
        </div>
      {/if}

      <ul class="qc-option-list">
        {#each optionRows as row (row.sp.option)}
          <li
            class={row.isBetter
              ? 'qc-option-row qc-option-row-suspect'
              : row.isKey
                ? 'qc-option-row qc-option-row-key'
                : 'qc-option-row'}
          >
            <div class="qc-option-top">
              <span class="qc-option-text">
                <strong class="qc-mono">{row.optLabel}</strong>
                {#if row.isKey}
                  <span class="qc-chip qc-chip-correct">Key</span>
                {/if}
                {#if row.isBetter}
                  <span class="qc-chip qc-chip-destructive">Suspect key</span>
                {/if}
              </span>
              <span class="qc-option-meta">
                <span class="qc-nowrap">{row.sp.total} picked</span> ·
                <span class="qc-nowrap">Top {row.sp.topHalf} / Bot {row.sp.bottomHalf}</span
                >{#if row.sp.correlation !== null}
                  {' · '}<span class="qc-nowrap"
                    >r {row.sp.correlation >= 0 ? '+' : ''}{row.sp.correlation.toFixed(2)}</span
                  >
                {/if}
              </span>
            </div>
            <svg
              class="qc-bar-svg"
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect x="0" y="0" width="100" height="3.5" class="qc-bar-track" />
              <rect
                x="0"
                y="0"
                width={row.topPct}
                height="3.5"
                class={row.isBetter
                  ? 'qc-bar-fill-danger'
                  : row.isKey
                    ? 'qc-bar-fill-key'
                    : 'qc-bar-fill-other'}
              />
              <rect x="0" y="4.5" width="100" height="3.5" class="qc-bar-track" />
              <rect x="0" y="4.5" width={row.botPct} height="3.5" class="qc-bar-fill-warn" />
            </svg>
          </li>
        {/each}
      </ul>
      <span class="qc-hint">
        Top bar = stronger half of class on the rest of the quiz · Bottom bar = weaker half
      </span>
    </div>
  {/if}
</article>
