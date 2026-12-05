import { describe, expect, it } from "vitest";
import { dateTimeInput, fromBrasilia } from "@/lib/dates";

describe("prazo no horário de Brasília", () => {
  it("converte o campo para UTC e permite editar o valor original", () => {
    const value = fromBrasilia("2030-05-12T23:30");
    expect(value).toBe("2030-05-13T02:30:00.000Z");
    expect(dateTimeInput(value!)).toBe("2030-05-12T23:30");
  });

  it("aceita tarefa sem prazo", () => {
    expect(fromBrasilia("")).toBeNull();
  });
});
