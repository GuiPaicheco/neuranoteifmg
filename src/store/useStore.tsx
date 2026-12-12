import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { RealtimeChannel, Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { ApiError, request } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { Note, Priority, Task } from "@/data/notes";

export type { Note, Priority, Task };
export type Role = "admin" | "manager" | "developer" | "viewer";
export type Organization = { id: string; name: string; role: Role };
export type Participant = { id: string; name: string };
export type User = {
  id: string; name: string; email: string; bio: string;
  account_kind: "personal" | "organization" | null;
  organization_name: string | null;
  participants: Participant[];
  account_revision: number;
  avatar?: string | null;
};
export type NoteInput = Pick<Note, "title" | "content" | "category" | "keywords">;
export type TaskInput = Omit<Task, "id">;
type ApiNote = Omit<Note, "createdAt" | "updatedAt" | "location" | "attachments"> & {
  created_at: string; updated_at: string;
  attachments: { id: string; name: string; size: number; file_type: Note["attachments"][number]["type"] }[];
};

function mapNote(note: ApiNote): Note {
  return {
    ...note, location: "",
    createdAt: note.created_at, updatedAt: note.updated_at,
    attachments: note.attachments.map((file) => ({
      id: file.id, name: file.name, type: file.file_type,
      size: file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + " MB" : Math.ceil(file.size / 1024) + " KB",
    })),
  };
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function notePath(path: string, orgId: string) {
  return "/notes" + path + (orgId ? "?organization_id=" + encodeURIComponent(orgId) : "");
}

const participantStorage = "neuranote:active-participant";
type ParticipantSelection = { accountId: string; participantId: string };

function useWorkspace() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [recovery, setRecovery] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [participantSelection, setParticipantSelection] = useState<ParticipantSelection | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(participantStorage) ?? "null");
    } catch {
      return null;
    }
  });
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [orgId, setOrgId] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [pendingNotes, setPendingNotes] = useState<Note[]>([]);
  const [selectedId, select] = useState<string | null>(null);
  const [presence, setPresence] = useState<{ orgId: string; members: Map<string, boolean> }>();
  const [lastSave, setLastSave] = useState<{ id: string; at: number }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notesError, setNotesError] = useState("");
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const mutationVersion = useRef(0);
  const syncNotes = useRef<(() => Promise<void>) | null>(null);
  const realtimeCleanup = useRef<Promise<unknown>>(Promise.resolve());
  const syncPresence = useRef<(() => void) | null>(null);
  const editingPresence = useRef(false);
  const identity = session?.user.id;
  const participant = user?.account_kind === "organization" && user.id === participantSelection?.accountId
    ? user.participants.find(({ id }) => id === participantSelection.participantId) : undefined;
  const workspaceReady = user?.id === identity && (user?.account_kind === "personal" || Boolean(participant));
  const organization = organizations.find((entry) => entry.id === orgId);
  const canWrite = workspaceReady && (!orgId || Boolean(organization && organization.role !== "viewer"));

  function chooseParticipant(participantId: string) {
    const selection = user?.participants.some(({ id }) => id === participantId) ? { accountId: user.id, participantId } : null;
    setParticipantSelection(selection);
    try {
      if (selection) sessionStorage.setItem(participantStorage, JSON.stringify(selection));
      else sessionStorage.removeItem(participantStorage);
    } catch {
      // A seleção continua disponível até a página ser recarregada.
    }
  }

  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((event, current) => {
      setSession(current);
      setReady(true);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        version.current++;
        setUser(null);
        setParticipantSelection(null);
        try { sessionStorage.removeItem(participantStorage); } catch { /* Armazenamento indisponível. */ }
        setOrganizations([]);
        setOrgId("");
        setNotes([]);
        setPendingNotes([]);
        select(null);
        setRecovery(false);
        setError("");
        setNotesError("");
      }
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!identity || recovery) return;
    let active = true;
    Promise.all([request<User>("/users/me"), request<Organization[]>("/organizations")])
      .then(([profile, workspaces]) => {
        if (active) {
          setUser(profile);
          setOrganizations(workspaces);
          setError("");
        }
      }).catch((reason: unknown) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [identity, recovery, retry]);

  useEffect(() => {
    const client = supabase;
    if (!client || !identity || recovery || !workspaceReady) return;
    const generation = ++version.current;
    let active = true;
    let pending = false;
    let inFlight: Promise<void> | null = null;
    let channel: RealtimeChannel | undefined;
    let subscribed = false;
    let retrySnapshot = false;
    let refreshTimer: number | undefined;
    setLoading(true);
    setNotesError("");
    const isCurrent = () => active && generation === version.current;

    async function fetchPending() {
      while (pending && isCurrent()) {
        pending = false;
        const beforeRequest = mutationVersion.current;
        try {
          const result = await request<ApiNote[]>(notePath("", orgId));
          if (!isCurrent()) return;
          // A snapshot in flight can predate a local save whose response arrived first.
          if (beforeRequest !== mutationVersion.current) {
            pending = true;
            continue;
          }
          setNotes(result.map(mapNote));
          select((id) => id && !result.some((note) => note.id === id) ? null : id);
          setNotesError("");
          retrySnapshot = false;
        } catch (reason) {
          if (!isCurrent()) return;
          const accessDenied = reason instanceof ApiError && [401, 403, 404].includes(reason.status);
          retrySnapshot = !accessDenied;
          if (accessDenied) {
            setNotes([]);
            select(null);
          }
          setNotesError(errorText(reason));
        } finally {
          if (isCurrent()) setLoading(false);
        }
      }
    }

    function sync(): Promise<void> {
      pending = true;
      inFlight ??= fetchPending().finally(() => {
        inFlight = null;
        if (pending && isCurrent()) return sync();
      });
      return inFlight;
    }

    function scheduleRefresh() {
      if (!isCurrent() || refreshTimer !== undefined) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined;
        void sync();
      }, 120);
    }

    function refreshVisible() {
      if (document.visibilityState === "visible") scheduleRefresh();
    }

    function trackPresence() {
      if (!orgId || !subscribed || !channel || !isCurrent()) return;
      const result = document.visibilityState === "visible"
        ? channel.track({ user_id: identity, editing: editingPresence.current })
        : channel.untrack();
      void result.catch(() => undefined);
    }

    syncNotes.current = sync;
    void sync();
    const topic = orgId ? `neuranote:organization:${orgId}` : `neuranote:personal:${identity}`;
    void realtimeCleanup.current.then(() => {
      if (!isCurrent()) return;
      channel = client.channel(topic, { config: { private: true } });
      if (orgId) channel.on("presence", { event: "sync" }, () => {
        if (!channel || !isCurrent()) return;
        const members = new Map<string, boolean>();
        for (const sessions of Object.values(channel.presenceState<{ user_id: string; editing: boolean }>())) {
          for (const entry of sessions) {
            if (typeof entry.user_id !== "string") continue;
            members.set(entry.user_id, members.get(entry.user_id) === true || entry.editing === true);
          }
        }
        setPresence({ orgId, members });
      });
      channel.on("broadcast", { event: "notes_changed" }, scheduleRefresh)
        .subscribe((status) => {
          if (!isCurrent()) return;
          subscribed = status === "SUBSCRIBED";
          // Recover changes made while the subscription was being established.
          if (subscribed) {
            scheduleRefresh();
            trackPresence();
          } else if (orgId) setPresence(undefined);
        });
    });
    const fallback = window.setInterval(() => {
      if (!subscribed || retrySnapshot) refreshVisible();
    }, 10000);
    document.addEventListener("visibilitychange", refreshVisible);
    if (orgId) {
      syncPresence.current = trackPresence;
      document.addEventListener("visibilitychange", trackPresence);
    }
    window.addEventListener("online", refreshVisible);

    return () => {
      active = false;
      syncNotes.current = null;
      syncPresence.current = null;
      setPresence(undefined);
      window.clearTimeout(refreshTimer);
      window.clearInterval(fallback);
      document.removeEventListener("visibilitychange", refreshVisible);
      document.removeEventListener("visibilitychange", trackPresence);
      window.removeEventListener("online", refreshVisible);
      if (channel) realtimeCleanup.current = client.removeChannel(channel).catch(() => undefined);
    };
  }, [identity, orgId, recovery, workspaceReady]);

  const setEditingPresence = useCallback((editing: boolean) => {
    editingPresence.current = editing;
    syncPresence.current?.();
  }, []);

  function switchSpace(id: string) {
    if (orgId === id) return;
    version.current++;
    setNotes([]);
    setPendingNotes([]);
    select(null);
    setLoading(true);
    setOrgId(id);
  }

  async function reloadOrganizations() {
    const workspaces = await request<Organization[]>("/organizations");
    setOrganizations(workspaces);
    if (orgId && !workspaces.some((entry) => entry.id === orgId)) switchSpace("");
    return workspaces;
  }

  async function saveNote(data: NoteInput, id?: string) {
    const generation = version.current;
    const optimisticId = id ? null : "pending-" + crypto.randomUUID();
    if (optimisticId) {
      const now = new Date().toISOString();
      setPendingNotes((all) => [{
        ...data, id: optimisticId, createdAt: now, updatedAt: now, location: "",
        author: user?.id, author_name: participant?.name ?? user?.name,
        connections: [], tasks: [], attachments: [], history: [],
      }, ...all]);
    }
    try {
      const result = await request<ApiNote>(notePath(id ? "/" + id : "", orgId), id ? "PUT" : "POST", data, { participantId: participant?.id });
      if (generation === version.current) {
        mutationVersion.current++;
        setNotes((all) => [mapNote(result), ...all.filter((note) => note.id !== result.id)]);
        setLastSave({ id: result.id, at: Date.now() });
        if (id) select(result.id);
        if (optimisticId) setPendingNotes((all) => all.filter((note) => note.id !== optimisticId));
        await reloadNotes(generation);
      }
      return result.id;
    } finally {
      if (optimisticId) setPendingNotes((all) => all.filter((note) => note.id !== optimisticId));
    }
  }

  async function reloadNotes(generation: number) {
    if (generation === version.current) await syncNotes.current?.();
  }

  async function mutateNote(id: string, path: string, method: string, body?: unknown) {
    const generation = version.current;
    const result = await request<ApiNote>(notePath("/" + id + path, orgId), method, body, { participantId: participant?.id });
    if (generation === version.current) {
      mutationVersion.current++;
      setNotes((all) => all.map((note) => note.id === id ? mapNote(result) : note));
      setLastSave({ id, at: Date.now() });
      await reloadNotes(generation);
    }
  }

  async function changeCategory(category: string, target: { source: string } | { note_ids: string[] }) {
    const generation = version.current;
    const result = await request<{ updated: number }>(notePath("/categories", orgId), "PATCH", { category, ...target }, { participantId: participant?.id });
    if (generation === version.current) {
      mutationVersion.current++;
      await reloadNotes(generation);
    }
    return result.updated;
  }

  return {
    session, ready, recovery, finishRecovery: () => setRecovery(false), user, setUser, organizations, participant, chooseParticipant,
    organization, orgId, canWrite, loading, error: notesError || error, lastSave,
    presence: presence?.orgId === orgId ? presence.members : undefined, setEditingPresence,
    refresh: () => {
      setRetry((value) => value + 1);
      void syncNotes.current?.();
    },
    reloadOrganizations, switchSpace, notes, pendingNotes, selectedId, select, saveNote, mutateNote, changeCategory,
    logout: async () => {
      const result = await supabase?.auth.signOut({ scope: "local" });
      if (result?.error) toast.error(result.error.message);
    },
    link: (id: string, targetId: string) => mutateNote(id, "/links", "POST", { target_id: targetId }),
    deleteNote: async (id: string) => {
      const generation = version.current;
      await request(notePath("/" + id, orgId), "DELETE", undefined, { participantId: participant?.id });
      if (generation === version.current) {
        mutationVersion.current++;
        setNotes((all) => all.filter((note) => note.id !== id).map((note) => ({
          ...note, connections: note.connections.filter((target) => target !== id),
        })));
        select((selected) => selected === id ? null : selected);
        await reloadNotes(generation);
      }
    },
    downloadFile: async (noteId: string, file: Note["attachments"][number]) => {
      const data = await request<Blob>(notePath("/" + noteId + "/files/" + file.id, orgId));
      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  };
}

const StoreContext = createContext<ReturnType<typeof useWorkspace> | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const store = useWorkspace();
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider ausente");
  return store;
}
