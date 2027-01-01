import { buildPushPayload, type PushMessage, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";
import {
  getCorsHeaders,
  validateSubscriptionPayload,
  validateSyncPayload,
  verifyBearerToken,
} from "./validation.ts";

export interface Env {
  DB: D1Database;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  PAIRING_TOKEN: string;
  ALLOWED_ORIGIN: string;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  active: number;
}

interface DueReminderRow {
  id: string;
  subscription_id: string;
  event_ref: string;
  scheduled_at: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders,
    },
  });
}

function getVapidKeys(env: Env): VapidKeys {
  return {
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
}

async function sendWebPush(
  env: Env,
  sub: Pick<SubscriptionRow, "endpoint" | "p256dh" | "auth">,
  payloadData: { title: string; body: string; reminderId: string; eventRef?: string }
): Promise<{ ok: boolean; status: number; gone: boolean }> {
  const pushSubscription: PushSubscription = {
    endpoint: sub.endpoint,
    expirationTime: null,
    keys: {
      p256dh: sub.p256dh,
      auth: sub.auth,
    },
  };

  const message: PushMessage = {
    data: JSON.stringify(payloadData),
    options: {
      ttl: 60 * 60 * 12,
      urgency: "normal",
    },
  };

  const payload = await buildPushPayload(message, pushSubscription, getVapidKeys(env));
  const res = await fetch(pushSubscription.endpoint, payload);
  return {
    ok: res.ok,
    status: res.status,
    gone: res.status === 404 || res.status === 410,
  };
}

async function deactivateSubscription(db: D1Database, subscriptionId: string): Promise<void> {
  await db.batch([
    db.prepare("UPDATE subscriptions SET active = 0 WHERE id = ?").bind(subscriptionId),
    db
      .prepare("UPDATE reminders SET status = 'cancelled' WHERE subscription_id = ? AND status = 'pending'")
      .bind(subscriptionId),
  ]);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = getCorsHeaders(origin, env.ALLOWED_ORIGIN);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // 1. Public endpoint: VAPID public key
    if (request.method === "GET" && url.pathname === "/api/vapid-public-key") {
      if (!env.VAPID_PUBLIC_KEY) {
        return jsonResponse({ error: "VAPID_PUBLIC_KEY not configured" }, 500, cors);
      }
      return new Response(env.VAPID_PUBLIC_KEY, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", ...cors },
      });
    }

    // All write / push APIs require exact PAIRING_TOKEN
    if (!verifyBearerToken(request.headers.get("Authorization"), env.PAIRING_TOKEN)) {
      return jsonResponse({ error: "Unauthorized" }, 401, cors);
    }

    // 2. Register push subscription
    if (request.method === "POST" && url.pathname === "/api/subscribe") {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400, cors);
      }
      const validated = validateSubscriptionPayload(body);
      if (!validated.ok) {
        return jsonResponse({ error: validated.error }, 400, cors);
      }

      const existing = await env.DB.prepare(
        "SELECT id FROM subscriptions WHERE endpoint = ?"
      )
        .bind(validated.data.endpoint)
        .first<{ id: string }>();

      const now = Date.now();
      const subscriptionId = existing?.id ?? crypto.randomUUID();

      if (existing) {
        await env.DB.prepare(
          "UPDATE subscriptions SET p256dh = ?, auth = ?, active = 1 WHERE id = ?"
        )
          .bind(validated.data.keys.p256dh, validated.data.keys.auth, subscriptionId)
          .run();
      } else {
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, endpoint, p256dh, auth, created_at, active) VALUES (?, ?, ?, ?, ?, 1)"
        )
          .bind(
            subscriptionId,
            validated.data.endpoint,
            validated.data.keys.p256dh,
            validated.data.keys.auth,
            now
          )
          .run();
      }

      return jsonResponse({ ok: true, subscriptionId }, 200, cors);
    }

    // 3. Sync next-12-month reminders (replaces only pending reminders; never resends sent ones)
    if (request.method === "POST" && url.pathname === "/api/reminders/sync") {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400, cors);
      }
      const validated = validateSyncPayload(body);
      if (!validated.ok) {
        return jsonResponse({ error: validated.error }, 400, cors);
      }

      const sub = await env.DB.prepare(
        "SELECT id FROM subscriptions WHERE id = ? AND active = 1"
      )
        .bind(validated.subscriptionId)
        .first<{ id: string }>();

      if (!sub) {
        return jsonResponse({ error: "Active subscription not found" }, 404, cors);
      }

      const now = Date.now();
      const statements: D1PreparedStatement[] = [
        env.DB.prepare(
          "DELETE FROM reminders WHERE subscription_id = ? AND status = 'pending'"
        ).bind(validated.subscriptionId),
      ];

      for (const item of validated.reminders) {
        // INSERT OR IGNORE ensures an already-sent reminder with the same id is never re-queued
        statements.push(
          env.DB.prepare(
            "INSERT OR IGNORE INTO reminders (id, subscription_id, event_ref, scheduled_at, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)"
          ).bind(
            `${validated.subscriptionId}:${item.id}`,
            validated.subscriptionId,
            item.eventRef,
            item.scheduledAt,
            now
          )
        );
      }

      await env.DB.batch(statements);
      return jsonResponse(
        { ok: true, syncedCount: validated.reminders.length },
        200,
        cors
      );
    }

    // 4. Send test push notification
    if (request.method === "POST" && url.pathname === "/api/push/test") {
      let body: { subscriptionId?: string } = {};
      try {
        body = (await request.json()) as { subscriptionId?: string };
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400, cors);
      }
      if (!body.subscriptionId) {
        return jsonResponse({ error: "Missing subscriptionId" }, 400, cors);
      }

      const sub = await env.DB.prepare(
        "SELECT id, endpoint, p256dh, auth, active FROM subscriptions WHERE id = ? AND active = 1"
      )
        .bind(body.subscriptionId)
        .first<SubscriptionRow>();

      if (!sub) {
        return jsonResponse({ error: "Active subscription not found" }, 404, cors);
      }

      const result = await sendWebPush(env, sub, {
        title: "Âm Lịch Việt",
        body: "Kết nối thông báo thành công! Nội dung sự kiện cá nhân vẫn được giữ riêng tư trên thiết bị của bạn.",
        reminderId: `test-${Date.now()}`,
      });

      if (result.gone) {
        await deactivateSubscription(env.DB, sub.id);
        return jsonResponse(
          { error: "Subscription expired (404/410) and was deactivated" },
          410,
          cors
        );
      }
      if (!result.ok) {
        return jsonResponse(
          { error: `Push service returned HTTP ${result.status}` },
          502,
          cors
        );
      }
      return jsonResponse({ ok: true }, 200, cors);
    }

    // 5. Unsubscribe device
    if (request.method === "POST" && url.pathname === "/api/unsubscribe") {
      let body: { subscriptionId?: string; endpoint?: string } = {};
      try {
        body = (await request.json()) as { subscriptionId?: string; endpoint?: string };
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400, cors);
      }

      let subId = body.subscriptionId;
      if (!subId && body.endpoint) {
        const found = await env.DB.prepare("SELECT id FROM subscriptions WHERE endpoint = ?")
          .bind(body.endpoint)
          .first<{ id: string }>();
        subId = found?.id;
      }
      if (!subId) {
        return jsonResponse({ ok: true, message: "Already unsubscribed" }, 200, cors);
      }

      await deactivateSubscription(env.DB, subId);
      return jsonResponse({ ok: true }, 200, cors);
    }

    return jsonResponse({ error: "Not found" }, 404, cors);
  },

  /**
   * Cron Trigger (every 5 minutes): send due reminders once with generic privacy-preserving copy.
   */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = Date.now();
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.subscription_id, r.event_ref, r.scheduled_at, s.endpoint, s.p256dh, s.auth
       FROM reminders r
       INNER JOIN subscriptions s ON s.id = r.subscription_id
       WHERE r.status = 'pending' AND s.active = 1 AND r.scheduled_at <= ?
       ORDER BY r.scheduled_at ASC
       LIMIT 100`
    )
      .bind(now)
      .all<DueReminderRow>();

    if (!results || results.length === 0) return;

    ctx.waitUntil(
      (async () => {
        for (const row of results) {
          // Atomically claim the pending reminder so overlapping cron runs never send duplicates
          const claim = await env.DB.prepare(
            "UPDATE reminders SET status = 'sending' WHERE id = ? AND status = 'pending'"
          )
            .bind(row.id)
            .run();

          if (!claim.meta.changes) continue;

          try {
            const res = await sendWebPush(env, row, {
              title: "Âm Lịch Việt",
              body: "Hôm nay bạn có một ngày cần ghi nhớ. Mở Âm Lịch Việt để xem chi tiết.",
              reminderId: row.id,
              eventRef: row.event_ref,
            });

            if (res.ok) {
              await env.DB.prepare("UPDATE reminders SET status = 'sent' WHERE id = ?")
                .bind(row.id)
                .run();
            } else if (res.gone) {
              await deactivateSubscription(env.DB, row.subscription_id);
              await env.DB.prepare("UPDATE reminders SET status = 'cancelled' WHERE id = ?")
                .bind(row.id)
                .run();
            } else {
              // Mark failed rather than looping forever; never log private user info
              await env.DB.prepare("UPDATE reminders SET status = 'failed' WHERE id = ?")
                .bind(row.id)
                .run();
            }
          } catch {
            await env.DB.prepare("UPDATE reminders SET status = 'failed' WHERE id = ?")
              .bind(row.id)
              .run();
          }
        }
      })()
    );
  },
};
