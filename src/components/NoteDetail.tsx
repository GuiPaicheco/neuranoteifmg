import { useRef, useState } from "react";
import { ArrowLeft, Download, Link2, Pencil, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { CategoryBadge } from "./NotesList";
import { TasksPanel } from "./TasksPanel";
import { formatDeadline } from "@/lib/dates";
import { errorText, useStore, type Note } from "@/store/useStore";

interface Props {
  note: Note;
  onEdit: () => void;
  onClose: () => void;
}

export function NoteDetail({ note, onEdit, onClose }: Props) {
  const { user, organization, canWrite, notes, select, mutateNote, deleteNote, downloadFile, link } = useStore();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const linked = notes.filter((candidate) => note.connections.includes(candidate.id));
  const available = notes.filter((candidate) => candidate.id !== note.id && !note.connections.includes(candidate.id));
  const canDelete = canWrite && (organization?.role === "admin" || note.author === user?.id);

  async function act(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="work-panel note-detail-pane">
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={onClose}><ArrowLeft aria-hidden="true" /> Voltar às notas</Button>
        <div className="flex flex-wrap gap-2">
          {canWrite && <Button variant="outline" onClick={onEdit}><Pencil aria-hidden="true" /> Editar</Button>}
          {canDelete && <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => {
            if (window.confirm("Excluir esta nota, suas tarefas e seus anexos?")) void act(() => deleteNote(note.id));
          }}><Trash2 aria-hidden="true" /> Excluir</Button>}
        </div>
      </div>
      <div className="note-detail-heading">
        <CategoryBadge category={note.category} />
        <h1>{note.title}</h1>
        <p>Atualizada em {formatDeadline(note.updatedAt)}</p>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="detail-section note-body">
        {note.content ? <MarkdownRenderer content={note.content} /> : <p className="text-muted-foreground">Esta nota ainda está vazia.</p>}
        {note.keywords.length > 0 && <ul className="keywords">
          {note.keywords.map((keyword) => <li key={keyword}>#{keyword}</li>)}
        </ul>}
      </section>
      <TasksPanel note={note} />
      <section className="detail-section">
        <div className="panel-heading">
          <h2>Anexos</h2>
          {canWrite && <Button variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload aria-hidden="true" /> Anexar
          </Button>}
        </div>
        {canWrite && <input ref={fileInput} type="file" className="hidden" aria-label="Escolher anexo"
          accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.mp3,.ogg,.wav,.m4a,.doc,.docx,.txt,.zip"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void act(async () => {
              if (file.size > 10 * 1024 * 1024 || file.size === 0) throw new Error("Escolha um arquivo entre 1 byte e 10 MB.");
              const form = new FormData();
              form.set("file", file);
              await mutateNote(note.id, "/files", "POST", form);
            });
          }} />}
        {note.attachments.length === 0 && <p className="text-muted-foreground">Nenhum anexo nesta nota.</p>}
        <ul className="task-list">
          {note.attachments.map((file) => (
            <li key={file.id}>
              <Button variant="ghost" className="file-download" disabled={busy} onClick={() => void act(() => downloadFile(note.id, file))}>
                <Download aria-hidden="true" /> <span>{file.name}</span> <small>{file.size}</small>
              </Button>
              {canWrite && <Button aria-label={"Remover " + file.name} variant="ghost" size="icon" disabled={busy} onClick={() => {
                if (window.confirm("Remover este anexo?")) void act(() => mutateNote(note.id, "/files/" + file.id, "DELETE"));
              }}><Trash2 aria-hidden="true" /></Button>}
            </li>
          ))}
        </ul>
      </section>
      <section className="detail-section">
        <h2>Conexões</h2>
        {linked.length === 0 && <p className="text-muted-foreground">Nenhuma nota conectada.</p>}
        {linked.length > 0 && <ul className="connection-list">{linked.map((candidate) => (
          <li key={candidate.id}><button onClick={() => select(candidate.id)}><Link2 aria-hidden="true" /> {candidate.title}</button></li>
        ))}</ul>}
        {canWrite && available.length > 0 && <div className="mt-4">
          <Label htmlFor="link-note">Vincular outra nota</Label>
          <select id="link-note" className="work-select" value="" disabled={busy} onChange={(event) => {
            const target = event.target.value;
            if (target) void act(() => link(note.id, target));
          }}>
            <option value="">Selecione uma nota</option>
            {available.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
          </select>
        </div>}
      </section>
      <section className="detail-section">
        <h2>Histórico</h2>
        <ul className="note-history">{note.history.map((entry) => (
          <li key={entry.id}><span>{entry.summary}</span><time dateTime={entry.timestamp}>{formatDeadline(entry.timestamp)}</time></li>
        ))}</ul>
      </section>
    </article>
  );
}
