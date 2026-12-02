import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = process.env.NEON_TEST_ORIGIN ?? "http://127.0.0.1:8787";
const email = process.env.NEON_TEST_EMAIL;
const password = process.env.NEON_TEST_PASSWORD;
if (!email || !password) throw new Error("Set NEON_TEST_EMAIL and NEON_TEST_PASSWORD outside Git.");
if (!new URL(origin).hostname.match(/^(localhost|127\.0\.0\.1)$/)) throw new Error("Smoke test is local-only.");

async function call(path, { method = "GET", cookie, body, headers = {} } = {}) {
  return fetch(new URL(path, origin), {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(method === "POST" ? { Origin: origin } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function findAsset(value) {
  if (!value || typeof value !== "object") return null;
  if (typeof value.asset_id === "string") return value.asset_id;
  for (const nested of Object.values(value)) {
    const found = Array.isArray(nested) ? nested.map(findAsset).find(Boolean) : findAsset(nested);
    if (found) return found;
  }
  return null;
}

const unauthorized = await call("/api/catalog");
assert.equal(unauthorized.status, 401);
const badOrigin = await call("/api/login", { method: "POST", body: { email, password }, headers: { Origin: "https://invalid.example" } });
assert.equal(badOrigin.status, 403);
const login = await call("/api/login", { method: "POST", body: { email, password } });
assert.equal(login.status, 200, `Login failed: ${login.status}`);
const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
assert.ok(cookie?.startsWith("neon_session="));

const catalogResponse = await call("/api/catalog", { cookie });
assert.equal(catalogResponse.status, 200);
const catalog = await catalogResponse.json();
assert.ok(catalog.release_id && catalog.packs.length);
const pack = catalog.packs.find((item) => item.domain === "vocabulary") ?? catalog.packs[0];
const packResponse = await call(`/api/packs/${pack.domain}/${pack.collection_key}`, { cookie });
assert.equal(packResponse.status, 200);
const payload = await packResponse.json();
const assetId = findAsset(payload);
assert.ok(assetId, "Expected a media reference in the pack.");
const media = await call(`/api/media/${assetId}`, { cookie, headers: { Range: "bytes=0-99" } });
assert.equal(media.status, 206);
assert.equal((await media.arrayBuffer()).byteLength, 100);
assert.match(media.headers.get("content-range"), /^bytes 0-99\/\d+$/);

const nodesResponse = await call(`/api/nodes/${pack.domain}/${pack.collection_key}`, { cookie });
assert.equal(nodesResponse.status, 200);
const nodes = await nodesResponse.json();
const target = nodes.nodes.find((item) => item.payload_locator !== "/") ?? nodes.nodes[0];
assert.ok(target?.node_id);
const event = { event_id: randomUUID(), node_id: target.node_id, event_type: "started", payload: { smoke: true } };
const first = await call("/api/events", { method: "POST", cookie, body: event });
assert.deepEqual(await first.json(), { accepted: true, duplicate: false });
const second = await call("/api/events", { method: "POST", cookie, body: event });
assert.deepEqual(await second.json(), { accepted: true, duplicate: true });
const conflict = await call("/api/events", { method: "POST", cookie, body: { ...event, event_type: "completed" } });
assert.equal(conflict.status, 409);
const progress = await call(`/api/progress/${pack.domain}/${pack.collection_key}`, { cookie });
assert.equal(progress.status, 200);
assert.ok((await progress.json()).rows.some((item) => item.payload_locator === target.payload_locator));

const logout = await call("/api/logout", { method: "POST", cookie });
assert.equal(logout.status, 204);
const afterLogout = await call("/api/catalog", { cookie });
assert.equal(afterLogout.status, 401);
console.log(`Local API smoke passed: ${catalog.packs.length} pack(s), media Range, auth, event idempotency and progress.`);
