import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agentAccessOptions, buildAgentPrompt, type AgentAccessMode } from "@/lib/agentPrompt";
import { agentApiUrl, request } from "@/lib/api";
import { formatDeadline } from "@/lib/dates";
import { errorText } from "@/store/useStore";

type Connection = {
  id: string;
  name: string;
  access_mode: AgentAccessMode | null;
  write_notes: boolean;
  write_tasks: boolean;
  expires_at: string;
};

export function AgentConnections() {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [accessIndex, setAccessIndex] = useState(0);
  const [prompt, setPrompt] = useState<{ id: string; value: string } | null>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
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
    setError("");
    setCopyMessage("");
    try {
      const { token, ...connection } = await request<Connection & { token: string }>(
        "/agents/connections", "POST", { access_mode: access.mode },
      );
      setConnections((items) => [connection, ...(items ?? [])]);
      setPrompt({
        id: connection.id,
        value: buildAgentPrompt(agentApiUrl, token, access.mode, formatDeadline(connection.expires_at) + " (Brasília)"),
      });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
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
    setBusy(true);
    setError("");
    try {
      await request("/agents/connections/" + id, "DELETE");
      setConnections((items) => (items ?? []).filter((connection) => connection.id !== id));
      setPrompt((shown) => shown?.id === id ? null : shown);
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
            <Label htmlFor="agent-access">Controle da IA</Label>
            <input id="agent-access" className="mt-3 block w-full accent-primary" type="range"
              min={0} max={3} step={1} value={accessIndex} aria-valuetext={access.label}
              aria-describedby="agent-access-description" disabled={busy}
              onChange={(event) => setAccessIndex(event.currentTarget.valueAsNumber)} />
            <div className="mt-1 grid grid-cols-4 gap-1 text-xs text-muted-foreground" aria-hidden="true">
              {agentAccessOptions.map((option, index) => (
                <span key={option.mode} className={
                  "[overflow-wrap:anywhere] text-center first:text-left last:text-right" +
                  (index === accessIndex ? " font-semibold text-foreground" : "")
                }>{option.label}</span>
              ))}
            </div>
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
                  {connection.access_mode
                    ? agentAccessOptions.find((option) => option.mode === connection.access_mode)?.label
                    : ["Visualizar", connection.write_notes && "Alteração de notas", connection.write_tasks && "Alteração de tarefas"]
                      .filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-muted-foreground">Validade até {formatDeadline(connection.expires_at)}</p>
              </div>
              <Button type="button" variant="outline" onClick={() => void revoke(connection.id)} disabled={busy}
                aria-label={"Revogar conexão " + connection.name}>Revogar</Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!connections && (error ? <Button variant="outline" onClick={() => {
        setError("");
        setLoadAttempt((attempt) => attempt + 1);
      }}>Tentar novamente</Button> : <p role="status" className="text-sm">Carregando conexões…</p>)}
    </section>
  );
}
