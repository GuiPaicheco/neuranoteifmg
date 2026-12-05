import { expect, test } from "vitest";
import { agentAccessOptions, buildAgentPrompt, type AgentAccessMode } from "@/lib/agentPrompt";

test.each<[AgentAccessMode, string, string[]]>([
  ["view", "Visualizar", ["GET /notes", "GET /notes/{note_id}"]],
  ["edit", "Editar", ["PUT /notes/{note_id}", "POST /notes/{note_id}/links"]],
  ["create", "Criar", ["POST /notes com", "POST /notes/{note_id}/tasks"]],
  ["full", "Editar/Criar/Visualizar", ["GET /notes", "PUT /notes/{note_id}", "POST /notes com"]],
])("generates instructions for the %s access level", (mode, label, expectedRoutes) => {
  const prompt = buildAgentPrompt("https://api.example.com/api/v1/agents", "test-token", mode, "15/01/2027");
  expect(prompt).toContain("Permissão: " + label);
  expect(prompt).toContain("https://api.example.com/api/v1/agents");
  expect(prompt).toContain("PUT /identity");
  expect(prompt).toContain("Authorization: Bearer test-token");
  for (const route of expectedRoutes) expect(prompt).toContain(route);
  if (mode !== "view" && mode !== "full") expect(prompt).not.toContain("GET /notes");
  if (mode !== "edit" && mode !== "full") expect(prompt).not.toContain("PUT /notes/");
  if (mode !== "create" && mode !== "full") expect(prompt).not.toContain("POST /notes com");
});

test("keeps the four levels in the order displayed by the slider", () => {
  expect(agentAccessOptions.map(({ mode }) => mode)).toEqual(["view", "edit", "create", "full"]);
});
