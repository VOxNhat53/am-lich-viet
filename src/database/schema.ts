import type { Day30Policy } from "../features/lunar/lunarEngine";

export type EventCategory = "gio" | "sinh_nhat" | "le" | "khac";
export type CalendarType = "lunar" | "solar";

export interface CalendarEvent {
  /** Random UUID — also used as privacy-preserving event_ref for Phase 2 Web Push */
  id: string;
  title: string;
  category: EventCategory;
  calendarType: CalendarType;
  day: number;
  month: number;
  /** Optional origin year (e.g. birth year); required when repeatYearly is false */
  year?: number;
  isLeapMonth?: boolean;
  /** Required explicit policy when calendarType === "lunar" and day === 30 */
  day30Policy: Day30Policy;
  repeatYearly: boolean;
  /** Days before the event to send reminder (e.g. [0, 1, 3]) */
  remindDaysBefore: number[];
  /** Reminder local time in Vietnam (HH:mm, 24h), e.g. "07:00" */
  remindTime: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppSetting {
  key: string;
  value: string;
}

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  gio: "Ngày giỗ",
  sinh_nhat: "Sinh nhật",
  le: "Ngày lễ",
  khac: "Sự kiện khác",
};
