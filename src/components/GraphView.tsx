import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowLeft, ArrowUpRight, Crosshair, GitBranch, Minus, Network, Plus, RotateCcw, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryBadge } from "./NotesList";
import { branchIds, graphLayout, type GraphMode, type Point } from "@/lib/graphLayout";
import { useStore } from "@/store/useStore";

type Offsets = Record<string, Point>;
type Layouts = Record<GraphMode, Offsets>;
type Camera = { pan: Point; zoom: number };
type Drag = {
  pointerId: number;
  start: Point;
  nodes: string[];
  node: string | undefined;
  camera: Camera;
  offsets: Offsets;
  moved: boolean;
};

const origin = { x: 0, y: 0 };
const initialCamera = { pan: origin, zoom: 1 };
const modes = [
  { id: "constellation", label: "Constelação", icon: Network },
  { id: "tree", label: "Árvore", icon: Workflow },
] as const;
const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

function zoomAt(current: Camera, factor: number, anchor = origin): Camera {
  const zoom = Math.max(.4, Math.min(3.5, current.zoom * factor));
  const ratio = zoom / current.zoom;
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - current.pan.x) * ratio,
      y: anchor.y - (anchor.y - current.pan.y) * ratio,
    },
  };
}

function loadLayouts(key: string): Layouts {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved?.constellation && saved?.tree) return saved;
  } catch {
    // O grafo pode ser usado mesmo quando o navegador bloqueia o armazenamento.
  }
  return { constellation: {}, tree: {} };
}

