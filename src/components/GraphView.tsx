import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Crosshair, GitBranch, LogOut, Mail, Minus, Network, Plus, ScanSearch, SlidersHorizontal, Workflow } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CategoryBadge } from "./NotesList";
import { branchIds, graphLayout, type GraphMode, type GraphOrganization, type Point } from "@/lib/graphLayout";
import { placeGraphLabels } from "@/lib/graphLabels";
import { ApiError, request } from "@/lib/api";
import { graphEdgePath, renderGraphPng } from "@/lib/graphExport";
import { useStore, type Note } from "@/store/useStore";

type Offsets = Record<string, Point>;
type LayoutKey = GraphMode | `${GraphMode}-themes`;
type Layouts = Record<LayoutKey, Offsets> & { organization?: GraphOrganization };
type Camera = { pan: Point; zoom: number };
type Drag = {
  pointerId: number;
  start: Point;
  nodes: string[];
  node: string | undefined;
  camera: Camera;
  offsets: Offsets;
  moved: boolean;
  last: Point;
  lastAt: number;
  velocity: Point;
};

const origin = { x: 0, y: 0 };
const minZoom = .2;
const maxZoom = 32;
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
  const zoom = Math.max(minZoom, Math.min(maxZoom, current.zoom * factor));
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
  const defaults = { constellation: {}, tree: {}, "constellation-themes": {}, "tree-themes": {} };
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved?.constellation && saved?.tree) return { ...defaults, ...saved };
  } catch {
    // O grafo pode ser usado mesmo quando o navegador bloqueia o armazenamento.
  }
  return defaults;
}

function graphBounds(positions: Record<string, Point>, offsets: Offsets = {}) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [id, point] of Object.entries(positions)) {
    const shift = offsets[id] ?? origin;
    const x = point.x + shift.x, y = point.y + shift.y;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return Number.isFinite(left) ? { left, right, top, bottom } : { left: 0, right: 0, top: 0, bottom: 0 };
}

