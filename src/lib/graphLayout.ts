import type { Note } from "@/data/notes";

export type GraphMode = "constellation" | "tree";
export type Point = { x: number; y: number };

export function graphLayout(notes: Note[], mode: GraphMode) {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const neighbors = new Map(notes.map(({ id }) => [id, new Set<string>()]));
  for (const note of notes) {
    for (const id of note.connections) {
      if (id === note.id || !byId.has(id)) continue;
      neighbors.get(note.id)!.add(id);
      neighbors.get(id)!.add(note.id);
    }
  }
  const ranked = notes.slice().sort((a, b) => neighbors.get(b.id)!.size - neighbors.get(a.id)!.size);
  const parents = new Map<string, string | null>();
  const children = new Map(notes.map(({ id }) => [id, [] as string[]]));
  const depths = new Map<string, number>();
  const components: string[][] = [];

  // A árvore usa a primeira ligação encontrada a partir do nó mais conectado.
  // As demais ligações continuam visíveis como ligações cruzadas.
  for (const { id } of ranked) {
    if (parents.has(id)) continue;
    const component = [id];
    parents.set(id, null);
    depths.set(id, 0);
    for (let index = 0; index < component.length; index++) {
      const current = component[index];
      for (const neighbor of neighbors.get(current)!) {
        if (parents.has(neighbor)) continue;
        parents.set(neighbor, current);
        depths.set(neighbor, depths.get(current)! + 1);
        children.get(current)!.push(neighbor);
        component.push(neighbor);
      }
    }
    components.push(component);
  }

  const positions: Record<string, Point> = {};
  let offset = 0;
  for (const component of components) {
    const root = component[0];
    if (mode === "tree") {
      const stack = [root];
      const ordered: string[] = [];
      let row = offset;
      while (stack.length) {
        const id = stack.pop()!;
        ordered.push(id);
        const next = children.get(id)!;
        if (!next.length) {
          positions[id] = { x: depths.get(id)! * 250, y: row };
          row += 64;
        }
        for (let index = next.length - 1; index >= 0; index--) stack.push(next[index]);
      }
      for (const id of ordered.reverse()) {
        const next = children.get(id)!;
        if (!next.length) continue;
        positions[id] = {
          x: depths.get(id)! * 250,
          y: (positions[next[0]].y + positions[next[next.length - 1]].y) / 2,
        };
      }
      offset = row + 50;
      continue;
    }

    const rings = new Map<number, string[]>();
    for (const id of component.slice(1)) {
      const depth = depths.get(id)!;
      if (!rings.has(depth)) rings.set(depth, []);
      rings.get(depth)!.push(id);
    }

    let radius = 0;
    positions[root] = { x: offset, y: 0 };
    for (const [depth, ring] of rings) {
      radius = Math.max(radius + (depth === 1 ? 162 : 125), ring.length * 13);
      ring.forEach((id, index) => {
        const angle = (index / ring.length) * Math.PI * 2 - Math.PI / 2 + (depth - 1) * .44;
        const distance = radius - (index % 2) * 21;
        positions[id] = { x: offset + Math.cos(angle) * distance, y: Math.sin(angle) * distance };
      });
    }
    offset += Math.max(300, radius * 2 + 280);
  }

  const edges = notes.flatMap(({ id }) => [...neighbors.get(id)!]
    .filter((to) => id < to)
    .map((to) => ({ from: id, to, branch: parents.get(id) === to || parents.get(to) === id })));

  return { positions, edges, parents, children, neighbors, center: ranked[0]?.id };
}

export function branchIds(id: string, children: Map<string, string[]>) {
  const branch = [id];
  for (let index = 0; index < branch.length; index++) {
    branch.push(...(children.get(branch[index]) ?? []));
  }
  return branch;
}
