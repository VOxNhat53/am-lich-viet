import test from "node:test";
import assert from "node:assert/strict";
import { buildSubscribedIcsFeed, buildWidgetJson, type StoredEvent } from "../lunarIcs.ts";

const sampleEvent: StoredEvent = {
  id: "evt-gio-1",
  title: "Ngày giỗ ông nội",
  calendarType: "lunar",
  day: 15,
  month: 8,
  day30Policy: "last_day",
  repeatYearly: true,
};

test("Live subscribed ICS feed includes lunar date label and refresh interval", () => {
  const ics = buildSubscribedIcsFeed("minhnhat", [sampleEvent], new Date("2026-09-20T00:00:00Z"));
  assert.ok(ics.includes("X-PUBLISHED-TTL:PT1H"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260925"));
  assert.ok(ics.includes("SUMMARY:Ngày giỗ ông nội (15/8 ÂL)"));
});

test("Widget JSON computes next upcoming event and countdown", () => {
  const data = buildWidgetJson("minhnhat", [sampleEvent], new Date("2026-09-20T00:00:00Z"));
  assert.ok(data.nextEvent);
  assert.equal(data.nextEvent.daysUntil, 5);
  assert.equal(data.nextEvent.shortText, "Còn 5 ngày: Ngày giỗ ông nội");
});
