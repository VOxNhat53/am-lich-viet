import { buildPushPayload, type PushMessage, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";
import {
  getCorsHeaders,
  validateSubscriptionPayload,
  validateSyncPayload,
  verifyBearerToken,
} from "./validation.ts";
import {
  generateSessionToken,
  hashPassword,
  normalizeUsername,
  sha256Base64Url,
  validatePassword,
  verifyPassword,
} from "./auth.ts";
import {
  buildSubscribedIcsFeed,
  buildWidgetJson,
  type StoredEvent,
} from "./lunarIcs.ts";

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
  user_id: string | null;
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
  body: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface AuthSession {
  userId: string;
  username: string;
  tokenHash: string;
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

function extractBearer(authHeader: string | null): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

async function resolveUserSession(
  request: Request,
  env: Env
): Promise<AuthSession | null> {
  const token = extractBearer(request.headers.get("Authorization"));
  if (!token) return null;
  const tokenHash = await sha256Base64Url(token);
  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.user_id, u.username
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first<{ token_hash: string; user_id: string; username: string }>();

  if (!row) return null;
  return { userId: row.user_id, username: row.username, tokenHash: row.token_hash };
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
      urgency: "high",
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

    // 1. Public: VAPID public key
    if (request.method === "GET" && url.pathname === "/api/vapid-public-key") {
      if (!env.VAPID_PUBLIC_KEY) {
        return jsonResponse({ error: "VAPID_PUBLIC_KEY not configured" }, 500, cors);
      }
      return new Response(env.VAPID_PUBLIC_KEY, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", ...cors },
      });
    }

    // 1b. Public by secret feedToken: Live Subscribed ICS Feed for iPhone Lock Screen Calendar Widget
    const icsMatch = url.pathname.match(/^\/api\/calendar\/([A-Za-z0-9_-]{16,64})\.ics$/);
    if (request.method === "GET" && icsMatch) {
      const feedToken = icsMatch[1];
      const user = await env.DB.prepare(
        "SELECT id, username FROM users WHERE feed_token = ?"
      )
        .bind(feedToken)
        .first<{ id: string; username: string }>();

      if (!user) {
        return new Response("Calendar feed not found", { status: 404 });
      }

      const { results } = await env.DB.prepare(
        "SELECT data_json FROM user_events WHERE user_id = ?"
      )
        .bind(user.id)
        .all<{ data_json: string }>();

      const events: StoredEvent[] = (results || [])
        .map((r) => {
          try {
            return JSON.parse(r.data_json) as StoredEvent;
          } catch {
            return null;
          }
        })
        .filter((e): e is StoredEvent => e !== null);

      const ics = buildSubscribedIcsFeed(user.username, events);
      return new Response(ics, {
        status: 200,
        headers: {
          "Content-Type": "text/calendar; charset=utf-8",
          "Content-Disposition": 'inline; filename="am-lich-viet.ics"',
          "Cache-Control": "public, max-age=900",
        },
      });
    }

    // 1c. Public by secret feedToken: Compact JSON for custom iPhone Lock Screen Widget (Scriptable)
    const widgetMatch = url.pathname.match(/^\/api\/widget\/([A-Za-z0-9_-]{16,64})\.json$/);
    if (request.method === "GET" && widgetMatch) {
      const feedToken = widgetMatch[1];
      const user = await env.DB.prepare(
        "SELECT id, username FROM users WHERE feed_token = ?"
      )
        .bind(feedToken)
        .first<{ id: string; username: string }>();

      if (!user) {
        return jsonResponse({ error: "Not found" }, 404, cors);
      }

      const { results } = await env.DB.prepare(
        "SELECT data_json FROM user_events WHERE user_id = ?"
      )
        .bind(user.id)
        .all<{ data_json: string }>();

      const events: StoredEvent[] = (results || [])
        .map((r) => {
          try {
            return JSON.parse(r.data_json) as StoredEvent;
          } catch {
            return null;
          }
        })
        .filter((e): e is StoredEvent => e !== null);

      return jsonResponse(buildWidgetJson(user.username, events), 200, {
        ...cors,
        "Cache-Control": "public, max-age=300",
      });
    }

    // 2. Auth: Register new user account (returns permanent session token)
    if (request.method === "POST" && url.pathname === "/api/auth/register") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "Dữ liệu không hợp lệ" }, 400, cors);
      }
      const username = normalizeUsername(body.username);
      const password = validatePassword(body.password);
      if (!username) {
        return jsonResponse(
          { error: "Tên đăng nhập 3–32 ký tự, chỉ gồm chữ thường, số, ., _, -" },
          400,
          cors
        );
      }
      if (!password) {
        return jsonResponse({ error: "Mật khẩu phải từ 6 ký tự trở lên" }, 400, cors);
      }

      const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ?")
        .bind(username)
        .first<{ id: string }>();
      if (existing) {
        return jsonResponse({ error: "Tên đăng nhập đã được sử dụng" }, 409, cors);
      }

      const userId = crypto.randomUUID();
      const now = Date.now();
      const { hash, salt } = await hashPassword(password);
      const token = generateSessionToken();
      const tokenHash = await sha256Base64Url(token);

      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO users (id, username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)"
        ).bind(userId, username, hash, salt, now),
        env.DB.prepare(
          "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)"
        ).bind(tokenHash, userId, now),
      ]);

      return jsonResponse({ ok: true, token, user: { id: userId, username } }, 201, cors);
    }

    // 3. Auth: Login (returns permanent session token — never expires until explicit logout)
    if (request.method === "POST" && url.pathname === "/api/auth/login") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "Dữ liệu không hợp lệ" }, 400, cors);
      }
      const username = normalizeUsername(body.username);
      const password = validatePassword(body.password);
      if (!username || !password) {
        return jsonResponse({ error: "Sai tên đăng nhập hoặc mật khẩu" }, 401, cors);
      }

      const user = await env.DB.prepare(
        "SELECT id, username, password_hash, password_salt FROM users WHERE username = ?"
      )
        .bind(username)
        .first<{ id: string; username: string; password_hash: string; password_salt: string }>();

      if (!user || !(await verifyPassword(password, user.password_hash, user.password_salt))) {
        return jsonResponse({ error: "Sai tên đăng nhập hoặc mật khẩu" }, 401, cors);
      }

      const token = generateSessionToken();
      const tokenHash = await sha256Base64Url(token);
      await env.DB.prepare(
        "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)"
      )
        .bind(tokenHash, user.id, Date.now())
        .run();

      return jsonResponse(
        { ok: true, token, user: { id: user.id, username: user.username } },
        200,
        cors
      );
    }

    // Resolve user session (or legacy PAIRING_TOKEN for push endpoints)
    const session = await resolveUserSession(request, env);
    const hasPairingToken = verifyBearerToken(
      request.headers.get("Authorization"),
      env.PAIRING_TOKEN
    );

    // 4. Auth: Current user info
    if (request.method === "GET" && url.pathname === "/api/auth/me") {
      if (!session) return jsonResponse({ error: "Unauthorized" }, 401, cors);
      return jsonResponse(
        { ok: true, user: { id: session.userId, username: session.username } },
        200,
        cors
      );
    }

    // 5. Auth: Explicit logout (only way a permanent session is revoked)
    if (request.method === "POST" && url.pathname === "/api/auth/logout") {
      if (session) {
        await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
          .bind(session.tokenHash)
          .run();
      }
      return jsonResponse({ ok: true }, 200, cors);
    }

    // 5b. Calendar Feed URL (lazy-creates per-user secret feed_token for iPhone Lock Screen Widget)
    if (request.method === "GET" && url.pathname === "/api/calendar/feed-url") {
      if (!session) return jsonResponse({ error: "Unauthorized" }, 401, cors);
      const userRow = await env.DB.prepare("SELECT feed_token FROM users WHERE id = ?")
        .bind(session.userId)
        .first<{ feed_token: string | null }>();

      let feedToken = userRow?.feed_token;
      if (!feedToken) {
        feedToken = generateSessionToken().slice(0, 32);
        await env.DB.prepare("UPDATE users SET feed_token = ? WHERE id = ?")
          .bind(feedToken, session.userId)
          .run();
      }

      const host = url.host;
      return jsonResponse(
        {
          ok: true,
          feedToken,
          httpsUrl: `https://${host}/api/calendar/${feedToken}.ics`,
          webcalUrl: `webcal://${host}/api/calendar/${feedToken}.ics`,
          widgetJsonUrl: `https://${host}/api/widget/${feedToken}.json`,
        },
        200,
        cors
      );
    }

    // 6. Per-user Events: GET all events for logged-in user
    if (request.method === "GET" && url.pathname === "/api/events") {
      if (!session) return jsonResponse({ error: "Unauthorized" }, 401, cors);
      const { results } = await env.DB.prepare(
        "SELECT data_json FROM user_events WHERE user_id = ? ORDER BY updated_at DESC"
      )
        .bind(session.userId)
        .all<{ data_json: string }>();

      const events = (results || [])
        .map((r) => {
          try {
            return JSON.parse(r.data_json);
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      return jsonResponse({ ok: true, events }, 200, cors);
    }

    // 7. Per-user Events: PUT full sync snapshot for logged-in user
    if (request.method === "PUT" && url.pathname === "/api/events") {
      if (!session) return jsonResponse({ error: "Unauthorized" }, 401, cors);
      let body: { events?: unknown[] };
      try {
        body = (await request.json()) as { events?: unknown[] };
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400, cors);
      }
      if (!Array.isArray(body.events) || body.events.length > 1000) {
        return jsonResponse({ error: "Danh sách sự kiện không hợp lệ (tối đa 1000)" }, 400, cors);
      }

      const statements: D1PreparedStatement[] = [
        env.DB.prepare("DELETE FROM user_events WHERE user_id = ?").bind(session.userId),
      ];

      const now = Date.now();
      for (const item of body.events) {
        if (!item || typeof item !== "object") continue;
        const evt = item as Record<string, unknown>;
        const id = typeof evt.id === "string" ? evt.id.trim() : "";
        if (!id || id.length > 128) continue;
        const updatedAt = typeof evt.updatedAt === "number" ? evt.updatedAt : now;
        statements.push(
          env.DB.prepare(
            "INSERT INTO user_events (id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?)"
          ).bind(`${session.userId}:${id}`, session.userId, JSON.stringify(evt), updatedAt)
        );
      }

      await env.DB.batch(statements);
      return jsonResponse({ ok: true, count: statements.length - 1 }, 200, cors);
    }

    // Push endpoints accept EITHER a logged-in user session OR legacy PAIRING_TOKEN
    if (!session && !hasPairingToken) {
      return jsonResponse({ error: "Unauthorized" }, 401, cors);
    }

    // 8. Register push subscription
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
      const ownerUserId = session?.userId ?? null;

      if (existing) {
        await env.DB.prepare(
          "UPDATE subscriptions SET user_id = ?, p256dh = ?, auth = ?, active = 1 WHERE id = ?"
        )
          .bind(ownerUserId, validated.data.keys.p256dh, validated.data.keys.auth, subscriptionId)
          .run();
      } else {
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, user_id, endpoint, p256dh, auth, created_at, active) VALUES (?, ?, ?, ?, ?, ?, 1)"
        )
          .bind(
            subscriptionId,
            ownerUserId,
            validated.data.endpoint,
            validated.data.keys.p256dh,
            validated.data.keys.auth,
            now
          )
          .run();
      }

      return jsonResponse({ ok: true, subscriptionId }, 200, cors);
    }

    // 9. Sync next-12-month reminders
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
        "SELECT id, user_id FROM subscriptions WHERE id = ? AND active = 1"
      )
        .bind(validated.subscriptionId)
        .first<{ id: string; user_id: string | null }>();

      if (!sub) {
        return jsonResponse({ error: "Active subscription not found" }, 404, cors);
      }
      if (session && sub.user_id && sub.user_id !== session.userId) {
        return jsonResponse({ error: "Forbidden" }, 403, cors);
      }

      const now = Date.now();
      const statements: D1PreparedStatement[] = [
        env.DB.prepare(
          "DELETE FROM reminders WHERE subscription_id = ? AND status = 'pending'"
        ).bind(validated.subscriptionId),
      ];

      for (const item of validated.reminders) {
        statements.push(
          env.DB.prepare(
            "INSERT OR IGNORE INTO reminders (id, subscription_id, event_ref, scheduled_at, body, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)"
          ).bind(
            `${validated.subscriptionId}:${item.id}`,
            validated.subscriptionId,
            item.eventRef,
            item.scheduledAt,
            item.body ?? null,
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

    // 10. Send test push notification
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
        "SELECT id, user_id, endpoint, p256dh, auth, active FROM subscriptions WHERE id = ? AND active = 1"
      )
        .bind(body.subscriptionId)
        .first<SubscriptionRow>();

      if (!sub) {
        return jsonResponse({ error: "Active subscription not found" }, 404, cors);
      }
      if (session && sub.user_id && sub.user_id !== session.userId) {
        return jsonResponse({ error: "Forbidden" }, 403, cors);
      }

      const result = await sendWebPush(env, sub, {
        title: "Âm Lịch Việt · Nhắc lịch",
        body: "Thông báo mẫu màn hình khóa: Sự kiện sắp tới của bạn sẽ hiển thị trực tiếp tại đây.",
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

    // 11. Unsubscribe device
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
      `SELECT r.id, r.subscription_id, r.event_ref, r.scheduled_at, r.body, s.endpoint, s.p256dh, s.auth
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
          const claim = await env.DB.prepare(
            "UPDATE reminders SET status = 'sending' WHERE id = ? AND status = 'pending'"
          )
            .bind(row.id)
            .run();

          if (!claim.meta.changes) continue;

          try {
            const res = await sendWebPush(env, row, {
              title: "Âm Lịch Việt · Nhắc lịch",
              body:
                row.body ||
                "Hôm nay bạn có một ngày cần ghi nhớ. Mở Âm Lịch Việt để xem chi tiết.",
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
