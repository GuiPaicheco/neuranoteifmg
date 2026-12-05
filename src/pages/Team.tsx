import { useState } from "react";
import { ArrowLeft, ArrowRight, Github, Mail, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/PublicHeader";
import { desenvolvedores } from "@/data/desenvolvedores";

function Developer({ member, active }: { member: (typeof desenvolvedores)[number]; active: boolean }) {
  const [missing, setMissing] = useState(false);

  return (
    <li data-active={active || undefined}>
      <figure className="team-portrait">
        <div className="team-photo">
          {missing ? <UserRound aria-hidden="true" /> : (
            <img src={member.foto} alt="" width={512} height={512} onError={() => setMissing(true)} />
          )}
        </div>
        <figcaption>
          <h2>{member.nome}</h2>
          {member.email && <a href={"mailto:" + member.email}><Mail aria-hidden="true" /> <span>{member.email}</span></a>}
        </figcaption>
      </figure>
    </li>
  );
}

export default function Team() {
  const [selected, setSelected] = useState(0);
  const total = desenvolvedores.length;

  return (
    <div className="team-page">
      <PublicHeader />
      <main className="team-content">
        <div className="team-title">
          <h1>Desenvolvedores do Sistema</h1>
          <p>Projeto interdisciplinar do IFMG — Campus Ibirité.</p>
        </div>
        <ul className="team-grid">
          {desenvolvedores.map((member, index) => <Developer key={member.nome} member={member} active={index === selected} />)}
        </ul>
        <div className="team-controls" aria-label="Navegar entre integrantes">
          <button aria-label="Integrante anterior" onClick={() => setSelected((selected + total - 1) % total)}>
            <ArrowLeft aria-hidden="true" />
          </button>
          <output aria-live="polite" aria-label="Integrante atual">{selected + 1} de {total}</output>
          <button aria-label="Próximo integrante" onClick={() => setSelected((selected + 1) % total)}>
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <footer className="team-footer">
          <Link className="public-back" to="/"><ArrowLeft aria-hidden="true" /> Voltar ao início</Link>
          <a href="https://github.com/GuiPaicheco/neuranoteifmg"><Github aria-hidden="true" /> Código no GitHub</a>
        </footer>
      </main>
    </div>
  );
}
