/**
 * Vietnamese Lunar Calendar Engine — Hồ Ngọc Đức algorithm, fixed UTC+7 (Asia/Ho_Chi_Minh).
 * Reference: Astronomical Algorithms by Jean Meeus (1998), adapted for Vietnam time zone (UTC+7).
 */

export const VIETNAM_TIMEZONE = "Asia/Ho_Chi_Minh";
export const VIETNAM_UTC_OFFSET = 7;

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

export type Day30Policy = "last_day" | "skip";

export interface ResolvedLunarDate {
  solar: SolarDate;
  lunar: LunarDate;
  adjustedFromDay30: boolean;
}

const PI = Math.PI;

const CAN = [
  "Giáp",
  "Ất",
  "Bính",
  "Đinh",
  "Mậu",
  "Kỷ",
  "Canh",
  "Tân",
  "Nhâm",
  "Quý",
] as const;

const CHI = [
  "Tý",
  "Sửu",
  "Dần",
  "Mão",
  "Thìn",
  "Tỵ",
  "Ngọ",
  "Mùi",
  "Thân",
  "Dậu",
  "Tuất",
  "Hợi",
] as const;

function INT(d: number): number {
  return Math.floor(d);
}

/**
 * Compute the (integral) Julian day number of day dd/mm/yyyy (Gregorian/Julian).
 */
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

/**
 * Convert a Julian day number to day/month/year.
 */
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

/**
 * Compute the time of the k-th new moon after the new moon of 1/1/1900 13:52 UCT
 * (measured as the number of days since 1/1/4713 BC noon UCT).
 */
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
  let deltat: number;
  if (T < -11) {
    deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
  } else {
    deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
  }
  return Jd1 + C1 - deltat;
}

/**
 * Compute the longitude of the sun at any time (radians).
 */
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

/**
 * Compute sun position at midnight of the day with the given Julian day number (0..11).
 */
function getSunLongitude(dayNumber: number, timeZone: number): number {
  return INT((sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
}

/**
 * Compute the day of the k-th new moon in the given time zone.
 */
function getNewMoonDay(k: number, timeZone: number): number {
  return INT(newMoon(k) + 0.5 + timeZone / 24);
}

/**
 * Find the day that starts the lunar month 11 of the given year for the given time zone.
 */
function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

/**
 * Find the index of the leap month after the month starting on the day a11.
 */
function getLeapMonthOffset(a11: number, timeZone: number): number {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

/**
 * Convert solar date (dd/mm/yyyy) to Vietnamese lunar date (UTC+7 by default).
 */
export function convertSolar2Lunar(
  dd: number,
  mm: number,
  yy: number,
  timeZone: number = VIETNAM_UTC_OFFSET
): LunarDate {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        lunarLeap = true;
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth -= 12;
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1;
  }
  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeap: lunarLeap,
  };
}

/**
 * Convert a Vietnamese lunar date to solar date (UTC+7 by default).
 * Returns null if the requested lunar date does not exist (e.g. day 30 in a 29-day month,
 * or isLeap=true when that month is not a leap month).
 */
export function convertLunar2Solar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  isLeap: boolean = false,
  timeZone: number = VIETNAM_UTC_OFFSET
): SolarDate | null {
  if (lunarDay < 1 || lunarDay > 30 || lunarMonth < 1 || lunarMonth > 12) {
    return null;
  }
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) {
    off += 12;
  }
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) {
      leapMonth += 12;
    }
    if (isLeap && lunarMonth !== leapMonth) {
      return null;
    } else if (isLeap || off >= leapOff) {
      off += 1;
    }
  } else if (isLeap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off, timeZone);
  const solar = jdToDate(monthStart + lunarDay - 1);

  // Verify round-trip so invalid day 30 in a 29-day month returns null instead of rolling into next month
  const check = convertSolar2Lunar(solar.day, solar.month, solar.year, timeZone);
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

/**
 * Get the number of days (29 or 30) in a specific lunar month.
 * Returns null if isLeap=true for a non-leap month.
 */
export function getLunarMonthLength(
  lunarMonth: number,
  lunarYear: number,
  isLeap: boolean = false,
  timeZone: number = VIETNAM_UTC_OFFSET
): 29 | 30 | null {
  if (!convertLunar2Solar(1, lunarMonth, lunarYear, isLeap, timeZone)) {
    return null;
  }
  return convertLunar2Solar(30, lunarMonth, lunarYear, isLeap, timeZone) ? 30 : 29;
}

