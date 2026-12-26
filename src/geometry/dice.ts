/**
 * Real 3D polyhedron projections for stained-glass SVG dice icons (d4, d6, d20).
 */
import type { Point } from './shared';
import { CENTER, VIEW_BOX } from './shared';

export type DieType = 'd4' | 'd6' | 'd20';
export type D4Direction = 'up' | 'down' | 'left' | 'right';
export type ShadeSlot = 0 | 1 | 2;

export interface DiceGeometry {
  readonly viewBox: readonly [number, number, number, number];
  readonly faces: readonly (readonly Point[])[];
  readonly slots: readonly ShadeSlot[];
  readonly overlayCenter: Point;
  readonly supportsOverlay: boolean;
  readonly silhouettePath: string;
}

export const D20_BRAND_FILLS: readonly string[] = [
  'var(--qc-primary-4)',
  'var(--qc-secondary-3)',
  'var(--qc-tertiary-4)',
  'var(--qc-secondary-5)',
  'var(--qc-primary-4)',
  'var(--qc-tertiary-4)',
  'var(--qc-secondary-4)',
  'var(--qc-primary-5)',
  'var(--qc-tertiary-6)',
  'var(--qc-primary-6)',
];

export const D20_BRAND_STROKES: readonly string[] = [
  'var(--qc-primary-5)',
  'var(--qc-secondary-4)',
  'var(--qc-tertiary-5)',
  'var(--qc-secondary-6)',
  'var(--qc-primary-5)',
  'var(--qc-tertiary-5)',
  'var(--qc-secondary-5)',
  'var(--qc-primary-6)',
  'var(--qc-tertiary-7)',
  'var(--qc-primary-7)',
];

class Vec3 {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
  ) {}

  static readonly unitX = new Vec3(1, 0, 0);
  static readonly unitY = new Vec3(0, 1, 0);
  static readonly unitZ = new Vec3(0, 0, 1);

  add(o: Vec3): Vec3 {
    return new Vec3(this.x + o.x, this.y + o.y, this.z + o.z);
  }
  scale(s: number): Vec3 {
    return new Vec3(this.x * s, this.y * s, this.z * s);
  }
  dot(o: Vec3): number {
    return this.x * o.x + this.y * o.y + this.z * o.z;
  }
  cross(o: Vec3): Vec3 {
    return new Vec3(
      this.y * o.z - this.z * o.y,
      this.z * o.x - this.x * o.z,
      this.x * o.y - this.y * o.x,
    );
  }
  get normalized(): Vec3 {
    const l = Math.sqrt(this.dot(this));
    return l === 0 ? this : this.scale(1 / l);
  }
}

class Quat {
  constructor(
    readonly w: number,
    readonly x: number,
    readonly y: number,
    readonly z: number,
  ) {}

  static axisAngle(axis: Vec3, angle: number): Quat {
    const a = axis.normalized;
    const s = Math.sin(angle / 2);
    return new Quat(Math.cos(angle / 2), a.x * s, a.y * s, a.z * s);
  }

  mul(o: Quat): Quat {
    return new Quat(
      this.w * o.w - this.x * o.x - this.y * o.y - this.z * o.z,
      this.w * o.x + this.x * o.w + this.y * o.z - this.z * o.y,
      this.w * o.y - this.x * o.z + this.y * o.w + this.z * o.x,
      this.w * o.z + this.x * o.y - this.y * o.x + this.z * o.w,
    );
  }

  rotate(v: Vec3): Vec3 {
    const q = new Vec3(this.x, this.y, this.z);
    const t = q.cross(v).scale(2);
    return v.add(t.scale(this.w)).add(q.cross(t));
  }
}

const pt = (x: number, y: number): Point => ({ x, y });
const deg = (d: number): number => (d * Math.PI) / 180;

