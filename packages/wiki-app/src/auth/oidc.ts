import type { DbAdapter } from "../db/adapter.js";
import type { WikiEnv } from "../env.js";
import { randomToken } from "./auth.js";

interface OidcDiscovery {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function pkceChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length < 2) return {};
  try {
    const padded = parts[1].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parts[1].length / 4) * 4, "=");
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function discoverOidc(issuer: string, fetchImpl: typeof fetch): Promise<OidcDiscovery> {
  const clean = issuer.replace(/\/+$/, "");
  const res = await fetchImpl(`${clean}/.well-known/openid-configuration`);
  if (!res.ok) {
    throw new Error(`OIDC discovery failed (${res.status}) for ${clean}`);
  }
  return (await res.json()) as OidcDiscovery;
}

export async function startOidcLogin(
  db: DbAdapter,
  env: WikiEnv,
  callbackUrl: string,
  returnTo = "/wiki/Main_Page",
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  if (!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID) {
    throw new Error("OIDC is not configured (set OIDC_ISSUER and OIDC_CLIENT_ID).");
  }
  const disc = await discoverOidc(env.OIDC_ISSUER, fetchImpl);
  const state = randomToken(16);
  const codeVerifier = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  const codeChallenge = await pkceChallengeS256(codeVerifier);
  const safeReturnTo = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/wiki/Main_Page";
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

  await db.execute(
    "INSERT INTO oidc_states (state, code_verifier, return_to, expires_at) VALUES (?, ?, ?, ?)",
    [state, codeVerifier, safeReturnTo, expiresAt]
  );

  const authUrl = new URL(disc.authorization_endpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", env.OIDC_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", callbackUrl);
  authUrl.searchParams.set("scope", "openid profile email groups");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  return authUrl.toString();
}

export async function completeOidcCallback(
  db: DbAdapter,
  env: WikiEnv,
  params: { code: string; state: string; callbackUrl: string },
  fetchImpl: typeof fetch = fetch
): Promise<{ userId: number; returnTo: string; role: string; username: string }> {
  if (!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID) {
    throw new Error("OIDC is not configured.");
  }
  const stRow = await db.first<{ state: string; code_verifier: string; return_to: string; expires_at: string }>(
    "SELECT state, code_verifier, return_to, expires_at FROM oidc_states WHERE state = ?",
    [params.state]
  );
  if (!stRow) throw new Error("Invalid or expired OIDC state.");
  await db.execute("DELETE FROM oidc_states WHERE state = ?", [params.state]);
  if (new Date(stRow.expires_at).getTime() < Date.now()) {
    throw new Error("OIDC login session expired. Please try again.");
  }

  const disc = await discoverOidc(env.OIDC_ISSUER, fetchImpl);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.callbackUrl,
    client_id: env.OIDC_CLIENT_ID,
    code_verifier: stRow.code_verifier,
  });
  if (env.OIDC_CLIENT_SECRET) body.set("client_secret", env.OIDC_CLIENT_SECRET);

  const tokRes = await fetchImpl(disc.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: body.toString(),
  });
  if (!tokRes.ok) {
    throw new Error(`OIDC token exchange failed (${tokRes.status})`);
  }
  const tokJson = (await tokRes.json()) as { access_token?: string; id_token?: string };
  let claims: Record<string, unknown> = tokJson.id_token ? decodeJwtPayload(tokJson.id_token) : {};

  if (disc.userinfo_endpoint && tokJson.access_token) {
    try {
      const uiRes = await fetchImpl(disc.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${tokJson.access_token}`, Accept: "application/json" },
      });
      if (uiRes.ok) {
        const ui = (await uiRes.json()) as Record<string, unknown>;
        claims = { ...claims, ...ui };
      }
    } catch {
      // Fall back to ID token claims
    }
  }

  const email = String(claims.email || "").trim().toLowerCase();
  const sub = String(claims.sub || email || "").trim();
  const rawName = String(claims.preferred_username || claims.name || email.split("@")[0] || sub).trim();
  const username = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48) || `oidc_${sub.slice(0, 8)}`;
  if (!email && !sub) {
    throw new Error("OIDC provider did not return an email or subject identifier.");
  }
  const effectiveEmail = email || `${username}@oidc.invalid`;

  const groupsRaw = claims.groups;
  const groups = Array.isArray(groupsRaw)
    ? groupsRaw.map((g) => String(g).toLowerCase())
    : typeof groupsRaw === "string"
      ? groupsRaw.split(/[,\s]+/).map((g) => g.toLowerCase())
      : [];
  const requiredGroup = (env.OIDC_REQUIRED_GROUP || "").trim().toLowerCase();
  const isOrgMember = !requiredGroup || groups.includes(requiredGroup);
  const assignedRole = isOrgMember ? "editor" : "community";

  const existing = await db.first<{ id: number; role: string; username: string }>(
    "SELECT id, role, username FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)",
    [effectiveEmail, username]
  );

  if (existing) {
    // Never demote admin or trusted stewards on OIDC login
    const nextRole =
      existing.role === "admin" || existing.role === "trusted"
        ? existing.role
        : isOrgMember
          ? "editor"
          : existing.role || "community";
    await db.execute(
      "UPDATE users SET role = ?, auth_provider = 'oidc' WHERE id = ?",
      [nextRole, existing.id]
    );
    return { userId: existing.id, returnTo: stRow.return_to, role: nextRole, username: existing.username };
  }

  const ins = await db.execute(
    "INSERT INTO users (username, email, password_hash, role, auth_provider) VALUES (?, ?, ?, ?, 'oidc')",
    [username, effectiveEmail, `oidc-only$${randomToken(12)}`, assignedRole]
  );
  return { userId: ins.lastInsertRowid, returnTo: stRow.return_to, role: assignedRole, username };
}
