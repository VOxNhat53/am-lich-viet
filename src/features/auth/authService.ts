import { db } from "../../database/db";
import type { CalendarEvent } from "../../database/schema";

const LOCAL_STORAGE_KEY = "am_lich_viet_session_v1";
const DB_SESSION_KEY = "auth_session";
const DB_EVENTS_NEEDS_SYNC_KEY = "events_needs_sync";
const DEFAULT_API_URL = "https://am-lich-viet-push.voxnhat53.workers.dev";

export const AUTH_CHANGED_EVENT = "am-lich-viet:auth-changed";

export interface AuthUser {
  id: string;
  username: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_PUSH_API_URL as string | undefined) ?? "";
  return (envUrl.trim() || DEFAULT_API_URL).replace(/\/+$/, "");
}

function notifyAuthChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }
}

export function loadStoredSessionSync(): AuthSession | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (parsed.token && parsed.user?.id && parsed.user?.username) {
      return parsed as AuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export async function restoreSessionFromIndexedDB(): Promise<AuthSession | null> {
  const syncSession = loadStoredSessionSync();
  if (syncSession) return syncSession;
  try {
    const row = await db.settings.get(DB_SESSION_KEY);
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as Partial<AuthSession>;
    if (parsed.token && parsed.user?.id && parsed.user?.username) {
      localStorage.setItem(LOCAL_STORAGE_KEY, row.value);
      return parsed as AuthSession;
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

async function persistSession(session: AuthSession): Promise<void> {
  const serialized = JSON.stringify(session);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
  } catch {
    // Ignore quota errors
  }
  await db.settings.put({ key: DB_SESSION_KEY, value: serialized });
  notifyAuthChanged();
}

export async function pushUserEventsToServer(): Promise<number> {
  const session = loadStoredSessionSync();
  if (!session) return 0;

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await db.settings.put({ key: DB_EVENTS_NEEDS_SYNC_KEY, value: "true" });
    return 0;
  }

  const events = await db.events.toArray();
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/events`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ events }),
    });
    if (!res.ok) {
      await db.settings.put({ key: DB_EVENTS_NEEDS_SYNC_KEY, value: "true" });
      return 0;
    }
    await db.settings.put({ key: DB_EVENTS_NEEDS_SYNC_KEY, value: "false" });
    return events.length;
  } catch {
    await db.settings.put({ key: DB_EVENTS_NEEDS_SYNC_KEY, value: "true" });
    return 0;
  }
}

export async function pullUserEventsFromServer(): Promise<number> {
  const session = loadStoredSessionSync();
  if (!session) return 0;
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

  // If there are local offline edits waiting to be pushed, push them first so we don't overwrite them
  const needsPush = (await db.settings.get(DB_EVENTS_NEEDS_SYNC_KEY))?.value === "true";
  if (needsPush) {
    await pushUserEventsToServer();
    return (await db.events.count());
  }

  const res = await fetch(`${getApiBaseUrl()}/api/events`, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  if (!res.ok) return 0;

  const data = (await res.json()) as { events?: CalendarEvent[] };
  if (!Array.isArray(data.events)) return 0;

  await db.transaction("rw", db.events, async () => {
    await db.events.clear();
    if (data.events && data.events.length > 0) {
      await db.events.bulkPut(data.events);
    }
  });
  return data.events.length;
}

export async function registerAccount(
  username: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch(`${getApiBaseUrl()}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || "Đăng ký tài khoản thất bại.");
  }

  const session: AuthSession = { token: data.token, user: data.user };
  await persistSession(session);
  // Preserve any pre-existing local events on first registration by syncing them up
  const localCount = await db.events.count();
  if (localCount > 0) {
    await pushUserEventsToServer();
  }
  return session;
}

export async function loginAccount(
  username: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch(`${getApiBaseUrl()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || "Sai tên đăng nhập hoặc mật khẩu.");
  }

  const session: AuthSession = { token: data.token, user: data.user };
  await db.settings.put({ key: DB_EVENTS_NEEDS_SYNC_KEY, value: "false" });
  await persistSession(session);
  await pullUserEventsFromServer();
  return session;
}

export interface CalendarFeedUrls {
  feedToken: string;
  httpsUrl: string;
  webcalUrl: string;
  widgetJsonUrl: string;
}

export async function getCalendarFeedUrls(): Promise<CalendarFeedUrls> {
  const session = loadStoredSessionSync();
  if (!session) {
    throw new Error("Vui lòng đăng nhập để lấy link lịch tự động.");
  }
  const res = await fetch(`${getApiBaseUrl()}/api/calendar/feed-url`, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<CalendarFeedUrls> & {
    error?: string;
  };
  if (!res.ok || !data.webcalUrl || !data.httpsUrl || !data.feedToken || !data.widgetJsonUrl) {
    throw new Error(data.error || "Không thể lấy link lịch tự động.");
  }
  return {
    feedToken: data.feedToken,
    httpsUrl: data.httpsUrl,
    webcalUrl: data.webcalUrl,
    widgetJsonUrl: data.widgetJsonUrl,
  };
}

export async function logoutAccount(): Promise<void> {
  const session = loadStoredSessionSync();
  if (session) {
    try {
      await fetch(`${getApiBaseUrl()}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
      });
    } catch {
      // Offline logout still clears local session
    }
  }

  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // ignore
  }
  await db.transaction("rw", db.events, db.settings, async () => {
    await db.events.clear();
    await db.settings.delete(DB_SESSION_KEY);
    await db.settings.delete(DB_EVENTS_NEEDS_SYNC_KEY);
    await db.settings.put({ key: "push_enabled", value: "false" });
    await db.settings.put({ key: "push_subscription_id", value: "" });
  });
  notifyAuthChanged();
}
