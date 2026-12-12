import { useEffect, useState, type FormEvent } from "react";
import { AgentConnectionCheck } from "@/components/AgentConnectionCheck";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agentAccessOptions, buildAgentPrompt, type AgentAccessMode } from "@/lib/agentPrompt";
import { agentApiUrl, request } from "@/lib/api";
import { formatDeadline } from "@/lib/dates";
import { errorText, useStore } from "@/store/useStore";

type Connection = {
  id: string;
  name: string;
  added_by_name: string | null;
  access_mode: AgentAccessMode | null;
  write_notes: boolean;
  write_tasks: boolean;
  expires_at: string;
};

export function AgentConnections() {
  const { participant, refresh } = useStore();
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [accessIndex, setAccessIndex] = useState(0);
  const [prompt, setPrompt] = useState<{ id: string; value: string } | null>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [changingAccess, setChangingAccess] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [checking, setChecking] = useState<string | null>(null);
  const access = agentAccessOptions[accessIndex];

  useEffect(() => {
    let active = true;
    request<Connection[]>("/agents/connections")
      .then((items) => { if (active) setConnections(items); })
      .catch((reason) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [loadAttempt]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setCreating(true);
    setError("");
    setCopyMessage("");
    try {
      const { token, ...connection } = await request<Connection & { token: string }>(
        "/agents/connections", "POST", { access_mode: access.mode, name: newName.trim() || undefined },
        { participantId: participant?.id },
      );
      setConnections((items) => [connection, ...(items ?? [])]);
      setNewName("");
      setPrompt({
        id: connection.id,
        value: buildAgentPrompt(agentApiUrl, token, access.mode, formatDeadline(connection.expires_at) + " (Brasília)"),
      });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setCreating(false);
      setBusy(false);
    }
  }

  async function copyPrompt() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt.value);
      setCopyMessage("Prompt copiado.");
    } catch {
      setCopyMessage("Selecione o texto e copie com Ctrl+C.");
    }
  }

  async function revoke(id: string) {
    const previous = connections;
    setRevoking(id);
    setConnections((items) => (items ?? []).filter((connection) => connection.id !== id));
    setBusy(true);
    setError("");
    try {
      await request("/agents/connections/" + id, "DELETE");
      setPrompt((shown) => shown?.id === id ? null : shown);
    } catch (reason) {
      setConnections(previous);
      setError(errorText(reason));
    } finally {
      setRevoking(null);
      setBusy(false);
    }
  }

  async function changeAccess(connection: Connection, accessMode: AgentAccessMode) {
    const update = (next: Connection) => setConnections((items) =>
      items?.map((item) => item.id === next.id ? next : item) ?? null);
    setBusy(true);
    setChangingAccess(true);
    setError("");
    update({ ...connection, access_mode: accessMode });
    try {
      const saved = await request<Connection>(`/agents/connections/${connection.id}`, "PATCH", { access_mode: accessMode });
      update(saved);
      setPrompt((shown) => shown?.id === connection.id ? null : shown);
      setCopyMessage("Permissão atualizada.");
    } catch (reason) {
      update(connection);
      setError(errorText(reason));
    } finally {
      setChangingAccess(false);
      setBusy(false);
    }
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = renaming?.name.trim();
    if (!renaming || !name) return;
    setBusy(true);
    setError("");
    try {
      const saved = await request<Connection>(`/agents/connections/${renaming.id}/name`, "PATCH", { name }, { participantId: participant?.id });
      setConnections((items) => items?.map((item) => item.id === saved.id ? saved : item) ?? null);
      setRenaming(null);
      setCopyMessage("Nome da IA atualizado.");
      refresh();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="detail-section max-w-xl space-y-4" aria-labelledby="agent-connections-heading">
      <h2 id="agent-connections-heading">IA pessoal</h2>
      <p className="text-sm text-muted-foreground">
        Escolha o que sua IA pode fazer no espaço pessoal e gere um prompt com as instruções da API.
      </p>
      {connections && (
        <form className="space-y-4" onSubmit={create}>
          <div>
            <Label htmlFor="new-agent-name">Nome da IA (opcional)</Label>
            <Input id="new-agent-name" value={newName} maxLength={100} disabled={busy}
              placeholder="Ex.: Codex" onChange={(event) => setNewName(event.target.value)} />
          </div>
          <div>
            <fieldset className="agent-access-options" disabled={busy} aria-describedby="agent-access-description">
              <legend>Controle da IA</legend>
              {agentAccessOptions.map((option, index) => <label key={option.mode}>
                <input type="radio" name="access-mode" checked={index === accessIndex} onChange={() => setAccessIndex(index)} />
                <span>{option.label}</span>
              </label>)}
            </fieldset>
            <p id="agent-access-description" className="mt-2 text-sm text-muted-foreground">{access.description}</p>
          </div>
          <Button disabled={busy}>Gerar Prompt</Button>
        </form>
      )}
      {prompt && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm">O prompt contém uma chave privada válida por 30 dias. Compartilhe-o apenas com a IA escolhida.</p>
          <Label htmlFor="generated-agent-prompt">Prompt para sua IA</Label>
          <Textarea id="generated-agent-prompt" className="font-mono text-xs" readOnly rows={9} value={prompt.value} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void copyPrompt()}>Copiar prompt</Button>
            <Button type="button" variant="outline" onClick={() => setPrompt(null)}>Fechar prompt</Button>
          </div>
          {copyMessage && <p role="status" className="text-sm">{copyMessage}</p>}
        </div>
      )}
      {connections && connections.length > 0 && (
        <ul className="divide-y">
          {connections.map((connection) => (
            <li key={connection.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <strong className="break-words">{connection.name}</strong>
                <p className="text-sm text-muted-foreground">
                  {connection.added_by_name ? `Responsável pela IA: ${connection.added_by_name}` : "Responsável pela IA não registrado"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {connection.access_mode
                    ? agentAccessOptions.find((option) => option.mode === connection.access_mode)?.label
                    : ["Visualizar", connection.write_notes && "Alteração de notas", connection.write_tasks && "Alteração de tarefas"]
                      .filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-muted-foreground">Validade até {formatDeadline(connection.expires_at)}</p>
              </div>
              <div className="agent-connection-actions">
                <Button type="button" variant="outline" disabled={busy || Date.parse(connection.expires_at) <= Date.now()}
                  aria-expanded={checking === connection.id}
                  onClick={() => setChecking((current) => current === connection.id ? null : connection.id)}>Testar conexão</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => {
                  setError("");
                  setRenaming({ id: connection.id, name: connection.name });
                }} aria-label={"Editar nome de " + connection.name}>Editar nome</Button>
                <select className="work-select" aria-label={"Permissão de " + connection.name} value={connection.access_mode ?? ""}
                  disabled={busy || Date.parse(connection.expires_at) <= Date.now()}
                  onChange={(event) => void changeAccess(connection, event.currentTarget.value as AgentAccessMode)}>
                  {connection.access_mode === null && <option value="" disabled>Permissão anterior</option>}
                  {agentAccessOptions.map((option) => <option key={option.mode} value={option.mode}>{option.label}</option>)}
                </select>
                <Button type="button" variant="outline" onClick={() => void revoke(connection.id)} disabled={busy}
                  aria-label={"Revogar conexão " + connection.name}>Revogar</Button>
              </div>
              {checking === connection.id && <AgentConnectionCheck key={connection.id} id={connection.id} onClose={() => setChecking(null)} />}
              {renaming?.id === connection.id && (
                <form className="w-full space-y-2" onSubmit={saveName}>
                  <Label htmlFor="rename-agent">Novo nome da IA</Label>
                  <Input id="rename-agent" autoFocus required maxLength={100} value={renaming.name} disabled={busy}
                    onChange={(event) => setRenaming({ id: connection.id, name: event.target.value })} />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={busy || !renaming.name.trim()}>Salvar nome</Button>
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => setRenaming(null)}>Cancelar</Button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {creating && <p className="save-indicator" role="status">Gerando conexão com acesso {access.label.toLocaleLowerCase("pt-BR")}…</p>}
      {revoking && <p className="save-indicator" role="status">Revogando conexão…</p>}
      {changingAccess && <p className="save-indicator" role="status">Atualizando permissão…</p>}
      {!prompt && copyMessage && <p role="status" className="text-sm">{copyMessage}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!connections && (error ? <Button variant="outline" onClick={() => {
        setError("");
        setLoadAttempt((attempt) => attempt + 1);
      }}>Tentar novamente</Button> : <p role="status" className="text-sm">Carregando conexões…</p>)}
    </section>
  );
}
