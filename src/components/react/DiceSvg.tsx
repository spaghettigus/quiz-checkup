import { useId } from 'react';
import {
  D20_BRAND_FILLS,
  D20_BRAND_STROKES,
  diceGeometry,
  innerStrokeWidthFor,
  type D4Direction,
  type DieType,
} from '../../geometry/dice';

export type DiceFamily =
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

const SLOT = ['a', 'b', 'c'] as const;

export default function DiceSvg({
  type = 'd6',
  family = type === 'd20' ? 'brand' : 'primary',
  size = 26,
  direction = 'up',
  label,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const g = diceGeometry(type, direction);
  const isBrand = type === 'd20' || family === 'brand';
  const toView = (px: number) => (px * 100) / size;
  const strokeWidth = toView(innerStrokeWidthFor(size)) * 2;

  const faces = g.faces.map((pts, i) => ({
    points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
    fill: isBrand
      ? (D20_BRAND_FILLS[i % D20_BRAND_FILLS.length] as string)
      : `var(--qc-paint-fill-${SLOT[g.slots[i] ?? 0]})`,
    stroke: isBrand
      ? (D20_BRAND_STROKES[i % D20_BRAND_STROKES.length] as string)
      : `var(--qc-paint-stroke-${SLOT[g.slots[i] ?? 0]})`,
    clipId: `${uid}-f${i}`,
  }));

  const cls = isBrand ? 'qc-painted' : `qc-painted qc-painted-family-${family}`;

  return (
    <svg
      className={cls}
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
        {faces.map((f) => (
          <clipPath key={f.clipId} id={f.clipId}>
            <polygon points={f.points} />
          </clipPath>
        ))}
      </defs>
      <g clipPath={`url(#${uid}-hull)`}>
        {faces.map((f, idx) => (
          <polygon key={`fill-${idx}`} points={f.points} fill={f.fill} stroke="none" />
        ))}
        {faces.map((f, idx) => (
          <polygon
            key={`stroke-${idx}`}
            points={f.points}
            fill="none"
            stroke={f.stroke}
            strokeWidth={strokeWidth}
            strokeLinejoin="miter"
            clipPath={`url(#${f.clipId})`}
          />
        ))}
      </g>
      <path
        d={g.silhouettePath}
        fill="none"
        stroke="var(--qc-canvas-10)"
        strokeWidth={toView(1.5) * 2}
        clipPath={`url(#${uid}-hull)`}
      />
    </svg>
  );
}
