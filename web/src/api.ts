export type PackSummary = { pack_id: string; domain: Domain; collection_key: string; title: string; node_count: number };
export type Domain = "vocabulary" | "grammar" | "dictation" | "toeic_parts";
export type Catalog = { release_id: string; packs: PackSummary[] };
export type NodeRef = { node_id: string; payload_locator: string; node_type: string };
export type Progress = { rows: { node_id: string; release_id: string; status: string; updated_at: number }[]; totals: { status: string; count: number }[]; packs: { pack_id: string; status: string; updated_at: number }[] };
export type NextLesson = { next: (PackSummary & { node_id: string; status: string | null }) | null };

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init }); }
  catch { throw new ApiError(0, "network_unavailable"); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, body.error ?? "request_failed");
  return body as T;
}

export const api = {
  session: () => request<{ authenticated: boolean; email?: string }>("/api/session"),
  login: (email: string, password: string) => request<{ authenticated: boolean; email: string }>("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }),
  logout: () => request<void>("/api/logout", { method: "POST" }),
  catalog: () => request<Catalog>("/api/catalog"),
  pack: <T>(domain: Domain, collection: string) => request<T>(`/api/packs/${domain}/${collection}`),
  nodes: async (domain: Domain, collection: string) => {
    const nodes: NodeRef[] = [];
    let cursor: number | null = 0;
    while (cursor !== null) {
      const page: { nodes: NodeRef[]; next_cursor: number | null } = await request(`/api/nodes/${domain}/${collection}?cursor=${cursor}`);
      nodes.push(...page.nodes);
      cursor = page.next_cursor;
    }
    return new Map(nodes.map((node) => [node.payload_locator, node.node_id]));
  },
  progress: () => request<Progress>("/api/progress"),
  packProgress: (domain: Domain, collection: string) => request<{ rows: { payload_locator: string; status: string; updated_at: number }[] }>(`/api/progress/${domain}/${collection}`),
  review: () => request<{ rows: ReviewItem[] }>("/api/review"),
  next: (domain: Domain) => request<NextLesson>(`/api/next?domain=${domain}`),
  event: (nodeId: string, eventType: "started" | "answer" | "completed" | "reviewed", payload: Record<string, unknown> = {}) => request<{ accepted: boolean; duplicate: boolean }>("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event_id: crypto.randomUUID(), node_id: nodeId, event_type: eventType, payload }) }),
};

export type ReviewItem = { node_id: string; release_id: string; mistakes: number; due_at: number; title: string | null; pack_id: string | null; payload_locator: string | null };
export const mediaUrl = (ref?: { asset_id?: string } | null) => ref?.asset_id ? `/api/media/${ref.asset_id}` : "";
