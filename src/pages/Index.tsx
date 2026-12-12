import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, GitBranch, ListChecks, LogOut, Plus, RefreshCw, Search, UserRound, X } from "lucide-react";
import { AccessScreen } from "@/components/AccessScreen";
import { AccountPanel } from "@/components/AccountPanel";
import { FirstAccess, ParticipantPicker } from "@/components/AccountMode";
import { ActivityPanel } from "@/components/ActivityPanel";
import { CategoryManager } from "@/components/CategoryManager";
import { CopyContext } from "@/components/CopyContext";
import { GraphView } from "@/components/GraphView";
import { Logo } from "@/components/Logo";
import { NoteDetail, type NoteTab } from "@/components/NoteDetail";
import { NoteEditor } from "@/components/NoteEditor";
import { NotesList } from "@/components/NotesList";
import { ProfileAvatar, ProfilePanel } from "@/components/ProfilePanel";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { noteCategories, UNCATEGORIZED, type Note } from "@/data/notes";
import { request } from "@/lib/api";
import { noteOrigins } from "@/lib/noteAgents";
import { errorText, useStore, type NoteInput } from "@/store/useStore";

type View = "notes" | "tasks" | "graph" | "account" | "profile";
const navigation = [
  { id: "notes", label: "Notas", icon: BookOpen },
  { id: "tasks", label: "Tarefas", icon: ListChecks },
  { id: "graph", label: "Grafo", icon: GitBranch },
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
  const [categoryManager, setCategoryManager] = useState<"category" | "notes" | null>(null);
  const [originIds, setOriginIds] = useState<string[]>([]);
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
    if (!store.session || store.recovery || !store.user?.account_kind ||
        (store.user.account_kind === "organization" && !store.participant) || editing) return;
    function openSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((open) => !open);
      }
    }
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, [editing, store.session, store.recovery, store.user, store.participant]);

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
      changeSpace(organization.id, "account");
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

  function changeSpace(id: string, next: View) {
    store.switchSpace(id);
    setSearch("");
    setCategory("");
    setOriginIds([]);
    go(next);
  }

  function createNote(input: NoteInput, onSaved: () => void) {
    const { orgId, sessionId } = currentWorkspace.current;
    if (!sessionId) return;
    setEditing(null);
    setDraft(undefined);
    setSearch("");
    setOriginIds([]);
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

  const origins = useMemo(() => noteOrigins([...store.notes, ...store.pendingNotes], store.user ?? undefined),
    [store.notes, store.pendingNotes, store.user]);
  const activeOrigins = new Set([...origins.people, ...origins.agents].filter(({ id }) => originIds.includes(id)).map(({ id }) => id));
  const matchesOrigin = (note: Note) => !activeOrigins.size || origins.keysByNote.get(note.id)?.some((id) => activeOrigins.has(id));
  const notesByOrigin = store.notes.filter(matchesOrigin);
  const agentFilter = (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="agent-filter justify-start" aria-label="Filtrar por pessoas e IAs">
          {activeOrigins.size ? `Origens selecionadas (${activeOrigins.size})` : "Origens: pessoas e IAs"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[60vh] overflow-y-auto space-y-3">
        <p className="text-sm text-muted-foreground">Cada pessoa inclui as notas que criou e as notas das IAs sob sua responsabilidade.</p>
        {([{ title: "Pessoas", options: origins.people }, { title: "IAs", options: origins.agents }]).map(({ title, options }) => (
          <fieldset key={title} className="space-y-1">
            <legend className="text-sm font-semibold">{title}</legend>
            {options.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma origem disponível.</p>}
            {options.map(({ id, label }) => (
              <label key={id} className="flex min-h-9 cursor-pointer items-center gap-2 break-words text-sm">
                <input type="checkbox" checked={activeOrigins.has(id)} onChange={(event) => {
                  const checked = event.target.checked;
                  setOriginIds((ids) => checked ? [...ids, id] : ids.filter((value) => value !== id));
                  store.select(null);
                }} />
                <span className="min-w-0">
                  {label}
                  {activeOrigins.has(origins.agentOwners.get(id) ?? "") && (
                    <span className="block text-xs text-muted-foreground">Incluída pela pessoa selecionada</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        ))}
        {activeOrigins.size > 0 && <Button variant="ghost" onClick={() => setOriginIds([])}>Limpar origens</Button>}
      </PopoverContent>
    </Popover>
  );
  const selected = notesByOrigin.find((note) => note.id === store.selectedId);
  const query = searchable(search.trim());
  const categories = ["", ...noteCategories(store.notes)];
  const activeCategory = categories.includes(category) ? category : "";
  const filtered = [...store.pendingNotes.filter(matchesOrigin), ...notesByOrigin].filter((note) =>
    (!activeCategory || note.category === activeCategory) &&
    [note.title, note.content, ...note.keywords].some((value) => searchable(value).includes(query)),
  );
  const hasFilters = Boolean(query || activeCategory || activeOrigins.size);
  const openTasks = store.notes.reduce((count, note) => count + note.tasks.filter((task) => !task.completed).length, 0);
  const connections = store.notes.reduce((count, note) => count + note.connections.length, 0) / 2;

  if (!store.ready) return <main className="session-state" role="status">Carregando sessão…</main>;
  if (!store.session || store.recovery) return <AccessScreen showForm={accessForm || store.recovery} />;
  if (!store.user || store.user.id !== store.session.user.id) {
    return <main className="session-state">
      {store.error ? <p role="alert">{store.error}</p> : <p role="status">Carregando seu perfil…</p>}
      {store.error && <Button onClick={store.refresh}>Tentar novamente</Button>}
      <Button variant="ghost" onClick={store.logout}>Sair</Button>
    </main>;
  }
  if (!store.user.account_kind) return <FirstAccess />;
  if (store.user.account_kind === "organization" && !store.participant) return <ParticipantPicker />;
  const accountName = store.participant?.name ?? store.user.name;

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
              <CommandItem value="Minha conta" onSelect={() => { setPalette(false); go("profile"); }}><UserRound aria-hidden="true" /> Minha conta</CommandItem>
            </CommandGroup>
            <CommandGroup heading="Notas">
              {store.notes.map((note) => <CommandItem key={note.id} value={note.id} keywords={[note.title, note.category, ...note.keywords]} onSelect={() => {
                setPalette(false);
                setOriginIds([]);
                openNote(note.id);
              }}><BookOpen aria-hidden="true" /> {note.title}</CommandItem>)}
            </CommandGroup>
          </CommandResults>
        </Command>
      </DialogContent>
    </Dialog>
  );

  if (view === "graph") {
    return <>{commandPalette}<GraphView key={store.orgId} notes={notesByOrigin} agentFilter={agentFilter}
      onOpen={openNote} onClose={() => go("notes")} /></>;
  }

  return (
    <div className="workspace">
      {commandPalette}
      {categoryManager && store.canWrite && <CategoryManager key={store.orgId} mode={categoryManager} active={activeCategory}
        visible={filtered.filter((note) => !note.id.startsWith("pending-"))}
        onClose={() => setCategoryManager(null)} />}
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="workspace-nav">
        <div className="workspace-brand">
          <Logo variant="symbol" />
          <span>NeuraNote</span>
        </div>
        <nav aria-label="Navegação principal">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} className={"nav-" + id} onClick={() => go(id)} aria-current={view === id ? "page" : undefined}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="workspace-account-actions">
          <button type="button" className="workspace-profile" onClick={() => go("profile")} aria-label="Minha conta" aria-current={view === "profile" ? "page" : undefined}>
            <ProfileAvatar name={accountName} avatar={store.user.avatar} />
            <span><strong>{accountName}</strong><small>Minha conta</small></span>
          </button>
          <button type="button" className="workspace-sign-out" onClick={() => void store.logout()}>
            <LogOut aria-hidden="true" /> Sair
          </button>
        </div>
      </aside>
      <main ref={workspaceContent} id="conteudo" tabIndex={-1} className="workspace-content">
        {view === "profile" && <ProfilePanel key={store.user.id} user={store.user} />}
        {view === "account" && <AccountPanel onChangeSpace={(id) => changeSpace(id, "account")}
          invite={invite && <section className="invite-banner" aria-label="Convite para organização">
          <div><strong>Você recebeu um convite</strong><p>Confirme a entrada com a conta que recebeu o convite.</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={acceptInvite} disabled={accepting}>{accepting ? "Aceitando…" : "Aceitar convite"}</Button>
            <Button variant="outline" onClick={dismissInvite} disabled={accepting}>Dispensar</Button>
          </div>
          {inviteError && <p role="alert" className="form-error">{inviteError}</p>}
        </section>} />}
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
                <div><h1>Notas</h1><p>{store.organization?.name ?? store.user.organization_name ?? "Espaço pessoal"}</p></div>
                <div className="flex flex-wrap gap-2">
                  <CopyContext key={store.orgId} notes={store.notes} />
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
              {categories.length > 1 && <div className="category-scroll">
                <div className="category-track" role="group" aria-label="Filtrar por categoria"
                  style={{ "--category-index": categories.indexOf(activeCategory) } as CSSProperties}>
                  {categories.map((item) => (
                    <button key={item} title={item || undefined} aria-pressed={activeCategory === item} onClick={() => setCategory(item)}>{item || "Todas"}</button>
                  ))}
                </div>
              </div>}
              {store.canWrite && store.notes.length > 0 && <div className="mb-2 flex flex-wrap gap-2">
                {categories.some((name) => name && name !== UNCATEGORIZED) && <Button variant="outline" onClick={() => setCategoryManager("category")}>Gerenciar categorias</Button>}
                {filtered.some((note) => !note.id.startsWith("pending-")) && <Button variant="outline" onClick={() => setCategoryManager("notes")}>Mover notas em lote</Button>}
              </div>}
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
                    {hasFilters && <Button variant="outline" onClick={() => { setSearch(""); setCategory(""); setOriginIds([]); }}>Limpar filtros</Button>}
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
