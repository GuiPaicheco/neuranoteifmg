import { useState } from "react";
import { ArrowLeft, Github, Instagram, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/PublicHeader";
import { desenvolvedores } from "@/data/desenvolvedores";

function Developer({ member }: { member: (typeof desenvolvedores)[number] }) {
  const [missing, setMissing] = useState(false);

  return (
    <li onPointerMove={(event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
      event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
    }}>
      <figure className="team-portrait">
        <div className="team-photo">
          {missing || !member.foto ? <span aria-hidden="true">{member.nome.split(" ").slice(0, 2).map((name) => name[0]).join("")}</span> : (
            <img src={member.foto} alt="" width={512} height={512} onError={() => setMissing(true)} />
          )}
        </div>
        <figcaption>
          <h2>{member.nome}</h2>
          <div className="team-socials">
            <a href={member.github} aria-label={`GitHub de ${member.nome}`}><Github aria-hidden="true" /></a>
            <a href={member.instagram} aria-label={`Instagram de ${member.nome}`}><Instagram aria-hidden="true" /></a>
            <a href={"mailto:" + member.email} aria-label={`E-mail de ${member.nome}`}><Mail aria-hidden="true" /></a>
          </div>
        </figcaption>
      </figure>
    </li>
  );
}

export default function Team() {
  return (
    <div className="team-page">
      <PublicHeader />
      <main className="team-content">
        <div className="team-title">
          <h1>Nossa equipe</h1>
          <p>Projeto interdisciplinar do IFMG — Campus Ibirité.</p>
        </div>
        <ul className="team-grid stagger-list">
          {desenvolvedores.map((member) => <Developer key={member.nome} member={member} />)}
        </ul>
        <footer className="team-footer">
          <Link className="public-back" to="/"><ArrowLeft aria-hidden="true" /> Voltar ao início</Link>
          <a href="https://github.com/GuiPaicheco/neuranoteifmg"><Github aria-hidden="true" /> Código no GitHub</a>
        </footer>
      </main>
    </div>
  );
}
