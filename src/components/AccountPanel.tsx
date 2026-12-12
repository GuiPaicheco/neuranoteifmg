import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import { errorText, useStore, type User } from "@/store/useStore";
import { toast } from "sonner";
import { AgentConnections } from "./AgentConnections";

export function AccountPanel() {
  const { user, setUser, logout } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      setUser(await request<User>("/users/me", "PATCH", { name: data.get("name"), bio: data.get("bio") }));
      toast.success("Perfil atualizado.");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Excluir sua conta, suas notas pessoais e seus anexos? Esta ação é permanente.")) return;
    setBusy(true);
    setError("");
    try {
      await request("/users/me", "DELETE");
      await logout();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="work-panel settings-page">
      <div className="page-heading"><h1>Minha conta</h1><p>Gerencie seu perfil e sua sessão.</p></div>
      <div className="account-identity">
        <span className="profile-monogram" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span>
        <div><strong>{user.name}</strong><p>{user.email}</p></div>
      </div>
      <form className="detail-section max-w-xl space-y-4" onSubmit={save}>
        <div><Label htmlFor="profile-name">Nome</Label><Input id="profile-name" name="name" defaultValue={user.name} required maxLength={100} /></div>
        <div><Label htmlFor="profile-bio">Biografia</Label><Textarea id="profile-bio" name="bio" defaultValue={user.bio} maxLength={500} /></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy}>Salvar perfil</Button>
          <Button type="button" variant="outline" onClick={logout} disabled={busy}>Sair</Button>
        </div>
      </form>
      <AgentConnections key={user.id} />
      <div className="detail-section max-w-xl space-y-3">
        <h2>Excluir conta</h2>
        <p className="text-sm text-muted-foreground">As notas pessoais e seus anexos serão excluídos. Notas compartilhadas permanecem com a organização.</p>
        <Button variant="destructive" onClick={remove} disabled={busy}>Excluir minha conta</Button>
      </div>
    </section>
  );
}
