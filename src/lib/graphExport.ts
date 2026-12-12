import type { Note } from "@/data/notes";
import { placeGraphLabels } from "./graphLabels";
import type { graphLayout, GraphMode, Point } from "./graphLayout";

export function graphEdgePath(a: Point, b: Point, mode: GraphMode, curve = Number(mode === "tree")) {
  const bend = (a.x + b.x) / 2;
  const blend = (start: number, end: number) => start + (end - start) * curve;
  return `M${a.x},${a.y} C${blend((2 * a.x + b.x) / 3, bend)},${blend((2 * a.y + b.y) / 3, a.y)} ${blend((a.x + 2 * b.x) / 3, bend)},${blend((a.y + 2 * b.y) / 3, b.y)} ${b.x},${b.y}`;
}

export function renderGraphPng(
  notes: Note[],
  layout: ReturnType<typeof graphLayout>,
  offsets: Record<string, Point>,
  { left, right, top, bottom }: { left: number; right: number; top: number; bottom: number },
  mode: GraphMode,
) {
  const padding = 96;
  const scale = Math.min(2, (3000 - 2 * padding) / Math.max(1, right - left, bottom - top));
  const size = {
    x: Math.max(320, Math.ceil((right - left) * scale + 2 * padding)),
    y: Math.max(240, Math.ceil((bottom - top) * scale + 2 * padding)),
  };
  const nodes = notes.map(({ id, title }) => ({
    id,
    title,
    point: {
      x: size.x / 2 + (layout.positions[id].x + (offsets[id]?.x ?? 0) - (left + right) / 2) * scale,
      y: size.y / 2 + (layout.positions[id].y + (offsets[id]?.y ?? 0) - (top + bottom) / 2) * scale,
    },
    priority: Math.min(10, layout.neighbors.get(id)?.size ?? 0),
  }));
  const points = new Map(nodes.map(({ id, point }) => [id, point]));
  const canvas = document.createElement("canvas");
  canvas.width = size.x;
  canvas.height = size.y;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");

  context.fillStyle = "#0b1425";
  context.fillRect(0, 0, size.x, size.y);
  context.strokeStyle = "#698ab3";
  context.lineWidth = 1.2;
  for (const { from, to, branch } of layout.edges) {
    context.setLineDash(mode === "tree" && !branch ? [3, 5] : []);
    context.stroke(new Path2D(graphEdgePath(points.get(from)!, points.get(to)!, mode)));
  }
  context.setLineDash([]);

  context.font = "500 13px Inter, sans-serif";
  context.textBaseline = "middle";
  const labels = placeGraphLabels(nodes, size, mode, 3, (title) => context.measureText(title).width);
  for (const { id, title, point } of nodes) {
    context.fillStyle = "#a9ccff";
    context.beginPath();
    context.arc(point.x, point.y, layout.parents.get(id) === null ? 7 : 5, 0, 2 * Math.PI);
    context.fill();

    const label = labels[id];
    if (!label) continue;
    context.fillStyle = "#091326";
    context.strokeStyle = "#354b73";
    context.fillRect(label.x, label.y, label.width, label.height);
    context.strokeRect(label.x, label.y, label.width, label.height);
    context.fillStyle = "#daeaff";
    context.fillText(title, label.x + 9, label.y + label.height / 2, label.width - 18);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((image) => {
      if (image) resolve(image);
      else reject(new Error("PNG encoding failed"));
    }, "image/png");
  });
}
