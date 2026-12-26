<script lang="ts">
  import type { ItemStats } from '../../engine/index';

  export interface PlotPoint {
    readonly index: number;
    readonly label: string;
    readonly stats: ItemStats;
  }

  interface Props {
    points: readonly PlotPoint[];
    selectedIndex: number | null;
    onSelect: (index: number) => void;
  }

  let { points, selectedIndex, onSelect }: Props = $props();

  const W = 440;
  const H = 275;
  const PAD = { left: 48, right: 16, top: 20, bottom: 42 };
  const PW = W - PAD.left - PAD.right;
  const PH = H - PAD.top - PAD.bottom;

  const yMin = $derived(points.some((p) => (p.stats.discrimination ?? 0) < -0.45) ? -1.0 : -0.5);
  const yMax = 1.0;

  const xOf = (p: number) => PAD.left + Math.max(0, Math.min(1, p)) * PW;
  const yOf = (r: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, r));
    return PAD.top + ((yMax - clamped) / (yMax - yMin)) * PH;
  };

  const yZero = $derived(yOf(0));
  const yGood = $derived(yOf(0.2));
  const xHard = xOf(0.25);
  const xEasy = xOf(0.85);

  interface PlacedPoint {
    readonly pt: PlotPoint;
    readonly cx: number;
    readonly cy: number;
    readonly lx: number;
    readonly ly: number;
    readonly needsLeader: boolean;
  }

  /**
   * Deterministic label collision-avoidance solver so dense clusters remain legible
   * without moving true dot coordinates or letting neighbor labels crowd a selected dot.
   */
  const placedPoints = $derived.by((): PlacedPoint[] => {
    const raw = points.map((pt) => {
      const cx = xOf(pt.stats.difficulty);
      const cy = yOf(pt.stats.discrimination ?? 0);
      return { pt, cx, cy, lx: cx, ly: cy < PAD.top + 38 ? cy + 19 : cy - 14 };
    });

    // Fan dense clusters outward radially from their own dot away from the local centroid
    // so leader lines radiate cleanly instead of crossing over neighboring dots.
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i]!;
      const neighbors: typeof raw = [];
      for (let j = 0; j < raw.length; j++) {
        const b = raw[j]!;
        if (Math.hypot(a.cx - b.cx, a.cy - b.cy) < 34) neighbors.push(b);
      }
      if (neighbors.length > 1) {
        const mx = neighbors.reduce((s, n) => s + n.cx, 0) / neighbors.length;
        const my = neighbors.reduce((s, n) => s + n.cy, 0) / neighbors.length;
        const dx = a.cx - mx;
        const dy = a.cy - my;
        const rank = neighbors.indexOf(a);
        const angle =
          Math.hypot(dx, dy) > 2
            ? Math.atan2(dy, dx)
            : (rank / neighbors.length) * Math.PI * 2 - Math.PI / 2;
        const radius = 24 + Math.min(neighbors.length, 8) * 2.5;
        a.lx = a.cx + Math.cos(angle) * radius * 1.35;
        a.ly = a.cy + Math.sin(angle) * radius;
      }
    }

    const minDx = 34;
    const minDy = 18;
    const minX = PAD.left + 18;
    const maxX = PAD.left + PW - 18;
    const minY = PAD.top + 30;
    const maxY = PAD.top + PH - 20;

    for (let iter = 0; iter < 70; iter++) {
      // Keep every label clear of every plotted dot (extra clearance around selected dot).
      for (const item of raw) {
        for (const other of raw) {
          const isOtherSelected = selectedIndex === other.pt.index;
          const minDotDist = isOtherSelected && other !== item ? 24 : 19;
          const dx = item.lx - other.cx;
          const dy = item.ly - 4 - other.cy;
          const dist = Math.hypot(dx, dy);
          if (dist < minDotDist) {
            const push = (minDotDist - dist) * 0.65;
            const nx = dist < 0.01 ? 0 : dx / dist;
            const ny = dist < 0.01 ? -1 : dy / dist;
            item.lx += nx * push;
            item.ly += ny * push;
          }
        }
      }

      // Separate any overlapping label boxes cleanly.
      for (let i = 0; i < raw.length; i++) {
        for (let j = i + 1; j < raw.length; j++) {
          const a = raw[i]!;
          const b = raw[j]!;
          const dx = b.lx - a.lx;
          const dy = b.ly - a.ly;
          const overlapX = minDx - Math.abs(dx);
          const overlapY = minDy - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapX < overlapY * 1.5) {
              const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
              const push = overlapX * 0.55;
              a.lx -= dir * push;
              b.lx += dir * push;
            } else {
              const dir = dy === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dy);
              const push = overlapY * 0.55;
              a.ly -= dir * push;
              b.ly += dir * push;
            }
          }
        }
      }

      for (const item of raw) {
        item.lx = Math.max(minX, Math.min(maxX, item.lx));
        item.ly = Math.max(minY, Math.min(maxY, item.ly));
      }
    }

    return raw.map((item) => ({
      pt: item.pt,
      cx: item.cx,
      cy: item.cy,
      lx: item.lx,
      ly: item.ly,
      needsLeader: Math.hypot(item.lx - item.cx, item.ly - 4 - item.cy) > 17,
    }));
  });

  function pointClass(stats: ItemStats): string {
    if (stats.betterOption !== null) return 'qc-pt-suspect';
    if (stats.discrimination === null) return 'qc-pt-neutral';
    if (stats.discrimination < 0.2) return 'qc-pt-caution';
    return 'qc-pt-healthy';
  }

  function shortTag(index: number): string {
    return `Q${index + 1}`;
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(index);
    }
  }
