import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicHeader } from "@/components/PublicHeader";
import { NeuralPreview } from "@/components/NeuralPreview";
import { callbackUrl, supabase } from "@/lib/supabase";
import { errorText, useStore } from "@/store/useStore";

type Mode = "login" | "register" | "forgot";

export function AccessScreen({ showForm }: { showForm: boolean }) {
  const { recovery, finishRecovery } = useStore();
  const [mode, setMode] = useState<Mode>("login");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [errorAttempt, setErrorAttempt] = useState(0);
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
  const passwordChecks = [
    { label: "8 caracteres ou mais", passed: password.length >= 8 },
    { label: "Letras e números", passed: /\p{L}/u.test(password) && /\d/.test(password) },
    { label: "Caractere especial", passed: /[^\p{L}\p{N}\s]/u.test(password) },
  ];

  function changeMode(next: Mode) {
    setInfo("");
    setError("");
    setShowPassword(false);
    setPassword("");
    setMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (recovery && password !== form.get("confirm-password")) {
      setError("As senhas precisam ser iguais.");
      setErrorAttempt((count) => count + 1);
      return;
    }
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
      const message = errorText(reason);
      setError(message === "Invalid login credentials" ? "E-mail ou senha inválidos." : message);
      setErrorAttempt((count) => count + 1);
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
            <p>Conecte suas notas em um grafo e dê à sua IA pessoal o contexto para retomar projetos, lembrar preferências e acompanhar prazos.</p>
            <Button asChild className="access-cta">
              <Link to="/entrar">Acessar meu espaço <ArrowRight aria-hidden="true" /></Link>
            </Button>
          </div>
          <NeuralPreview />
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
                        <Input id="password" name="password" type={showPassword ? "text" : "password"} value={password}
                          onChange={(event) => setPassword(event.currentTarget.value)}
                          autoComplete={mode === "login" && !recovery ? "current-password" : "new-password"}
                          minLength={mode === "login" && !recovery ? undefined : 8} required />
                        <button type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                          onClick={() => setShowPassword(!showPassword)}>
                          {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                        </button>
                      </div>
                      {(recovery || mode === "register") && <>
                        <div className="password-meter" role="meter" aria-label="Composição da senha" aria-valuemin={0} aria-valuemax={3}
                          aria-valuenow={passwordChecks.filter(({ passed }) => passed).length}>
                          {passwordChecks.map(({ label }, index) => <i key={label} data-filled={index < passwordChecks.filter(({ passed }) => passed).length} />)}
                        </div>
                        <div className="password-checks">
                          {passwordChecks.map(({ label, passed }) => <small key={label} data-passed={passed}>{passed ? "✓" : "○"} {label}</small>)}
                        </div>
                      </>}
                    </div>
                  )}
                  {recovery && <div>
                    <Label htmlFor="confirm-password">Confirmar nova senha</Label>
                    <Input id="confirm-password" name="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" required />
                  </div>}
                  {error && <p key={errorAttempt} className="form-error access-error" role="alert">{error}</p>}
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
