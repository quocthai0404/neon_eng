import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { authenticate, login, logout, sessionInfo } from "./auth";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();
const DOMAIN = new Set(["vocabulary", "grammar", "dictation", "toeic_parts"]);
const EVENT_TYPES = new Set(["started", "answer", "completed", "reviewed"]);

app.use("/api/*", secureHeaders());
app.use("/api/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("Origin");
    if (!origin || origin !== new URL(c.req.url).origin || c.req.header("Sec-Fetch-Site") === "cross-site") {
      return c.json({ error: "origin_forbidden" }, 403);
    }
  }
  await next();
});

app.get("/api/health", (c) => c.json({ ok: true }));
app.post("/api/login", login);
app.post("/api/logout", logout);
app.get("/api/session", sessionInfo);

app.use("/api/*", async (c, next) => {
  const accountId = await authenticate(c);
  if (!accountId) return c.json({ error: "unauthorized" }, 401);
  c.set("accountId", accountId);
  await next();
});

app.get("/api/catalog", async (c) => {
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const result = await c.env.DB.prepare("SELECT pack_id, domain, collection_key, title, node_count FROM content_packs WHERE release_id = ? ORDER BY domain, collection_key").bind(releaseId).all();
  return c.json({ release_id: releaseId, packs: result.results });
});

app.get("/api/packs/:domain/:collection", async (c) => {
  const domain = c.req.param("domain");
  const collection = c.req.param("collection");
  if (!DOMAIN.has(domain) || !/^(list|topic|lesson|unit)-\d{2,3}$/.test(collection)) return c.json({ error: "not_found" }, 404);
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const row = await c.env.DB.prepare("SELECT object_key, sha256, byte_length FROM content_packs WHERE release_id = ? AND domain = ? AND collection_key = ?").bind(releaseId, domain, collection).first<{ object_key: string; sha256: string; byte_length: number }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  const etag = `"${row.sha256}"`;
  if (c.req.header("If-None-Match") === etag) return c.body(null, 304, { ETag: etag });
  const object = await c.env.CONTENT.get(row.object_key);
  if (!object) return c.json({ error: "content_unavailable" }, 503);
  return new Response(object.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Length": String(row.byte_length), ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate" } });
});

app.get("/api/nodes/:domain/:collection", async (c) => {
  const domain = c.req.param("domain");
  const collection = c.req.param("collection");
  if (!DOMAIN.has(domain) || !/^(list|topic|lesson|unit)-\d{2,3}$/.test(collection)) return c.json({ error: "not_found" }, 404);
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const packId = `${domain}/${collection}`;
  const pack = await c.env.DB.prepare("SELECT pack_id FROM content_packs WHERE release_id = ? AND pack_id = ?").bind(releaseId, packId).first();
  if (!pack) return c.json({ error: "not_found" }, 404);
  const cursor = Math.max(0, Math.min(100_000, Number(c.req.query("cursor") ?? 0) || 0));
  const nodes = await c.env.DB.prepare("SELECT node_id, payload_locator, node_type FROM content_nodes WHERE release_id = ? AND pack_id = ? ORDER BY rowid LIMIT 501 OFFSET ?").bind(releaseId, packId, cursor).all();
  return c.json({ release_id: releaseId, nodes: nodes.results.slice(0, 500), next_cursor: nodes.results.length > 500 ? cursor + 500 : null });
});

