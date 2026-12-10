import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, FlaskConical, GitBranch, ListChecks, LogOut, Plus, RefreshCw, Search, UserRound, Users, X } from "lucide-react";
import { AccessScreen } from "@/components/AccessScreen";
import { AccountPanel } from "@/components/AccountPanel";
import { ActivityPanel } from "@/components/ActivityPanel";
import { GraphView } from "@/components/GraphView";
import { NoteDetail, type NoteTab } from "@/components/NoteDetail";
import { NoteEditor } from "@/components/NoteEditor";
import { NotesList } from "@/components/NotesList";
import { OrganizationPanel } from "@/components/OrganizationPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORIES, type Note } from "@/data/notes";
import { request } from "@/lib/api";
import { noteAgents } from "@/lib/noteAgents";
import { errorText, useStore } from "@/store/useStore";

type View = "notes" | "tasks" | "graph" | "organizations" | "account";
const navigation = [
  { id: "notes", label: "Notas", icon: BookOpen },
  { id: "tasks", label: "Tarefas", icon: ListChecks },
  { id: "graph", label: "Grafo", icon: GitBranch },
  { id: "organizations", label: "Organizações", icon: Users },
  { id: "account", label: "Conta", icon: UserRound },
] as const;

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export default function Index({ accessForm = false }: { accessForm?: boolean }) {
  const store = useStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [view, setView] = useState<View>(() =>
    new URLSearchParams(window.location.search).get("view") === "grafo" ? "graph" : "notes",
  );
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [agentId, setAgentId] = useState("");
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [noteTab, setNoteTab] = useState<NoteTab>("note");
  const searchInput = useRef<HTMLInputElement>(null);
  const workspaceContent = useRef<HTMLElement>(null);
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
    if (store.ready && !store.recovery && store.session && accessForm) {
      navigate("/", { replace: true });
    }
  }, [store.ready, store.session, store.recovery, accessForm, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    workspaceContent.current?.scrollTo(0, 0);
  }, [view, editing, store.selectedId]);

  useEffect(() => {
    if (view !== "notes" || editing) return;
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" &&
          searchInput.current?.getClientRects().length) {
        event.preventDefault();
        searchInput.current.focus();
      }
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [view, editing]);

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
    const url = new URL(window.location.href);
    if (next === "graph") url.searchParams.set("view", "grafo");
    else url.searchParams.delete("view");
    history.replaceState(null, "", url);
    setView(next);
    setEditing(null);
    setNoteTab("note");
    store.select(null);
    window.scrollTo(0, 0);
  }

  function openNote(id: string, tab: NoteTab = "note") {
    go("notes");
    setNoteTab(tab);
    store.select(id);
    window.scrollTo(0, 0);
  }

  function changeSpace(id: string) {
    store.switchSpace(id);
    setSearch("");
    setCategory("");
    setAgentId("");
    go("notes");
  }

  const agents = useMemo(() => noteAgents(store.notes), [store.notes]);
  const activeAgent = !store.demo && !store.orgId && agents.some(({ id }) => id === agentId) ? agentId : "";
  const notesByAgent = useMemo(() => activeAgent
    ? store.notes.filter((note) => note.created_by_agent_id === activeAgent)
    : store.notes, [activeAgent, store.notes]);
  const agentFilter = !store.demo && !store.orgId && (
    <select aria-label="Filtrar por IA" className="work-select max-w-full agent-filter" value={activeAgent} onChange={(event) => {
      setAgentId(event.target.value);
      store.select(null);
    }}>
      <option value="">IA: todas as origens</option>
      {agents.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select>
  );
  const selected = notesByAgent.find((note) => note.id === store.selectedId);
  const query = searchable(search.trim());
  const filtered = notesByAgent.filter((note) =>
    (!category || note.category === category) &&
    [note.title, note.content, ...note.keywords].some((value) => searchable(value).includes(query)),
  );
  const hasFilters = Boolean(query || category || activeAgent);
  const openTasks = store.notes.reduce((count, note) => count + note.tasks.filter((task) => !task.completed).length, 0);
  const connections = store.notes.reduce((count, note) => count + note.connections.length, 0) / 2;

  if (!store.demo && !store.ready) return <main className="session-state" role="status">Carregando sessão…</main>;
  if (!store.demo && (!store.session || store.recovery)) return <AccessScreen showForm={accessForm || store.recovery} />;
  if (!store.demo && !store.user) {
    return <main className="session-state">
      {store.error ? <p role="alert">{store.error}</p> : <p role="status">Carregando seu perfil…</p>}
      {store.error && <Button onClick={store.refresh}>Tentar novamente</Button>}
      <Button variant="ghost" onClick={store.logout}>Sair</Button>
    </main>;
  }

  if (view === "graph") {
    return <GraphView key={store.demo ? "demo" : store.orgId} notes={notesByAgent} agentFilter={agentFilter}
      onOpen={openNote} onClose={() => go("notes")} />;
  }

  return (
    <div className={"workspace" + (store.demo ? " workspace-demo" : "")}>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="workspace-nav">
        <div className="workspace-brand">
          <img src="/LogoSimplificada.png" alt="" width={34} height={34} />
          <span>NeuraNote</span>
        </div>
        {store.demo ? <div className="workspace-mode"><FlaskConical aria-hidden="true" /> Demonstração</div> : (
          <div className="workspace-switch">
            <label htmlFor="active-space">Espaço de trabalho</label>
            <select id="active-space" className="work-select" value={store.orgId} onChange={(event) => changeSpace(event.target.value)}>
              <option value="">Pessoal</option>
              {store.organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
            </select>
          </div>
        )}
        <nav aria-label="Navegação principal">
          {navigation.filter(({ id }) => !store.demo || id === "notes" || id === "tasks" || id === "graph").map(({ id, label, icon: Icon }) => (
            <button key={id} className={"nav-" + id} onClick={() => go(id)} aria-current={view === id ? "page" : undefined}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        {store.demo ? <button className="leave-demo" aria-label="Sair da demonstração" onClick={() => { go("notes"); store.toggleDemo(false); }}>
          <LogOut aria-hidden="true" /> <span className="leave-full">Sair da demonstração</span><span className="leave-short">Sair</span>
        </button> : <button className="workspace-profile" onClick={() => go("account")}>
          <span className="profile-monogram">{store.user?.name.trim().slice(0, 1).toUpperCase()}</span>
          <span><strong>{store.user?.name}</strong><small>Minha conta</small></span>
        </button>}
      </aside>
      <main ref={workspaceContent} id="conteudo" tabIndex={-1} className="workspace-content">
        {invite && !store.demo && <section className="invite-banner" aria-label="Convite para organização">
          <div><strong>Você recebeu um convite</strong><p>Confirme a entrada com a conta que recebeu o convite.</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={acceptInvite} disabled={accepting}>{accepting ? "Aceitando…" : "Aceitar convite"}</Button>
            <Button variant="outline" onClick={dismissInvite} disabled={accepting}>Dispensar</Button>
          </div>
          {inviteError && <p role="alert" className="form-error">{inviteError}</p>}
        </section>}
        {view === "account" && <AccountPanel />}
        {view === "organizations" && <OrganizationPanel key={store.orgId} />}
        {view === "tasks" && (store.loading
          ? <p className="work-panel" role="status">Carregando tarefas…</p>
          : <ActivityPanel notes={store.notes} onOpen={(id) => openNote(id, "tasks")} />)}
        {view === "notes" && editing && (
          <NoteEditor key={editing === "new" ? "new" : editing.id} editing={editing === "new" ? null : editing}
            onClose={() => setEditing(null)} />
        )}
        {view === "notes" && !editing && (
          <div className={"notes-layout" + (selected ? " has-selection" : "")}>
            <section className="work-panel note-list-pane">
              <div className="panel-heading collection-heading">
                <div><h1>Notas</h1><p>{store.demo ? "Acervo de demonstração" : store.organization?.name ?? "Espaço pessoal"}</p></div>
                <div className="flex flex-wrap gap-2">
                  {!store.demo && <Button variant="outline" size="icon" onClick={store.refresh} disabled={store.loading}
                    aria-label="Atualizar notas" title="Atualizar notas"><RefreshCw aria-hidden="true" /></Button>}
                  {store.canWrite && <Button onClick={() => setEditing("new")}><Plus aria-hidden="true" /> Nova nota</Button>}
                </div>
              </div>
              {!selected && !store.loading && store.notes.length > 0 && (
                <div className="collection-overview">
                  <button onClick={() => go("tasks")}><ListChecks aria-hidden="true" /><span>{openTasks} {openTasks === 1 ? "tarefa em aberto" : "tarefas em aberto"}</span><ArrowRight aria-hidden="true" /></button>
                  <button onClick={() => go("graph")}><GitBranch aria-hidden="true" /><span>{connections} {connections === 1 ? "conexão" : "conexões"} no grafo</span><ArrowRight aria-hidden="true" /></button>
                </div>
              )}
              <div className="note-filters">
                <div className="search-field"><Search aria-hidden="true" />
                  <Input ref={searchInput} aria-label="Buscar notas" placeholder="Buscar notas" value={search} onChange={(event) => setSearch(event.target.value)} />
                  {search ? <button className="query-clear" aria-label="Limpar busca" onClick={() => { setSearch(""); searchInput.current?.focus(); }}><X aria-hidden="true" /></button> : <kbd>Ctrl K</kbd>}
                </div>
                <select aria-label="Filtrar por categoria" className="work-select" value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">Todas</option>
                  {[...new Set([...CATEGORIES, ...store.notes.map((note) => note.category)])]
                    .map((item) => <option key={item}>{item}</option>)}
                </select>
                {agentFilter}
              </div>
              {store.loading ? <div className="notes-loading" role="status"><span className="sr-only">Carregando notas…</span><div /><div /><div /></div> : (
                filtered.length > 0 ? (
                  <><p className="list-caption" role="status">{filtered.length} {filtered.length === 1 ? "nota" : "notas"}</p>
                    <NotesList notes={filtered} onOpen={openNote} /></>
                ) : (
                  <div className="notes-empty">
                    <BookOpen aria-hidden="true" />
                    <h2>{hasFilters ? "Nenhum resultado" : "Ainda não há notas neste espaço"}</h2>
                    <p>{hasFilters ? "Ajuste a busca ou os filtros." : "As notas deste espaço aparecerão aqui."}</p>
                    {hasFilters && <Button variant="outline" onClick={() => { setSearch(""); setCategory(""); setAgentId(""); }}>Limpar filtros</Button>}
                    {!hasFilters && store.canWrite && <Button variant="outline" onClick={() => setEditing("new")}>Criar primeira nota</Button>}
                  </div>
                )
              )}
            </section>
            {selected && <NoteDetail key={selected.id + noteTab} initialTab={noteTab} note={selected} onClose={() => { store.select(null); window.scrollTo(0, 0); }} onEdit={() => setEditing(selected)} />}
          </div>
        )}
        {store.error && <div className="workspace-error" role="alert">
          <p>{store.error}</p><Button variant="outline" onClick={store.refresh}>Tentar novamente</Button>
        </div>}
      </main>
    </div>
  );
}
