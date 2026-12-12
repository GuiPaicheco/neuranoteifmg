import { useState, type FormEvent, type ReactNode } from "react";
import { Building2, ClipboardPaste, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PublicHeader } from "@/components/PublicHeader";
import { request } from "@/lib/api";
import { participantHeader, participantRows, pastedParticipantNames } from "@/lib/participantPaste";
import { errorText, useStore, type User } from "@/store/useStore";

type Row = { key: string; id?: string; name: string };
const emptyRow = (name = ""): Row => ({ key: crypto.randomUUID(), name });
const participantLimit = 50;

export function OrganizationSetup({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const { user, setUser } = useStore();
  const [revision] = useState(user?.account_revision ?? 0);
  const [name, setName] = useState(user?.organization_name ?? "");
  const [rows, setRows] = useState<Row[]>(() => user?.participants.length
    ? user.participants.map((participant) => ({ ...participant, key: participant.id }))
    : [emptyRow(user?.name)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [nameColumn, setNameColumn] = useState(0);
  const [skipHeader, setSkipHeader] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState("");
  const existing = user?.account_kind === "organization";
  const importedRows = participantRows(pasted);
  const columns = importedRows.reduce((max, row) => Math.max(max, row.length), 0);
  const occupied = rows.filter((row) => row.id || row.name.trim());
  const imported = pastedParticipantNames(importedRows, nameColumn, skipHeader, occupied.map((row) => row.name));
  const tooMany = occupied.length + imported.names.length > participantLimit;
  const longName = imported.names.some((person) => [...person].length > 100);

  function changePaste(value: string) {
    setPasted(value);
    const firstRow = participantRows(value)[0] ?? [];
    const header = firstRow.findIndex(participantHeader);
    setNameColumn(Math.max(0, header));
    setSkipHeader(header >= 0);
    setPasteFeedback("");
  }

  function addPasted() {
    if (!imported.names.length || tooMany || longName) return;
    setRows([...occupied, ...imported.names.map(emptyRow)]);
    setPasteFeedback(`${imported.names.length} ${imported.names.length === 1 ? "nome adicionado" : "nomes adicionados"}.${imported.duplicates ? ` ${imported.duplicates} ${imported.duplicates === 1 ? "duplicado ignorado" : "duplicados ignorados"}.` : ""}`);
    setPasted("");
    setPasteOpen(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    if (pasted.trim()) {
      setPasteFeedback("Adicione os nomes da lista ou cancele a colagem antes de salvar.");
      return;
    }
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={rows.length >= participantLimit}
              onClick={() => setRows((current) => [...current, emptyRow()])}>
              <Plus aria-hidden="true" /> Adicionar participante
            </Button>
            {!pasteOpen && <Button type="button" variant="outline" disabled={occupied.length >= participantLimit}
              onClick={() => { setPasteFeedback(""); setPasteOpen(true); }}>
              <ClipboardPaste aria-hidden="true" /> Colar lista da planilha
            </Button>}
          </div>
          {pasteOpen && <div className="space-y-3 rounded-lg border p-3">
            <Label htmlFor="participants-paste">Lista de participantes</Label>
            <p id="participants-paste-help" className="text-sm text-muted-foreground">Copie a coluna com os nomes da planilha e cole aqui. Se copiar várias colunas, escolha qual contém os nomes.</p>
            <Textarea id="participants-paste" aria-describedby="participants-paste-help" rows={5} autoFocus
              placeholder={"Nome completo\nAna Silva\nBruno Souza"} value={pasted} onChange={(event) => changePaste(event.target.value)} />
            {columns > 1 && <div>
              <Label htmlFor="participants-paste-column">Coluna dos nomes</Label>
              <select id="participants-paste-column" className="work-select" value={nameColumn} onChange={(event) => setNameColumn(Number(event.target.value))}>
                {Array.from({ length: columns }, (_, index) => (
                  <option key={index} value={index}>Coluna {index + 1}{importedRows[0]?.[index] ? ` · ${importedRows[0][index]}` : ""}</option>
                ))}
              </select>
            </div>}
            {importedRows.length > 0 && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-primary" checked={skipHeader} onChange={(event) => setSkipHeader(event.target.checked)} />
              A primeira linha é um cabeçalho
            </label>}
            {importedRows.length > 0 && <p className="text-sm text-muted-foreground" aria-live="polite">
              {imported.names.length} {imported.names.length === 1 ? "nome para adicionar" : "nomes para adicionar"}
              {imported.duplicates > 0 && ` · ${imported.duplicates} ${imported.duplicates === 1 ? "duplicado" : "duplicados"}`}
            </p>}
            {tooMany && <p className="form-error" role="alert">O limite é de {participantLimit} participantes. Há espaço para mais {participantLimit - occupied.length}.</p>}
            {longName && <p className="form-error" role="alert">Cada nome pode ter até 100 caracteres. Revise a coluna selecionada.</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={addPasted} disabled={!imported.names.length || tooMany || longName}>Adicionar nomes</Button>
              <Button type="button" variant="ghost" onClick={() => { changePaste(""); setPasteOpen(false); }}>Cancelar colagem</Button>
            </div>
          </div>}
          {pasteFeedback && <p role="status" className="text-sm">{pasteFeedback}</p>}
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