app.on(["GET", "HEAD"], "/api/media/:assetId", async (c) => {
  const assetId = c.req.param("assetId");
  if (!/^[a-f0-9]{64}$/.test(assetId)) return c.json({ error: "not_found" }, 404);
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const asset = await c.env.DB.prepare("SELECT a.object_key, a.content_type, a.byte_length, a.sha256 FROM assets a JOIN release_assets ra ON ra.asset_id = a.asset_id WHERE ra.release_id = ? AND a.asset_id = ?")
    .bind(releaseId, assetId).first<{ object_key: string; content_type: string; byte_length: number; sha256: string }>();
  if (!asset) return c.json({ error: "not_found" }, 404);
  const etag = `"${asset.sha256}"`;
  const rangeHeader = c.req.header("Range");
  if (!rangeHeader && c.req.header("If-None-Match") === etag) return c.body(null, 304, { ETag: etag });
  let object: R2ObjectBody | null;
  try { object = await c.env.CONTENT.get(asset.object_key, rangeHeader ? { range: c.req.raw.headers } : undefined); }
  catch (error) {
    if (String(error).includes("10039")) return c.body(null, 416, { "Content-Range": `bytes */${asset.byte_length}` });
    throw error;
  }
  if (!object) return c.json({ error: "content_unavailable" }, 503);
  const headers = new Headers({ "Content-Type": asset.content_type, "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate" });
  const rangeStart = object.range && "offset" in object.range ? object.range.offset : undefined;
  const rangeLength = object.range && "length" in object.range ? object.range.length : undefined;
  const partial = Boolean(rangeHeader && typeof rangeStart === "number" && typeof rangeLength === "number" && (rangeStart !== 0 || rangeLength !== asset.byte_length));
  if (partial && typeof rangeStart === "number" && typeof rangeLength === "number") {
    headers.set("Content-Range", `bytes ${rangeStart}-${rangeStart + rangeLength - 1}/${asset.byte_length}`);
    headers.set("Content-Length", String(rangeLength));
  } else headers.set("Content-Length", String(asset.byte_length));
  return new Response(c.req.method === "HEAD" ? null : object.body, { status: partial ? 206 : 200, headers });
});

app.get("/api/progress", async (c) => {
  const accountId = c.get("accountId");
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const rows = await c.env.DB.prepare("SELECT node_id, release_id, status, updated_at FROM study_progress WHERE account_id = ? AND release_id = ? ORDER BY updated_at DESC LIMIT 500").bind(accountId, releaseId).all();
  const totals = await c.env.DB.prepare("SELECT status, COUNT(*) AS count FROM study_progress WHERE account_id = ? AND release_id = ? GROUP BY status").bind(accountId, releaseId).all();
  const packs = await c.env.DB.prepare("SELECT n.pack_id, p.status, p.updated_at FROM study_progress p JOIN content_nodes n ON n.release_id = p.release_id AND n.node_id = p.node_id WHERE p.account_id = ? AND p.release_id = ? AND n.payload_locator = '/' ORDER BY p.updated_at DESC").bind(accountId, releaseId).all();
  return c.json({ rows: rows.results, totals: totals.results, packs: packs.results });
});

app.get("/api/progress/:domain/:collection", async (c) => {
  const domain = c.req.param("domain");
  const collection = c.req.param("collection");
  if (!DOMAIN.has(domain) || !/^(list|topic|lesson|unit)-\d{2,3}$/.test(collection)) return c.json({ error: "not_found" }, 404);
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const rows = await c.env.DB.prepare("SELECT n.payload_locator, p.status, p.updated_at FROM content_nodes n JOIN study_progress p ON p.account_id = ? AND p.release_id = n.release_id AND p.node_id = n.node_id WHERE n.release_id = ? AND n.pack_id = ? ORDER BY p.updated_at DESC")
    .bind(c.get("accountId"), releaseId, `${domain}/${collection}`).all();
  return c.json({ rows: rows.results });
});

app.get("/api/review", async (c) => {
  const accountId = c.get("accountId");
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const rows = await c.env.DB.prepare("SELECT q.node_id, q.release_id, q.mistakes, q.due_at, n.title, n.pack_id, n.payload_locator FROM review_queue q LEFT JOIN content_nodes n ON n.release_id = q.release_id AND n.node_id = q.node_id WHERE q.account_id = ? AND q.release_id = ? AND q.resolved_at IS NULL ORDER BY q.due_at, q.mistakes DESC LIMIT 200").bind(accountId, releaseId).all();
  return c.json({ rows: rows.results });
});

app.get("/api/next", async (c) => {
  const domain = c.req.query("domain") ?? "vocabulary";
  if (!DOMAIN.has(domain)) return c.json({ error: "invalid_domain" }, 400);
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const row = await c.env.DB.prepare("SELECT p.pack_id, p.domain, p.collection_key, p.title, n.node_id, sp.status FROM content_packs p JOIN content_nodes n ON n.release_id = p.release_id AND n.pack_id = p.pack_id AND n.payload_locator = '/' LEFT JOIN study_progress sp ON sp.account_id = ? AND sp.release_id = n.release_id AND sp.node_id = n.node_id WHERE p.release_id = ? AND p.domain = ? AND (sp.status IS NULL OR sp.status <> 'completed') ORDER BY p.collection_key LIMIT 1")
    .bind(c.get("accountId"), releaseId, domain).first();
  return c.json({ next: row ?? null });
});