export function GraphView({ onOpen, onClose }: { onOpen: (id: string) => void; onClose: () => void }) {
  const { notes, loading, error, refresh, demo, user, orgId } = useStore();
  const storageKey = "neuranote:map:" + (demo ? "demo" : JSON.stringify([user?.id, orgId]));
  const [mode, setMode] = useState<GraphMode>("constellation");
  const [focusId, setFocusId] = useState("");
  const [branch, setBranch] = useState(true);
  const [layouts, setLayouts] = useState(() => loadLayouts(storageKey));
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const [size, setSize] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const activeDrag = useRef<Drag | null>(null);
  const offsets = layouts[mode];
  const layout = useMemo(() => graphLayout(notes, mode), [notes, mode]);
  const focused = notes.find((note) => note.id === focusId) ?? notes.find((note) => note.id === layout.center);
  const neighbors = layout.neighbors.get(focused?.id ?? "");
  const bounds = useMemo(() => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { x, y } of Object.values(layout.positions)) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return notes.length ? { left, right, top, bottom } : { left: 0, right: 0, top: 0, bottom: 0 };
  }, [layout, notes.length]);
  const center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
  const fit = Math.min(1.55, Math.max(.08, Math.min(
    (size.x - (mode === "tree" ? 146 : 80)) / Math.max(260, bounds.right - bounds.left),
    (size.y - 72) / Math.max(200, bounds.bottom - bounds.top),
  )));
  const scale = fit * camera.zoom;
  const screen = Object.fromEntries(notes.map(({ id }) => {
    const { x, y } = layout.positions[id];
    const delta = offsets[id] ?? origin;
    return [id, {
      x: size.x / 2 + camera.pan.x + (x + delta.x - center.x) * scale - (mode === "tree" ? 36 : 0),
      y: size.y / 2 + camera.pan.y + (y + delta.y - center.y) * scale,
    }];
  }));

  useEffect(() => {
    const viewport = stage.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ x: entry.contentRect.width, y: entry.contentRect.height });
    });
    observer.observe(viewport);
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || activeDrag.current) return;
      event.preventDefault();
      const rect = viewport!.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
      setCamera((current) => zoomAt(current, Math.exp(-event.deltaY * .0018), anchor));
    }
    viewport.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      viewport.removeEventListener("wheel", wheel);
    };
  }, []);

  function save(next: Layouts) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // A posição permanece disponível enquanto a tela estiver aberta.
    }
  }

  function moveNodes(source: Offsets, ids: string[], movement: Point) {
    const next = { ...source };
    for (const id of ids) {
      const start = source[id] ?? origin;
      next[id] = { x: start.x + movement.x / scale, y: start.y + movement.y / scale };
    }
    return next;
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    const target = (event.target as Element).closest<HTMLButtonElement>("[data-node]");
    const node = target?.dataset.node;
    activeDrag.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      nodes: node ? (branch && !event.altKey ? branchIds(node, layout.children) : [node]) : [],
      node, camera, offsets, moved: false,
    };
    target?.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragTo(event: PointerEvent<HTMLDivElement>) {
    const drag = activeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const movement = { x: event.clientX - drag.start.x, y: event.clientY - drag.start.y };
    if (!drag.moved) {
      if (Math.hypot(movement.x, movement.y) < 5) return;
      drag.moved = true;
      setIsDragging(true);
      if (drag.node) setFocusId(drag.node);
    }
    if (drag.node) {
      setLayouts({ ...layouts, [mode]: moveNodes(drag.offsets, drag.nodes, movement) });
    } else {
      setCamera({ ...drag.camera, pan: { x: drag.camera.pan.x + movement.x, y: drag.camera.pan.y + movement.y } });
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = activeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    activeDrag.current = null;
    setIsDragging(false);
    if (event.type === "pointerup" && drag.node) {
      setFocusId(drag.node);
      if (drag.moved) {
        const movement = { x: event.clientX - drag.start.x, y: event.clientY - drag.start.y };
        const next = { ...layouts, [mode]: moveNodes(drag.offsets, drag.nodes, movement) };
        setLayouts(next);
        save(next);
      }
    } else if (event.type === "pointercancel") {
      setLayouts({ ...layouts, [mode]: drag.offsets });
      setCamera(drag.camera);
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const arrow = arrows[event.key];
    const node = (event.target as Element).closest<HTMLButtonElement>("[data-node]")?.dataset.node;
    if (arrow) {
      event.preventDefault();
      const movement = { x: arrow.x * 32, y: arrow.y * 32 };
      if (node && event.shiftKey) {
        const ids = branch && !event.altKey ? branchIds(node, layout.children) : [node];
        const next = { ...layouts, [mode]: moveNodes(offsets, ids, movement) };
        setLayouts(next);
        setFocusId(node);
        save(next);
      } else {
        setCamera((current) => ({ ...current, pan: { x: current.pan.x + movement.x, y: current.pan.y + movement.y } }));
      }
    } else if (["+", "-", "0"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "0") setCamera(initialCamera);
      else setCamera((current) => zoomAt(current, event.key === "+" ? 1.25 : .8));
    }
  }

  function resetLayout() {
    const next = { ...layouts, [mode]: {} };
    setLayouts(next);
    save(next);
    setCamera(initialCamera);
  }

  return (
    <main className="graph-screen" data-mode={mode}>
      <header className="graph-screen-header">
        <Button className="graph-back" variant="ghost" onClick={onClose} aria-label="Voltar às notas">
          <ArrowLeft aria-hidden="true" /><span>Notas</span>
        </Button>
        <h1>Grafo de conhecimento</h1>
        <div className="graph-modes" role="group" aria-label="Visualização">
          {modes.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-pressed={mode === id} onClick={() => { setMode(id); setCamera(initialCamera); }}>
              <Icon aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </header>
      <div className="graph-tools">
        <span className="graph-count"><GitBranch aria-hidden="true" /> {notes.length} {notes.length === 1 ? "nota" : "notas"} · {layout.edges.length} {layout.edges.length === 1 ? "conexão" : "conexões"}</span>
        <label className="graph-branch"><input type="checkbox" checked={branch} onChange={(event) => setBranch(event.target.checked)} /> Arrastar ramo</label>
        <div className="graph-controls" aria-label="Zoom e organização">
          <button aria-label="Reduzir zoom" disabled={camera.zoom <= .4} onClick={() => setCamera((current) => zoomAt(current, .8))}><Minus aria-hidden="true" /></button>
          <output aria-live="polite">{Math.round(camera.zoom * 100)}%</output>
          <button aria-label="Aumentar zoom" disabled={camera.zoom >= 3.5} onClick={() => setCamera((current) => zoomAt(current, 1.25))}><Plus aria-hidden="true" /></button>
          <button aria-label="Enquadrar mapa" title="Enquadrar mapa" onClick={() => setCamera(initialCamera)}><Crosshair aria-hidden="true" /></button>
          <button aria-label="Reorganizar nós" title="Reorganizar nós" onClick={resetLayout}><RotateCcw aria-hidden="true" /></button>
        </div>
      </div>
      <div className="graph-stage" ref={stage} data-dragging={isDragging || undefined}
        tabIndex={0} role="region" aria-label="Mapa de conexões" aria-describedby="graph-help"
        onPointerDown={startDrag} onPointerMove={dragTo} onPointerUp={finishDrag} onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag} onKeyDown={handleKeys}>
        <svg aria-hidden="true">
          {layout.edges.map(({ from, to, branch: treeEdge }) => {
            const a = screen[from], b = screen[to];
            const bend = (a.x + b.x) / 2;
            const path = mode === "tree"
              ? `M${a.x},${a.y} C${bend},${a.y} ${bend},${b.y} ${b.x},${b.y}`
              : `M${a.x},${a.y} L${b.x},${b.y}`;
            return <path key={from + "/" + to} d={path} data-active={from === focused?.id || to === focused?.id || undefined}
              data-cross={mode === "tree" && !treeEdge || undefined} />;
          })}
        </svg>
        {size.x > 0 && notes.map((note) => {
          const position = screen[note.id];
          const active = note.id === focused?.id;
          const nearby = neighbors?.has(note.id);
          const visible = position.x >= 0 && position.x <= size.x && position.y >= 0 && position.y <= size.y;
          return <button key={note.id} className="graph-node" data-node={note.id} data-category={note.category}
            data-hub={layout.parents.get(note.id) === null || undefined} aria-pressed={active}
            aria-label={"Selecionar " + note.title} title={note.title} tabIndex={visible ? 0 : -1}
            style={{ left: position.x, top: position.y }}
            onClick={(event) => { if (event.detail === 0) setFocusId(note.id); }}>
            <span className="graph-dot" aria-hidden="true" />
            {(active || nearby || (size.x >= 520 && camera.zoom >= .8) || camera.zoom >= 1.55) &&
              <span className="graph-label" data-side={position.x > size.x * .77 ? "left" : undefined} aria-hidden="true">{note.title}</span>}
          </button>;
        })}
        {!notes.length && <div className="graph-empty">
          <Network aria-hidden="true" />
          <p role={error ? "alert" : "status"}>{error || (loading ? "Carregando notas…" : "Crie uma nota para começar a explorar o grafo.")}</p>
          {error && <Button variant="outline" onPointerDown={(event) => event.stopPropagation()} onClick={refresh}>Tentar novamente</Button>}
        </div>}
      </div>
      <footer className="graph-footer">
        <p id="graph-help">Arraste o fundo para navegar. Use Shift e as setas para mover um nó com o teclado.</p>
        {focused && <div className="graph-focus">
          <div className="graph-focus-title"><CategoryBadge category={focused.category} />
            <label className="sr-only" htmlFor="graph-note">Localizar nota</label>
            <select id="graph-note" className="work-select" value={focused.id} onChange={(event) => {
              const id = event.target.value;
              const point = screen[id];
              setFocusId(id);
              if (point.x < 40 || point.x > size.x - 40 || point.y < 40 || point.y > size.y - 40) {
                setCamera((current) => ({
                  ...current, pan: { x: current.pan.x + size.x / 2 - point.x, y: current.pan.y + size.y / 2 - point.y },
                }));
              }
            }}>
              {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
            </select>
          </div>
          <Button variant="outline" onClick={() => onOpen(focused.id)}>Abrir nota <ArrowUpRight aria-hidden="true" /></Button>
        </div>}
      </footer>
    </main>
  );
}
