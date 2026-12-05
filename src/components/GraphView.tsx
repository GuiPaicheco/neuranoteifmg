import { useState, type CSSProperties } from "react";
import { ArrowUpRight, GitBranch, Maximize, Minus, Plus } from "lucide-react";
import { useStore, type Note } from "@/store/useStore";
import { Button } from "@/components/ui/button";
import { CategoryBadge } from "./NotesList";

function layoutGraph(notes: Note[], center: Note) {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const positions = new Map([[center.id, { x: 50, y: 49 }]]);
  const seen = new Set([center.id]);
  const rings: Note[][] = [];
  let ring = [center];

  // Organize as notas pela distância real até a nota mais conectada.
  while (ring.length > 0) {
    const next: Note[] = [];
    for (const note of ring) {
      for (const id of note.connections) {
        const neighbor = byId.get(id);
        if (neighbor && !seen.has(id)) {
          seen.add(id);
          next.push(neighbor);
        }
      }
    }
    if (next.length > 0) rings.push(next);
    ring = next;
  }

  const isolated = notes.filter((note) => !seen.has(note.id));
  if (isolated.length) rings.push(isolated);
  rings.forEach((neighbors, layer) => {
    const radius = 20 + 18 * layer / Math.max(1, rings.length - 1) + (rings.length === 1 ? 11 : 0);
    neighbors.forEach((note, index) => {
      const angle = index / neighbors.length * Math.PI * 2 - Math.PI / 2 + layer * .78;
      // Uma leve variação de raio separa rótulos na mesma camada.
      const distance = radius - (index % 2) * Math.min(4, radius / 5);
      positions.set(note.id, { x: 50 + Math.cos(angle) * distance, y: 49 + Math.sin(angle) * distance });
    });
  });
  return positions;
}

export function GraphView({ onOpen }: { onOpen: (id: string) => void }) {
  const { notes } = useStore();
  const [focusId, setFocusId] = useState("");
  const [zoom, setZoom] = useState(100);
  if (!notes.length) return <p className="notes-empty">Crie uma nota para começar a explorar o grafo.</p>;

  const hub = notes.reduce((leader, note) => note.connections.length > leader.connections.length ? note : leader);
  const points = layoutGraph(notes, hub);
  const edges = notes.flatMap((note) => note.connections
    .filter((id) => note.id < id && points.has(id)).map((id) => [note.id, id] as const));
  const focused = notes.find((note) => note.id === focusId) ?? hub;
  const related = notes.filter((note) => focused.connections.includes(note.id));
  const minimum = Math.round(Math.max(290, notes.length * 22) * zoom / 100);

  return (
    <div className="graph-layout">
      <section className="graph-board" aria-label="Grafo interativo">
        <header className="graph-toolbar">
          <span><GitBranch aria-hidden="true" /> {notes.length} {notes.length === 1 ? "nota" : "notas"} · {edges.length} {edges.length === 1 ? "conexão" : "conexões"}</span>
          <div aria-label="Zoom do grafo">
            <button aria-label="Reduzir zoom" disabled={zoom === 100} onClick={() => setZoom(zoom - 25)}><Minus aria-hidden="true" /></button>
            <output className="graph-zoom" aria-live="polite">{zoom}%</output>
            <button aria-label="Aumentar zoom" disabled={zoom === 175} onClick={() => setZoom(zoom + 25)}><Plus aria-hidden="true" /></button>
            <button aria-label="Restaurar zoom" title="Restaurar zoom" disabled={zoom === 100} onClick={() => setZoom(100)}><Maximize aria-hidden="true" /></button>
          </div>
        </header>
        <div className="graph-viewport" tabIndex={0} role="region" aria-label="Mapa de conexões">
          <div className="graph-canvas" style={{ "--graph-width": `max(${zoom}%, ${minimum}px)` } as CSSProperties}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {edges.map(([from, to]) => {
                const a = points.get(from)!;
                const b = points.get(to)!;
                return <line className={from === focused.id || to === focused.id ? "active-edge" : undefined}
                  key={from + "/" + to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" />;
              })}
            </svg>
            {notes.map((note) => {
              const position = points.get(note.id)!;
              const selection = focused.id === note.id;
              const nearby = focused.connections.includes(note.id);
              const side = position.x > 76 ? "left" : position.x < 24 ? "right" : "below";
              return <button className="graph-node" aria-label={"Selecionar " + note.title} title={note.title} key={note.id}
                aria-pressed={selection} data-category={note.category} data-hub={note === hub || undefined}
                data-nearby={nearby || undefined} data-label-side={side}
                style={{ left: position.x + "%", top: position.y + "%" }} onClick={() => setFocusId(note.id)}>
                <span className="graph-dot" aria-hidden="true" />
                {(selection || nearby || notes.length <= 8) && <span className="graph-label" aria-hidden="true">{note.title}</span>}
              </button>;
            })}
          </div>
        </div>
      </section>
      <section className="graph-inspector" aria-labelledby="graph-selection">
        <div className="graph-selection">
          <CategoryBadge category={focused.category} />
          <h2 id="graph-selection" aria-live="polite">{focused.title}</h2>
          <p>{related.length} {related.length === 1 ? "conexão direta" : "conexões diretas"}</p>
          <Button variant="outline" onClick={() => onOpen(focused.id)}>Abrir nota <ArrowUpRight aria-hidden="true" /></Button>
        </div>
        <div className="graph-jump">
          <label htmlFor="graph-note">Localizar nota</label>
          <select id="graph-note" className="work-select" value={focused.id} onChange={(event) => setFocusId(event.target.value)}>
            {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
          </select>
        </div>
        {related.length > 0 && (
          <ul className="connection-list" aria-label="Notas conectadas">
            {related.map((note) => <li key={note.id}>
              <button onClick={() => setFocusId(note.id)}><GitBranch aria-hidden="true" /> {note.title}</button>
            </li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
