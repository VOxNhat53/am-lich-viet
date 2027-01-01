import type { CalendarEvent } from "../../database/schema.ts";
import {
  addDaysToSolar,
  formatLunarFull,
  getTodayInVietnam,
  type SolarDate,
} from "../lunar/lunarEngine.ts";
import { getHolidaysInSolarYear } from "../holidays/vietnamHolidays.ts";
import {
  getEventOccurrencesInRange,
  getSingleEventOccurrencesInRange,
  vietnamDateTimeToUtcMs,
} from "../events/eventOccurrences.ts";

export type IcsExportMode = "all" | "single" | "reminders";

export interface IcsExportOptions {
  mode: IcsExportMode;
  events: CalendarEvent[];
  singleEventId?: string;
  /** Number of solar years ahead to include (default 2) */
  yearsAhead?: number;
  includeHolidays?: boolean;
  now?: Date;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatIcsDate(d: SolarDate): string {
  return `${d.year}${String(d.month).padStart(2, "0")}${String(d.day).padStart(2, "0")}`;
}

function formatIcsUtcTimestamp(ms: number): string {
  const d = new Date(ms);
  return (
    d.getUTCFullYear().toString() +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0") +
    "T" +
    String(d.getUTCHours()).padStart(2, "0") +
    String(d.getUTCMinutes()).padStart(2, "0") +
    String(d.getUTCSeconds()).padStart(2, "0") +
    "Z"
  );
}

function buildAllDayVEvent(params: {
  uid: string;
  dtstamp: string;
  solar: SolarDate;
  summary: string;
  description?: string;
  valarmTriggerMinutes?: number[];
}): string[] {
  const nextDay = addDaysToSolar(params.solar, 1);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${params.uid}`,
    `DTSTAMP:${params.dtstamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(params.solar)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(nextDay)}`,
    `SUMMARY:${escapeIcsText(params.summary)}`,
  ];
  if (params.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(params.description)}`);
  }
  if (params.valarmTriggerMinutes && params.valarmTriggerMinutes.length > 0) {
    for (const mins of params.valarmTriggerMinutes) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcsText(params.summary)}`,
        `TRIGGER:-PT${Math.max(0, Math.round(mins))}M`,
        "END:VALARM"
      );
    }
  }
  lines.push("END:VEVENT");
  return lines;
}

function buildTimedReminderVEvent(params: {
  uid: string;
  dtstamp: string;
  startUtcMs: number;
  summary: string;
  description?: string;
}): string[] {
  const endUtcMs = params.startUtcMs + 30 * 60_000;
  const lines = [
    "BEGIN:VEVENT",
    `UID:${params.uid}`,
    `DTSTAMP:${params.dtstamp}`,
    `DTSTART:${formatIcsUtcTimestamp(params.startUtcMs)}`,
    `DTEND:${formatIcsUtcTimestamp(endUtcMs)}`,
    `SUMMARY:${escapeIcsText(params.summary)}`,
  ];
  if (params.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(params.description)}`);
  }
  lines.push(
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(params.summary)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT"
  );
  return lines;
}

/**
 * Generate RFC 5545 .ics calendar content for Apple Calendar.
 * Uses stable UIDs to minimize duplicates on re-import and UTC-converted timestamps for Vietnam UTC+7 reminders.
 */
export function generateIcsContent(options: IcsExportOptions): string {
  const now = options.now ?? new Date();
  const today = getTodayInVietnam(now);
  const yearsAhead = Math.max(1, Math.min(5, options.yearsAhead ?? 2));
  const fromSolar: SolarDate = { day: 1, month: 1, year: today.year };
  const toSolar: SolarDate = { day: 31, month: 12, year: today.year + yearsAhead - 1 };
  const dtstamp = formatIcsUtcTimestamp(now.getTime());

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Am Lich Viet//PWA//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Âm Lịch Việt",
    "X-WR-TIMEZONE:Asia/Ho_Chi_Minh",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Ho_Chi_Minh",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0700",
    "TZOFFSETTO:+0700",
    "TZNAME:+07",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  // 1. Holidays (only in "all" mode when includeHolidays !== false)
  if (options.mode === "all" && options.includeHolidays !== false) {
    for (let y = today.year; y < today.year + yearsAhead; y++) {
      const holidays = getHolidaysInSolarYear(y);
      for (const h of holidays) {
        const uid = `am-lich-viet-holiday-${h.holiday.id}-${formatIcsDate(h.solar)}@amlichviet.local`;
        lines.push(
          ...buildAllDayVEvent({
            uid,
            dtstamp,
            solar: h.solar,
            summary: h.holiday.name,
            description:
              h.holiday.calendarType === "lunar"
                ? `Ngày lễ Âm lịch (${h.holiday.day}/${h.holiday.month} ÂL)`
                : `Ngày lễ Dương lịch (${h.holiday.day}/${h.holiday.month} DL)`,
          })
        );
      }
    }
  }

  // 2. Personal events
  let targetEvents = options.events;
  if (options.mode === "single") {
    targetEvents = options.events.filter((e) => e.id === options.singleEventId);
  }

  const occurrences =
    options.mode === "single" && targetEvents.length === 1
      ? getSingleEventOccurrencesInRange(targetEvents[0], fromSolar, toSolar, today)
      : getEventOccurrencesInRange(targetEvents, fromSolar, toSolar, today);

  for (const occ of occurrences) {
    const dateKey = formatIcsDate(occ.solar);
    const lunarNote = formatLunarFull(occ.lunar);
    const day30Note = occ.adjustedFromDay30
      ? " (Đã chuyển từ ngày 30 sang 29 do tháng thiếu)"
      : "";
    const descriptionParts = [
      occ.event.calendarType === "lunar" ? `Âm lịch: ${lunarNote}${day30Note}` : "Dương lịch",
      occ.event.notes?.trim() ? `Ghi chú: ${occ.event.notes.trim()}` : "",
    ].filter(Boolean);

    // Main event
    lines.push(
      ...buildAllDayVEvent({
        uid: `am-lich-viet-evt-${occ.event.id}-${dateKey}@amlichviet.local`,
        dtstamp,
        solar: occ.solar,
        summary: occ.event.title,
        description: descriptionParts.join("\n"),
      })
    );

    // Timed reminder events when mode === "reminders" (or single event with reminders)
    if (options.mode === "reminders") {
      const daysBeforeList =
        occ.event.remindDaysBefore.length > 0 ? occ.event.remindDaysBefore : [0];
      for (const daysBefore of daysBeforeList) {
        const remindSolar = addDaysToSolar(occ.solar, -daysBefore);
        const startUtcMs = vietnamDateTimeToUtcMs(
          remindSolar,
          occ.event.remindTime || "07:00"
        );
        const prefix =
          daysBefore === 0
            ? "Nhắc hôm nay"
            : `Nhắc trước ${daysBefore} ngày`;
        lines.push(
          ...buildTimedReminderVEvent({
            uid: `am-lich-viet-rem-${occ.event.id}-${dateKey}-d${daysBefore}@amlichviet.local`,
            dtstamp,
            startUtcMs,
            summary: `${prefix}: ${occ.event.title}`,
            description: `Ngày sự kiện: ${occ.solar.day}/${occ.solar.month}/${occ.solar.year} (${lunarNote})`,
          })
        );
      }
    }
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadIcsFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
