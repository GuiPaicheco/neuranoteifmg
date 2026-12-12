import type { Note } from "@/data/notes";

export function noteAgents(notes: Note[]) {
  const agents = new Map<string, string>();
  for (const note of notes) {
    const id = note.created_by_agent_id;
    if (!id || agents.has(id)) continue;
    const origin = note.history.find((entry) => entry.action === "created" && entry.agent_id === id);
    agents.set(id, note.created_by_agent_name ?? origin?.agent_name ?? "IA sem identificação");
  }
  const counts = new Map<string, number>();
  for (const name of agents.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...agents].map(([id, name]) => ({
    id, label: counts.get(name) === 1 ? name : `${name} · ${id.slice(0, 8)}`,
  })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
