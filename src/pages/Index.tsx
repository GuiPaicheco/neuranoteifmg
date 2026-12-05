import { useEffect, useState } from "react";
import { BookOpen, GitBranch, Plus, Search, UserRound, Users } from "lucide-react";
import { AccessScreen } from "@/components/AccessScreen";
import { AccountPanel } from "@/components/AccountPanel";
import { GraphView } from "@/components/GraphView";
import { NoteDetail } from "@/components/NoteDetail";
import { NoteEditor } from "@/components/NoteEditor";
import { NotesList } from "@/components/NotesList";
import { OrganizationPanel } from "@/components/OrganizationPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORIES, type Note } from "@/data/notes";
import { request } from "@/lib/api";
import { errorText, useStore } from "@/store/useStore";

type View = "notes" | "graph" | "organizations" | "account";
const navigation = [
  { id: "notes", label: "Notas", icon: BookOpen },
  { id: "graph", label: "Grafo", icon: GitBranch },
  { id: "organizations", label: "Organizações", icon: Users },
  { id: "account", label: "Conta", icon: UserRound },
] as const;

export default function Index() {
  const store = useStore();
  const [view, setView] = useState<View>("notes");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [invite, setInvite] = useState(() => sessionStorage.getItem("neuranote_invite") ?? "");
  const [inviteError, setInviteError] = useState("");
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const received = url.searchParams.get("convite");
    if (received) {
      sessionStorage.setItem("neuranote_invite", received);
      setInvite(received);
      url.searchParams.delete("convite");
      history.replaceState(null, "", url);
    }
  }, []);

  useEffect(() => {
    if (!store.recovery && store.session && window.location.pathname === "/auth/callback") {
      history.replaceState(null, "", "/");
    }
  }, [store.session, store.recovery]);

  function dismissInvite() {
    sessionStorage.removeItem("neuranote_invite");
    setInvite("");
    setInviteError("");
  }

  async function acceptInvite() {
    setAccepting(true);
    setInviteError("");
    try {
      const organization = await request<{ id: string }>("/organizations/invites/accept", "POST", { token: invite });
      await store.reloadOrganizations();
      changeSpace(organization.id);
      dismissInvite();
    } catch (reason) {
      setInviteError(errorText(reason));
    } finally {
      setAccepting(false);
    }
  }

  function go(next: View) {
    setView(next);
    setEditing(null);
    store.select(null);
  }

  function changeSpace(id: string) {
    store.switchSpace(id);
    setSearch("");
    setCategory("");
    go("notes");
  }

  const selected = store.notes.find((note) => note.id === store.selectedId);
  const query = search.trim().toLowerCase();
  const filtered = store.notes.filter((note) =>
    (!category || note.category === category) &&
    [note.title, note.content, ...note.keywords].some((value) => value.toLowerCase().includes(query)),
  );

  if (!store.ready) return <main className="session-state" role="status">Carregando sessão…</main>;
  if (!store.session || store.recovery) return <AccessScreen />;
  if (!store.user) {
    return <main className="session-state">
      {store.error ? <p role="alert">{store.error}</p> : <p role="status">Carregando seu perfil…</p>}
      {store.error && <Button onClick={store.refresh}>Tentar novamente</Button>}
      <Button variant="ghost" onClick={store.logout}>Sair</Button>
    </main>;
  }

  return (
    <div className="workspace">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="workspace-nav">
        <div className="workspace-brand">
          <img src="/LogoSimplificada.png" alt="" width={34} height={34} />
          <span>NeuraNote</span>
        </div>
        <div className="workspace-switch">
          <label htmlFor="active-space">Espaço de trabalho</label>
          <select id="active-space" className="work-select" value={store.orgId} onChange={(event) => changeSpace(event.target.value)}>
            <option value="">Pessoal</option>
            {store.organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </div>
        <nav aria-label="Navegação principal">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => go(id)} aria-current={view === id ? "page" : undefined}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <main id="conteudo" tabIndex={-1} className="workspace-content">
        {invite && <section className="invite-banner" aria-label="Convite para organização">
          <div><strong>Você recebeu um convite</strong><p>Confirme a entrada com a conta que recebeu o convite.</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={acceptInvite} disabled={accepting}>{accepting ? "Aceitando…" : "Aceitar convite"}</Button>
            <Button variant="outline" onClick={dismissInvite} disabled={accepting}>Dispensar</Button>
          </div>
          {inviteError && <p role="alert" className="form-error">{inviteError}</p>}
        </section>}
        {view === "account" && <AccountPanel />}
        {view === "organizations" && <OrganizationPanel key={store.orgId} />}
        {view === "graph" && (
          <section className="work-panel">
            <h1>Grafo de conhecimento</h1>
            {store.loading ? <p role="status">Carregando notas…</p> : (
              <GraphView onOpen={(id) => { setView("notes"); store.select(id); }} />
            )}
          </section>
        )}
        {view === "notes" && editing && (
          <NoteEditor key={editing === "new" ? "new" : editing.id} editing={editing === "new" ? null : editing}
            onClose={() => setEditing(null)} />
        )}
        {view === "notes" && !editing && (
          <div className={"notes-layout" + (selected ? " has-selection" : "")}>
            <section className="work-panel note-list-pane">
              <div className="panel-heading">
                <div><h1>Notas</h1><p>{store.organization?.name ?? "Espaço pessoal"}</p></div>
                {store.canWrite && <Button onClick={() => setEditing("new")}><Plus aria-hidden="true" /> Nova nota</Button>}
              </div>
              <div className="note-filters">
                <div className="search-field"><Search aria-hidden="true" />
                  <Input aria-label="Buscar notas" placeholder="Buscar notas" value={search} onChange={(event) => setSearch(event.target.value)} />
                </div>
                <select aria-label="Filtrar por categoria" className="work-select" value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">Todas</option>
                  {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>
              {store.loading ? <p role="status">Carregando notas…</p> : (
                filtered.length > 0 ? <NotesList notes={filtered} /> : (
                  <div className="notes-empty">
                    <BookOpen aria-hidden="true" />
                    <h2>{query || category ? "Nenhum resultado" : "Ainda não há notas neste espaço"}</h2>
                    <p>{query || category ? "Ajuste a busca ou a categoria." : "As notas deste espaço aparecerão aqui."}</p>
                    {!query && !category && store.canWrite && <Button variant="outline" onClick={() => setEditing("new")}>Criar primeira nota</Button>}
                  </div>
                )
              )}
            </section>
            {selected && <NoteDetail key={selected.id} note={selected} onClose={() => store.select(null)} onEdit={() => setEditing(selected)} />}
          </div>
        )}
        {store.error && <div className="workspace-error" role="alert">
          <p>{store.error}</p><Button variant="outline" onClick={store.refresh}>Tentar novamente</Button>
        </div>}
      </main>
    </div>
  );
}
