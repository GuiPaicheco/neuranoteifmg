import { useEffect, useState } from "react";
import { ArrowLeft, Github, Mail, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/PublicHeader";
import { desenvolvedores } from "@/data/desenvolvedores";

function Developer({ member }: { member: (typeof desenvolvedores)[number] }) {
  const [missing, setMissing] = useState(false);

  return (
    <li>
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
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div className="team-page">
      <PublicHeader />
      <main className="team-content">
        <div className="team-title">
          <Link className="public-back" to="/"><ArrowLeft aria-hidden="true" /> Voltar ao início</Link>
          <h1>Desenvolvedores<br className="team-title-break" /> do Sistema</h1>
          <p>Projeto interdisciplinar do IFMG — Campus Ibirité.</p>
        </div>
        <ul className="team-grid">
          {desenvolvedores.map((member) => <Developer key={member.foto} member={member} />)}
        </ul>
        <footer className="team-footer">
          <a href="https://github.com/GuiPaicheco/neuranoteifmg"><Github aria-hidden="true" /> Código no GitHub</a>
        </footer>
      </main>
    </div>
  );
}
