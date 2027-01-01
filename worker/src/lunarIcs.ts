/**
 * Lightweight Vietnamese Lunar Engine (Hồ Ngọc Đức, UTC+7) + RFC 5545 Subscribed Calendar (.ics)
 * and Lock Screen Widget JSON generator for Cloudflare Worker.
 * Merges Vietnamese holidays with user events (chronological, user event wins same-day ties).
 */

export interface SolarDate {
  day: number;
  month: number;
  year: number;
}

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  isLeap: boolean;
}

export interface StoredEvent {
  id: string;
  title: string;
  category?: string;
  calendarType: "lunar" | "solar";
  day: number;
  month: number;
  year?: number;
  isLeapMonth?: boolean;
  day30Policy?: "last_day" | "skip";
  repeatYearly?: boolean;
  remindDaysBefore?: number[];
  remindTime?: string;
  notes?: string;
}

interface HolidayDef {
  id: string;
  name: string;
  calendarType: "solar" | "lunar";
  day: number;
  month: number;
  day30Policy?: "last_day" | "skip";
}

const VIETNAM_HOLIDAYS: readonly HolidayDef[] = [
  { id: "dl-tet-duong", name: "Tết Dương lịch", calendarType: "solar", day: 1, month: 1 },
  { id: "dl-valentine", name: "Lễ Tình nhân", calendarType: "solar", day: 14, month: 2 },
  { id: "dl-quoc-te-phu-nu", name: "Quốc tế Phụ nữ", calendarType: "solar", day: 8, month: 3 },
  { id: "dl-giai-phong", name: "Ngày Giải phóng miền Nam", calendarType: "solar", day: 30, month: 4 },
  { id: "dl-lao-dong", name: "Quốc tế Lao động", calendarType: "solar", day: 1, month: 5 },
  { id: "dl-quoc-te-thieu-nhi", name: "Quốc tế Thiếu nhi", calendarType: "solar", day: 1, month: 6 },
  { id: "dl-quoc-khanh", name: "Quốc khánh Việt Nam", calendarType: "solar", day: 2, month: 9 },
  { id: "dl-phu-nu-vn", name: "Ngày Phụ nữ Việt Nam", calendarType: "solar", day: 20, month: 10 },
  { id: "dl-nha-giao-vn", name: "Ngày Nhà giáo Việt Nam", calendarType: "solar", day: 20, month: 11 },
  { id: "dl-giang-sinh", name: "Lễ Giáng sinh", calendarType: "solar", day: 25, month: 12 },
  { id: "al-tet-1", name: "Mùng 1 Tết Nguyên Đán", calendarType: "lunar", day: 1, month: 1 },
  { id: "al-tet-2", name: "Mùng 2 Tết Nguyên Đán", calendarType: "lunar", day: 2, month: 1 },
  { id: "al-tet-3", name: "Mùng 3 Tết Nguyên Đán", calendarType: "lunar", day: 3, month: 1 },
  { id: "al-ram-thang-gieng", name: "Tết Nguyên Tiêu (Rằm tháng Giêng)", calendarType: "lunar", day: 15, month: 1 },
  { id: "al-han-thuc", name: "Tết Hàn Thực", calendarType: "lunar", day: 3, month: 3 },
  { id: "al-gio-to", name: "Giỗ Tổ Hùng Vương", calendarType: "lunar", day: 10, month: 3 },
  { id: "al-phat-dan", name: "Lễ Phật Đản", calendarType: "lunar", day: 15, month: 4 },
  { id: "al-doan-ngo", name: "Tết Đoan Ngọ", calendarType: "lunar", day: 5, month: 5 },
  { id: "al-vu-lan", name: "Lễ Vu Lan (Rằm tháng 7)", calendarType: "lunar", day: 15, month: 7 },
  { id: "al-trung-thu", name: "Tết Trung Thu", calendarType: "lunar", day: 15, month: 8 },
  { id: "al-ong-tao", name: "Ông Công Ông Táo", calendarType: "lunar", day: 23, month: 12 },
  { id: "al-tat-nien", name: "Giao thừa / Tất niên", calendarType: "lunar", day: 30, month: 12, day30Policy: "last_day" },
];

const PI = Math.PI;
const TZ = 7;

function INT(d: number): number {
  return Math.floor(d);
}

export function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    INT((153 * m + 2) / 5) +
    365 * y +
    INT(y / 4) -
    INT(y / 100) +
    INT(y / 400) -
    32045;
  if (jd < 2299161) {
    jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  }
  return jd;
}

