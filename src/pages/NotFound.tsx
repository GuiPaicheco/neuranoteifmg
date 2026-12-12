import { ArrowLeft, Unplug } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/PublicHeader";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="access-page access-missing">
      <PublicHeader />
      <main className="missing-content">
        <Unplug aria-hidden="true" />
        <span className="missing-code">404</span>
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado. Volte ao início para continuar.</p>
        <Button asChild><Link to="/"><ArrowLeft aria-hidden="true" /> Voltar ao início</Link></Button>
      </main>
    </div>
  );
}
