import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateTimeInput, formatDeadline, fromBrasilia } from "@/lib/dates";
import { errorText, useStore, type Note, type Priority, type Task } from "@/store/useStore";
import { AgentReferenceButton } from "./AgentReferenceButton";

const priorities: Record<Priority, string> = { low: "Baixa", medium: "Média", high: "Alta" };

export function TasksPanel({ note }: { note: Note }) {
  const { canWrite, mutateNote, organization } = useStore();
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ id: string; completed: boolean } | null>(null);
  const current = editing && editing !== "new" ? editing : null;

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

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(async () => {
      await mutateNote(note.id, current ? "/tasks/" + current.id : "/tasks", current ? "PUT" : "POST", {
        description: String(data.get("description")).trim(),
        priority: data.get("priority"),
        due_date: fromBrasilia(String(data.get("due_date"))),
        completed: current?.completed ?? false,
      });
      setEditing(null);
    });
  }

  return (
    <section className="detail-section">
      <div className="panel-heading">
        <h2>Tarefas</h2>
        {canWrite && !editing && <Button variant="outline" onClick={() => setEditing("new")}>Nova tarefa</Button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {canWrite && editing && (
        <form className="task-editor space-y-3" key={current?.id ?? "new"} onSubmit={save}>
          <div><Label htmlFor="task-description">Descrição</Label><Input id="task-description" name="description" defaultValue={current?.description} maxLength={200} required /></div>
          <div className="field-grid">
            <div><Label htmlFor="task-priority">Prioridade</Label>
              <select id="task-priority" name="priority" className="work-select" defaultValue={current?.priority ?? "medium"}>
                {Object.entries(priorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div><Label htmlFor="task-date">Prazo opcional (Brasília)</Label>
              <Input id="task-date" name="due_date" type="datetime-local" defaultValue={current?.due_date ? dateTimeInput(current.due_date) : ""} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy}>Salvar tarefa</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancelar</Button>
          </div>
        </form>
      )}
      {note.tasks.length === 0 ? <p className="text-muted-foreground">Nenhuma tarefa cadastrada.</p> : (
        <ul className="task-list">
          {note.tasks.map((task) => {
            const completed = pending?.id === task.id ? pending.completed : task.completed;
            return (
            <li key={task.id}>
              <label className="task-label">
                <input type="checkbox" checked={completed} disabled={busy || !canWrite}
                  onChange={(event) => {
                    const completed = event.target.checked;
                    setPending({ id: task.id, completed });
                    void act(() => mutateNote(note.id, "/tasks/" + task.id, "PUT", { ...task, completed }))
                      .finally(() => setPending(null));
                  }} />
                <span className="task-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg></span>
                <span><strong className="task-description" data-completed={completed}>{task.description}</strong>
                  <small>{priorities[task.priority]}{task.due_date && " · " + formatDeadline(task.due_date) + " (Brasília)"}</small>
                </span>
              </label>
              {canWrite && <div className="flex flex-wrap gap-2">
                {!organization && (
                  <AgentReferenceButton label={"Copiar referência para IA da tarefa " + task.description} reference={{
                    note_id: note.id, task_id: task.id, description: task.description,
                    priority: task.priority, completed: task.completed, due_date: task.due_date ?? null,
                  }} />
                )}
                <Button variant="ghost" disabled={busy} onClick={() => setEditing(task)}>Editar</Button>
                <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => {
                  if (window.confirm("Excluir esta tarefa?")) void act(() => mutateNote(note.id, "/tasks/" + task.id, "DELETE"));
                }}>Excluir</Button>
              </div>}
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
