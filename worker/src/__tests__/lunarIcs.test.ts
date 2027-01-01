import test from "node:test";
import assert from "node:assert/strict";
import { buildSubscribedIcsFeed, buildWidgetJson, type StoredEvent } from "../lunarIcs.ts";

const userMidAutumnEvent: StoredEvent = {
  id: "evt-gio-1",
  title: "Ngày giỗ ông nội",
  calendarType: "lunar",
  day: 15,
  month: 8,
  day30Policy: "last_day",
  repeatYearly: true,
};

test("User event wins over Vietnamese holiday when falling on the same date (15/8 ÂL Trung Thu)", () => {
  const now = new Date("2026-09-20T00:00:00Z"); // 15/8/2026 ÂL = 25/09/2026 DL (5 days away)
  const widget = buildWidgetJson("minhnhat", [userMidAutumnEvent], now);
  assert.ok(widget.nextEvent);
  assert.equal(widget.nextEvent.source, "user");
  assert.equal(widget.nextEvent.title, "Ngày giỗ ông nội");
  assert.equal(widget.nextEvent.daysUntil, 5);

  const ics = buildSubscribedIcsFeed("minhnhat", [userMidAutumnEvent], now);
  assert.ok(ics.includes("SUMMARY:Ngày giỗ ông nội (15/8 ÂL)"));
  // Holiday VEVENT on 20260925 is suppressed in favor of user event, noted in DESCRIPTION
  assert.ok(!ics.includes("SUMMARY:Tết Trung Thu (15/8 ÂL)"));
  assert.ok(ics.includes("Trùng ngày lễ VN: Tết Trung Thu"));
  // Widget feed must NOT emit VALARM (reminders are handled by app Web Push schedule)
  assert.ok(!ics.includes("BEGIN:VALARM"));
});

test("Vietnamese holiday appears first when it occurs sooner than any user event", () => {
  // On 2026-09-01, Quốc khánh 2/9 is 1 day away while 15/8 ÂL (25/09) is 24 days away
  const now = new Date("2026-09-01T00:00:00Z");
  const widget = buildWidgetJson("minhnhat", [userMidAutumnEvent], now);
  assert.ok(widget.nextEvent);
  assert.equal(widget.nextEvent.source, "holiday");
  assert.equal(widget.nextEvent.title, "Quốc khánh Việt Nam");
  assert.equal(widget.nextEvent.daysUntil, 1);
});

test("Even with zero personal events, Widget always shows the next Vietnamese holiday", () => {
  const now = new Date("2026-02-15T00:00:00Z"); // Tết 2026 is 17/02/2026
  const widget = buildWidgetJson("minhnhat", [], now);
  assert.ok(widget.nextEvent);
  assert.equal(widget.nextEvent.source, "holiday");
  assert.equal(widget.nextEvent.title, "Giao thừa / Tất niên");
});
