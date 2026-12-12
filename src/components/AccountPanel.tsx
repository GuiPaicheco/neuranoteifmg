import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useStore } from "@/store/useStore";
import { AgentConnections } from "./AgentConnections";
import { OrganizationSetup } from "./AccountMode";
import { OrganizationPanel } from "./OrganizationPanel";

export function AccountPanel({ onChangeSpace, invite }: { onChangeSpace: (id: string) => void; invite?: ReactNode }) {
  const { user, participant, chooseParticipant, organizations, orgId } = useStore();
  const [showSetup, setShowSetup] = useState(false);
  if (!user) return null;
  const shared = user.account_kind === "organization";

  return (
    <section className="work-panel settings-page">
      <div className="page-heading"><h1>Conta</h1><p>Gerencie seu tipo de conta e as conexões com IA.</p></div>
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
    </section>
  );
}
