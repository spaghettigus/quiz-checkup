<script lang="ts">
  import {
    D20_BRAND_FILLS,
    D20_BRAND_STROKES,
    diceGeometry,
    innerStrokeWidthFor,
    type D4Direction,
    type DieType,
  } from '../../geometry/dice';

  type DiceFamily =
    | 'primary'
    | 'secondary'
    | 'tertiary'
    | 'blue'
    | 'correct'
    | 'destructive'
    | 'canvas'
    | 'outlined'
    | 'brand';

  interface Props {
    type?: DieType;
    family?: DiceFamily;
    size?: number;
    direction?: D4Direction;
    label?: string;
  }

  let {
    type = 'd6',
    family = undefined,
    size = 26,
    direction = 'up',
    label = undefined,
  }: Props = $props();

  const rawId = $props.id();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const SLOT = ['a', 'b', 'c'] as const;

  const resolvedFamily = $derived<DiceFamily>(family ?? (type === 'd20' ? 'brand' : 'primary'));
  const g = $derived(diceGeometry(type, direction));
  const isBrand = $derived(type === 'd20' || resolvedFamily === 'brand');
  const toView = (px: number) => (px * 100) / size;
  const strokeWidth = $derived(toView(innerStrokeWidthFor(size)) * 2);

  const faces = $derived(
    g.faces.map((pts, i) => ({
      points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
      fill: isBrand
        ? (D20_BRAND_FILLS[i % D20_BRAND_FILLS.length] as string)
        : `var(--qc-paint-fill-${SLOT[g.slots[i] ?? 0]})`,
      stroke: isBrand
        ? (D20_BRAND_STROKES[i % D20_BRAND_STROKES.length] as string)
        : `var(--qc-paint-stroke-${SLOT[g.slots[i] ?? 0]})`,
      clipId: `${uid}-f${i}`,
    })),
  );

  const cls = $derived(isBrand ? 'qc-painted' : `qc-painted qc-painted-family-${resolvedFamily}`);
</script>

<svg
  class={cls}
  viewBox={g.viewBox.join(' ')}
  width={size}
  height={size}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : true}
>
  <defs>
    <clipPath id={`${uid}-hull`}>
      <path d={g.silhouettePath} />
    </clipPath>
    {#each faces as f (f.clipId)}
      <clipPath id={f.clipId}>
        <polygon points={f.points} />
      </clipPath>
    {/each}
  </defs>
  <g clip-path={`url(#${uid}-hull)`}>
    {#each faces as f, idx (`fill-${idx}`)}
      <polygon points={f.points} fill={f.fill} stroke="none" />
    {/each}
    {#each faces as f, idx (`stroke-${idx}`)}
      <polygon
        points={f.points}
        fill="none"
        stroke={f.stroke}
        stroke-width={strokeWidth}
        stroke-linejoin="miter"
        clip-path={`url(#${f.clipId})`}
      />
    {/each}
  </g>
  <path
    d={g.silhouettePath}
    fill="none"
    stroke="var(--qc-canvas-10)"
    stroke-width={toView(1.5) * 2}
    clip-path={`url(#${uid}-hull)`}
  />
</svg>
