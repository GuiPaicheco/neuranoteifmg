import { describe, expect, it } from "vitest";
import type { Note } from "@/data/notes";
import { noteOrigins } from "./noteAgents";

function note(id: string, origin: Partial<Note>): Note {
  return {
    id, title: id, category: "Ideias", keywords: [], content: "", history: [],
    connections: [], tasks: [], attachments: [], location: "", createdAt: "", updatedAt: "",
    ...origin,
  };
}

describe("noteOrigins", () => {
  it("associa uma pessoa às suas notas e às IAs da auditoria atual", () => {
    const notes = [
      note("manual", { author_name: "Conta da equipe", history: [
        { id: "edit", timestamp: "", action: "edited", summary: "", participant_name: "Bruna" },
        { id: "create", timestamp: "", action: "created", summary: "", participant_name: "Ana" },
      ] }),
      note("agent", { created_by_agent_id: "one", created_by_agent_name: "Codex", created_by_agent_accountable_name: "Ana" }),
      note("other", { created_by_agent_id: "two", created_by_agent_name: "Outra IA", created_by_agent_accountable_name: "Bruna" }),
      note("legacy", { created_by_agent_id: "old", author_name: "Ana" }),
    ];
    const { people, keysByNote, agentOwners } = noteOrigins(notes);
    expect(people.map(({ label }) => label)).toEqual(["Ana", "Bruna"]);
    expect(keysByNote.get("manual")).toEqual(["person:ana"]);
    expect(keysByNote.get("agent")).toEqual(["agent:one", "person:ana"]);
    expect(keysByNote.get("other")).toEqual(["agent:two", "person:bruna"]);
    expect(keysByNote.get("legacy")).toEqual(["agent:old"]);
    expect(agentOwners.get("agent:one")).toBe("person:ana");
  });
});
