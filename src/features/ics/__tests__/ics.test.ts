import test from "node:test";
import assert from "node:assert/strict";
import { generateIcsContent } from "../icsExport.ts";
import type { CalendarEvent } from "../../../database/schema.ts";

const sampleLunarEvent: CalendarEvent = {
  id: "evt-gio-ong-001",
  title: "Ngày giỗ ông, nội",
  category: "gio",
  calendarType: "lunar",
  day: 15,
  month: 8,
  day30Policy: "last_day",
  repeatYearly: true,
  remindDaysBefore: [1, 0],
  remindTime: "07:00",
  notes: "Chuẩn bị mâm cúng; hoa quả",
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
};

test("ICS single export uses RFC 5545 CRLF, stable UID, and escaped text", () => {
  const ics = generateIcsContent({
    mode: "single",
    events: [sampleLunarEvent],
    singleEventId: sampleLunarEvent.id,
    yearsAhead: 1,
    now: new Date("2026-01-15T00:00:00Z"),
  });

  assert.ok(ics.includes("\r\n"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  // Trung Thu 15/8/2026 ÂL = 25/09/2026 DL
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260925"));
  assert.ok(ics.includes("UID:am-lich-viet-evt-evt-gio-ong-001-20260925@amlichviet.local"));
  assert.ok(ics.includes("SUMMARY:Ngày giỗ ông\\, nội"));
  assert.ok(ics.includes("Chuẩn bị mâm cúng\\; hoa quả"));
});

test("ICS reminders export converts 07:00 UTC+7 to 00:00 UTC correctly", () => {
  const ics = generateIcsContent({
    mode: "reminders",
    events: [sampleLunarEvent],
    yearsAhead: 1,
    now: new Date("2026-01-15T00:00:00Z"),
  });

  // 1 day before 2026-09-25 is 2026-09-24 07:00 UTC+7 => 20260924T000000Z
  assert.ok(ics.includes("DTSTART:20260924T000000Z"));
  assert.ok(ics.includes("SUMMARY:Nhắc trước 1 ngày: Ngày giỗ ông\\, nội"));
  assert.ok(ics.includes("BEGIN:VALARM"));
});

test("ICS all export includes Vietnamese holidays", () => {
  const ics = generateIcsContent({
    mode: "all",
    events: [],
    yearsAhead: 1,
    includeHolidays: true,
    now: new Date("2026-01-15T00:00:00Z"),
  });

  // Tết Bính Ngọ 2026: 17/02/2026
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260217"));
  assert.ok(ics.includes("SUMMARY:Mùng 1 Tết Nguyên Đán"));
});