export function jdToDate(jd: number): SolarDate {
  let a: number;
  let b: number;
  let c: number;
  if (jd > 2299160) {
    a = jd + 32044;
    b = INT((4 * a + 3) / 146097);
    c = a - INT((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  const day = e - INT((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * INT(m / 10);
  const year = b * 100 + d - 4800 + INT(m / 10);
  return { day, month, year };
}

function newMoon(k: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 =
    (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 -= 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 += 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 -= 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 -= 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 += 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}

function sunLongitude(jdn: number): number {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * INT(L / (PI * 2));
  return L;
}

function getSunLongitude(dayNumber: number): number {
  return INT((sunLongitude(dayNumber - 0.5 - TZ / 24) / PI) * 6);
}

function getNewMoonDay(k: number): number {
  return INT(newMoon(k) + 0.5 + TZ / 24);
}

function getLunarMonth11(yy: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k);
  if (getSunLongitude(nm) >= 9) nm = getNewMoonDay(k - 1);
  return nm;
}

function getLeapMonthOffset(a11: number): number {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i));
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

export function convertSolar2Lunar(dd: number, mm: number, yy: number): LunarDate {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k);
  let a11 = getLunarMonth11(yy);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, isLeap: lunarLeap };
}

export function convertLunar2Solar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  isLeap: boolean = false
): SolarDate | null {
  if (lunarDay < 1 || lunarDay > 30 || lunarMonth < 1 || lunarMonth > 12) return null;
  const a11 = lunarMonth < 11 ? getLunarMonth11(lunarYear - 1) : getLunarMonth11(lunarYear);
  const b11 = lunarMonth < 11 ? getLunarMonth11(lunarYear) : getLunarMonth11(lunarYear + 1);
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (isLeap && lunarMonth !== leapMonth) return null;
    if (isLeap || off >= leapOff) off += 1;
  } else if (isLeap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off);
  const solar = jdToDate(monthStart + lunarDay - 1);
  const check = convertSolar2Lunar(solar.day, solar.month, solar.year);
  if (
    check.day !== lunarDay ||
    check.month !== lunarMonth ||
    check.year !== lunarYear ||
    check.isLeap !== isLeap
  ) {
    return null;
  }
  return solar;
}

export function getTodayVietnam(now: Date = new Date()): SolarDate {
  const vnMs = now.getTime() + TZ * 3600_000;
  const d = new Date(vnMs);
  return { day: d.getUTCDate(), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function fmtDate(d: SolarDate): string {
  return `${d.year}${String(d.month).padStart(2, "0")}${String(d.day).padStart(2, "0")}`;
}

function fmtUtc(ms: number): string {
  const d = new Date(ms);
  return (
    String(d.getUTCFullYear()) +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0") +
    "T" +
    String(d.getUTCHours()).padStart(2, "0") +
    String(d.getUTCMinutes()).padStart(2, "0") +
    String(d.getUTCSeconds()).padStart(2, "0") +
    "Z"
  );
}

export interface ResolvedOccurrence {
  source: "user" | "holiday";
  event: StoredEvent;
  solar: SolarDate;
  lunar: LunarDate;
  daysUntil: number;
}

function expandEventList(
  events: StoredEvent[],
  source: "user" | "holiday",
  today: SolarDate,
  todayJd: number,
  endJd: number,
  yearsAhead: number
): ResolvedOccurrence[] {
  const results: ResolvedOccurrence[] = [];

  for (const evt of events) {
    if (!evt || typeof evt.title !== "string") continue;
    const repeat = evt.repeatYearly !== false;

    if (evt.calendarType === "solar") {
      const startY = repeat ? today.year : (evt.year ?? today.year);
      const endY = repeat ? today.year + yearsAhead : startY;
      for (let y = startY; y <= endY; y++) {
        const test = new Date(Date.UTC(y, evt.month - 1, evt.day));
        if (test.getUTCMonth() !== evt.month - 1 || test.getUTCDate() !== evt.day) continue;
        const jd = jdFromDate(evt.day, evt.month, y);
        if (jd < todayJd || jd > endJd) continue;
        const solar: SolarDate = { day: evt.day, month: evt.month, year: y };
        results.push({
          source,
          event: evt,
          solar,
          lunar: convertSolar2Lunar(solar.day, solar.month, solar.year),
          daysUntil: jd - todayJd,
        });
      }
    } else {
      const startLy = repeat ? today.year - 1 : (evt.year ?? today.year);
      const endLy = repeat ? today.year + yearsAhead + 1 : startLy;
      for (let ly = startLy; ly <= endLy; ly++) {
        let solar = convertLunar2Solar(evt.day, evt.month, ly, Boolean(evt.isLeapMonth));
        let effDay = evt.day;
        if (!solar && evt.day === 30 && evt.day30Policy !== "skip") {
          solar = convertLunar2Solar(29, evt.month, ly, Boolean(evt.isLeapMonth));
          effDay = 29;
        }
        if (!solar) continue;
        const jd = jdFromDate(solar.day, solar.month, solar.year);
        if (jd < todayJd || jd > endJd) continue;
        results.push({
          source,
          event: evt,
          solar,
          lunar: { day: effDay, month: evt.month, year: ly, isLeap: Boolean(evt.isLeapMonth) },
          daysUntil: jd - todayJd,
        });
      }
    }
  }

  return results;
}

/**
 * Merge user events + Vietnamese holidays chronologically.
 * When both fall on the exact same solar date, user events ALWAYS sort first.
 */
export function resolveUpcomingOccurrences(
  userEvents: StoredEvent[],
  now: Date = new Date(),
  yearsAhead: number = 2
): ResolvedOccurrence[] {
  const today = getTodayVietnam(now);
  const todayJd = jdFromDate(today.day, today.month, today.year);
  const endJd = todayJd + yearsAhead * 366;

  const holidayEvents: StoredEvent[] = VIETNAM_HOLIDAYS.map((h) => ({
    id: `holiday-${h.id}`,
    title: h.name,
    calendarType: h.calendarType,
    day: h.day,
    month: h.month,
    day30Policy: h.day30Policy ?? "last_day",
    repeatYearly: true,
  }));

  const merged = [
    ...expandEventList(userEvents, "user", today, todayJd, endJd, yearsAhead),
    ...expandEventList(holidayEvents, "holiday", today, todayJd, endJd, yearsAhead),
  ];

  merged.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    if (a.source !== b.source) return a.source === "user" ? -1 : 1;
    return a.event.title.localeCompare(b.event.title);
  });

  return merged;
}

