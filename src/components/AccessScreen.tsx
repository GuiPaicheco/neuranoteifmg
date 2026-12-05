import { useState, type FormEvent } from "react";
import { UserRound } from "lucide-react";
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
  const { recovery, finishRecovery } = useStore();
  const [mode, setMode] = useState<Mode>("login");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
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
        <img src="/LogoSimplificada.png" alt="" width={36} height={36} />
        <span>NeuraNote</span>
        <a href="#desenvolvedores">Equipe</a>
      </header>
      <div className="access-grid">
        <section className="access-intro">
          <h1>Notas, tarefas e conexões</h1>
          <p>Organize suas referências em um espaço pessoal ou compartilhe suas notas com uma equipe.</p>
        </section>
        <section className="access-card" aria-labelledby="access-title">
          <h2 id="access-title">{title}</h2>
          {!supabase && <p className="form-info mb-4" role="status">O acesso às contas está em configuração.</p>}
          <form onSubmit={submit} className="space-y-4">
            {!recovery && mode === "register" && (
              <div><Label htmlFor="name">Nome</Label><Input id="name" name="name" autoComplete="name" required maxLength={100} /></div>
            )}
            {!recovery && (
              <div><Label htmlFor="email">E-mail</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
            )}
            {(recovery || mode !== "forgot") && (
              <div>
                <Label htmlFor="password">Senha</Label>
                <Input id="password" name="password" type="password"
                  autoComplete={mode === "login" && !recovery ? "current-password" : "new-password"}
                  minLength={mode === "login" && !recovery ? undefined : 8} required />
                {(recovery || mode === "register") && <small>Use pelo menos 8 caracteres.</small>}
              </div>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            {info && <p className="form-info" role="status">{info}</p>}
            <Button className="w-full" type="submit" disabled={busy || !supabase}>
              {busy ? "Aguarde…" : recovery ? "Salvar senha" : mode === "forgot" ? "Enviar link" : title}
            </Button>
          </form>
          {!recovery && mode !== "forgot" && (
            <Button className="mt-3 w-full" variant="outline" onClick={google} disabled={busy || !supabase}>Continuar com Google</Button>
          )}
          {!recovery && (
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
        <h2>Desenvolvedores do Sistema</h2>
        <p>Projeto interdisciplinar · IFMG — Campus Ibirité</p>
        <ul>{desenvolvedores.map((member) => <Developer key={member.foto} member={member} />)}</ul>
      </section>
    </main>
  );
}
