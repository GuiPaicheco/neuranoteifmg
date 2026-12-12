import type { Note } from "@/data/notes";

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export function indexContext(notes: Note[]) {
  return notes.map((note) => ({
    note,
    title: normalize(note.title),
    topics: normalize([note.category, ...note.keywords].join(" ")),
    tasks: normalize(note.tasks.map((task) => task.description).join(" ")),
    content: normalize(note.content),
    updatedAt: Date.parse(note.updatedAt),
  }));
}

export function findContext(index: ReturnType<typeof indexContext>, query: string, category: string, since: number) {
  const terms = [...new Set(normalize(query).match(/[\p{L}\p{N}]+/gu) ?? [])];
  return index.flatMap((item) => {
    if ((category && item.note.category !== category) || (since && !(item.updatedAt >= since))) return [];
    let relevance = 0;
    for (const term of terms) {
      const weight = item.title.includes(term) ? 4 : item.topics.includes(term) ? 3 :
        item.tasks.includes(term) ? 2 : Number(item.content.includes(term));
      if (!weight) return [];
      relevance += weight;
    }
    return [{ note: item.note, relevance, updatedAt: item.updatedAt }];
  }).sort((a, b) => b.relevance - a.relevance || b.updatedAt - a.updatedAt).map(({ note }) => note);
}
