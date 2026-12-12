import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { noteCategories, UNCATEGORIZED, type Note } from "@/data/notes";
import { errorText, useStore } from "@/store/useStore";

export function CategoryManager({ mode, active, visible, onClose }: {
  mode: "category" | "notes"; active: string; visible: Note[]; onClose: () => void;
}) {
  const { notes, changeCategory } = useStore();
  const categories = noteCategories(notes).filter((name) => name !== UNCATEGORIZED);
  const [source, setSource] = useState(categories.includes(active) ? active : categories[0] ?? "");
  const [destination, setDestination] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selectedIds = new Set(selected);
  const ids = visible.filter((note) => selectedIds.has(note.id)).map((note) => note.id);
  const categoryCount = notes.filter((note) => note.category === source).length;
  const categoryMode = mode === "category";
  const count = categoryMode ? categoryCount : ids.length;
  const target = destination.trim();

  async function apply(category: string) {
    setBusy(true);
    setError("");
    try {
      const updated = await changeCategory(category, categoryMode ? { source } : { note_ids: ids });
      toast.success(`${updated} ${updated === 1 ? "nota atualizada" : "notas atualizadas"}.`);
      onClose();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (count && (target || !categoryMode) && (categoryMode || ids.length <= 500)) void apply(target || UNCATEGORIZED);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[85dvh] max-w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-xl">
        <DialogTitle>{categoryMode ? "Gerenciar categorias" : "Mover notas em lote"}</DialogTitle>
        <DialogDescription>{categoryMode ? "Renomeie, mescle ou retire uma categoria das notas." : "Selecione as notas visíveis e indique uma categoria nova ou existente."}</DialogDescription>
        <form className="space-y-4" onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-4">
            {categoryMode ? <div>
              <Label htmlFor="category-source">Categoria atual</Label>
              <select id="category-source" className="work-select mt-2" value={source} onChange={(event) => {
                setSource(event.target.value);
                setDestination("");
              }}>
                {categories.map((name) => <option key={name}>{name}</option>)}
              </select>
              <p className="mt-2 text-sm text-muted-foreground">{categoryCount} {categoryCount === 1 ? "nota" : "notas"}</p>
            </div> : <fieldset>
              <legend className="text-sm font-medium">Notas visíveis</legend>
              <Button type="button" variant="ghost" onClick={() => setSelected(ids.length === visible.length ? [] : visible.map((note) => note.id))}>
                {ids.length === visible.length ? "Desmarcar todas" : "Selecionar todas"}
              </Button>
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
                {visible.map((note) => <li key={note.id}>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-primary" checked={selectedIds.has(note.id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setSelected((current) => checked ? [...current, note.id] : current.filter((id) => id !== note.id));
                    }} />
                    <span>{note.title}</span>
                  </label>
                </li>)}
              </ul>
              <p className="mt-2 text-sm text-muted-foreground">{ids.length} {ids.length === 1 ? "selecionada" : "selecionadas"}{ids.length > 500 && " · Limite de 500 notas por lote"}</p>
            </fieldset>}
            <div>
              <Label htmlFor="category-destination">{categoryMode ? "Novo nome" : "Categoria de destino"}</Label>
              <Input id="category-destination" className="mt-2" list="category-suggestions" value={destination}
                maxLength={200} placeholder={categoryMode ? "Digite um nome" : "Em branco para retirar a categoria"}
                onChange={(event) => setDestination(event.target.value)} />
              <datalist id="category-suggestions">{categories.filter((name) => !categoryMode || name !== source).map((name) => <option key={name} value={name} />)}</datalist>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!count || (categoryMode && (!target || target === source)) || (!categoryMode && ids.length > 500)}>
                {busy ? "Salvando…" : categoryMode ? (categories.includes(target) ? "Mesclar categorias" : "Renomear categoria") : target ? "Mover notas" : "Retirar categoria"}
              </Button>
              {categoryMode && <Button type="button" variant="outline" disabled={!categoryCount} onClick={() => void apply(UNCATEGORIZED)}>
                Remover categoria
              </Button>}
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