</script>

<div class="qc-card-panel qc-chart-wrap" data-testid="item-scatter-plot">
  <div class="qc-field-header">
    <span class="qc-label">Difficulty (p) vs. Corrected Discrimination (r)</span>
    <span class="qc-hint">Click a point to inspect</span>
  </div>

  <svg
    class="qc-scatter-svg"
    viewBox={`0 0 ${W} ${H}`}
    role="group"
    aria-labelledby="qc-scatter-title qc-scatter-desc"
  >
    <title id="qc-scatter-title">Difficulty versus corrected discrimination scatter plot</title>
    <desc id="qc-scatter-desc">
      Interactive scatter plot of each quiz question. Select any point to open its item autopsy card
      beside the chart.
    </desc>

    <!-- Subtle quadrant regions -->
    <rect
      x={PAD.left}
      y={PAD.top}
      width={xHard - PAD.left}
      height={yGood - PAD.top}
      class="qc-quad-warn"
    />
    <rect
      x={xHard}
      y={PAD.top}
      width={xEasy - xHard}
      height={yGood - PAD.top}
      class="qc-quad-healthy"
    />
    <rect
      x={xEasy}
      y={PAD.top}
      width={PAD.left + PW - xEasy}
      height={yGood - PAD.top}
      class="qc-quad-easy"
    />
    <rect x={PAD.left} y={yGood} width={PW} height={yZero - yGood} class="qc-quad-warn" />
    <rect x={PAD.left} y={yZero} width={PW} height={PAD.top + PH - yZero} class="qc-quad-danger" />

    <!-- Quadrant labels -->
    <text x={xHard + 6} y={PAD.top + 16} class="qc-quad-label">Good separators (r ≥ 0.20)</text>
    <text x={xEasy + 5} y={PAD.top + 16} class="qc-quad-label">Easy</text>
    <text x={PAD.left + 6} y={PAD.top + PH - 7} class="qc-quad-label">
      Inverted (r &lt; 0 — check key or misconception)
    </text>

    <!-- Guide lines -->
    <line x1={PAD.left} y1={yGood} x2={PAD.left + PW} y2={yGood} class="qc-guide-line" />
    <line x1={xHard} y1={PAD.top} x2={xHard} y2={PAD.top + PH} class="qc-guide-line" />
    <line x1={xEasy} y1={PAD.top} x2={xEasy} y2={PAD.top + PH} class="qc-guide-line" />
    <line x1={PAD.left} y1={yZero} x2={PAD.left + PW} y2={yZero} class="qc-zero-line" />

    <!-- Axes -->
    <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + PH} class="qc-axis-line" />
    <line
      x1={PAD.left}
      y1={PAD.top + PH}
      x2={PAD.left + PW}
      y2={PAD.top + PH}
      class="qc-axis-line"
    />

    <!-- X ticks -->
    {#each [0, 0.25, 0.5, 0.75, 1.0] as tick (tick)}
      <text x={xOf(tick)} y={PAD.top + PH + 17} text-anchor="middle" class="qc-axis-text">
        {Math.round(tick * 100)}%
      </text>
    {/each}
    <text x={PAD.left + PW / 2} y={H - 6} text-anchor="middle" class="qc-axis-text">
      Difficulty (share correct)
    </text>

    <!-- Y ticks -->
    {#each yMin === -1.0 ? [-1.0, -0.5, 0, 0.2, 0.5, 1.0] : [-0.5, 0, 0.2, 0.5, 1.0] as tick (tick)}
      <text x={PAD.left - 7} y={yOf(tick) + 4} text-anchor="end" class="qc-axis-text">
        {tick.toFixed(1)}
      </text>
    {/each}

    <!-- Leader lines drawn behind points -->
    {#each placedPoints as item (`leader-${item.pt.index}`)}
      {#if item.needsLeader}
        <line x1={item.cx} y1={item.cy} x2={item.lx} y2={item.ly - 4} class="qc-leader-line" />
      {/if}
    {/each}

    <!-- Plotted items -->
    {#each placedPoints as item (item.pt.index)}
      <g
        class="qc-pt-group"
        role="button"
        tabindex="0"
        aria-pressed={selectedIndex === item.pt.index}
        aria-label={`${item.pt.label}: difficulty ${Math.round(item.pt.stats.difficulty * 100)} percent, discrimination ${item.pt.stats.discrimination === null ? 'undefined' : item.pt.stats.discrimination.toFixed(2)}`}
        data-testid={`scatter-pt-${item.pt.index}`}
        onclick={() => onSelect(item.pt.index)}
        onkeydown={(e) => handleKeyDown(e, item.pt.index)}
      >
        <circle cx={item.cx} cy={item.cy} r={16} class="qc-pt-hit" />
        {#if selectedIndex === item.pt.index}
          <circle cx={item.cx} cy={item.cy} r={12.5} class="qc-pt-ring" />
        {/if}
        <circle
          cx={item.cx}
          cy={item.cy}
          r={selectedIndex === item.pt.index ? 8.5 : 7}
          class={pointClass(item.pt.stats)}
        />
      </g>
    {/each}

    <!-- Crisp point labels above all circles -->
    {#each placedPoints as item (`label-${item.pt.index}`)}
      <text x={item.lx} y={item.ly} text-anchor="middle" class="qc-pt-label">
        {shortTag(item.pt.index)}
      </text>
    {/each}
  </svg>

  <div class="qc-chart-legend" aria-label="Scatter plot legend">
    <span class="qc-legend-item">
      <span class="qc-legend-dot qc-dot-suspect"></span> Suspect key (better option)
    </span>
    <span class="qc-legend-item">
      <span class="qc-legend-dot qc-dot-caution"></span> Weak / negative r (&lt; 0.20)
    </span>
    <span class="qc-legend-item">
      <span class="qc-legend-dot qc-dot-healthy"></span> Healthy separator (r ≥ 0.20)
    </span>
    <span class="qc-legend-item">
      <span class="qc-legend-dot qc-dot-neutral"></span> Undefined r (all right / all wrong)
    </span>
  </div>
</div>
