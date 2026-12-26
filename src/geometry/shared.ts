export interface Point {
  x: number;
  y: number;
}

export const CENTER: Point = { x: 50, y: 50 };
export const VIEW_BOX: readonly [number, number, number, number] = [0, 0, 100, 100];
