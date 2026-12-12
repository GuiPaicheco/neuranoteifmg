import { useState, type FormEvent, type ReactNode } from "react";
import { Building2, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicHeader } from "@/components/PublicHeader";
import { request } from "@/lib/api";
import { errorText, useStore, type User } from "@/store/useStore";

type Row = { key: string; id?: string; name: string };
const emptyRow = (name = ""): Row => ({ key: crypto.randomUUID(), name });

export function OrganizationSetup({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const { user, setUser } = useStore();
  const [revision] = useState(user?.account_revision ?? 0);
  const [name, setName] = useState(user?.organization_name ?? "");
  const [rows, setRows] = useState<Row[]>(() => user?.participants.length
    ? user.participants.map((participant) => ({ ...participant, key: participant.id }))
    : [emptyRow(user?.name)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const existing = user?.account_kind === "organization";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setError("");
    setBusy(true);
    try {
      const updated = await request<User>("/users/me/account", "PUT", {
        kind: "organization",
        revision,
        organization_name: name.trim(),
        participants: rows.map(({ id, name: person }) => ({ id, name: person.trim() })),
      });
      setUser(updated);
      onSaved();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <fieldset className="space-y-4" disabled={busy}>
        <div>
          <Label htmlFor="shared-account-name">Nome da organização</Label>
          <Input id="shared-account-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} />
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Participantes</legend>
          {rows.map((row, index) => (
            <div className="flex items-center gap-2" key={row.key}>
              <Input aria-label={`Nome do participante ${index + 1}`} placeholder="Nome do participante" value={row.name}
                required maxLength={100} onChange={(event) => {
                  const value = event.currentTarget.value;
                  setRows((current) => current.map((entry) => entry.key === row.key ? { ...entry, name: value } : entry));
                }} />
              <Button type="button" variant="ghost" size="icon" disabled={rows.length === 1}
                aria-label={`Remover participante ${index + 1}`}
                onClick={() => setRows((current) => current.filter((entry) => entry.key !== row.key))}>
                <X aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" disabled={rows.length >= 50}
            onClick={() => setRows((current) => [...current, emptyRow()])}>
            <Plus aria-hidden="true" /> Adicionar participante
          </Button>
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{busy ? "Salvando…" : existing ? "Salvar organização" : "Confirmar conta de organização"}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        </div>
      </fieldset>
    </form>
  );
}

function AccountGate({ title, children }: { title: string; children: ReactNode }) {
  const { logout } = useStore();
  return (
    <div className="access-page access-auth">
      <div className="access-art" aria-hidden="true" />
      <PublicHeader />
      <main className="access-auth-layout">
        <section className="access-card account-gate" aria-labelledby="account-gate-title">
          <h1 id="account-gate-title">{title}</h1>
          {children}
          <Button className="mt-4" variant="ghost" onClick={() => void logout()}>Sair</Button>
        </section>
      </main>
    </div>
  );
}

export function FirstAccess() {
  const { user, setUser } = useStore();
  const [organization, setOrganization] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function personal() {
    if (!user) return;
    setBusy(true);
    setError("");
    try {
      setUser(await request<User>("/users/me/account", "PUT", { kind: "personal", revision: user.account_revision }));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountGate title={organization ? "Configure sua organização" : "Como você vai usar o NeuraNote?"}>
      {organization ? (
        <>
          <p className="access-help">Quem usa este login compartilha o mesmo acervo. Cada pessoa escolhe seu nome ao entrar.</p>
          <OrganizationSetup onSaved={() => setOrganization(false)} onCancel={() => setOrganization(false)} />
        </>
      ) : (
        <div className="account-mode-options">
          <Button variant="outline" disabled={busy} onClick={() => void personal()}>
            <UserRound aria-hidden="true" />
            <span><strong>Conta pessoal</strong><small>Use o NeuraNote para suas próprias anotações.</small></span>
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setOrganization(true)}>
            <Building2 aria-hidden="true" />
            <span><strong>Conta de organização</strong><small>Compartilhe o acervo e identifique quem está usando.</small></span>
          </Button>
          {error && <p role="alert" className="form-error">{error}</p>}
        </div>
      )}
    </AccountGate>
  );
}

export function ParticipantPicker() {
  const { user, chooseParticipant } = useStore();
  return (
    <AccountGate title="Quem está usando o NeuraNote?">
      <p className="access-help">{user?.organization_name}</p>
      <ul className="account-mode-options">
        {user?.participants.map((person) => (
          <li key={person.id}>
            <Button className="w-full" variant="outline" onClick={() => chooseParticipant(person.id)}>
              <UserRound aria-hidden="true" /> {person.name}
            </Button>
          </li>
        ))}
      </ul>
    </AccountGate>
  );
}
