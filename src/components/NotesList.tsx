import { Calendar, CheckCircle2, Link2 } from "lucide-react";
import { useStore, type Note } from "@/store/useStore";

export function NotesList({ notes }: { notes: Note[] }) {
  const { selectedId, select } = useStore();
  return (
    <ul className="grid gap-3">
      {notes.map((note) => {
        const open = note.tasks.filter((task) => !task.completed).length;
        return (
          <li key={note.id} className="min-w-0">
            <button onClick={() => select(note.id)} aria-pressed={note.id === selectedId}
              className="w-full rounded-xl border bg-card p-4 text-left hover:border-primary/60 aria-pressed:border-primary">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="line-clamp-2">{note.title}</h2><CategoryBadge category={note.category} />
              </div>
              {note.content && <p className="my-2 line-clamp-2 text-sm text-muted-foreground">{note.content}</p>}
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Link2 aria-hidden="true" size={15} /> {note.connections.length} conexões</span>
                <span className="flex items-center gap-1"><CheckCircle2 aria-hidden="true" size={15} /> {open} pendentes</span>
                <span className="flex items-center gap-1"><Calendar aria-hidden="true" size={15} /> {new Date(note.updatedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  return <span className="inline-block rounded-md bg-muted px-2 py-1 text-xs font-medium text-primary">{category}</span>;
}
