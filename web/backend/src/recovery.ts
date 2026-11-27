import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const RECOVERY_MS = 15 * 60 * 1000;
export function recoveryHash(code: string) {
  return createHash("sha256").update(code).digest("hex");
}
export function ensureRecoveryTable(database: DatabaseSync) {
  database.exec(`CREATE TABLE IF NOT EXISTS recovery_codes (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  )`);
}
export function createRecoveryCode(database: DatabaseSync, userId: string) {
  const code = randomBytes(24).toString("base64url");
  const expiresAt = Date.now() + RECOVERY_MS;
  database
    .prepare(
      "INSERT INTO recovery_codes(user_id,token_hash,expires_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at",
    )
    .run(userId, recoveryHash(code), expiresAt);
  return { code, expiresAt };
}
