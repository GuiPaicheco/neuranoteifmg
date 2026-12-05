import type { Note } from "@/data/notes";

export type GraphMode = "constellation" | "tree";
export type GraphOrganization = "connections" | "themes";
export type Point = { x: number; y: number };

function themePositions(ranked: Note[]) {
  const themes = new Map<string, Note[]>();
  for (const note of ranked) {
    if (!themes.has(note.category)) themes.set(note.category, []);
    themes.get(note.category)!.push(note);
  }

  const columns = Math.ceil(Math.sqrt(themes.size));
  const step = Math.max(270, ...[...themes.values()].map(({ length }) => length * 34 + 185));
  const positions: Record<string, Point> = {};
  [...themes.values()].forEach((theme, index) => {
    const center = { x: (index % columns) * step, y: Math.floor(index / columns) * step * .72 };
    const radius = Math.max(78, theme.length * 17);
    theme.forEach((note, order) => {
      const angle = (order - 1) / Math.max(1, theme.length - 1) * Math.PI * 2 - Math.PI / 3;
      positions[note.id] = order === 0 ? center : {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      };
    });
  });
  return positions;
}

export function graphLayout(notes: Note[], mode: GraphMode, organization: GraphOrganization = "connections") {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const neighbors = new Map(notes.map(({ id }) => [id, new Set<string>()]));
  for (const note of notes) {
    for (const id of note.connections) {
      if (id === note.id || !byId.has(id)) continue;
      neighbors.get(note.id)!.add(id);
      neighbors.get(id)!.add(note.id);
    }
  }
  const byDegree = (a: Note, b: Note) => neighbors.get(b.id)!.size - neighbors.get(a.id)!.size;
  const central = notes.slice().sort(byDegree)[0];
  const byTheme = organization === "themes";
  const ranked = notes.slice().sort((a, b) =>
    (byTheme ? a.category.localeCompare(b.category, "pt-BR") : 0) || byDegree(a, b),
  );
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
      const direct = [...neighbors.get(current)!].sort((a, b) => byDegree(byId.get(a)!, byId.get(b)!));
      for (const neighbor of direct) {
        if (parents.has(neighbor)) continue;
        if (byTheme && byId.get(neighbor)!.category !== byId.get(id)!.category) continue;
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
  let lastCategory: string | undefined;
  for (const component of components) {
    const root = component[0];
    if (byTheme && lastCategory !== undefined && lastCategory !== byId.get(root)!.category) offset += 105;
    lastCategory = byId.get(root)!.category;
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
      offset = row + (byTheme ? 16 : 50);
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
    offset += byTheme ? Math.max(164, radius * 2 + 195) : Math.max(300, radius * 2 + 280);
  }

  const edges = notes.flatMap(({ id }) => [...neighbors.get(id)!]
    .filter((to) => id < to)
    .map((to) => ({ from: id, to, branch: parents.get(id) === to || parents.get(to) === id })));

  return {
    positions: byTheme && mode === "constellation" ? themePositions(ranked) : positions,
    edges, parents, children, neighbors, center: central?.id,
  };
}

export function branchIds(id: string, children: Map<string, string[]>) {
  const branch = [id];
  for (let index = 0; index < branch.length; index++) {
    branch.push(...(children.get(branch[index]) ?? []));
  }
  return branch;
}
