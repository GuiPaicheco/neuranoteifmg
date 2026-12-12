import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, GitBranch, ListChecks, Plus, RefreshCw, Search, UserRound, Users, X } from "lucide-react";
import { AccessScreen } from "@/components/AccessScreen";
import { AccountPanel } from "@/components/AccountPanel";
import { ActivityPanel } from "@/components/ActivityPanel";
import { GraphView } from "@/components/GraphView";
import { NoteDetail, type NoteTab } from "@/components/NoteDetail";
import { NoteEditor } from "@/components/NoteEditor";
import { NotesList } from "@/components/NotesList";
import { OrganizationPanel } from "@/components/OrganizationPanel";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CATEGORIES, type Note } from "@/data/notes";
import { request } from "@/lib/api";
import { noteAgents } from "@/lib/noteAgents";
import { errorText, useStore, type NoteInput } from "@/store/useStore";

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

function CommandResults({ children }: { children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = list.current;
    const track = parent?.querySelector<HTMLElement>("[cmdk-list-sizer]");
    if (!parent || !track) return;
    function positionHighlight() {
      const active = track.querySelector<HTMLElement>("[cmdk-item][aria-selected=true]:not([hidden])");
      track.toggleAttribute("data-highlight", Boolean(active));
      if (!active) return;
      track.style.setProperty("--selection-y", `${active.offsetTop}px`);
      track.style.setProperty("--selection-height", `${active.offsetHeight / 42}`);
    }
    const selection = new MutationObserver(positionHighlight);
    selection.observe(track, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-selected", "hidden"] });
    const size = new ResizeObserver(positionHighlight);
    size.observe(track);
    positionHighlight();
    return () => { selection.disconnect(); size.disconnect(); };
  }, []);
  return <CommandList ref={list}>{children}</CommandList>;
}

