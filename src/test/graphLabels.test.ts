import { describe, expect, it } from "vitest";
import { placeGraphLabels } from "@/lib/graphLabels";

describe("rótulos do grafo", () => {
  it("prioriza a nota selecionada e evita colisões em um espaço apertado", () => {
    const labels = Array.from({ length: 14 }, (_, index) => ({
      id: String(index),
      title: "Uma nota com título relativamente longo",
      point: { x: 170 + index % 3 * 3, y: 128 + index % 4 * 5 },
      priority: index === 7 ? 100 : 0,
    }));
    const size = { x: 340, y: 260 };
    const boxes = placeGraphLabels(labels, size, "constellation", 1, (value) => value.length * 6);
    expect(boxes["7"]).toBeDefined();
    const entries = Object.values(boxes);
    expect(entries.length).toBeLessThan(labels.length);
    for (const [index, a] of entries.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(size.x);
      expect(a.y + a.height).toBeLessThanOrEqual(size.y);
      for (const b of entries.slice(index + 1)) {
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x ||
          a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
  });
});
