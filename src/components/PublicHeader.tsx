import { ArrowRight } from "lucide-react";
import { Link, NavLink } from "react-router-dom";

export function PublicHeader() {
  return (
    <header className="access-brand">
      <Link className="brand-lockup" to="/">
        <img src="/LogoSimplificada.png" alt="" width={40} height={40} /> NeuraNote
      </Link>
      <nav aria-label="Navegação pública">
        <NavLink to="/equipe">Equipe</NavLink>
        <NavLink className="access-nav-login" to="/entrar">Acessar <ArrowRight aria-hidden="true" /></NavLink>
      </nav>
    </header>
  );
}
