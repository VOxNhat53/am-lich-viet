import Dexie, { type EntityTable } from "dexie";
import type { AppSetting, CalendarEvent } from "./schema";

class AmLichVietDB extends Dexie {
  events!: EntityTable<CalendarEvent, "id">;
  settings!: EntityTable<AppSetting, "key">;

  constructor() {
    super("am-lich-viet-db");
    this.version(1).stores({
      events: "id, category, calendarType, month, day, updatedAt",
      settings: "key",
    });
  }
}

export const db = new AmLichVietDB();

export function createEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
