import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function AgentReferenceButton({ reference, label }: { reference: object; label: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(reference, null, 2));
      toast.success("Referência para IA copiada.");
    } catch {
      toast.error("Não foi possível copiar a referência.");
    }
  }

  return (
    <Button type="button" variant="ghost" size="sm" onClick={() => void copy()} aria-label={label}>
      <Copy aria-hidden="true" /> Copiar referência
    </Button>
  );
}
