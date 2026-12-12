import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Bold, Code2, Italic, List, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { noteCategories, UNCATEGORIZED, type Note } from "@/data/notes";
import { errorText, useStore, type NoteInput } from "@/store/useStore";

function readInput(form: HTMLFormElement): NoteInput {
  const data = new FormData(form);
  const keywords = String(data.get("keywords")).split(",").map((value) => value.trim()).filter(Boolean);
  return {
    title: String(data.get("title")),
    content: String(data.get("content")),
    category: String(data.get("category")).trim() || UNCATEGORIZED,
    keywords: [...new Set(keywords)],
  };
}

const formatting = [
  { label: "Negrito", icon: Bold, before: "**", after: "**", placeholder: "texto" },
  { label: "Itálico", icon: Italic, before: "*", after: "*", placeholder: "texto" },
  { label: "Lista", icon: List, before: "- ", after: "", placeholder: "item" },
  { label: "Código", icon: Code2, before: "`", after: "`", placeholder: "código" },
  { label: "Conexão com outra nota", icon: Link2, before: "[[", after: "]]", placeholder: "Título da nota" },
];

export function NoteEditor({ editing, draft, onCreate, onClose }: {
  editing: Note | null; draft: NoteInput | null; onCreate: (draft: NoteInput, onSaved: () => void) => void; onClose: () => void;
}) {
  const { saveNote, setEditingPresence, user, orgId, notes } = useStore();
  const formRef = useRef<HTMLFormElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number>();
  const [draftKey] = useState(() => `neuranote:draft:${user?.id}:${orgId}:${editing?.id ?? "new"}:${editing?.updatedAt ?? ""}`);
  const [initial] = useState<NoteInput | null>(() => {
    if (draft) return draft;
    try {
      return JSON.parse(sessionStorage.getItem(draftKey) ?? "null") ?? editing;
    } catch {
      return editing;
    }
  });
  const [draftSaved, setDraftSaved] = useState(false);
  useEffect(() => {
    setEditingPresence(true);
    return () => setEditingPresence(false);
  }, [setEditingPresence]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function clearDraft() {
    window.clearTimeout(timer.current);
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      // O salvamento no servidor independe do armazenamento de rascunhos.
    }
  }

  function scheduleDraft() {
    setDraftSaved(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!formRef.current) return;
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(readInput(formRef.current)));
        setDraftSaved(true);
      } catch {
        // O formulário continua utilizável mesmo sem armazenamento local.
      }
    }, 500);
  }

  function format({ before, after, placeholder }: (typeof formatting)[number]) {
    const field = contentRef.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const content = field.value.slice(start, end) || placeholder;
    const replacement = before + content + after;
    if (field.value.length - (end - start) + replacement.length > field.maxLength) return;
    field.setRangeText(replacement, start, end, "end");
    field.focus();
    field.setSelectionRange(start + before.length, start + before.length + content.length);
    scheduleDraft();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = readInput(event.currentTarget);
    input.title = input.title.trim();
    if (!input.title) {
      setError("Informe o título da nota.");
      return;
    }
    if (!editing) {
      onCreate(input, clearDraft);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveNote(input, editing.id);
      clearDraft();
      onClose();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="work-panel editor-page">
      <Button variant="ghost" onClick={onClose} disabled={busy}><ArrowLeft aria-hidden="true" /> Voltar</Button>
      <div className="editor-heading">
        <h1>{editing ? "Editar nota" : "Nova nota"}</h1>
        {draftSaved && <span className="save-indicator" role="status">Rascunho salvo nesta aba</span>}
      </div>
      <form ref={formRef} className="detail-section space-y-4" onSubmit={submit} onChange={scheduleDraft}>
        <div><Label htmlFor="note-title">Título</Label><Input id="note-title" name="title" defaultValue={initial?.title} maxLength={200} required /></div>
        <div className="field-grid">
          <div><Label htmlFor="note-category">Categoria</Label>
            <Input id="note-category" name="category" list="note-categories" defaultValue={initial?.category === UNCATEGORIZED ? "" : initial?.category}
              placeholder="Escolha ou digite uma categoria" maxLength={200} />
            <datalist id="note-categories">
              {noteCategories(notes).filter((category) => category !== UNCATEGORIZED).map((category) => <option key={category} value={category} />)}
            </datalist>
            <small className="text-muted-foreground">Deixe em branco para salvar sem categoria.</small>
          </div>
          <div><Label htmlFor="note-keywords">Palavras-chave</Label>
            <Input id="note-keywords" name="keywords" defaultValue={initial?.keywords.join(", ")} placeholder="Separe por vírgulas" />
          </div>
        </div>
        <div>
          <Label htmlFor="note-content">Conteúdo</Label>
          <div className="editor-toolbar" role="group" aria-label="Formatação Markdown">
            {formatting.map(({ label, icon: Icon, ...syntax }) => <Button key={label} variant="ghost" size="icon" type="button"
              aria-label={label} title={label} onClick={() => format({ label, icon: Icon, ...syntax })}><Icon aria-hidden="true" /></Button>)}
          </div>
          <Textarea ref={contentRef} id="note-content" name="content" defaultValue={initial?.content} rows={10} maxLength={100000}
            placeholder="Use [[Título da nota]] para criar uma conexão." />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy}>{busy ? "Salvando…" : "Salvar nota"}</Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
        </div>
      </form>
    </section>
  );
}
