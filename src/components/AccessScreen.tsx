import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, FlaskConical, Github, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { desenvolvedores } from "@/data/desenvolvedores";
import { callbackUrl, supabase } from "@/lib/supabase";
import { errorText, useStore } from "@/store/useStore";

type Mode = "login" | "register" | "forgot";

function Developer({ member }: { member: typeof desenvolvedores[number] }) {
  const [missing, setMissing] = useState(false);
  return (
    <li className="developer">
      <div className="developer-photo">
        {missing ? <UserRound aria-hidden="true" /> : (
          <img src={member.foto} alt="" width={512} height={512} loading="lazy" onError={() => setMissing(true)} />
        )}
      </div>
      <div className="min-w-0">
        <strong>{member.nome}</strong>
        {member.email && <a className="block break-all" href={"mailto:" + member.email}>{member.email}</a>}
      </div>
    </li>
  );
}

export function AccessScreen() {
  const { recovery, finishRecovery, toggleDemo } = useStore();
  const [mode, setMode] = useState<Mode>("login");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(() => {
    const url = new URL(window.location.href);
    if (url.pathname !== "/auth/callback") return "";
    const fragment = new URLSearchParams(url.hash.slice(1));
    return url.searchParams.has("error") || fragment.has("error")
      ? "Não foi possível usar esse link. Tente entrar ou solicite um novo link."
      : "";
  });
  const title = recovery ? "Defina uma nova senha" : {
    login: "Entrar", register: "Criar conta", forgot: "Recuperar senha",
  }[mode];

  function changeMode(next: Mode) {
    setInfo("");
    setError("");
    setShowPassword(false);
    setMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (recovery) {
        const result = await supabase.auth.updateUser({ password });
        if (result.error) throw result.error;
        finishRecovery();
      } else if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl() });
        if (result.error) throw result.error;
        setInfo("Se o endereço estiver cadastrado, você receberá um link para redefinir a senha.");
      } else if (mode === "register") {
        const result = await supabase.auth.signUp({
          email, password, options: { data: { name: String(form.get("name")).trim() }, emailRedirectTo: callbackUrl() },
        });
        if (result.error) throw result.error;
        setInfo("Abra o link de confirmação enviado para o seu e-mail.");
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
      }
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    const result = await supabase.auth.signInWithOAuth({
      provider: "google", options: { redirectTo: callbackUrl() },
    }).catch((reason: unknown) => ({ error: new Error(errorText(reason)) }));
    if (result.error) {
      setError(result.error.message);
      setBusy(false);
    }
  }

  return (
    <main className="access-page">
      <header className="access-brand">
        <a className="brand-lockup" href="/"><img src="/LogoSimplificada.png" alt="" width={40} height={40} />NeuraNote</a>
        <nav aria-label="Sobre o projeto">
          <a href="#desenvolvedores">Equipe</a>
          <a className="access-nav-login" href="#entrar">Acessar <ArrowRight aria-hidden="true" /></a>
        </nav>
      </header>
      <div className="access-grid">
        <section className="access-intro">
          <div className="access-art" aria-hidden="true" />
          <div className="access-intro-content">
            <h1>Conhecimento <span>em rede.</span></h1>
            <p>Conecte notas, acompanhe prazos e encontre o fio que une suas ideias em um grafo interativo.</p>
            <Button className="demo-cta" onClick={() => toggleDemo(true)}>
              Explorar demonstração <ArrowRight aria-hidden="true" />
            </Button>
            <p className="demo-caption"><FlaskConical aria-hidden="true" /> Dados fictícios, acesso sem conta</p>
          </div>
        </section>
        <section className="access-card" id="entrar" aria-labelledby="access-title">
          <h2 id="access-title">{mode === "login" && !recovery ? "Acesse seu espaço" : title}</h2>
          {supabase && mode === "login" && !recovery && <p className="access-help">Entre para continuar de onde parou.</p>}
          {!supabase && <p className="form-info mb-4" role="status">O acesso às contas está em configuração.</p>}
          <form onSubmit={submit}>
            <fieldset className="space-y-4" disabled={!supabase || busy}>
              {!recovery && mode === "register" && (
                <div><Label htmlFor="name">Nome</Label><Input id="name" name="name" autoComplete="name" required maxLength={100} /></div>
              )}
              {!recovery && (
                <div><Label htmlFor="email">E-mail</Label><Input id="email" name="email" type="email" autoComplete="email" placeholder="seu@email.com" required /></div>
              )}
              {(recovery || mode !== "forgot") && (
                <div>
                  <Label htmlFor="password">Senha</Label>
                  <div className="password-field">
                    <Input id="password" name="password" type={showPassword ? "text" : "password"}
                      autoComplete={mode === "login" && !recovery ? "current-password" : "new-password"}
                      minLength={mode === "login" && !recovery ? undefined : 8} required />
                    <button type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      onClick={() => setShowPassword(!showPassword)}>
                      {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                    </button>
                  </div>
                  {(recovery || mode === "register") && <small>Use pelo menos 8 caracteres.</small>}
                </div>
              )}
              {error && <p className="form-error" role="alert">{error}</p>}
              {info && <p className="form-info" role="status">{info}</p>}
              <Button className="w-full" type="submit" disabled={busy || !supabase}>
                {busy ? "Aguarde…" : recovery ? "Salvar senha" : mode === "forgot" ? "Enviar link" : title}
              </Button>
            </fieldset>
          </form>
          {!recovery && mode !== "forgot" && (
            <Button className="mt-3 w-full" variant="outline" onClick={google} disabled={busy || !supabase}>Continuar com Google</Button>
          )}
          {!recovery && supabase && (
            <div className="access-links">
              {mode !== "login" ? <button onClick={() => changeMode("login")}>Voltar para entrar</button> : (
                <>
                  <button onClick={() => changeMode("register")}>Criar conta</button>
                  <button onClick={() => changeMode("forgot")}>Esqueci a senha</button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
      <section className="access-team" id="desenvolvedores">
        <div className="access-team-heading">
          <div><h2>Desenvolvedores do Sistema</h2><p>Projeto interdisciplinar · IFMG — Campus Ibirité</p></div>
          <a href="https://github.com/GuiPaicheco/neuranoteifmg"><Github aria-hidden="true" /> Código no GitHub</a>
        </div>
        <ul>{desenvolvedores.map((member) => <Developer key={member.foto} member={member} />)}</ul>
      </section>
    </main>
  );
}
