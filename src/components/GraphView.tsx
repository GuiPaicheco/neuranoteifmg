import { useState, type CSSProperties } from "react";
import { ArrowUpRight, GitBranch, Minus, Plus } from "lucide-react";
import { useStore } from "@/store/useStore";
import { Button } from "@/components/ui/button";
import { CategoryBadge } from "./NotesList";

export function GraphView({ onOpen }: { onOpen: (id: string) => void }) {
  const { notes } = useStore();
  const [focusId, setFocusId] = useState("");
  const [zoom, setZoom] = useState(100);
  if (!notes.length) return <p className="notes-empty">Crie uma nota para começar a explorar o grafo.</p>;

  const hub = notes.reduce((leader, note) => note.connections.length > leader.connections.length ? note : leader);
  const satellites = notes.filter((note) => note !== hub);
  const points = new Map([[hub.id, { x: 50, y: 50 }]]);
  satellites.forEach((note, index) => {
    const angle = index / satellites.length * Math.PI * 2 - Math.PI / 2;
    const radius = satellites.length % 2 === 0 && index % 2 === 0 ? 30 : 38;
    points.set(note.id, { x: 50 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius });
  });
  const edges = notes.flatMap((note) => note.connections
    .filter((id) => note.id < id && points.has(id)).map((id) => [note.id, id]));
  const focused = notes.find((note) => note.id === focusId) ?? hub;
  const related = notes.filter((note) => focused.connections.includes(note.id));
  const minimum = Math.round(Math.max(280, notes.length * 20) * zoom / 100);

  return (
    <div className="graph-layout">
      <section className="graph-board" aria-label="Grafo interativo">
        <header className="graph-toolbar">
          <span><GitBranch aria-hidden="true" /> {notes.length} notas · {edges.length} conexões</span>
          <div aria-label="Zoom do grafo">
            <button aria-label="Reduzir zoom" disabled={zoom === 100} onClick={() => setZoom(zoom - 25)}><Minus aria-hidden="true" /></button>
            <output aria-live="polite">{zoom}%</output>
            <button aria-label="Aumentar zoom" disabled={zoom === 175} onClick={() => setZoom(zoom + 25)}><Plus aria-hidden="true" /></button>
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
              return <button className="graph-node" aria-label={"Selecionar " + note.title} title={note.title} key={note.id}
                aria-pressed={focused.id === note.id} data-category={note.category}
                style={{ left: position.x + "%", top: position.y + "%" }} onClick={() => setFocusId(note.id)}>
                <span className="graph-dot" aria-hidden="true" />
                {notes.length <= 10 && <span className="graph-label" aria-hidden="true">{note.title}</span>}
              </button>;
            })}
          </div>
        </div>
      </section>
      <section className="graph-inspector" aria-labelledby="graph-selection">
        <label htmlFor="graph-note">Explorar nota</label>
        <select id="graph-note" className="work-select" value={focused.id} onChange={(event) => setFocusId(event.target.value)}>
          {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
        </select>
        <div className="graph-selection">
          <CategoryBadge category={focused.category} />
          <h2 id="graph-selection">{focused.title}</h2>
          <Button variant="outline" onClick={() => onOpen(focused.id)}>Abrir nota <ArrowUpRight aria-hidden="true" /></Button>
        </div>
        <h3>Conexões diretas</h3>
        {related.length === 0 ? <p className="text-muted-foreground">Nenhuma conexão direta.</p> : (
          <ul className="connection-list">
            {related.map((note) => <li key={note.id}>
              <button onClick={() => setFocusId(note.id)}><GitBranch aria-hidden="true" /> {note.title}</button>
            </li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
