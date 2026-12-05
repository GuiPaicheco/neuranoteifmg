import { ArrowUpRight, Calendar, FileText, GitBranch, ListChecks } from "lucide-react";
import { useStore, type Note } from "@/store/useStore";

export function NotesList({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  const { selectedId } = useStore();
  return (
    <ul className="note-cards">
      {notes.map((note) => {
        const open = note.tasks.filter((task) => !task.completed).length;
        const preview = note.content.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, title, alias) => alias ?? title)
          .replace(/^[#\s]+/g, "");
        return (
          <li key={note.id}>
            <button onClick={() => onOpen(note.id)} aria-label={note.title} aria-describedby={"note-meta-" + note.id}
              aria-pressed={note.id === selectedId} className="note-card" data-category={note.category}>
              <span className="note-card-top">
                <span className="note-icon"><FileText aria-hidden="true" /></span>
                <CategoryBadge category={note.category} />
                <ArrowUpRight className="note-open" aria-hidden="true" />
              </span>
              <span className="note-card-title">{note.title}</span>
              {preview && <span className="note-card-preview">{preview}</span>}
              <span className="note-card-meta" id={"note-meta-" + note.id}>
                <span className="sr-only">{note.category}.</span>
                <span><GitBranch aria-hidden="true" /> {note.connections.length}<span className="sr-only">{note.connections.length === 1 ? " conexão" : " conexões"}</span></span>
                <span><ListChecks aria-hidden="true" /> {open}<span className="sr-only">{open === 1 ? " tarefa em aberto" : " tarefas em aberto"}</span></span>
                <time dateTime={note.updatedAt}>
                  <Calendar aria-hidden="true" /> {new Date(note.updatedAt).toLocaleDateString("pt-BR", { month: "short", day: "numeric", timeZone: "America/Sao_Paulo" })}
                </time>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  return <span className="category-badge" data-category={category}>{category}</span>;
}
