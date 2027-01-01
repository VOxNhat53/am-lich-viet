import type { CalendarEvent } from "../../database/schema.ts";
import {
  addDaysToSolar,
  convertSolar2Lunar,
  diffSolarDays,
  formatSolarKey,
  getTodayInVietnam,
  jdFromDate,
  resolveLunarDateInYear,
  VIETNAM_UTC_OFFSET,
  type LunarDate,
  type SolarDate,
} from "../lunar/lunarEngine.ts";

export interface EventOccurrence {
  event: CalendarEvent;
  solar: SolarDate;
  lunar: LunarDate;
  adjustedFromDay30: boolean;
  daysUntil: number;
}

export interface ReminderInstance {
  id: string;
  eventRef: string;
  eventTitle: string;
  eventSolar: SolarDate;
  remindSolar: SolarDate;
  remindTime: string;
  /** UTC epoch milliseconds corresponding to remindSolar + remindTime in Asia/Ho_Chi_Minh */
  scheduledAtMs: number;
  daysBefore: number;
  /** Human-readable lock-screen reminder text */
  notificationBody: string;
}

function isValidSolarDate(day: number, month: number, year: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Convert a Vietnam local date + HH:mm time (UTC+7, no DST) into UTC epoch milliseconds.
 */
export function vietnamDateTimeToUtcMs(solar: SolarDate, hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const hour = Number(hStr) || 7;
  const minute = Number(mStr) || 0;
  return Date.UTC(
    solar.year,
    solar.month - 1,
    solar.day,
    hour - VIETNAM_UTC_OFFSET,
    minute,
    0,
    0
  );
}

/**
 * Resolve all occurrences of a single event between fromSolar and toSolar (inclusive).
 */
export function getSingleEventOccurrencesInRange(
  event: CalendarEvent,
  fromSolar: SolarDate,
  toSolar: SolarDate,
  todaySolar: SolarDate = getTodayInVietnam()
): EventOccurrence[] {
  const fromJd = jdFromDate(fromSolar.day, fromSolar.month, fromSolar.year);
  const toJd = jdFromDate(toSolar.day, toSolar.month, toSolar.year);
  const results: EventOccurrence[] = [];

  if (event.calendarType === "solar") {
    const startYear = event.repeatYearly ? fromSolar.year : (event.year ?? fromSolar.year);
    const endYear = event.repeatYearly ? toSolar.year : startYear;

    for (let y = startYear; y <= endYear; y++) {
      // Handle Feb 29 in non-leap solar years gracefully (skip unless exact)
      if (!isValidSolarDate(event.day, event.month, y)) continue;
      const solar: SolarDate = { day: event.day, month: event.month, year: y };
      const jd = jdFromDate(solar.day, solar.month, solar.year);
      if (jd < fromJd || jd > toJd) continue;
      const lunar = convertSolar2Lunar(solar.day, solar.month, solar.year);
      results.push({
        event,
        solar,
        lunar,
        adjustedFromDay30: false,
        daysUntil: diffSolarDays(todaySolar, solar),
      });
    }
    return results;
  }

  // Lunar event: check candidate lunar years overlapping [fromSolar.year - 1, toSolar.year + 1]
  const startLunarYear = event.repeatYearly
    ? fromSolar.year - 1
    : (event.year ?? convertSolar2Lunar(fromSolar.day, fromSolar.month, fromSolar.year).year);
  const endLunarYear = event.repeatYearly ? toSolar.year + 1 : startLunarYear;

  for (let ly = startLunarYear; ly <= endLunarYear; ly++) {
    const resolved = resolveLunarDateInYear(event.day, event.month, ly, {
      isLeapMonth: Boolean(event.isLeapMonth),
      day30Policy: event.day30Policy,
    });
    if (!resolved) continue;
    const jd = jdFromDate(resolved.solar.day, resolved.solar.month, resolved.solar.year);
    if (jd < fromJd || jd > toJd) continue;
    results.push({
      event,
      solar: resolved.solar,
      lunar: resolved.lunar,
      adjustedFromDay30: resolved.adjustedFromDay30,
      daysUntil: diffSolarDays(todaySolar, resolved.solar),
    });
  }

  return results;
}

export function getEventOccurrencesInRange(
  events: CalendarEvent[],
  fromSolar: SolarDate,
  toSolar: SolarDate,
  todaySolar: SolarDate = getTodayInVietnam()
): EventOccurrence[] {
  const all: EventOccurrence[] = [];
  for (const event of events) {
    all.push(...getSingleEventOccurrencesInRange(event, fromSolar, toSolar, todaySolar));
  }
  all.sort(
    (a, b) =>
      jdFromDate(a.solar.day, a.solar.month, a.solar.year) -
      jdFromDate(b.solar.day, b.solar.month, b.solar.year)
  );
  return all;
}

export function getEventsForSolarDate(
  events: CalendarEvent[],
  solar: SolarDate,
  todaySolar: SolarDate = getTodayInVietnam()
): EventOccurrence[] {
  return getEventOccurrencesInRange(events, solar, solar, todaySolar);
}

/**
 * Compute all upcoming reminder instances for the next N months (default 12).
 * Ready for UI display, ICS reminder export, and Phase 2 Cloudflare Worker sync.
 */
export function getUpcomingReminders(
  events: CalendarEvent[],
  monthsAhead: number = 12,
  now: Date = new Date()
): ReminderInstance[] {
  const today = getTodayInVietnam(now);
  const toSolar = addDaysToSolar(today, Math.round(monthsAhead * 31));
  const occurrences = getEventOccurrencesInRange(events, today, toSolar, today);
  const nowMs = now.getTime();
  const reminders: ReminderInstance[] = [];

  for (const occ of occurrences) {
    const daysList =
      occ.event.remindDaysBefore.length > 0 ? occ.event.remindDaysBefore : [0];
    for (const daysBefore of daysList) {
      const remindSolar = addDaysToSolar(occ.solar, -daysBefore);
      const scheduledAtMs = vietnamDateTimeToUtcMs(
        remindSolar,
        occ.event.remindTime || "07:00"
      );
      if (scheduledAtMs < nowMs - 60_000) continue;
      const dateDetail =
        occ.event.calendarType === "lunar"
          ? `${occ.solar.day}/${occ.solar.month} DL · ${occ.lunar.day}/${occ.lunar.month}${occ.lunar.isLeap ? "N" : ""} ÂL`
          : `${occ.solar.day}/${occ.solar.month} DL`;
      const prefix =
        daysBefore === 0 ? "Hôm nay" : `Còn ${daysBefore} ngày`;
      reminders.push({
        id: `${occ.event.id}:${formatSolarKey(occ.solar)}:d${daysBefore}`,
        eventRef: occ.event.id,
        eventTitle: occ.event.title,
        eventSolar: occ.solar,
        remindSolar,
        remindTime: occ.event.remindTime || "07:00",
        scheduledAtMs,
        daysBefore,
        notificationBody: `${prefix}: ${occ.event.title} (${dateDetail})`,
      });
    }
  }

  reminders.sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);
  return reminders;
}
