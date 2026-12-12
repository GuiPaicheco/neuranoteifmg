const nodes = [
  { x: 310, y: 192, label: "Conectividade", primary: true },
  { x: 154, y: 95, label: "Ideias" },
  { x: 467, y: 100, label: "Tarefas" },
  { x: 495, y: 275, label: "Contexto" },
  { x: 185, y: 302, label: "Inteligência Artificial" },
  { x: 58, y: 218 }, { x: 301, y: 57 }, { x: 567, y: 189 }, { x: 340, y: 353 },
  { x: 83, y: 70 }, { x: 225, y: 145 }, { x: 385, y: 109 }, { x: 552, y: 73 },
  { x: 402, y: 235 }, { x: 274, y: 278 }, { x: 93, y: 328 }, { x: 561, y: 329 },
];

const links = [
  [0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 6], [2, 6], [2, 7],
  [3, 7], [3, 8], [4, 8], [4, 5], [1, 9], [0, 10], [1, 10], [6, 10],
  [10, 11], [2, 11], [11, 6], [2, 12], [7, 12], [0, 13], [13, 7],
  [13, 8], [0, 14], [8, 14], [5, 15], [15, 4], [3, 16], [7, 16],
];

export function NeuralPreview() {
  return (
    <figure className="neural-preview" onPointerMove={(event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
      event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
    }}>
      <svg viewBox="0 0 620 400" role="img" aria-label="Conectividade entre ideias, tarefas, contexto e inteligência artificial.">
        {links.map(([from, to], index) => {
          const a = nodes[from];
          const b = nodes[to];
          const path = `M${a.x} ${a.y} L${b.x} ${b.y}`;
          return (
            <g key={from + "-" + to}>
              <path d={path} className="neural-link" />
              {index < 4 && <circle r="3" className="neural-signal">
                <animateMotion path={path} dur={`${2.8 + index * .45}s`} begin={`${index * .7}s`} repeatCount="indefinite" />
              </circle>}
            </g>
          );
        })}
        {nodes.map(({ x, y, label, primary }) => (
          <g key={x} className="neural-point" data-primary={primary || undefined}>
            <circle cx={x} cy={y} r={primary ? 18 : label ? 12 : 8} className="neural-halo" />
            <circle cx={x} cy={y} r={primary ? 9 : label ? 5 : 3} />
            {label && <text x={x} y={y + (primary ? 39 : 30)} textAnchor="middle">{label}</text>}
          </g>
        ))}
      </svg>
      <figcaption>Cada ponto é uma nota. Cada linha conecta duas ideias.</figcaption>
    </figure>
  );
}
