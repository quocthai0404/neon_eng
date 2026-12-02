import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";

const email = process.env.NEON_ACCOUNT_EMAIL?.trim().toLowerCase();
const password = process.env.NEON_ACCOUNT_PASSWORD;
const remote = process.argv.includes("--remote");
if (!email || !/^\S+@\S+\.\S+$/.test(email) || !password || password.length < 12) {
  throw new Error("Set NEON_ACCOUNT_EMAIL and a 12+ character NEON_ACCOUNT_PASSWORD in the current process environment.");
}

const wrangler = path.resolve("node_modules/wrangler/bin/wrangler.js");
const mode = remote ? "--remote" : "--local";
const existing = await execute("SELECT COUNT(*) AS count FROM accounts", true);
if (Number(existing?.[0]?.results?.[0]?.count ?? 0) !== 0) throw new Error("An account already exists; refusing to create another.");

const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 600_000, 32, "sha256");
const stored = `pbkdf2-sha256$600000$${salt.toString("base64url")}$${hash.toString("base64url")}`;
const timestamp = Math.floor(Date.now() / 1000);
await execute(`INSERT INTO accounts (id, email, password_hash, created_at) VALUES ('${randomUUID()}', '${email.replaceAll("'", "''")}', '${stored}', ${timestamp})`, false);
console.log(`Created the sole Neon English account (${remote ? "remote" : "local"}).`);

async function execute(command, json) {
  const args = [wrangler, "d1", "execute", "neon-english-catalog", mode, ...(json ? ["--json"] : []), "--command", command];
  const output = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = ""; let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (part) => { stdout += part; });
    child.stderr.setEncoding("utf8").on("data", (part) => { stderr += part; });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(`D1 command failed: ${stderr.slice(-500)}`)));
  });
  return json ? JSON.parse(output.slice(output.indexOf("["))) : null;
}
