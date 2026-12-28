import type { DbAdapter } from "../db/adapter.js";
import type { WikiEnv } from "../env.js";

export interface AdminNotificationRow {
  id: number;
  kind: string;
  title: string;
  body: string;
  action_url: string;
  delivery_channel: string;
  delivery_status: string;
  read_at: string | null;
  created_at: string;
}

export interface NotificationResult {
  notification: AdminNotificationRow;
  channel: string;
  status: string;
  detail?: string;
}

/**
 * Progressive zero-DNS Admin Notifier.
 *
 * Security invariant: notifications NEVER carry unauthenticated approval tokens.
 * `actionUrl` always routes to the admin-login-gated review UI.
 *
 * Tiers:
 * - Tier 0 (Zero DNS): Always persisted in `admin_notifications` (In-App Inbox),
 *   optionally pushed via `ADMIN_WEBHOOK_URL` (ntfy.sh, Discord, Slack, or local gent-mail).
 * - Tier 1 (Zero DNS Email): Optional `FEDERATION_NOTIFY_RELAY_URL` HTTP relay (or personal
 *   SMTP-587 `SMTP_URL` on Node server deployments — no domain DNS records required).
 * - Tier 2 (Official Domain Mail): Optional `MAIL_API_KEY` + `MAIL_FROM` + `ADMIN_NOTIFY_EMAIL`
 *   using Resend-compatible HTTP API once SPF/DKIM/DMARC are configured.
 */
export class AdminNotifier {
  constructor(
    private readonly db: DbAdapter,
    private readonly env: WikiEnv,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async notify(input: {
    kind: string;
    title: string;
    body: string;
    actionUrl?: string;
  }): Promise<NotificationResult> {
    let channel = "inbox";
    let status = "stored";
    let detail: string | undefined;

    // Tier 0 optional outbound webhook (ntfy, Discord, Slack, gent-mail bridge)
    if (this.env.ADMIN_WEBHOOK_URL) {
      channel = "webhook";
      try {
        const res = await this.fetchImpl(this.env.ADMIN_WEBHOOK_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: input.kind,
            title: input.title,
            body: input.body,
            actionUrl: input.actionUrl ?? "",
            sentAt: new Date().toISOString(),
          }),
        });
        status = res.ok ? "delivered" : "failed";
        detail = `webhook HTTP ${res.status}`;
      } catch (err) {
        status = "failed";
        detail = err instanceof Error ? err.message : String(err);
      }
    } else if (this.env.FEDERATION_NOTIFY_RELAY_URL && this.env.ADMIN_NOTIFY_EMAIL) {
      // Tier 1 zero-DNS hosted relay email
      channel = "relay_email";
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (this.env.FEDERATION_NOTIFY_RELAY_TOKEN) {
          headers.Authorization = `Bearer ${this.env.FEDERATION_NOTIFY_RELAY_TOKEN}`;
        }
        const res = await this.fetchImpl(this.env.FEDERATION_NOTIFY_RELAY_URL, {
          method: "POST",
          headers,
          body: JSON.stringify({
            to: this.env.ADMIN_NOTIFY_EMAIL,
            subject: input.title,
            text: `${input.body}${input.actionUrl ? `\n\nReview (admin sign-in required): ${input.actionUrl}` : ""}`,
            kind: input.kind,
          }),
        });
        status = res.ok ? "delivered" : "failed";
        detail = `relay HTTP ${res.status}`;
      } catch (err) {
        status = "failed";
        detail = err instanceof Error ? err.message : String(err);
      }
    } else if (this.env.MAIL_API_KEY && this.env.MAIL_FROM && this.env.ADMIN_NOTIFY_EMAIL) {
      // Tier 2 official domain transactional email (Resend-compatible API)
      channel = "domain_email";
      try {
        const res = await this.fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.env.MAIL_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: this.env.MAIL_FROM,
            to: [this.env.ADMIN_NOTIFY_EMAIL],
            subject: input.title,
            text: `${input.body}${input.actionUrl ? `\n\nReview (admin sign-in required): ${input.actionUrl}` : ""}`,
          }),
        });
        status = res.ok ? "delivered" : "failed";
        detail = `mail API HTTP ${res.status}`;
      } catch (err) {
        status = "failed";
        detail = err instanceof Error ? err.message : String(err);
      }
    }

    const inserted = await this.db.execute(
      `INSERT INTO admin_notifications (kind, title, body, action_url, delivery_channel, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [input.kind, input.title, input.body, input.actionUrl ?? "", channel, status]
    );
    const notification = await this.db.first<AdminNotificationRow>(
      "SELECT * FROM admin_notifications WHERE id = ?",
      [inserted.lastInsertRowid]
    );
    if (!notification) throw new Error("Failed to store admin notification");
    return { notification, channel, status, detail };
  }

  async list(limit = 50): Promise<AdminNotificationRow[]> {
    return this.db.query<AdminNotificationRow>(
      "SELECT * FROM admin_notifications ORDER BY id DESC LIMIT ?",
      [Math.min(Math.max(limit, 1), 200)]
    );
  }

  async countUnread(): Promise<number> {
    const row = await this.db.first<{ c: number }>(
      "SELECT COUNT(*) AS c FROM admin_notifications WHERE read_at IS NULL"
    );
    return Number(row?.c ?? 0);
  }

  async markRead(id: number): Promise<void> {
    await this.db.execute(
      "UPDATE admin_notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?",
      [new Date().toISOString(), id]
    );
  }

  configuredTiers(): {
    tier0Inbox: boolean;
    tier0Webhook: boolean;
    tier1Relay: boolean;
    tier1Smtp: boolean;
    tier2DomainMail: boolean;
  } {
    return {
      tier0Inbox: true,
      tier0Webhook: Boolean(this.env.ADMIN_WEBHOOK_URL),
      tier1Relay: Boolean(this.env.FEDERATION_NOTIFY_RELAY_URL && this.env.ADMIN_NOTIFY_EMAIL),
      tier1Smtp: Boolean(this.env.SMTP_URL),
      tier2DomainMail: Boolean(this.env.MAIL_API_KEY && this.env.MAIL_FROM && this.env.ADMIN_NOTIFY_EMAIL),
    };
  }
}
