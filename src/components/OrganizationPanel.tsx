import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { request } from "@/lib/api";
import { errorText, useStore, type Organization, type Role } from "@/store/useStore";
import { toast } from "sonner";

const roleLabels: Record<Role, string> = {
  admin: "Administrador", manager: "Gerente", developer: "Editor", viewer: "Leitor",
};
const allRoles = ["viewer", "developer", "manager"] as const;
type Member = { id: string; name: string; role: Role };

export function OrganizationPanel() {
  const { organization, reloadOrganizations, switchSpace, user, presence } = useStore();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invite, setInvite] = useState("");
  const [revision, setRevision] = useState(0);
  const endpoint = organization ? "/organizations/" + organization.id : "";
  const roles = organization?.role === "admin" ? allRoles : organization?.role === "manager" ? allRoles.slice(0, 2) : [];

  useEffect(() => {
    if (!endpoint) return;
    let active = true;
    setLoading(true);
    setError("");
    request<Member[]>(endpoint + "/members")
      .then((result) => { if (active) setMembers(result); })
      .catch((reason: unknown) => { if (active) setError(errorText(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, revision]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(async () => {
      const created = await request<Organization>("/organizations", "POST", { name: data.get("organization") });
      await reloadOrganizations();
      switchSpace(created.id);
    });
  }

  function generateInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(async () => {
      setInvite("");
      const result = await request<{ token: string }>(endpoint + "/invites", "POST", {
        email: data.get("email"), role: data.get("role"),
      });
      const url = new URL("/", window.location.origin);
      url.searchParams.set("convite", result.token);
      setInvite(url.href);
    });
  }

  function changeMember(member: Member, method: "DELETE" | "PATCH", role?: Role) {
    void act(async () => {
      await request(endpoint + "/members/" + member.id, method, role ? { role } : undefined);
      setRevision((value) => value + 1);
    });
  }

  return (
    <section className="work-panel settings-page">
      <div className="page-heading">
        <h1>{organization?.name ?? "Organizações"}</h1>
        <p>{organization ? "Seu papel nesta organização: " + roleLabels[organization.role] : "Crie um espaço compartilhado para sua equipe."}</p>
      </div>
      {error && <p className="form-error" role="alert">{error} <button className="underline" onClick={() => setRevision((value) => value + 1)}>Atualizar</button></p>}
      {!organization ? (
        <form onSubmit={create} className="detail-section max-w-xl space-y-4">
          <h2>Criar organização</h2>
          <div><Label htmlFor="org-name">Nome da organização</Label><Input id="org-name" name="organization" required maxLength={100} /></div>
          <Button disabled={busy}>Criar organização</Button>
        </form>
      ) : (
        <>
          {roles.length > 0 && (
            <form onSubmit={generateInvite} className="detail-section space-y-4">
              <h2>Convidar membro</h2>
              <div className="field-grid">
                <div><Label htmlFor="invite-email">E-mail do convidado</Label><Input id="invite-email" name="email" type="email" required /></div>
                <div><Label htmlFor="invite-role">Papel</Label><select id="invite-role" name="role" className="work-select">
                  {roles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                </select></div>
              </div>
              <Button disabled={busy}>Gerar convite</Button>
              {invite && (
                <div className="space-y-2">
                  <Label htmlFor="invite-url">Link válido por 7 dias</Label>
                  <Input id="invite-url" value={invite} readOnly onFocus={(event) => event.currentTarget.select()} />
                  <Button type="button" variant="outline" onClick={() => {
                    void navigator.clipboard.writeText(invite).then(() => toast.success("Link copiado."))
                      .catch(() => toast.error("Selecione e copie o link acima."));
                  }}>Copiar link</Button>
                </div>
              )}
            </form>
          )}
          <section className="detail-section">
            <h2>Membros</h2>
            {presence && <ul className="organization-presence" aria-label="Membros presentes neste espaço">
              {members.filter((member) => presence.has(member.id)).map((member) => (
                <li key={member.id} data-editing={presence.get(member.id) || undefined}>
                  <span aria-hidden="true">{member.name.trim().slice(0, 1).toUpperCase()}</span>
                  {member.name} · {presence.get(member.id) ? "Editando" : "Visualizando"}
                </li>
              ))}
            </ul>}
            {loading ? <div className="member-skeleton" role="status"><span className="sr-only">Carregando membros…</span>
              {[0, 1, 2].map((item) => <div className="skeleton-card" key={item}><i /><i /><i /></div>)}
            </div> : (
              <ul className="member-list">
                {members.map((member) => {
                  const editable = member.id !== user?.id && roles.some((role) => role === member.role);
                  return (
                    <li key={member.id}>
                      <div className="member-identity">
                        <span className="profile-monogram" aria-hidden="true">{member.name.trim().slice(0, 1).toUpperCase()}</span>
                        <div><strong>{member.name}</strong><span>{roleLabels[member.role]}</span></div>
                      </div>
                      {editable && <div className="flex flex-wrap gap-2">
                        <select aria-label={"Papel de " + member.name} className="work-select" value={member.role}
                          disabled={busy} onChange={(event) => changeMember(member, "PATCH", event.target.value as Role)}>
                          {roles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                        </select>
                        <Button variant="outline" disabled={busy} onClick={() => {
                          if (window.confirm("Remover " + member.name + " da organização?")) changeMember(member, "DELETE");
                        }}>Remover</Button>
                        {organization.role === "admin" && <Button variant="outline" disabled={busy} onClick={() => {
                          if (!window.confirm("Transferir a administração para " + member.name + "?")) return;
                          void act(async () => {
                            await request(endpoint + "/transfer/" + member.id, "POST");
                            setInvite("");
                            await reloadOrganizations();
                            setRevision((value) => value + 1);
                          });
                        }}>Transferir administração</Button>}
                      </div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {organization.role === "admin" && <section className="detail-section space-y-3">
            <h2>Encerrar organização</h2>
            <p className="text-sm text-muted-foreground">As notas, tarefas e os anexos compartilhados serão excluídos.</p>
            <Button variant="destructive" disabled={busy} onClick={() => {
              if (!window.confirm("Encerrar " + organization.name + " e excluir seu conteúdo permanentemente?")) return;
              void act(async () => {
                await request(endpoint, "DELETE");
                switchSpace("");
                await reloadOrganizations();
              });
            }}>Encerrar organização</Button>
          </section>}
        </>
      )}
    </section>
  );
}
