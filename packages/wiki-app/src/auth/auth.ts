import type { DbAdapter } from "../db/adapter.js";
import type { WikiEnv } from "../env.js";

export type UserRole = "admin" | "editor" | "trusted" | "community" | "agent" | "anonymous";

export interface AuthUser {
  id: number | null;
  username: string;
  email: string;
  role: UserRole;
  provider?: string;
  via: "session" | "bearer" | "bootstrap" | "none";
}

const SESSION_COOKIE = "aw_session";

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(digest);
}

export function randomToken(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" }, key, 256);
  return `pbkdf2$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2") return false;
  const salt = fromHex(parts[1]);
  const expected = parts[2];
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 100_000, hash: "SHA-256" },
    key,
    256
  );
  const actual = toHex(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

export function buildSessionCookie(token: string, secure: boolean, maxAgeSec = 60 * 60 * 24 * 14): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export async function resolveAuth(req: Request, db: DbAdapter, env: WikiEnv): Promise<AuthUser> {
  // 1. Check Bearer API token
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      if (env.WIKI_API_TOKEN && token === env.WIKI_API_TOKEN.trim()) {
        return { id: null, username: "Agent-CLI", email: "", role: "admin", via: "bootstrap" };
      }
      const hash = await sha256Hex(token);
      const row = await db.first<{ id: number; label: string; role: string }>(
        "SELECT id, label, role FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL",
        [hash]
      );
      if (row) {
        await db.execute("UPDATE api_tokens SET last_used_at = ? WHERE id = ?", [new Date().toISOString(), row.id]);
        return { id: null, username: row.label, email: "", role: row.role === "admin" ? "admin" : "agent", via: "bearer" };
      }
    }
  }

  // 2. Check session cookie
  const cookies = parseCookies(req.headers.get("cookie"));
  const sessId = cookies[SESSION_COOKIE];
  if (sessId) {
    const row = await db.first<{ user_id: number; username: string; email: string; role: string; auth_provider: string; expires_at: string }>(
      `SELECT s.user_id, u.username, u.email, u.role, u.auth_provider, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
      [sessId]
    );
    if (row && new Date(row.expires_at).getTime() > Date.now()) {
      const normalizedRole: UserRole =
        row.role === "admin"
          ? "admin"
          : row.role === "trusted"
            ? "trusted"
            : row.role === "community"
              ? "community"
              : "editor";
      return {
        id: row.user_id,
        username: row.username,
        email: row.email,
        role: normalizedRole,
        provider: row.auth_provider || "local",
        via: "session",
      };
    }
  }

  return { id: null, username: "Anonymous", email: "", role: "anonymous", via: "none" };
}

export async function createSession(db: DbAdapter, userId: number): Promise<string> {
  const token = randomToken(24);
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  await db.execute("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)", [token, userId, expires]);
  return token;
}

export async function createApiToken(db: DbAdapter, label: string, createdBy: string, role = "agent"): Promise<{ id: number; rawToken: string; prefix: string }> {
  const rawToken = `aw_${randomToken(20)}`;
  const prefix = rawToken.slice(0, 9);
  const hash = await sha256Hex(rawToken);
  const res = await db.execute(
    "INSERT INTO api_tokens (label, token_prefix, token_hash, role, created_by) VALUES (?, ?, ?, ?, ?)",
    [label, prefix, hash, role, createdBy]
  );
  return { id: res.lastInsertRowid, rawToken, prefix };
}

export async function createPasswordResetToken(db: DbAdapter, emailOrUser: string): Promise<{ token: string | null; email: string | null }> {
  const user = await db.first<{ id: number; email: string }>(
    "SELECT id, email FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)",
    [emailOrUser.trim(), emailOrUser.trim()]
  );
  if (!user) return { token: null, email: null };
  const token = randomToken(20);
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + 1000 * 60 * 30).toISOString();
  await db.execute("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)", [tokenHash, user.id, expires]);
  return { token, email: user.email };
}

export async function consumePasswordResetToken(db: DbAdapter, rawToken: string, newPassword: string): Promise<boolean> {
  if (!rawToken || newPassword.length < 8) return false;
  const hash = await sha256Hex(rawToken.trim());
  const row = await db.first<{ user_id: number; expires_at: string; used_at: string | null }>(
    "SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?",
    [hash]
  );
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return false;
  const pwHash = await hashPassword(newPassword);
  await db.batch([
    { sql: "UPDATE users SET password_hash = ? WHERE id = ?", params: [pwHash, row.user_id] },
    { sql: "UPDATE password_resets SET used_at = ? WHERE token_hash = ?", params: [new Date().toISOString(), hash] },
    // Revoke all other sessions on password reset (per login-reset rule)
    { sql: "DELETE FROM sessions WHERE user_id = ?", params: [row.user_id] },
  ]);
  return true;
}

export type EditAccess = "direct" | "pending" | "denied";

export function normalizeEditPolicy(raw: string): "members-only" | "moderated-community" | "github-authenticated" | "open" {
  switch ((raw || "").trim().toLowerCase()) {
    case "open":
      return "open";
    case "github-authenticated":
      return "github-authenticated";
    case "moderated-community":
      return "moderated-community";
    case "members-only":
    case "auth-required":
    default:
      return "members-only";
  }
}

export function getEditAccess(auth: AuthUser, editPolicy: string): EditAccess {
  const policy = normalizeEditPolicy(editPolicy);
  if (auth.role === "admin" || auth.role === "agent" || auth.role === "editor" || auth.role === "trusted") {
    return "direct";
  }
  if (policy === "open") return "direct";
  if (policy === "github-authenticated") {
    return auth.via !== "none" ? "direct" : "denied";
  }
  if (policy === "moderated-community") {
    return auth.via !== "none" ? "pending" : "denied";
  }
  return "denied";
}

export function canEdit(auth: AuthUser, editPolicy: string): boolean {
  return getEditAccess(auth, editPolicy) !== "denied";
}

export function canReviewPending(auth: AuthUser): boolean {
  return auth.role === "admin" || auth.role === "editor" || auth.role === "trusted" || auth.role === "agent";
}

export function isAdmin(auth: AuthUser): boolean {
  return auth.role === "admin";
}