function convexHull(points: readonly Point[]): Point[] {
  const pts = [...points].sort((a, b) => (Math.abs(a.x - b.x) > 1e-5 ? a.x - b.x : a.y - b.y));
  const unique: Point[] = [];
  for (const p of pts) {
    const prev = unique.at(-1);
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) unique.push(p);
  }
  if (unique.length <= 2) return unique;

  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of unique) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2] as Point, lower[lower.length - 1] as Point, p) <= 1e-7
    ) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const p = unique[i] as Point;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2] as Point, upper[upper.length - 1] as Point, p) <= 1e-7
    ) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function roundedPolygon(pts: readonly Point[], radius: number): string {
  const n = pts.length;
  if (n < 3) {
    return (
      pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ') +
      ' Z'
    );
  }

  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i] as Point;
    const b = pts[(i + 1) % n] as Point;
    area += a.x * b.y - b.x * a.y;
  }
  const sweep = area > 0 ? 1 : 0;

  let path = '';
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n] as Point;
    const v = pts[i] as Point;
    const next = pts[(i + 1) % n] as Point;

    const toPrev = { x: prev.x - v.x, y: prev.y - v.y };
    const toNext = { x: next.x - v.x, y: next.y - v.y };
    const lenPrev = Math.hypot(toPrev.x, toPrev.y);
    const lenNext = Math.hypot(toNext.x, toNext.y);
    const dirPrev = { x: toPrev.x / lenPrev, y: toPrev.y / lenPrev };
    const dirNext = { x: toNext.x / lenNext, y: toNext.y / lenNext };

    const cosAngle = Math.max(-1, Math.min(1, dirPrev.x * dirNext.x + dirPrev.y * dirNext.y));
    const halfAngle = Math.acos(cosAngle) / 2;
    const tan = Math.tan(halfAngle);

    let trim = tan <= 1e-9 ? 0 : radius / tan;
    trim = Math.min(trim, 0.48 * Math.min(lenPrev, lenNext));
    const r = trim * tan;

    const start = { x: v.x + dirPrev.x * trim, y: v.y + dirPrev.y * trim };
    const end = { x: v.x + dirNext.x * trim, y: v.y + dirNext.y * trim };

    path +=
      i === 0
        ? `M ${start.x.toFixed(3)} ${start.y.toFixed(3)}`
        : ` L ${start.x.toFixed(3)} ${start.y.toFixed(3)}`;
    path += ` A ${r.toFixed(3)} ${r.toFixed(3)} 0 0 ${sweep} ${end.x.toFixed(3)} ${end.y.toFixed(3)}`;
  }
  return `${path} Z`;
}

function buildSilhouette(faces: readonly (readonly Point[])[]): string {
  return roundedPolygon(convexHull(faces.flat()), 5.0);
}

function buildD4(direction: D4Direction): DiceGeometry {
  const r = 54;
  const { x: cx, y: cy } = CENTER;
  let faces: Point[][];
  if (direction === 'up') {
    const v = [
      pt(cx, cy - r * 1.04),
      pt(cx + r * 0.88, cy + r * 0.74),
      pt(cx - r * 0.88, cy + r * 0.74),
    ];
    const c = pt(cx, cy + r * 0.06);
    faces = [
      [c, v[2] as Point, v[0] as Point],
      [c, v[0] as Point, v[1] as Point],
      [c, v[1] as Point, v[2] as Point],
    ];
  } else if (direction === 'down') {
    const v = [
      pt(cx, cy + r * 1.04),
      pt(cx - r * 0.88, cy - r * 0.74),
      pt(cx + r * 0.88, cy - r * 0.74),
    ];
    const c = pt(cx, cy - r * 0.06);
    faces = [
      [c, v[1] as Point, v[2] as Point],
      [c, v[2] as Point, v[0] as Point],
      [c, v[0] as Point, v[1] as Point],
    ];
  } else if (direction === 'right') {
    const tip = pt(cx + r * 1.04, cy);
    const topBase = pt(cx - r * 0.74, cy - r * 0.88);
    const bottomBase = pt(cx - r * 0.74, cy + r * 0.88);
    const c = pt(cx - r * 0.06, cy);
    faces = [
      [c, topBase, tip],
      [c, bottomBase, topBase],
      [c, tip, bottomBase],
    ];
  } else {
    const tip = pt(cx - r * 1.04, cy);
    const topBase = pt(cx + r * 0.74, cy - r * 0.88);
    const bottomBase = pt(cx + r * 0.74, cy + r * 0.88);
    const c = pt(cx + r * 0.06, cy);
    faces = [
      [c, tip, topBase],
      [c, topBase, bottomBase],
      [c, bottomBase, tip],
    ];
  }

  return {
    viewBox: VIEW_BOX,
    faces,
    slots: [0, 1, 2],
    overlayCenter: CENTER,
    supportsOverlay: false,
    silhouettePath: buildSilhouette(faces),
  };
}

