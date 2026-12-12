import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import { errorText, useStore, type User } from "@/store/useStore";
import { toast } from "sonner";
import { AgentConnections } from "./AgentConnections";
import { OrganizationSetup } from "./AccountMode";
import { OrganizationPanel } from "./OrganizationPanel";

export function AccountPanel({ onChangeSpace, invite }: { onChangeSpace: (id: string) => void; invite?: ReactNode }) {
  const { user, setUser, logout, participant, chooseParticipant, organizations, orgId } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  if (!user) return null;
  const shared = user.account_kind === "organization";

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
        <span className="profile-monogram" aria-hidden="true">{(user.organization_name ?? user.name).trim().slice(0, 1).toUpperCase()}</span>
        <div><strong>{user.organization_name ?? user.name}</strong><p>{user.email} · {shared ? "Conta de organização" : "Conta pessoal"}</p></div>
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
      {shared ? (
        <section className="detail-section space-y-4" aria-labelledby="account-organization">
          <h2 id="account-organization">Organização</h2>
          <p className="text-sm text-muted-foreground">Quem usa este login pode escolher qualquer participante e acessar o acervo compartilhado.</p>
          <div className="flex flex-wrap items-center gap-3">
            <span>Usando como <strong>{participant?.name}</strong></span>
            <Button variant="outline" onClick={() => chooseParticipant("")}>Trocar participante</Button>
            {!showSetup && <Button variant="outline" onClick={() => setShowSetup(true)}>Editar organização</Button>}
          </div>
          {showSetup ? <OrganizationSetup onSaved={() => setShowSetup(false)} onCancel={() => setShowSetup(false)} /> : (
            <ul className="flex flex-wrap gap-2" aria-label="Participantes da organização">
              {user.participants.map((person) => <li key={person.id} className="rounded-md border px-3 py-1.5 text-sm">{person.name}</li>)}
            </ul>
          )}
          {invite}
          {organizations.length > 0 && (
            <div>
              <Label htmlFor="active-space">Espaço de trabalho</Label>
              <select id="active-space" className="work-select" value={orgId} onChange={(event) => onChangeSpace(event.target.value)}>
                <option value="">{user.organization_name}</option>
                {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </select>
            </div>
          )}
        </section>
      ) : (
        <section className="detail-section space-y-3" aria-labelledby="convert-account">
          <h2 id="convert-account">Tipo de conta</h2>
          {showSetup ? (
            <>
              <p className="text-sm text-muted-foreground">Ao converter, as notas atuais passam a fazer parte do acervo compartilhado deste login.</p>
              <OrganizationSetup onSaved={() => setShowSetup(false)} onCancel={() => setShowSetup(false)} />
            </>
          ) : <Button variant="outline" onClick={() => setShowSetup(true)}>Converter em organização</Button>}
        </section>
      )}
      {shared && orgId && <OrganizationPanel key={orgId} />}
      <AgentConnections key={user.id} />
      <div className="detail-section max-w-xl space-y-3">
        <h2>Excluir conta</h2>
        <p className="text-sm text-muted-foreground">O acervo vinculado a este login e seus anexos serão excluídos. Notas de outros espaços compartilhados permanecem nesses espaços.</p>
        <Button variant="destructive" onClick={remove} disabled={busy}>Excluir minha conta</Button>
      </div>
    </section>
  );
}
