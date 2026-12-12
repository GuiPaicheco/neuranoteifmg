import { describe, expect, it } from "vitest";
import { participantHeader, participantRows, pastedParticipantNames } from "@/lib/participantPaste";

describe("paste participants from a spreadsheet", () => {
  it("reads a name column from a multi-column copy without importing other data", () => {
    const rows = participantRows("\uFEFFE-mail\tNome completo\r\nana@example.com\t Ana Silva \r\n\t\r\nb@example.com\tBruno Souza");
    const nameColumn = rows[0].findIndex(participantHeader);
    expect(nameColumn).toBe(1);
    expect(pastedParticipantNames(rows, nameColumn, true, [])).toEqual({ names: ["Ana Silva", "Bruno Souza"], duplicates: 0 });
  });

  it("skips duplicate names from the existing list and the pasted rows", () => {
    const rows = participantRows("Júlia\n\nJoão\nJOÃO\nLívia");
    expect(pastedParticipantNames(rows, 0, false, [" JU\u0301LIA "])).toEqual({ names: ["João", "Lívia"], duplicates: 2 });
  });
});
