import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agentApiUrl, request } from "@/lib/api";
import { formatDeadline } from "@/lib/dates";
import { errorText } from "@/store/useStore";

type Check = { id: string; code: string; expires_at: string };
type Status = "waiting" | "verified" | "expired";

export function AgentConnectionCheck({ id, onClose }: { id: string; onClose: () => void }) {
  const [check, setCheck] = useState<Check>();
  const [status, setStatus] = useState<Status>("waiting");
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const path = `/agents/connections/${id}/check`;
  const prompt = check ? [
    "Teste sua conexão com o NeuraNote. Use a chave privada desta conexão que já recebeu no prompt original.",
    `Envie POST para ${agentApiUrl}/check com Authorization: Bearer <chave privada> e Content-Type: application/json.`,
    `Corpo JSON: ${JSON.stringify({ code: check.code })}`,
    "Se a resposta for HTTP 204, o NeuraNote confirmará o teste. Este teste não lê nem altera notas. Se não tiver ferramenta HTTP ou não tiver a chave desta conexão, informe o motivo. Nunca inclua a chave na resposta.",
  ].join("\n\n") : "";

  async function start() {
    setIssuing(true);
    setError("");
    setCopyMessage("");
    try {
      setCheck(await request<Check>(path, "POST"));
      setStatus("waiting");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setIssuing(false);
    }
  }

  useEffect(() => {
    if (!check || status !== "waiting") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<{ status: Status }>(`${path}?check_id=${check.id}`);
        if (!active) return;
        setStatus(result.status);
        setError("");
        if (result.status !== "waiting") return;
      } catch (reason) {
        if (!active) return;
        if (Date.now() >= Date.parse(check.expires_at)) {
          setStatus("expired");
          return;
        }
        setError(errorText(reason));
      }
      timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    return () => { active = false; clearTimeout(timer); };
  }, [check, path, status]);

  return (
    <div className="w-full space-y-2 rounded-md border p-3">
      <p className="text-sm">Use a conversa em que a IA recebeu o prompt original desta conexão.</p>
      {check && status === "waiting" && <>
        <Label htmlFor="connection-check-prompt">Instruções do teste</Label>
        <Textarea id="connection-check-prompt" rows={5} readOnly value={prompt} onFocus={(event) => event.currentTarget.select()} />
        <Button type="button" variant="outline" onClick={async () => {
          try {
            await navigator.clipboard.writeText(prompt);
            setCopyMessage("Instruções copiadas.");
          } catch {
            setCopyMessage("Selecione e copie o texto do teste manualmente.");
          }
        }}>Copiar instruções</Button>
        <p className="text-sm" role="status">
          {copyMessage} Aguardando chamada da IA. Código válido até {formatDeadline(check.expires_at)}.
        </p>
        <p className="text-sm text-muted-foreground">Se a IA informar que não consegue fazer chamadas HTTP, use Copiar contexto na tela Notas.</p>
      </>}
      {status === "verified" && <p role="status">Conexão confirmada. O NeuraNote recebeu a chamada da IA.</p>}
      {status === "expired" && <p role="status">O código venceu ou foi substituído. Gere outro para repetir o teste.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {(!check || status !== "waiting") && <Button type="button" disabled={issuing} onClick={() => void start()}>
          {issuing ? "Gerando…" : check ? "Gerar novo código" : "Gerar código de teste"}
        </Button>}
        <Button type="button" variant="ghost" onClick={onClose}>Fechar teste</Button>
      </div>
    </div>
  );
}
