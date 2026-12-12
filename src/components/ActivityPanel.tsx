import { ArrowUpRight, CalendarDays, CircleCheck, Clock3 } from "lucide-react";
import type { Note, Task } from "@/data/notes";
import { formatDeadline } from "@/lib/dates";
import { CategoryBadge } from "./NotesList";

const labels = { high: "Alta", medium: "Média", low: "Baixa" };
const priority = { high: 0, medium: 1, low: 2 };

export function ActivityPanel({ notes, onOpen, loading = false }: { notes: Note[]; onOpen: (id: string) => void; loading?: boolean }) {
  const now = Date.now();
  const tasks = notes.flatMap((note) => note.tasks.filter((task) => !task.completed).map((task) => ({ note, task })));
  const deadline = (task: Task) => task.due_date ? new Date(task.due_date).getTime() : Infinity;
  tasks.sort((a, b) => deadline(a.task) - deadline(b.task) || priority[a.task.priority] - priority[b.task.priority]);
  const groups = [
    { title: "Atrasadas", tasks: tasks.filter(({ task }) => deadline(task) < now), icon: Clock3 },
    { title: "Com prazo", tasks: tasks.filter(({ task }) => task.due_date && deadline(task) >= now), icon: CalendarDays },
    { title: "Sem prazo", tasks: tasks.filter(({ task }) => !task.due_date), icon: CircleCheck },
    { title: "Concluídas", tasks: notes.flatMap((note) => note.tasks.filter((task) => task.completed).map((task) => ({ note, task }))), icon: CircleCheck },
  ];

  return (
    <section className="work-panel activity-panel">
      <div className="page-heading">
        <h1>Tarefas</h1>
        <p>Pendências das notas neste espaço, organizadas por prazo.</p>
      </div>
      <div className="activity-board" aria-busy={loading}>
      {loading && <span className="sr-only" role="status">Carregando tarefas…</span>}
      {groups.map(({ title, tasks: entries, icon: Icon }) => (
        <section key={title} className="activity-group" aria-label={title}>
          <h2><Icon aria-hidden="true" />{title}{!loading && <span>{entries.length}</span>}</h2>
          {loading ? <div className="skeleton-card"><i /><i /><i /></div> : entries.length === 0
            ? <p className="activity-empty">Nenhuma tarefa</p> : <ul>
            {entries.map(({ note, task }) => (
              <li key={note.id + task.id}>
                <button onClick={() => onOpen(note.id)}>
                  <span className="activity-note">
                    <strong>{task.description}</strong>
                    <small><CategoryBadge category={note.category} /> {note.title}</small>
                  </span>
                  <span className="activity-meta">
                    <span className="priority-tag" data-priority={task.priority}>{labels[task.priority]}</span>
                    {task.due_date && <time dateTime={task.due_date}>{formatDeadline(task.due_date)}</time>}
                  </span>
                  <ArrowUpRight aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>}
        </section>
      ))}
      </div>
    </section>
  );
}
