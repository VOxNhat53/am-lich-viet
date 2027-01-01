/**
 * Security & payload validation helpers for Cloudflare Worker Web Push API.
 * Strictly validates push service endpoints, pairing tokens, CORS origins, and reminder payloads.
 */

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  "web.push.apple.com",
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  ".notify.windows.com",
  ".push.services.mozilla.com",
] as const;

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface SyncReminderItem {
  id: string;
  eventRef: string;
  scheduledAt: number;
  body?: string;
}

/**
 * Only allow HTTPS endpoints belonging to known Web Push services (Apple, FCM, Mozilla, WNS).
 * Prevents SSRF against internal or arbitrary hosts.
 */
export function isValidPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith(".") ? host.endsWith(suffix) : host === suffix
  );
}

export function validateSubscriptionPayload(
  raw: unknown
): { ok: true; data: PushSubscriptionInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid JSON body" };
  }
  const obj = raw as Record<string, unknown>;
  const endpoint = typeof obj.endpoint === "string" ? obj.endpoint.trim() : "";
  if (!isValidPushEndpoint(endpoint)) {
    return { ok: false, error: "Invalid or unsupported push service endpoint" };
  }
  const keys = obj.keys as Record<string, unknown> | undefined;
  const p256dh = typeof keys?.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys?.auth === "string" ? keys.auth.trim() : "";
  if (p256dh.length < 20 || auth.length < 10) {
    return { ok: false, error: "Missing or invalid subscription keys" };
  }
  return { ok: true, data: { endpoint, keys: { p256dh, auth } } };
}

export function validateSyncPayload(
  raw: unknown
):
  | { ok: true; subscriptionId: string; reminders: SyncReminderItem[] }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid JSON body" };
  }
  const obj = raw as Record<string, unknown>;
  const subscriptionId =
    typeof obj.subscriptionId === "string" ? obj.subscriptionId.trim() : "";
  if (!subscriptionId || subscriptionId.length > 128) {
    return { ok: false, error: "Missing or invalid subscriptionId" };
  }
  if (!Array.isArray(obj.reminders)) {
    return { ok: false, error: "reminders must be an array" };
  }
  if (obj.reminders.length > 500) {
    return { ok: false, error: "Too many reminders in one sync (max 500)" };
  }

  const reminders: SyncReminderItem[] = [];
  for (const item of obj.reminders) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Invalid reminder entry" };
    }
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim() : "";
    const eventRef = typeof r.eventRef === "string" ? r.eventRef.trim() : "";
    const scheduledAt = Number(r.scheduledAt);
    if (!id || id.length > 160 || !eventRef || eventRef.length > 128) {
      return { ok: false, error: "Invalid reminder id or eventRef" };
    }
    if (!Number.isFinite(scheduledAt) || scheduledAt <= 0) {
      return { ok: false, error: "Invalid scheduledAt timestamp" };
    }
    const body =
      typeof r.body === "string" && r.body.trim().length > 0
        ? r.body.trim().slice(0, 240)
        : undefined;
    reminders.push({ id, eventRef, scheduledAt: Math.trunc(scheduledAt), body });
  }

  return { ok: true, subscriptionId, reminders };
}

/**
 * Constant-time string comparison for Bearer PAIRING_TOKEN verification.
 */
export function verifyBearerToken(
  authHeader: string | null,
  expectedToken: string | undefined
): boolean {
  if (!authHeader || !expectedToken) return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7);
  if (provided.length !== expectedToken.length) return false;

  let diff = 0;
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ expectedToken.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Strict CORS: allow only the exact configured GitHub Pages origin.
 */
export function getCorsHeaders(
  requestOrigin: string | null,
  allowedOrigin: string | undefined
): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (requestOrigin && allowedOrigin && requestOrigin === allowedOrigin.trim()) {
    headers["Access-Control-Allow-Origin"] = requestOrigin;
  }
  return headers;
}
