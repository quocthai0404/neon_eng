import { pbkdf2Sync, randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { verifyPassword } from "./auth";

it("accepts a strong salted password hash and rejects wrong passwords", async () => {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync("correct-password", salt, 600_000, 32, "sha256");
  const encoded = `pbkdf2-sha256$600000$${salt.toString("base64url")}$${hash.toString("base64url")}`;
  expect(await verifyPassword("correct-password", encoded)).toBe(true);
  expect(await verifyPassword("wrong-password", encoded)).toBe(false);
});
