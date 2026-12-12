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

function personKey(name: string) {
  return `person:${name.trim().normalize("NFC").toLocaleLowerCase("pt-BR")}`;
}

export function noteOrigins(notes: Note[], account?: { id: string; name: string }) {
  const people = new Map<string, string>();
  const keysByNote = new Map<string, string[]>();
  const agentOwners = new Map<string, string>();
  for (const note of notes) {
    const creation = note.history.find((entry) => entry.action === "created");
    const agentId = note.created_by_agent_id;
    const name = agentId
      ? note.created_by_agent_accountable_name
      : creation?.participant_name || note.author_name || (note.author === account?.id ? account?.name : undefined);
    const keys = agentId ? [`agent:${agentId}`] : [];
    if (name) {
      const key = personKey(name);
      people.set(key, name);
      keys.push(key);
      if (agentId) agentOwners.set(`agent:${agentId}`, key);
    }
    keysByNote.set(note.id, keys);
  }
  return {
    people: [...people].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
    agents: noteAgents(notes).map(({ id, label }) => ({ id: `agent:${id}`, label })),
    keysByNote,
    agentOwners,
  };
}