/** True cube projected at yaw -18deg, pitch +13deg (top sliver, front face, right sliver). */
function buildD6(): DiceGeometry {
  const tilt = Quat.axisAngle(Vec3.unitX, deg(13)).mul(Quat.axisAngle(Vec3.unitY, deg(-18)));
  const rawFaces: Vec3[][] = [
    // Top face (+y)
    [new Vec3(-1, 1, -1), new Vec3(1, 1, -1), new Vec3(1, 1, 1), new Vec3(-1, 1, 1)],
    // Front face (+z)
    [new Vec3(-1, 1, 1), new Vec3(1, 1, 1), new Vec3(1, -1, 1), new Vec3(-1, -1, 1)],
    // Right face (+x)
    [new Vec3(1, 1, 1), new Vec3(1, 1, -1), new Vec3(1, -1, -1), new Vec3(1, -1, 1)],
  ];
  const rotated = rawFaces.map((loop) => loop.map((v) => tilt.rotate(v)));
  let half = 0;
  for (const loop of rotated) {
    for (const v of loop) half = Math.max(half, Math.abs(v.x), Math.abs(v.y));
  }
  const k = 0.42 / half;
  const faces = rotated.map((loop) =>
    loop.map((v) => pt(100 * (0.5 + k * v.x), 100 * (0.5 - k * v.y))),
  );
  const front = faces[1] as Point[];
  const centre = pt(
    front.reduce((s, p) => s + p.x, 0) / front.length,
    front.reduce((s, p) => s + p.y, 0) / front.length,
  );
  return {
    viewBox: VIEW_BOX,
    faces,
    slots: [0, 1, 2],
    overlayCenter: centre,
    supportsOverlay: true,
    silhouettePath: buildSilhouette(faces),
  };
}

function buildD20(): DiceGeometry {
  const r = 48;
  const bend = 0.5;
  const { x: cx, y: cy } = CENTER;
  const h = [
    pt(cx, cy - r),
    pt(cx + r * 0.866, cy - r * bend),
    pt(cx + r * 0.866, cy + r * bend),
    pt(cx, cy + r),
    pt(cx - r * 0.866, cy + r * bend),
    pt(cx - r * 0.866, cy - r * bend),
  ] as const;
  const a = pt(cx - r * 0.5, h[5].y);
  const b = pt(cx + r * 0.5, h[1].y);
  const c = pt(cx, h[4].y + r * 0.1);
  const faces = [
    [h[0], h[5], a],
    [h[0], a, b],
    [h[0], b, h[1]],
    [h[5], a, h[4]],
    [a, h[4], c],
    [a, b, c],
    [b, c, h[2]],
    [b, h[2], h[1]],
    [h[4], c, h[3]],
    [c, h[2], h[3]],
  ];
  return {
    viewBox: VIEW_BOX,
    faces,
    slots: [0, 0, 0, 1, 2, 1, 2, 1, 2, 2],
    overlayCenter: CENTER,
    supportsOverlay: true,
    silhouettePath: buildSilhouette(faces),
  };
}

const cache = new Map<string, DiceGeometry>();

export function diceGeometry(type: DieType, direction: D4Direction = 'up'): DiceGeometry {
  const key = type === 'd4' ? `d4-${direction}` : type;
  const hit = cache.get(key);
  if (hit) return hit;
  const built = type === 'd4' ? buildD4(direction) : type === 'd6' ? buildD6() : buildD20();
  cache.set(key, built);
  return built;
}

export function innerStrokeWidthFor(size: number): number {
  if (size <= 24) return 0.5;
  if (size <= 36) return 0.75;
  if (size <= 48) return 1.0;
  return size * 0.02;
}
