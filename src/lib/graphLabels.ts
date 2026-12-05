import type { GraphMode, Point } from "./graphLayout";

type Label = { id: string; title: string; point: Point; priority: number };
type Bounds = Point & { width: number; height: number };

function overlaps(a: Bounds, b: Bounds, gap = 4) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

function* cells(box: Bounds, padding = 0) {
  const step = 64;
  for (let x = Math.floor((box.x - padding) / step); x <= Math.floor((box.x + box.width + padding) / step); x++) {
    for (let y = Math.floor((box.y - padding) / step); y <= Math.floor((box.y + box.height + padding) / step); y++) {
      yield x + ":" + y;
    }
  }
}

export function placeGraphLabels(
  labels: Label[],
  size: Point,
  mode: GraphMode,
  zoom: number,
  measure: (title: string) => number,
) {
  const visible = labels.filter(({ point }) =>
    point.x >= 0 && point.x <= size.x && point.y >= 0 && point.y <= size.y,
  );
  const occupied = new Map<string, Bounds[]>();
  function reserve(box: Bounds) {
    for (const cell of cells(box)) {
      const existing = occupied.get(cell);
      if (existing) existing.push(box);
      else occupied.set(cell, [box]);
    }
  }

  for (const { point, priority } of visible) {
    const radius = priority >= 100 ? 13 : 8;
    reserve({ x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 });
  }
  const placed: Record<string, Bounds> = {};
  const maxWidth = Math.min(size.x - 18, zoom > 2 ? 340 : 209);
  if (maxWidth <= 0) return placed;

  for (const { id, title, point, priority } of visible.sort((a, b) => b.priority - a.priority)) {
    const width = Math.min(Math.ceil(measure(title)) + 18, maxWidth);
    const height = 25;
    const gap = priority >= 100 ? 21 : 15;
    const x = point.x, y = point.y;
    const right = { x: x + gap, y: y - height / 2 };
    const left = { x: x - gap - width, y: y - height / 2 };
    const below = { x: x - width / 2, y: y + gap };
    const above = { x: x - width / 2, y: y - gap - height };
    const candidates = mode === "tree" ? [right, left, below, above] : [below, right, above, left];
    if (priority >= 100) {
      candidates.push(
        { ...below, y: below.y + 26 },
        { ...above, y: above.y - 26 },
        { ...right, x: right.x + 26 },
        { ...left, x: left.x - 26 },
      );
    }
    for (const candidate of candidates) {
      const box = { ...candidate, width, height };
      if (box.x < 4 || box.y < 4 || box.x + width > size.x - 4 || box.y + height > size.y - 4) continue;
      if ([...cells(box, 4)].some((cell) => occupied.get(cell)?.some((used) => overlaps(used, box)))) continue;
      placed[id] = box;
      reserve(box);
      break;
    }
  }

  return placed;
}
