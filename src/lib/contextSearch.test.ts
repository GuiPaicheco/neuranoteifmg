import { describe, expect, it } from "vitest";
import type { Note } from "@/data/notes";
import { findContext, indexContext } from "./contextSearch";

function note(id: string, details: Partial<Note> = {}): Note {
  return {
    id, title: "Assunto geral", category: "Trabalho", content: "", keywords: [], tasks: [],
    connections: [], attachments: [], history: [], location: "", createdAt: "", updatedAt: "2026-12-12T12:00:00Z",
    ...details,
  };
}

describe("busca para copiar contexto", () => {
  it("combina palavras de campos distintos e ordena títulos relevantes primeiro", () => {
    const index = indexContext([
      note("corpo", { content: "Pauta da reunião", keywords: ["orçamento"] }),
      note("título", { title: "Reunião", tasks: [{ id: "a", description: "Rever orçamento", completed: false, priority: "medium" }] }),
      note("parcial", { content: "Pauta da reunião" }),
    ]);
    expect(findContext(index, "reuniao orcamento", "", 0).map(({ id }) => id)).toEqual(["título", "corpo"]);
  });

  it("retorna todos os resultados de uma coleção de 3 mil notas", () => {
    const notes = Array.from({ length: 3000 }, (_, i) => note(String(i), {
      title: "Revisão",
      category: i % 2 ? "Estudos" : "Trabalho",
      updatedAt: i >= 2000 ? "2026-12-12T12:00:00Z" : "2026-11-01T12:00:00Z",
    }));
    const index = indexContext(notes);
    expect(findContext(index, "", "", 0)).toHaveLength(3000);
    expect(findContext(index, "revisao", "Estudos", Date.parse("2026-12-01T00:00:00Z"))).toHaveLength(500);
  });
});
