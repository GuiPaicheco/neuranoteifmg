import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Eye, EyeOff } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicHeader } from "@/components/PublicHeader";
import { callbackUrl, supabase } from "@/lib/supabase";
import { errorText, useStore } from "@/store/useStore";

type Mode = "login" | "register" | "forgot";

export function AccessScreen({ showForm }: { showForm: boolean }) {
  const { recovery, finishRecovery } = useStore();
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

  if (!showForm) {
    return (
      <div className="access-page access-landing">
        <div className="access-art" aria-hidden="true" />
        <PublicHeader />
        <main className="access-intro">
          <div className="access-intro-content">
            <h1>Memória para você <span>e sua IA.</span></h1>
            <p>Organize notas e tarefas. Conecte sua IA pessoal para registrar preferências, retomar projetos e acompanhar prazos com o seu contexto.</p>
            <Button asChild className="access-cta">
              <Link to="/entrar">Acessar meu espaço <ArrowRight aria-hidden="true" /></Link>
            </Button>
            <details className="access-guide">
              <summary>Da nota ao grafo <ChevronDown aria-hidden="true" /></summary>
              <ol>
                <li><strong>Crie uma nota.</strong> Registre uma ideia, referência ou decisão.</li>
                <li><strong>Conecte suas ideias.</strong> Use <code>[[Título da nota]]</code> para ligar uma nota a outra.</li>
                <li><strong>Explore e compartilhe.</strong> Abra o grafo para ver as conexões e enviar a imagem ao seu e-mail.</li>
              </ol>
            </details>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="access-page access-auth">
      <div className="access-art" aria-hidden="true" />
      <PublicHeader />
      <main className="access-auth-layout">
        <section className="access-card" aria-labelledby="access-title">
          <Link className="public-back" to="/"><ArrowLeft aria-hidden="true" /> Voltar ao início</Link>
          <h1 id="access-title">{mode === "login" && !recovery ? "Acesse seu espaço" : title}</h1>
          {supabase && mode === "login" && !recovery && <p className="access-help">Entre para continuar de onde parou.</p>}
          {!supabase ? (
            <p className="form-info" role="status">O acesso às contas está em configuração.</p>
          ) : (
            <>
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
            </>
          )}
        </section>
      </main>
    </div>
  );
}
