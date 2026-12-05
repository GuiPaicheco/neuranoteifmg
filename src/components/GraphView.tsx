import { CircleDot } from "lucide-react";
import { useStore } from "@/store/useStore";

export function GraphView({ onOpen }: { onOpen: (id: string) => void }) {
  const { notes } = useStore();
  if (!notes.length) return <p className="notes-empty">Crie uma nota para começar a explorar o grafo.</p>;

  const points = new Map(notes.map((note, index) => {
    const angle = index / notes.length * Math.PI * 2 - Math.PI / 2;
    const radius = notes.length === 1 ? 0 : 38;
    return [note.id, { x: 50 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius }];
  }));
  const edges = notes.flatMap((note) => note.connections
    .filter((id) => note.id < id && points.has(id)).map((id) => [note.id, id]));
  // A área do grafo cresce para manter o tamanho e a distância entre os alvos de toque.
  const minimum = Math.max(280, notes.length * 20);

  return (
    <div className="graph-layout">
      <div className="graph-viewport" tabIndex={0} role="region" aria-label="Mapa de conexões">
      <div className="graph-canvas" style={{ width: `max(100%, ${minimum}px)` }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {edges.map(([from, to]) => {
            const a = points.get(from)!;
            const b = points.get(to)!;
            return <line key={from + to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        {notes.map((note) => {
          const position = points.get(note.id)!;
          return <button aria-label={"Abrir " + note.title} title={note.title} key={note.id}
            style={{ left: position.x + "%", top: position.y + "%" }} onClick={() => onOpen(note.id)}>
            <CircleDot aria-hidden="true" />
            {notes.length <= 8 && <span className="graph-label" aria-hidden="true">{note.title}</span>}
          </button>;
        })}
      </div>
      </div>
      <section className="detail-section">
        <h2>Notas do grafo</h2>
        <ul className="connection-list">
          {notes.map((note) => <li key={note.id}><button onClick={() => onOpen(note.id)}>
            <CircleDot aria-hidden="true" /> <span>{note.title}</span>
          </button></li>)}
        </ul>
      </section>
    </div>
  );
}