app.post("/api/events", async (c) => {
  let input: unknown;
  try { input = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const body = input as Record<string, unknown>;
  const eventId = typeof body.event_id === "string" ? body.event_id : "";
  const nodeId = typeof body.node_id === "string" ? body.node_id : "";
  const eventType = typeof body.event_type === "string" ? body.event_type : "";
  const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};
  const payloadJson = JSON.stringify(payload);
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(eventId) || !/^[a-zA-Z0-9:._/-]{8,160}$/.test(nodeId) || !EVENT_TYPES.has(eventType) || payloadJson.length > 8_000) {
    return c.json({ error: "invalid_event" }, 400);
  }
  const releaseId = await currentRelease(c.env.DB);
  if (!releaseId) return c.json({ error: "content_not_published" }, 503);
  const node = await c.env.DB.prepare("SELECT node_id FROM content_nodes WHERE release_id = ? AND node_id = ?").bind(releaseId, nodeId).first();
  if (!node) return c.json({ error: "unknown_node" }, 400);
  const accountId = c.get("accountId");
  const timestamp = Math.floor(Date.now() / 1000);
  const status = eventType === "completed" ? "completed" : "started";
  const statements = [
    c.env.DB.prepare("INSERT INTO study_events (event_id, account_id, release_id, node_id, event_type, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO NOTHING")
      .bind(eventId, accountId, releaseId, nodeId, eventType, payloadJson, timestamp),
    c.env.DB.prepare("INSERT INTO study_progress (account_id, node_id, release_id, status, last_event_id, updated_at) SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0 ON CONFLICT(account_id, release_id, node_id) DO UPDATE SET status = CASE WHEN study_progress.status = 'completed' THEN 'completed' ELSE excluded.status END, last_event_id = excluded.last_event_id, updated_at = excluded.updated_at")
      .bind(accountId, nodeId, releaseId, status, eventId, timestamp),
  ];
  if (eventType === "answer" && (payload as Record<string, unknown>).correct === false) {
    statements.push(c.env.DB.prepare("INSERT INTO review_queue (account_id, node_id, release_id, mistakes, due_at, resolved_at, last_event_id) SELECT ?, ?, ?, 1, ?, NULL, ? WHERE changes() > 0 ON CONFLICT(account_id, release_id, node_id) DO UPDATE SET mistakes = review_queue.mistakes + 1, due_at = excluded.due_at, resolved_at = NULL, last_event_id = excluded.last_event_id")
      .bind(accountId, nodeId, releaseId, timestamp, eventId));
  } else if (eventType === "reviewed") {
    statements.push(c.env.DB.prepare("UPDATE review_queue SET resolved_at = ?, last_event_id = ? WHERE changes() > 0 AND account_id = ? AND release_id = ? AND node_id = ?")
      .bind(timestamp, eventId, accountId, releaseId, nodeId));
  }
  const results = await c.env.DB.batch(statements);
  if (results[0].meta.changes === 0) {
    const existing = await c.env.DB.prepare("SELECT account_id, release_id, node_id, event_type, payload_json FROM study_events WHERE event_id = ?").bind(eventId).first();
    if (!existing || existing.account_id !== accountId || existing.release_id !== releaseId || existing.node_id !== nodeId || existing.event_type !== eventType || existing.payload_json !== payloadJson) return c.json({ error: "event_id_conflict" }, 409);
    return c.json({ accepted: true, duplicate: true });
  }
  return c.json({ accepted: true, duplicate: false });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((error, c) => {
  console.error("API error", error.name, error.message);
  return c.json({ error: "internal_error" }, 500);
});

async function currentRelease(db: D1Database): Promise<string | null> {
  const state = await db.prepare("SELECT s.current_release_id FROM content_catalog_state s JOIN content_releases r ON r.release_id = s.current_release_id WHERE s.catalog_name = 'default' AND r.status = 'published'").first<{ current_release_id: string }>();
  return state?.current_release_id ?? null;
}

export default app;
