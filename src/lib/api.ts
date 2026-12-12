import { supabase } from "./supabase";

const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "") + "/api/v1";
export const agentApiUrl = new URL(base + "/agents", window.location.origin).href;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(path: string, method = "GET", body?: unknown, options?: { participantId?: string }): Promise<T> {
  const session = (await supabase?.auth.getSession())?.data.session;
  const headers = new Headers();
  if (session) headers.set("Authorization", "Bearer " + session.access_token);
  if (options?.participantId) headers.set("X-NeuraNote-Participant", options.participantId);
  if (body !== undefined && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  let result: Response;
  try {
    result = await fetch(base + path, {
      method, headers, cache: "no-store", body: body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error("A conexão com o servidor falhou. Tente novamente.");
  }
  if (!result.ok) {
    const detail = (await result.json().catch(() => null))?.detail;
    throw new ApiError(typeof detail === "string" ? detail : "Não foi possível concluir a operação.", result.status);
  }
  if (result.status === 204) return undefined as T;
  if (result.headers.get("content-type")?.includes("application/octet-stream")) {
    return await result.blob() as T;
  }
  return result.json();
}
