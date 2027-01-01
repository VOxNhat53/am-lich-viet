import { db } from "../../database/db";
import { getUpcomingReminders } from "../events/eventOccurrences";
import {
  getApiBaseUrl,
  loadStoredSessionSync,
  pushUserEventsToServer,
} from "../auth/authService";
import { subscribeToPush } from "./subscribe";

const KEYS = {
  apiUrl: "push_api_url",
  pairingToken: "push_pairing_token",
  subscriptionId: "push_subscription_id",
  enabled: "push_enabled",
  needsSync: "push_needs_sync",
  lastSyncedAt: "push_last_synced_at",
} as const;

export interface PushConfigState {
  apiUrl: string;
  pairingToken: string;
  subscriptionId: string;
  enabled: boolean;
  needsSync: boolean;
  lastSyncedAt: string;
}

async function getSetting(key: string): Promise<string> {
  const row = await db.settings.get(key);
  return row?.value ?? "";
}

async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

function resolveBearerToken(manualPairingToken: string): string {
  return loadStoredSessionSync()?.token || manualPairingToken.trim();
}

export async function getPushConfig(): Promise<PushConfigState> {
  const defaultUrl = getApiBaseUrl();
  const [apiUrl, pairingToken, subscriptionId, enabled, needsSync, lastSyncedAt] =
    await Promise.all([
      getSetting(KEYS.apiUrl),
      getSetting(KEYS.pairingToken),
      getSetting(KEYS.subscriptionId),
      getSetting(KEYS.enabled),
      getSetting(KEYS.needsSync),
      getSetting(KEYS.lastSyncedAt),
    ]);

  return {
    apiUrl: apiUrl || defaultUrl,
    pairingToken,
    subscriptionId,
    enabled: enabled === "true" && Boolean(subscriptionId),
    needsSync: needsSync === "true",
    lastSyncedAt,
  };
}

/**
 * Must be called directly from a user button click (iOS Safari Web Push requirement).
 */
export async function enablePushNotifications(
  apiUrl?: string,
  pairingToken?: string
): Promise<{ subscriptionId: string; syncedCount: number }> {
  const cleanUrl = (apiUrl || getApiBaseUrl()).trim().replace(/\/+$/, "");
  const authToken = resolveBearerToken(pairingToken || "");
  if (!cleanUrl || !cleanUrl.startsWith("https://")) {
    throw new Error("URL Cloudflare Worker phải bắt đầu bằng https://");
  }
  if (!authToken) {
    throw new Error("Vui lòng đăng nhập tài khoản trước khi bật thông báo.");
  }

  const workerUrl = `${import.meta.env.BASE_URL}sw.js`;
  const { subscriptionId } = await subscribeToPush(workerUrl, cleanUrl, authToken);

  await Promise.all([
    setSetting(KEYS.apiUrl, cleanUrl),
    pairingToken ? setSetting(KEYS.pairingToken, pairingToken.trim()) : Promise.resolve(),
    setSetting(KEYS.subscriptionId, subscriptionId),
    setSetting(KEYS.enabled, "true"),
  ]);

  const syncedCount = await syncRemindersToWorker();
  return { subscriptionId, syncedCount };
}

/**
 * Sync next-12-month reminder timestamps to Cloudflare D1.
 */
export async function syncRemindersToWorker(): Promise<number> {
  const cfg = await getPushConfig();
  const authToken = resolveBearerToken(cfg.pairingToken);
  if (!cfg.enabled || !cfg.apiUrl || !authToken || !cfg.subscriptionId) {
    return 0;
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await setSetting(KEYS.needsSync, "true");
    return 0;
  }

  const events = await db.events.toArray();
  const reminders = getUpcomingReminders(events, 12).map((r) => ({
    id: r.id,
    eventRef: r.eventRef,
    scheduledAt: r.scheduledAtMs,
    body: r.notificationBody,
  }));

  try {
    const res = await fetch(`${cfg.apiUrl}/api/reminders/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        subscriptionId: cfg.subscriptionId,
        reminders,
      }),
    });

    if (!res.ok) {
      await setSetting(KEYS.needsSync, "true");
      throw new Error(`Đồng bộ lịch nhắc thất bại (HTTP ${res.status}).`);
    }

    await Promise.all([
      setSetting(KEYS.needsSync, "false"),
      setSetting(KEYS.lastSyncedAt, new Date().toISOString()),
    ]);
    return reminders.length;
  } catch (err) {
    await setSetting(KEYS.needsSync, "true");
    throw err;
  }
}

/**
 * Fire-and-forget sync after local CRUD/restore: syncs BOTH per-user events and Web Push reminders.
 */
export function schedulePushSyncAfterMutation(): void {
  void pushUserEventsToServer().catch(() => {});
  void syncRemindersToWorker().catch(() => {});
}

export async function flushPendingPushSync(): Promise<void> {
  const cfg = await getPushConfig();
  if (cfg.enabled && cfg.needsSync && navigator.onLine) {
    try {
      await syncRemindersToWorker();
    } catch {
      // Keep needsSync=true for next online event
    }
  }
}

export async function sendTestPush(): Promise<void> {
  const cfg = await getPushConfig();
  const authToken = resolveBearerToken(cfg.pairingToken);
  if (!cfg.enabled || !cfg.apiUrl || !authToken || !cfg.subscriptionId) {
    throw new Error("Bạn chưa bật thông báo Web Push.");
  }

  const res = await fetch(`${cfg.apiUrl}/api/push/test`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ subscriptionId: cfg.subscriptionId }),
  });

  if (!res.ok) {
    if (res.status === 410) {
      await setSetting(KEYS.enabled, "false");
      throw new Error("Đăng ký Push đã hết hạn. Vui lòng bật lại thông báo.");
    }
    throw new Error(`Gửi thông báo thử thất bại (HTTP ${res.status}).`);
  }
}

export async function disablePushNotifications(): Promise<void> {
  const cfg = await getPushConfig();
  const authToken = resolveBearerToken(cfg.pairingToken);

  if (cfg.apiUrl && authToken && cfg.subscriptionId) {
    try {
      await fetch(`${cfg.apiUrl}/api/unsubscribe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ subscriptionId: cfg.subscriptionId }),
      });
    } catch {
      // Still unsubscribe locally even if offline
    }
  }

  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
  }

  await Promise.all([
    setSetting(KEYS.enabled, "false"),
    setSetting(KEYS.needsSync, "false"),
    setSetting(KEYS.subscriptionId, ""),
  ]);
}
