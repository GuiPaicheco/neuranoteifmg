import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORIES, type Note } from "@/data/notes";
import { errorText, useStore } from "@/store/useStore";

export function NoteEditor({ editing, onClose }: { editing: Note | null; onClose: () => void }) {
  const { saveNote } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const categories: readonly string[] = CATEGORIES;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const keywords = String(data.get("keywords")).split(",").map((value) => value.trim()).filter(Boolean);
    setBusy(true);
    setError("");
    try {
      await saveNote({
        title: String(data.get("title")).trim(),
        content: String(data.get("content")),
        category: String(data.get("category")),
        keywords: [...new Set(keywords)],
      }, editing?.id);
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
      <h1>{editing ? "Editar nota" : "Nova nota"}</h1>
      <form className="detail-section space-y-4" onSubmit={submit}>
        <div><Label htmlFor="note-title">Título</Label><Input id="note-title" name="title" defaultValue={editing?.title} maxLength={200} required /></div>
        <div className="field-grid">
          <div><Label htmlFor="note-category">Categoria</Label>
            <select id="note-category" name="category" className="work-select" defaultValue={editing?.category ?? "Ideias"}>
              {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              {editing && !categories.includes(editing.category) && <option>{editing.category}</option>}
            </select>
          </div>
          <div><Label htmlFor="note-keywords">Palavras-chave</Label>
            <Input id="note-keywords" name="keywords" defaultValue={editing?.keywords.join(", ")} placeholder="Separe por vírgulas" />
          </div>
        </div>
        <div>
          <Label htmlFor="note-content">Conteúdo</Label>
          <Textarea id="note-content" name="content" defaultValue={editing?.content} rows={10} maxLength={100000}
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