/**
 * Get the leap month number (1..12) of a lunar year, or null if not a leap year.
 */
export function getLeapMonthOfLunarYear(
  lunarYear: number,
  timeZone: number = VIETNAM_UTC_OFFSET
): number | null {
  for (let m = 1; m <= 12; m++) {
    if (convertLunar2Solar(1, m, lunarYear, true, timeZone)) {
      return m;
    }
  }
  return null;
}

/**
 * Resolve a recurring lunar date in a given lunar year, explicitly honoring the day-30 policy.
 * Never silently shifts day 30 to day 29 without policy === "last_day".
 */
export function resolveLunarDateInYear(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  options: {
    isLeapMonth?: boolean;
    day30Policy?: Day30Policy;
    timeZone?: number;
  } = {}
): ResolvedLunarDate | null {
  const {
    isLeapMonth = false,
    day30Policy = "last_day",
    timeZone = VIETNAM_UTC_OFFSET,
  } = options;

  const exact = convertLunar2Solar(
    lunarDay,
    lunarMonth,
    lunarYear,
    isLeapMonth,
    timeZone
  );
  if (exact) {
    return {
      solar: exact,
      lunar: { day: lunarDay, month: lunarMonth, year: lunarYear, isLeap: isLeapMonth },
      adjustedFromDay30: false,
    };
  }

  if (lunarDay === 30) {
    if (day30Policy === "skip") {
      return null;
    }
    const day29 = convertLunar2Solar(
      29,
      lunarMonth,
      lunarYear,
      isLeapMonth,
      timeZone
    );
    if (day29) {
      return {
        solar: day29,
        lunar: { day: 29, month: lunarMonth, year: lunarYear, isLeap: isLeapMonth },
        adjustedFromDay30: true,
      };
    }
  }

  return null;
}

export function getCanChiYear(lunarYear: number): string {
  const can = CAN[(lunarYear + 6) % 10];
  const chi = CHI[(lunarYear + 8) % 12];
  return `${can} ${chi}`;
}

export function getCanChiMonth(lunarMonth: number, lunarYear: number): string {
  const can = CAN[(lunarYear * 12 + lunarMonth + 3) % 10];
  const chi = CHI[(lunarMonth + 1) % 12];
  return `${can} ${chi}`;
}

export function getCanChiDay(dd: number, mm: number, yy: number): string {
  const jd = jdFromDate(dd, mm, yy);
  const can = CAN[(jd + 9) % 10];
  const chi = CHI[(jd + 1) % 12];
  return `${can} ${chi}`;
}

/**
 * Get current date in Vietnam (Asia/Ho_Chi_Minh, UTC+7), independent of device timezone.
 */
export function getTodayInVietnam(now: Date = new Date()): SolarDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return { day, month, year };
}

export function formatSolarKey(d: SolarDate): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

export function formatLunarShort(lunar: LunarDate): string {
  const leapSuffix = lunar.isLeap ? "N" : "";
  if (lunar.day === 1) {
    return `${lunar.day}/${lunar.month}${leapSuffix}`;
  }
  return `${lunar.day}`;
}

export function formatLunarFull(lunar: LunarDate): string {
  const monthName =
    lunar.month === 1
      ? "tháng Giêng"
      : lunar.month === 12
        ? "tháng Chạp"
        : `tháng ${lunar.month}`;
  const leapText = lunar.isLeap ? " (nhuận)" : "";
  return `Ngày ${lunar.day} ${monthName}${leapText} năm ${getCanChiYear(lunar.year)}`;
}

export function isSameSolarDate(a: SolarDate, b: SolarDate): boolean {
  return a.day === b.day && a.month === b.month && a.year === b.year;
}

export function addDaysToSolar(date: SolarDate, deltaDays: number): SolarDate {
  const jd = jdFromDate(date.day, date.month, date.year);
  return jdToDate(jd + deltaDays);
}

export function diffSolarDays(from: SolarDate, to: SolarDate): number {
  return jdFromDate(to.day, to.month, to.year) - jdFromDate(from.day, from.month, from.year);
}