/**
 * Build a live subscribed RFC 5545 .ics calendar feed for the iPhone Lock Screen Calendar Widget.
 * - Includes both user events and Vietnamese holidays.
 * - On same-day collisions, omits the holiday VEVENT and notes it inside the user event description
 *   so iPhone's "Up Next" Lock Screen Widget ALWAYS prioritizes the user's event.
 * - Omits VALARM so push notifications stay strictly controlled by the app's own reminder schedule.
 */
export function buildSubscribedIcsFeed(
  username: string,
  events: StoredEvent[],
  now: Date = new Date()
): string {
  const merged = resolveUpcomingOccurrences(events, now, 2);
  const dtstamp = fmtUtc(now.getTime());

  const userDateKeys = new Set<string>();
  const holidaysByDate = new Map<string, string[]>();
  for (const occ of merged) {
    const key = fmtDate(occ.solar);
    if (occ.source === "user") {
      userDateKeys.add(key);
    } else {
      const list = holidaysByDate.get(key) ?? [];
      list.push(occ.event.title);
      holidaysByDate.set(key, list);
    }
  }

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Am Lich Viet//Live Widget Feed//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:Âm Lịch Việt (@${escapeIcs(username)})`,
    "X-WR-TIMEZONE:Asia/Ho_Chi_Minh",
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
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

  for (const occ of merged) {
    const dateKey = fmtDate(occ.solar);
    // Guarantee user event wins on the Lock Screen Widget when overlapping a Vietnam holiday
    if (occ.source === "holiday" && userDateKeys.has(dateKey)) {
      continue;
    }

    const nextDay = jdToDate(jdFromDate(occ.solar.day, occ.solar.month, occ.solar.year) + 1);
    const lunarTag =
      occ.event.calendarType === "lunar"
        ? ` (${occ.lunar.day}/${occ.lunar.month}${occ.lunar.isLeap ? "N" : ""} ÂL)`
        : "";
    const summary = `${occ.event.title}${lunarTag}`;

    const sameDayHolidays = occ.source === "user" ? holidaysByDate.get(dateKey) : undefined;
    const descParts = [
      occ.event.calendarType === "lunar"
        ? `Âm lịch: ${occ.lunar.day}/${occ.lunar.month}/${occ.lunar.year}${occ.lunar.isLeap ? " (nhuận)" : ""}`
        : `Dương lịch: ${occ.solar.day}/${occ.solar.month}/${occ.solar.year}`,
      sameDayHolidays && sameDayHolidays.length > 0
        ? `Trùng ngày lễ VN: ${sameDayHolidays.join(", ")}`
        : "",
      occ.event.notes?.trim() ? `Ghi chú: ${occ.event.notes.trim()}` : "",
    ].filter(Boolean);

    lines.push(
      "BEGIN:VEVENT",
      `UID:am-lich-viet-live-${occ.event.id}-${dateKey}@amlichviet.local`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${dateKey}`,
      `DTEND;VALUE=DATE:${fmtDate(nextDay)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(descParts.join("\n"))}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function buildWidgetJson(
  username: string,
  events: StoredEvent[],
  now: Date = new Date()
) {
  const todaySolar = getTodayVietnam(now);
  const todayLunar = convertSolar2Lunar(todaySolar.day, todaySolar.month, todaySolar.year);
  const upcoming = resolveUpcomingOccurrences(events, now, 2);
  const next = upcoming[0] ?? null;

  return {
    username,
    todaySolar,
    todayLunar,
    nextEvent: next
      ? {
          source: next.source,
          title: next.event.title,
          calendarType: next.event.calendarType,
          solar: next.solar,
          lunar: next.lunar,
          daysUntil: next.daysUntil,
          shortText:
            next.daysUntil === 0
              ? `Hôm nay: ${next.event.title}`
              : `Còn ${next.daysUntil} ngày: ${next.event.title}`,
        }
      : null,
  };
}
