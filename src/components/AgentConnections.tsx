import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { agentApiUrl, request } from "@/lib/api";
import { formatDeadline } from "@/lib/dates";
import { errorText } from "@/store/useStore";

type Connection = {
  id: string;
  name: string;
  write_notes: boolean;
  write_tasks: boolean;
  expires_at: string;
};

export function AgentConnections() {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [token, setToken] = useState<{ id: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    request<Connection[]>("/agents/connections")
      .then((items) => { if (active) setConnections(items); })
      .catch((reason) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [loadAttempt]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const { token: value, ...connection } = await request<Connection & { token: string }>(
        "/agents/connections", "POST", {
          name: values.get("name"),
          write_notes: values.has("write_notes"),
          write_tasks: values.has("write_tasks"),
        },
      );
      setConnections((items) => [connection, ...(items ?? [])]);
      setToken({ id: connection.id, value });
      form.reset();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setError("");
    try {
      await request("/agents/connections/" + id, "DELETE");
      setConnections((items) => (items ?? []).filter((connection) => connection.id !== id));
      setToken((shown) => shown?.id === id ? null : shown);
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
        Cada chave permite consultar todas as notas e tarefas do seu espaço pessoal e expira em 30 dias.
        Escolha as ações que a IA também pode executar.
      </p>
      {connections && (
        <form className="space-y-3" onSubmit={create}>
          <div>
            <Label htmlFor="agent-name">Nome da conexão</Label>
            <Input id="agent-name" name="name" placeholder="Meu assistente" required maxLength={100} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="write_notes" /> Criar, editar e conectar notas
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="write_tasks" /> Criar e atualizar tarefas
          </label>
          <Button disabled={busy}>Gerar chave</Button>
        </form>
      )}
      {token && (
        <div className="space-y-2 rounded-md border p-3">
          <p role="status" className="text-sm">Copie a chave agora e salve-a como segredo na sua ferramenta de IA. Ela é exibida só aqui.</p>
          <Label htmlFor="agent-api-url">Endereço da API</Label>
          <Input id="agent-api-url" readOnly value={agentApiUrl} onFocus={(event) => event.currentTarget.select()} />
          <Label htmlFor="agent-token">Chave da conexão</Label>
          <Input id="agent-token" className="font-mono" readOnly value={token.value} onFocus={(event) => event.currentTarget.select()} />
          <Button type="button" variant="outline" onClick={() => setToken(null)}>Ocultar chave</Button>
        </div>
      )}
      {connections && connections.length > 0 && (
        <ul className="divide-y">
          {connections.map((connection) => (
            <li key={connection.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <strong className="break-words">{connection.name}</strong>
                <p className="text-sm text-muted-foreground">
                  {["Leitura", connection.write_notes && "Alteração de notas", connection.write_tasks && "Alteração de tarefas"]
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
