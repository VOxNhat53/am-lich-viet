import { db } from "../../database/db";
import type { CalendarEvent, EventCategory, CalendarType } from "../../database/schema";
import type { Day30Policy } from "../lunar/lunarEngine";

export interface BackupPayload {
  app: "am-lich-viet";
  version: 1;
  exportedAt: string;
  events: CalendarEvent[];
}

const VALID_CATEGORIES = new Set<EventCategory>(["gio", "sinh_nhat", "le", "khac"]);
const VALID_CALENDAR_TYPES = new Set<CalendarType>(["lunar", "solar"]);
const VALID_DAY30_POLICIES = new Set<Day30Policy>(["last_day", "skip"]);
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function exportBackupJson(): Promise<BackupPayload> {
  const events = await db.events.toArray();
  return {
    app: "am-lich-viet",
    version: 1,
    exportedAt: new Date().toISOString(),
    events,
  };
}

export function downloadBackupJson(payload: BackupPayload): void {
  const datePart = payload.exportedAt.slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `am-lich-viet-backup-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Validate untrusted imported JSON at the trust boundary before writing to IndexedDB.
 */
export function validateBackupPayload(
  raw: unknown
): { ok: true; data: BackupPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "File sao lưu không phải đối tượng JSON hợp lệ." };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== "am-lich-viet" || obj.version !== 1) {
    return { ok: false, error: "File sao lưu không đúng định dạng Âm Lịch Việt v1." };
  }
  if (!Array.isArray(obj.events)) {
    return { ok: false, error: "Thiếu danh sách sự kiện (events) trong file sao lưu." };
  }

  const sanitizedEvents: CalendarEvent[] = [];
  for (let i = 0; i < obj.events.length; i++) {
    const item = obj.events[i] as Record<string, unknown>;
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Sự kiện thứ ${i + 1} không hợp lệ.` };
    }
    if (typeof item.id !== "string" || item.id.trim().length === 0) {
      return { ok: false, error: `Sự kiện thứ ${i + 1} thiếu mã id.` };
    }
    if (typeof item.title !== "string" || item.title.trim().length === 0) {
      return { ok: false, error: `Sự kiện thứ ${i + 1} thiếu tên sự kiện.` };
    }
    if (!VALID_CATEGORIES.has(item.category as EventCategory)) {
      return { ok: false, error: `Sự kiện "${item.title}" có loại không hợp lệ.` };
    }
    if (!VALID_CALENDAR_TYPES.has(item.calendarType as CalendarType)) {
      return { ok: false, error: `Sự kiện "${item.title}" có loại lịch không hợp lệ.` };
    }
    const day = Number(item.day);
    const month = Number(item.month);
    const maxDay = item.calendarType === "lunar" ? 30 : 31;
    if (!Number.isInteger(day) || day < 1 || day > maxDay) {
      return { ok: false, error: `Sự kiện "${item.title}" có ngày không hợp lệ.` };
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return { ok: false, error: `Sự kiện "${item.title}" có tháng không hợp lệ.` };
    }
    const day30Policy: Day30Policy = VALID_DAY30_POLICIES.has(item.day30Policy as Day30Policy)
      ? (item.day30Policy as Day30Policy)
      : "last_day";
    const remindTime =
      typeof item.remindTime === "string" && TIME_REGEX.test(item.remindTime)
        ? item.remindTime
        : "07:00";
    const remindDaysBefore = Array.isArray(item.remindDaysBefore)
      ? item.remindDaysBefore
          .map(Number)
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 30)
      : [0, 1];

    const now = Date.now();
    sanitizedEvents.push({
      id: item.id.trim(),
      title: item.title.trim(),
      category: item.category as EventCategory,
      calendarType: item.calendarType as CalendarType,
      day,
      month,
      year: typeof item.year === "number" && Number.isInteger(item.year) ? item.year : undefined,
      isLeapMonth: Boolean(item.isLeapMonth),
      day30Policy,
      repeatYearly: item.repeatYearly !== false,
      remindDaysBefore: remindDaysBefore.length > 0 ? remindDaysBefore : [0],
      remindTime,
      notes: typeof item.notes === "string" ? item.notes : undefined,
      createdAt: typeof item.createdAt === "number" ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : now,
    });
  }

  return {
    ok: true,
    data: {
      app: "am-lich-viet",
      version: 1,
      exportedAt:
        typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
      events: sanitizedEvents,
    },
  };
}

export async function restoreBackupJson(
  payload: BackupPayload,
  mode: "merge" | "replace"
): Promise<number> {
  await db.transaction("rw", db.events, async () => {
    if (mode === "replace") {
      await db.events.clear();
    }
    if (payload.events.length > 0) {
      await db.events.bulkPut(payload.events);
    }
  });
  return payload.events.length;
}