export function GraphView({ notes, agentFilter, onOpen, onClose }: {
  notes: Note[]; agentFilter: ReactNode; onOpen: (id: string) => void; onClose: () => void;
}) {
  const { loading, error, refresh, user, orgId, logout } = useStore();
  const storageKey = "neuranote:map:" + JSON.stringify([user?.id, orgId]);
  const [mode, setMode] = useState<GraphMode>("constellation");
  const [focusId, setFocusId] = useState("");
  const [branch, setBranch] = useState(true);
  const [layouts, setLayouts] = useState(() => loadLayouts(storageKey));
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const [size, setSize] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [snapshot, setSnapshot] = useState(0);
  const [hovered, setHovered] = useState("");
  const [morph, setMorph] = useState<{ from: Record<string, Point>; curve: number; progress: number } | null>(null);
  const morphFrame = useRef<number>();
  const [measure] = useState(() => {
    const context = document.createElement("canvas").getContext("2d");
    if (context) context.font = '500 13px Inter, sans-serif';
    return (title: string) => context?.measureText(title).width ?? title.length * 7;
  });
  const stage = useRef<HTMLDivElement>(null);
  const activeDrag = useRef<Drag | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinching = useRef(false);
  const organization = layouts.organization ?? "connections";
  const layoutKey: LayoutKey = organization === "themes" ? `${mode}-themes` : mode;
  const offsets = layouts[layoutKey];
  const layout = useMemo(() => graphLayout(notes, mode, organization), [notes, mode, organization]);
  const focused = notes.find((note) => note.id === focusId) ?? notes.find((note) => note.id === layout.center);
  const highlighted = hovered || focusId;
  const related = layout.neighbors.get(highlighted);
  const isDimmed = (id: string) => Boolean(related && id !== highlighted && !related.has(id));
  const neighbors = layout.neighbors.get(focused?.id ?? "");
  const bounds = useMemo(() => graphBounds(layout.positions), [layout.positions]);
  const center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
  const fit = Math.min(1.55, Math.max(.08, Math.min(
    (size.x - (mode === "tree" ? 146 : 80)) / Math.max(260, bounds.right - bounds.left),
    (size.y - 72) / Math.max(200, bounds.bottom - bounds.top),
  )));
  const scale = fit * camera.zoom;
  const screen = Object.fromEntries(notes.map(({ id }) => {
    const { x, y } = layout.positions[id];
    const delta = offsets[id] ?? origin;
    const target = {
      x: size.x / 2 + camera.pan.x + (x + delta.x - center.x) * scale,
      y: size.y / 2 + camera.pan.y + (y + delta.y - center.y) * scale,
    };
    const source = morph?.from[id];
    return [id, source && morph ? {
      x: source.x + (target.x - source.x) * morph.progress,
      y: source.y + (target.y - source.y) * morph.progress,
    } : target];
  }));
  const labels = placeGraphLabels(notes.map((note) => ({
    id: note.id, title: note.title, point: screen[note.id],
    priority: (note.id === focused?.id ? 100 : neighbors?.has(note.id) ? 30 : 0) +
      Math.min(10, layout.neighbors.get(note.id)?.size ?? 0),
  })), size, mode, camera.zoom, measure);
  const selectedLabel = focused && labels[focused.id];
  const selectedPoint = focused && screen[focused.id];
  const targetCurve = Number(mode === "tree");
  const curve = morph ? morph.curve + (targetCurve - morph.curve) * morph.progress : targetCurve;

  useEffect(() => () => cancelAnimationFrame(morphFrame.current ?? 0), []);

  function animateLayout(duration = 260, settling = false) {
    cancelAnimationFrame(morphFrame.current ?? 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMorph(null);
      return;
    }
    const start = performance.now();
    setMorph({ from: screen, curve, progress: 0 });
    function frame(now: number) {
      const elapsed = Math.min(1, (now - start) / duration);
      if (elapsed === 1) {
        setMorph(null);
        return;
      }
      const progress = settling
        ? 1 - Math.exp(-6 * elapsed) * Math.cos(elapsed * 7)
        : 1 - (1 - elapsed) ** 3;
      setMorph({ from: screen, curve, progress });
      morphFrame.current = requestAnimationFrame(frame);
    }
    morphFrame.current = requestAnimationFrame(frame);
  }

  useEffect(() => {
    const viewport = stage.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ x: entry.contentRect.width, y: entry.contentRect.height });
    });
    observer.observe(viewport);
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || activeDrag.current || pinching.current) return;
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
    if (morph) {
      cancelAnimationFrame(morphFrame.current ?? 0);
      setMorph(null);
    }
    if (event.pointerType === "touch") {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      event.currentTarget.setPointerCapture(event.pointerId);
      if (touches.current.size >= 2) {
        const drag = activeDrag.current;
        if (drag?.node && drag.moved) setLayouts((current) => ({ ...current, [layoutKey]: drag.offsets }));
        activeDrag.current = null;
        pinching.current = true;
        setIsDragging(false);
        return;
      }
    }
    if (event.button !== 0 || !event.isPrimary) return;
    const target = (event.target as Element).closest<HTMLButtonElement>("[data-node]");
    let node = target?.dataset.node;
    if (node) {
      const rect = event.currentTarget.getBoundingClientRect();
      const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      let nearest = Infinity;
      // Em zoom baixo, as áreas de toque podem se cruzar. Use o centro mais próximo.
      for (const [id, point] of Object.entries(screen)) {
        const distance = Math.hypot(pointer.x - point.x, pointer.y - point.y);
        if (distance < nearest) {
          node = id;
          nearest = distance;
        }
      }
      event.currentTarget.querySelector<HTMLButtonElement>(
        `[data-node="${CSS.escape(node)}"]`,
      )?.focus({ preventScroll: true });
    }
    activeDrag.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      last: { x: event.clientX, y: event.clientY },
      lastAt: event.timeStamp,
      velocity: origin,
      nodes: node ? (branch && !event.altKey ? branchIds(node, layout.children) : [node]) : [],
      node, camera, offsets, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragTo(event: PointerEvent<HTMLDivElement>) {
    if (touches.current.has(event.pointerId)) {
      const old = [...touches.current.values()];
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinching.current && old.length === 2) {
        const [a, b] = [...touches.current.values()];
        const [previousA, previousB] = old;
        const formerDistance = Math.hypot(previousA.x - previousB.x, previousA.y - previousB.y);
        if (formerDistance < 8) return;
        const factor = Math.hypot(a.x - b.x, a.y - b.y) / formerDistance;
        const rect = event.currentTarget.getBoundingClientRect();
        const oldCenter = { x: (previousA.x + previousB.x) / 2, y: (previousA.y + previousB.y) / 2 };
        const anchor = { x: oldCenter.x - rect.left - rect.width / 2, y: oldCenter.y - rect.top - rect.height / 2 };
        const translation = { x: (a.x + b.x) / 2 - oldCenter.x, y: (a.y + b.y) / 2 - oldCenter.y };
        setCamera((current) => {
          const next = zoomAt(current, factor, anchor);
          return { ...next, pan: { x: next.pan.x + translation.x, y: next.pan.y + translation.y } };
        });
        return;
      }
      if (pinching.current) return;
    }
    const drag = activeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const movement = { x: event.clientX - drag.start.x, y: event.clientY - drag.start.y };
    const dt = Math.max(8, event.timeStamp - drag.lastAt);
    drag.velocity = {
      x: (event.clientX - drag.last.x) / dt,
      y: (event.clientY - drag.last.y) / dt,
    };
    drag.last = { x: event.clientX, y: event.clientY };
    drag.lastAt = event.timeStamp;
    if (!drag.moved) {
      if (Math.hypot(movement.x, movement.y) < 5) return;
      drag.moved = true;
      setIsDragging(true);
      if (drag.node) setFocusId(drag.node);
    }
    if (drag.node) {
      setLayouts({ ...layouts, [layoutKey]: moveNodes(drag.offsets, drag.nodes, movement) });
    } else {
      setCamera({ ...drag.camera, pan: { x: drag.camera.pan.x + movement.x, y: drag.camera.pan.y + movement.y } });
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    touches.current.delete(event.pointerId);
    if (pinching.current && touches.current.size === 0) pinching.current = false;
    const drag = activeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    activeDrag.current = null;
    setIsDragging(false);
    if (event.type === "pointerup" && drag.node) {
      setFocusId(drag.node);
      if (drag.moved) {
        const movement = { x: event.clientX - drag.start.x, y: event.clientY - drag.start.y };
        if (mode === "constellation" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          if (event.timeStamp - drag.lastAt < 90) {
            movement.x += Math.max(-18, Math.min(18, drag.velocity.x * 18));
            movement.y += Math.max(-18, Math.min(18, drag.velocity.y * 18));
          }
          const from = layout.positions[drag.node];
          const offset = drag.offsets[drag.node] ?? origin;
          const dropped = { x: from.x + offset.x + movement.x / scale, y: from.y + offset.y + movement.y / scale };
          let nearest = 95;
          let attraction = origin;
          for (const id of layout.neighbors.get(drag.node) ?? []) {
            if (drag.nodes.includes(id)) continue;
            const position = layout.positions[id];
            const shift = offsets[id] ?? origin;
            const dx = (position.x + shift.x - dropped.x) * scale;
            const dy = (position.y + shift.y - dropped.y) * scale;
            const distance = Math.hypot(dx, dy);
            if (distance < 28 || distance >= nearest) continue;
            nearest = distance;
            attraction = { x: dx * .13, y: dy * .13 };
          }
          movement.x += attraction.x;
          movement.y += attraction.y;
          if (attraction !== origin || event.timeStamp - drag.lastAt < 90) animateLayout(235, true);
        }
        const next = { ...layouts, [layoutKey]: moveNodes(drag.offsets, drag.nodes, movement) };
        setLayouts(next);
        save(next);
      }
    } else if (event.type === "pointercancel") {
      setLayouts({ ...layouts, [layoutKey]: drag.offsets });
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
        const next = { ...layouts, [layoutKey]: moveNodes(offsets, ids, movement) };
        setLayouts(next);
        setFocusId(node);
        save(next);
      } else {
        setCamera((current) => ({ ...current, pan: { x: current.pan.x + movement.x, y: current.pan.y + movement.y } }));
      }
    } else if (["+", "-", "0"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "0") frameMap();
      else setCamera((current) => zoomAt(current, event.key === "+" ? 1.25 : .8));
    }
  }

  function organize(criterion: GraphOrganization) {
    const key: LayoutKey = criterion === "themes" ? `${mode}-themes` : mode;
    const next = { ...layouts, organization: criterion, [key]: {} };
    setLayouts(next);
    save(next);
    setCamera(initialCamera);
  }

  function focusNote(id: string) {
    setFocusId(id);
    const point = screen[id];
    setCamera((current) => {
      const zoom = Math.min(maxZoom, Math.max(current.zoom, 1.25 / fit));
      const ratio = zoom / current.zoom;
      return {
        zoom,
        pan: {
          x: (current.pan.x + size.x / 2 - point.x) * ratio,
          y: (current.pan.y + size.y / 2 - point.y) * ratio,
        },
      };
    });
  }

  function frameMap() {
    if (!notes.length || !Object.keys(offsets).length) {
      setCamera(initialCamera);
      return;
    }
    const { left, right, top, bottom } = graphBounds(layout.positions, offsets);
    const targetScale = Math.min(
      (size.x - (mode === "tree" ? 146 : 80)) / Math.max(260, right - left),
      (size.y - 72) / Math.max(200, bottom - top),
    );
    const zoom = Math.max(minZoom, Math.min(maxZoom, targetScale / fit));
    setCamera({
      zoom,
      pan: {
        x: (center.x - (left + right) / 2) * zoom * fit,
        y: (center.y - (top + bottom) / 2) * zoom * fit,
      },
    });
  }

  async function exportGraph() {
    setExporting(true);
    try {
      const image = await renderGraphPng(notes, layout, offsets, graphBounds(layout.positions, offsets), mode);
      setSnapshot((count) => count + 1);
      const form = new FormData();
      form.append("image", image, "neuranote-grafo.png");
      await request<void>("/graph/email", "POST", form);
      toast.success("Grafo enviado para o e-mail da sua conta.", { description: <SnapshotPreview image={image} /> });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Não foi possível enviar o grafo. Tente novamente.");
    } finally {
      setExporting(false);
    }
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
            <button key={id} aria-pressed={mode === id} onClick={() => {
              if (mode === id) return;
              animateLayout();
              setMode(id);
              setCamera(initialCamera);
            }}>
              <Icon aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        <Button className="graph-sign-out" variant="ghost" onClick={() => void logout()}><LogOut aria-hidden="true" /> Sair</Button>
      </header>
      <div className="graph-tools">
        {agentFilter}
        <span className="graph-count"><GitBranch aria-hidden="true" /> {notes.length} {notes.length === 1 ? "nota" : "notas"} · {layout.edges.length} {layout.edges.length === 1 ? "conexão" : "conexões"}</span>
        <label className="graph-branch"><input type="checkbox" checked={branch} onChange={(event) => setBranch(event.target.checked)} /> Arrastar ramo</label>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="graph-organize" disabled={!notes.length}>
              <SlidersHorizontal aria-hidden="true" /> Organizar
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-52" align="start">
            <DropdownMenuLabel>Organizar grafo</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={organization} onValueChange={(value) => organize(value as GraphOrganization)}>
              <DropdownMenuRadioItem value="connections">Por conexões</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="themes">Por tema</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => organize(organization)}>Restaurar posições</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" className="graph-organize" disabled={!notes.length || exporting} onClick={exportGraph}>
          <Mail aria-hidden="true" /> {exporting ? "Enviando…" : "Exportar para o e-mail"}
        </Button>
        <div className="graph-controls" aria-label="Zoom e organização">
          <button aria-label="Reduzir zoom" disabled={camera.zoom <= minZoom} onClick={() => setCamera((current) => zoomAt(current, .8))}><Minus aria-hidden="true" /></button>
          <output aria-live="polite">{Math.round(camera.zoom * 100)}%</output>
          <button aria-label="Aumentar zoom" disabled={camera.zoom >= maxZoom} onClick={() => setCamera((current) => zoomAt(current, 1.25))}><Plus aria-hidden="true" /></button>
          <button aria-label="Enquadrar mapa" title="Enquadrar mapa" onClick={frameMap}><Crosshair aria-hidden="true" /></button>
        </div>
      </div>
      <div className="graph-stage" ref={stage} data-dragging={isDragging || undefined}
        tabIndex={0} role="region" aria-label="Mapa de conexões" aria-describedby="graph-help"
        onPointerDown={startDrag} onPointerMove={dragTo} onPointerUp={finishDrag} onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag} onKeyDown={handleKeys}>
        {snapshot > 0 && <span key={snapshot} className="graph-snapshot" aria-hidden="true" />}
        <svg aria-hidden="true">
          {layout.edges.map(({ from, to, branch: treeEdge }) => {
            const path = graphEdgePath(screen[from], screen[to], mode, curve);
            const active = from === highlighted || to === highlighted;
            return <g key={from + "/" + to}>
              <path d={path} data-active={active || undefined} data-dimmed={isDimmed(from) || isDimmed(to) || undefined}
                data-cross={mode === "tree" && !treeEdge || undefined} />
              {active && !morph && !isDragging && <path d={path} pathLength={100} className="graph-edge-signal" />}
            </g>;
          })}
          {selectedLabel && selectedPoint && (
            <line className="graph-label-connector" x1={selectedPoint.x} y1={selectedPoint.y}
              x2={Math.max(selectedLabel.x, Math.min(selectedLabel.x + selectedLabel.width, selectedPoint.x))}
              y2={Math.max(selectedLabel.y, Math.min(selectedLabel.y + selectedLabel.height, selectedPoint.y))} />
          )}
        </svg>
        {size.x > 0 && notes.map((note) => {
          const position = screen[note.id];
          const active = note.id === focused?.id;
          const visible = position.x >= 0 && position.x <= size.x && position.y >= 0 && position.y <= size.y;
          return <button key={note.id} className="graph-node" data-node={note.id} data-category={note.category}
            data-hub={layout.parents.get(note.id) === null || undefined} aria-pressed={active}
            data-dimmed={isDimmed(note.id) || undefined} data-highlighted={note.id === highlighted || undefined}
            aria-label={"Selecionar " + note.title} title={note.title} tabIndex={visible ? 0 : -1}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(note.id); }}
            onPointerLeave={() => setHovered((current) => current === note.id ? "" : current)}
            style={{ left: position.x, top: position.y }}
            onClick={(event) => { if (event.detail === 0) setFocusId(note.id); }}>
            <span className="graph-dot" aria-hidden="true" />
          </button>;
        })}
        {notes.map((note) => {
          const box = labels[note.id];
          return box && <span key={note.id} className="graph-label" data-active={note.id === focused?.id || undefined}
            data-dimmed={isDimmed(note.id) || undefined}
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }} aria-hidden="true">{note.title}</span>;
        })}
        {!notes.length && <div className="graph-empty">
          <Network aria-hidden="true" />
          <p role={error ? "alert" : "status"}>{error || (loading ? "Carregando notas…" : "Crie uma nota para começar a explorar o grafo.")}</p>
          {error && <Button variant="outline" onPointerDown={(event) => event.stopPropagation()} onClick={refresh}>Tentar novamente</Button>}
        </div>}
      </div>
      <footer className="graph-footer">
        <p id="graph-help">Arraste o fundo para navegar. Use a roda do mouse ou o gesto de pinça para ampliar. Shift e as setas movem o nó pelo teclado.</p>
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
          <Button variant="ghost" size="icon" aria-label="Focar nota selecionada" title="Focar nota selecionada"
            onClick={() => focusNote(focused.id)}><ScanSearch aria-hidden="true" /></Button>
          <Button variant="outline" onClick={() => onOpen(focused.id)}>Abrir nota <ArrowUpRight aria-hidden="true" /></Button>
        </div>}
      </footer>
    </main>
  );
}

function SnapshotPreview({ image }: { image: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const source = URL.createObjectURL(image);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [image]);
  return url ? <img className="graph-toast-preview" src={url} alt="Prévia do grafo enviado" /> : null;
}
