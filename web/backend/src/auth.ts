import type { Express, Request, Response, NextFunction } from "express";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { db } from "./store.js";
import { recoveryHash } from "./recovery.js";

export interface User {
  id: string;
  name: string;
  email: string;
}
interface UserRow extends User {
  password_hash: string;
}
declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionHash?: string;
    }
  }
}
const SESSION_MS = 8 * 60 * 60 * 1000;
const COOKIE = "pm_session";
const KDF = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, KDF, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
const dummy = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`;
const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});
const newPassword = z
  .string()
  .min(12, "Use uma senha com pelo menos 12 caracteres.")
  .max(128, "A senha pode ter até 128 caracteres.");

function userCount() {
  return (
    db.prepare("SELECT count(*) AS count FROM users").get() as { count: number }
  ).count;
}
function publicUser(row: User) {
  return { id: row.id, name: row.name, email: row.email };
}
function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function readToken(req: Request) {
  const token = (req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
function session(req: Request) {
  const token = readToken(req);
  if (!token) return null;
  const hash = tokenHash(token);
  const row = db
    .prepare(
      "SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
    )
    .get(hash, Date.now()) as User | undefined;
  if (!row) return null;
  return { user: publicUser(row), hash };
}
function cookieOptions(req: Request) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: req.secure,
    path: "/",
  };
}
function issueSession(req: Request, res: Response, user: User) {
  const token = randomBytes(32).toString("base64url");
  const previous = readToken(req);
  db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(Date.now());
  if (previous)
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
      tokenHash(previous),
    );
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    tokenHash(token),
    user.id,
    Date.now() + SESSION_MS,
  );
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
}
async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt);
  return `scrypt:${salt}:${key.toString("hex")}`;
}
async function verify(password: string, encoded: string) {
  const match = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(encoded);
  if (!match) return false;
  const key = await derive(password, match[1]);
  return timingSafeEqual(key, Buffer.from(match[2], "hex"));
}
function rateLimit(req: Request, res: Response, scope = "credentials") {
  const key = tokenHash(`${scope}:${req.ip || "local"}`),
    now = Date.now();
  db.prepare("DELETE FROM login_attempts WHERE expires_at<=?").run(now);
  const previous = db
    .prepare("SELECT attempts,expires_at FROM login_attempts WHERE key=?")
    .get(key) as { attempts: number; expires_at: number } | undefined;
  if (previous && previous.attempts >= 5) {
    res
      .set("Retry-After", String(Math.ceil((previous.expires_at - now) / 1000)))
      .status(429)
      .json({
        error:
          "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.",
      });
    return null;
  }
  db.prepare(
    "INSERT INTO login_attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1",
  ).run(key, now + 15 * 60 * 1000);
  return key;
}
function clearAttempts(key: string) {
  db.prepare("DELETE FROM login_attempts WHERE key=?").run(key);
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const found = session(req);
  if (!found)
    return res
      .status(401)
      .json({ error: "Entre na sua conta para continuar." });
  req.user = found.user;
  req.sessionHash = found.hash;
  next();
}

export function registerAuth(app: Express) {
  app.get("/api/auth/session", (req, res) =>
    res.json({
      user: session(req)?.user || null,
      setupRequired: userCount() === 0,
    }),
  );
  app.post("/api/auth/setup", async (req, res) => {
    if (userCount())
      return res.status(409).json({
        error:
          "A conta do administrador já foi criada. Entre com seu e-mail e senha.",
      });
    const value = credentials
      .extend({
        name: z.string().trim().min(2, "Informe seu nome.").max(100),
        password: newPassword,
      })
      .parse(req.body);
    const key = rateLimit(req, res);
    if (!key) return;
    const hash = await passwordHash(value.password);
    const user = { id: randomUUID(), name: value.name, email: value.email };
    db.exec("BEGIN IMMEDIATE");
    try {
      if (userCount()) {
        db.exec("ROLLBACK");
        return res.status(409).json({
          error:
            "A conta do administrador já foi criada. Entre com seu e-mail e senha.",
        });
      }
      db.prepare("INSERT INTO users VALUES(?,?,?,?,?)").run(
        user.id,
        user.name,
        user.email,
        hash,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    clearAttempts(key);
    issueSession(req, res, user);
    res.status(201).json({ user });
  });
  app.post("/api/auth/login", async (req, res) => {
    const key = rateLimit(req, res);
    if (!key) return;
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: "Informe um e-mail válido e sua senha." });
    const row = db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(parsed.data.email) as UserRow | undefined;
    const valid = await verify(
      parsed.data.password,
      row?.password_hash || dummy,
    );
    const currentHash = row
      ? (
          db
            .prepare("SELECT password_hash FROM users WHERE id=?")
            .get(row.id) as { password_hash: string } | undefined
        )?.password_hash
      : null;
    if (!row || !valid || currentHash !== row.password_hash)
      return res.status(401).json({ error: "E-mail ou senha incorretos." });
    clearAttempts(key);
    const user = publicUser(row);
    issueSession(req, res, user);
    res.json({ user });
  });
  app.post("/api/auth/logout", (req, res) => {
    const token = readToken(req);
    if (token)
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
        tokenHash(token),
      );
    res.clearCookie(COOKIE, cookieOptions(req));
    res.json({ ok: true });
  });
  app.post("/api/auth/recover", async (req, res) => {
    const key = rateLimit(req, res, "recovery");
    if (!key) return;
    const value = z
      .object({
        code: z
          .string()
          .trim()
          .regex(
            /^[A-Za-z0-9_-]{32}$/,
            "Informe o código de recuperação completo.",
          ),
        newPassword,
      })
      .strict()
      .parse(req.body);
    const hash = recoveryHash(value.code);
    const user = db
      .prepare(
        "SELECT u.id,u.name,u.email FROM recovery_codes r JOIN users u ON u.id=r.user_id WHERE r.token_hash=? AND r.expires_at>?",
      )
      .get(hash, Date.now()) as User | undefined;
    const invalid = () =>
      res
        .status(400)
        .json({
          error:
            "Código inválido, expirado ou já utilizado. Gere outro neste computador.",
        });
    if (!user) return invalid();
    const password = await passwordHash(value.newPassword);
    db.exec("BEGIN IMMEDIATE");
    try {
      // Conferir e consumir dentro da transação impede reuso e redefinições concorrentes.
      const consumed = db
        .prepare(
          "DELETE FROM recovery_codes WHERE user_id=? AND token_hash=? AND expires_at>?",
        )
        .run(user.id, hash, Date.now());
      if (!consumed.changes) {
        db.exec("ROLLBACK");
        return invalid();
      }
      db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
        password,
        user.id,
      );
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    clearAttempts(key);
    clearAttempts(tokenHash(`credentials:${req.ip || "local"}`));
    issueSession(req, res, user);
    res.json({ user });
  });
  app.post("/api/auth/password", requireUser, async (req, res) => {
    const value = z
      .object({ currentPassword: z.string().min(1).max(128), newPassword })
      .parse(req.body);
    const key = rateLimit(req, res);
    if (!key) return;
    const row = db
      .prepare("SELECT * FROM users WHERE id=?")
      .get(req.user!.id) as unknown as UserRow | undefined;
    if (!row)
      return res.status(401).json({ error: "Entre novamente para continuar." });
    if (!(await verify(value.currentPassword, row.password_hash)))
      return res.status(400).json({ error: "A senha atual está incorreta." });
    if (value.currentPassword === value.newPassword)
      return res
        .status(400)
        .json({ error: "Escolha uma senha diferente da atual." });
    const hash = await passwordHash(value.newPassword);
    if (!session(req))
      return res
        .status(401)
        .json({ error: "Sua sessão terminou. Entre novamente." });
    db.exec("BEGIN");
    try {
      const result = db
        .prepare(
          "UPDATE users SET password_hash=? WHERE id=? AND password_hash=?",
        )
        .run(hash, row.id, row.password_hash);
      if (!result.changes) {
        db.exec("ROLLBACK");
        return res.status(409).json({
          error: "A senha foi alterada em outra sessão. Entre novamente.",
        });
      }
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(row.id);
      db.prepare("DELETE FROM recovery_codes WHERE user_id=?").run(row.id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    clearAttempts(key);
    issueSession(req, res, row);
    res.json({ ok: true });
  });
}
