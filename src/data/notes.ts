export type Priority = "low" | "medium" | "high";

export interface Task {
  id: string;
  description: string;
  completed: boolean;
  priority: Priority;
  due_date?: string | null;
}

export interface Attachment {
  id: string;
  name: string;
  type: "pdf" | "image" | "audio" | "doc";
  size: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  agent_name?: string;
  agent_id?: string;
  participant_id?: string;
  participant_name?: string;
}

export interface Note {
  id: string;
  title: string;
  author?: string | null;
  author_name?: string | null;
  created_by_agent_id?: string | null;
  created_by_agent_name?: string | null;
  created_by_agent_accountable_name?: string | null;
  content: string;
  keywords: string[];
  category: string;
  connections: string[];
  tasks: Task[];
  attachments: Attachment[];
  history: HistoryEntry[];
  location: string;
  createdAt: string;
  updatedAt: string;
}

export const UNCATEGORIZED = "Sem categoria";

export function noteCategories(notes: Note[]) {
  return [...new Set(notes.map((note) => note.category))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