export default function Index({ accessForm = false }: { accessForm?: boolean }) {
  const store = useStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [view, setView] = useState<View>(() =>
    new URLSearchParams(window.location.search).get("view") === "grafo" ? "graph" : "notes",
  );
  const [search, setSearch] = useState("");
  const [palette, setPalette] = useState(false);
  const [category, setCategory] = useState("");
  const [agentId, setAgentId] = useState("");
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [draft, setDraft] = useState<{ orgId: string; sessionId: string; input: NoteInput }>();
  const currentWorkspace = useRef({ orgId: store.orgId, sessionId: store.user?.id, view, editing, selectedId: store.selectedId });
  currentWorkspace.current = { orgId: store.orgId, sessionId: store.user?.id, view, editing, selectedId: store.selectedId };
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
    if (!store.session || store.recovery || !store.user || editing) return;
    function openSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((open) => !open);
      }
    }
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, [editing, store.session, store.recovery, store.user]);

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

  function openNoteWithTransition(id: string) {
    const title = document.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(id)}"] .note-card-title`);
    if (store.selectedId || !title || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      openNote(id);
      return;
    }
    const badge = title.parentElement?.querySelector<HTMLElement>(".note-card-category");
    title.style.viewTransitionName = "note-title";
    if (badge) badge.style.viewTransitionName = "note-category";
    document.startViewTransition(() => {
      title.style.viewTransitionName = "";
      if (badge) badge.style.viewTransitionName = "";
      flushSync(() => openNote(id));
    });
  }

  function changeSpace(id: string) {
    store.switchSpace(id);
    setSearch("");
    setCategory("");
    setAgentId("");
    go("notes");
  }

  function createNote(input: NoteInput, onSaved: () => void) {
    const { orgId, sessionId } = currentWorkspace.current;
    if (!sessionId) return;
    setEditing(null);
    setDraft(undefined);
    setSearch("");
    setAgentId("");
    setCategory("");
    void store.saveNote(input).then((id) => {
      onSaved();
      const current = currentWorkspace.current;
      if (orgId !== current.orgId || sessionId !== current.sessionId) return;
      if (current.view === "notes" && !current.editing && !current.selectedId) store.select(id);
      toast.success("Nota criada.");
    }, (reason) => {
      const current = currentWorkspace.current;
      if (orgId !== current.orgId || sessionId !== current.sessionId) return;
      setDraft({ orgId, sessionId, input });
      toast.error(errorText(reason), { description: "O texto está disponível em Nova nota." });
    });
  }

  const agents = useMemo(() => noteAgents(store.notes), [store.notes]);
  const activeAgent = !store.orgId && agents.some(({ id }) => id === agentId) ? agentId : "";
  const notesByAgent = useMemo(() => activeAgent
    ? store.notes.filter((note) => note.created_by_agent_id === activeAgent)
    : store.notes, [activeAgent, store.notes]);
  const agentFilter = !store.orgId && (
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
  const filtered = [...(activeAgent ? [] : store.pendingNotes), ...notesByAgent].filter((note) =>
    (!category || note.category === category) &&
    [note.title, note.content, ...note.keywords].some((value) => searchable(value).includes(query)),
  );
  const hasFilters = Boolean(query || category || activeAgent);
  const categories = ["", ...new Set([...CATEGORIES, ...store.notes.map((note) => note.category)])];
  const openTasks = store.notes.reduce((count, note) => count + note.tasks.filter((task) => !task.completed).length, 0);
  const connections = store.notes.reduce((count, note) => count + note.connections.length, 0) / 2;

  if (!store.ready) return <main className="session-state" role="status">Carregando sessão…</main>;
  if (!store.session || store.recovery) return <AccessScreen showForm={accessForm || store.recovery} />;
  if (!store.user) {
    return <main className="session-state">
      {store.error ? <p role="alert">{store.error}</p> : <p role="status">Carregando seu perfil…</p>}
      {store.error && <Button onClick={store.refresh}>Tentar novamente</Button>}
      <Button variant="ghost" onClick={store.logout}>Sair</Button>
    </main>;
  }

  const commandPalette = (
    <Dialog open={palette} onOpenChange={setPalette}>
      <DialogContent className="workspace-command p-0" overlayClassName="backdrop-blur-sm"
        onKeyDownCapture={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setPalette(false);
          }
        }}>
        <DialogTitle className="sr-only">Busca rápida</DialogTitle>
        <DialogDescription className="sr-only">Procure uma nota ou abra uma seção do espaço de trabalho.</DialogDescription>
        <Command filter={(value, term, keywords) => Number(searchable([value, ...(keywords ?? [])].join(" ")).includes(searchable(term)))}>
          <CommandInput placeholder="Buscar notas ou abrir uma seção…" aria-label="Busca rápida" />
          <CommandResults>
            <CommandEmpty>Nenhum resultado.</CommandEmpty>
            <CommandGroup heading="Navegar">
              {navigation.map(({ id, label, icon: Icon }) => <CommandItem key={id} value={label} onSelect={() => {
                setPalette(false);
                go(id);
              }}><Icon aria-hidden="true" /> {label}</CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Notas">
              {store.notes.map((note) => <CommandItem key={note.id} value={note.id} keywords={[note.title, note.category, ...note.keywords]} onSelect={() => {
                setPalette(false);
                setAgentId("");
                openNote(note.id);
              }}><BookOpen aria-hidden="true" /> {note.title}</CommandItem>)}
            </CommandGroup>
          </CommandResults>
        </Command>
      </DialogContent>
    </Dialog>
  );

  if (view === "graph") {
    return <>{commandPalette}<GraphView key={store.orgId} notes={notesByAgent} agentFilter={agentFilter}
      onOpen={openNote} onClose={() => go("notes")} /></>;
  }

  return (
    <div className="workspace">
      {commandPalette}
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
            <button key={id} className={"nav-" + id} onClick={() => go(id)} aria-current={view === id ? "page" : undefined}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <button className="workspace-profile" onClick={() => go("account")}>
          <span className="profile-monogram">{store.user?.name.trim().slice(0, 1).toUpperCase()}</span>
          <span><strong>{store.user?.name}</strong><small>Minha conta</small></span>
        </button>
      </aside>
      <main ref={workspaceContent} id="conteudo" tabIndex={-1} className="workspace-content">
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
        {view === "tasks" && <ActivityPanel notes={store.notes} loading={store.loading} onOpen={(id) => openNote(id, "tasks")} />}
        {view === "notes" && editing && (
          <NoteEditor key={editing === "new" ? "new" : editing.id} editing={editing === "new" ? null : editing}
            draft={draft && draft.orgId === store.orgId && draft.sessionId === store.user.id ? draft.input : null}
            onCreate={createNote} onClose={() => setEditing(null)} />
        )}
        {view === "notes" && !editing && (
          <div className={"notes-layout" + (selected ? " has-selection" : "")}>
            <section className="work-panel note-list-pane">
              <div className="panel-heading collection-heading">
                <div><h1>Notas</h1><p>{store.organization?.name ?? "Espaço pessoal"}</p></div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="icon" onClick={store.refresh} disabled={store.loading}
                    aria-label="Atualizar notas" title="Atualizar notas"><RefreshCw aria-hidden="true" /></Button>
                  {store.canWrite && <Button disabled={store.pendingNotes.length > 0} onClick={() => setEditing("new")}><Plus aria-hidden="true" /> Nova nota</Button>}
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
                  {search ? <button className="query-clear" aria-label="Limpar busca" onClick={() => { setSearch(""); searchInput.current?.focus(); }}><X aria-hidden="true" /></button> : <button className="query-clear search-shortcut" aria-label="Abrir busca rápida" onClick={() => setPalette(true)}><kbd>Ctrl K</kbd><Search aria-hidden="true" /></button>}
                </div>
                {agentFilter}
              </div>
              <div className="category-scroll">
                <div className="category-track" role="group" aria-label="Filtrar por categoria"
                  style={{ "--category-index": Math.max(0, categories.indexOf(category)) } as CSSProperties}>
                  {categories.map((item) => (
                    <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item || "Todas"}</button>
                  ))}
                </div>
              </div>
              {store.loading ? <div className="notes-loading" role="status"><span className="sr-only">Carregando notas…</span>
                {[0, 1, 2].map((item) => <div className="skeleton-card" key={item}><i /><i /><i /></div>)}</div> : (
                filtered.length > 0 ? (
                  <><p className="list-caption" role="status">{filtered.length} {filtered.length === 1 ? "nota" : "notas"}</p>
                    <NotesList notes={filtered} onOpen={openNoteWithTransition} /></>
                ) : (
                  <div className="notes-empty">
                    <BookOpen aria-hidden="true" />
                    <h2>{hasFilters ? "Nenhum resultado" : "Ainda não há notas neste espaço"}</h2>
                    <p>{hasFilters ? "Ajuste a busca ou os filtros." : "As notas deste espaço aparecerão aqui."}</p>
                    {hasFilters && <Button variant="outline" onClick={() => { setSearch(""); setCategory(""); setAgentId(""); }}>Limpar filtros</Button>}
                    {!hasFilters && store.canWrite && <Button variant="outline" disabled={store.pendingNotes.length > 0} onClick={() => setEditing("new")}>Criar primeira nota</Button>}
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
