import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";
import { accounts, loginAttempts, sessions } from "./schema";
import type { AppEnv } from "./types";

const COOKIE = "neon_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const LOGIN_WINDOW = 15 * 60;
const MAX_FAILURES = 5;
const DUMMY_HASH = "pbkdf2-sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export async function authenticate(c: Context<AppEnv>): Promise<string | null> {
  const token = getCookie(c, COOKIE);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const hash = await sha256Hex(token);
  const db = drizzle(c.env.DB);
  const result = await db.select({ accountId: sessions.accountId }).from(sessions)
    .where(and(eq(sessions.sessionHash, hash), gt(sessions.expiresAt, now()))).limit(1);
  return result[0]?.accountId ?? null;
}

export async function login(c: Context<AppEnv>) {
  let input: unknown;
  try { input = await c.req.json(); } catch { return c.json({ error: "invalid_request" }, 400); }
  const body = input as Record<string, unknown>;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || password.length < 1 || password.length > 1024) {
    return c.json({ error: "invalid_credentials" }, 401);
  }
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  const keys = [await sha256Hex(`email:${email}`), await sha256Hex(`ip:${ip}`)];
  const db = drizzle(c.env.DB);
  for (const key of keys) {
    const [attempt] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).limit(1);
    if (attempt && attempt.failures >= MAX_FAILURES && now() - attempt.windowStartedAt < LOGIN_WINDOW) {
      c.header("Retry-After", String(Math.max(1, LOGIN_WINDOW - (now() - attempt.windowStartedAt))));
      return c.json({ error: "too_many_attempts" }, 429);
    }
  }
  const [account] = await db.select().from(accounts).where(eq(accounts.email, email)).limit(1);
  const valid = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !valid) {
    for (const key of keys) {
      const [previous] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).limit(1);
      if (!previous || now() - previous.windowStartedAt >= LOGIN_WINDOW) {
        await db.insert(loginAttempts).values({ key, failures: 1, windowStartedAt: now() }).onConflictDoUpdate({ target: loginAttempts.key, set: { failures: 1, windowStartedAt: now() } });
      } else {
        await db.update(loginAttempts).set({ failures: previous.failures + 1 }).where(eq(loginAttempts.key, key));
      }
    }
    return c.json({ error: "invalid_credentials" }, 401);
  }
  for (const key of keys) await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
  const token = randomToken();
  await db.insert(sessions).values({ sessionHash: await sha256Hex(token), accountId: account.id, createdAt: now(), expiresAt: now() + SESSION_SECONDS });
  setCookie(c, COOKIE, token, { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Strict", path: "/", maxAge: SESSION_SECONDS });
  c.header("Cache-Control", "no-store");
  return c.json({ authenticated: true, email: account.email });
}

export async function logout(c: Context<AppEnv>) {
  const token = getCookie(c, COOKIE);
  if (token) await drizzle(c.env.DB).delete(sessions).where(eq(sessions.sessionHash, await sha256Hex(token)));
  deleteCookie(c, COOKIE, { path: "/" });
  return c.body(null, 204);
}

export async function sessionInfo(c: Context<AppEnv>) {
  const accountId = await authenticate(c);
  c.header("Cache-Control", "no-store");
  if (!accountId) return c.json({ authenticated: false });
  const [account] = await drizzle(c.env.DB).select({ email: accounts.email }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
  return c.json({ authenticated: true, email: account?.email ?? "" });
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256" || Number(parts[1]) < 600_000) return false;
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  if (salt.length < 16 || expected.length !== 32) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: Number(parts[1]), hash: "SHA-256" }, key, 256));
  let difference = 0;
  for (let index = 0; index < 32; index += 1) difference |= derived[index] ^ expected[index];
  return difference === 0;
}

function now() { return Math.floor(Date.now() / 1000); }

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(encoded: string) {
  const raw = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function sha256Hex(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
