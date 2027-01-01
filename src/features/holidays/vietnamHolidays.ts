import {
  convertSolar2Lunar,
  resolveLunarDateInYear,
  type SolarDate,
} from "../lunar/lunarEngine.ts";

export interface VietnamHoliday {
  id: string;
  name: string;
  calendarType: "solar" | "lunar";
  day: number;
  month: number;
  isPublicHoliday: boolean;
  day30Policy?: "last_day" | "skip";
}

export const VIETNAM_HOLIDAYS: readonly VietnamHoliday[] = [
  // Solar holidays
  { id: "dl-tet-duong", name: "Tết Dương lịch", calendarType: "solar", day: 1, month: 1, isPublicHoliday: true },
  { id: "dl-valentine", name: "Lễ Tình nhân", calendarType: "solar", day: 14, month: 2, isPublicHoliday: false },
  { id: "dl-quoc-te-phu-nu", name: "Quốc tế Phụ nữ", calendarType: "solar", day: 8, month: 3, isPublicHoliday: false },
  { id: "dl-giai-phong", name: "Ngày Giải phóng miền Nam", calendarType: "solar", day: 30, month: 4, isPublicHoliday: true },
  { id: "dl-lao-dong", name: "Quốc tế Lao động", calendarType: "solar", day: 1, month: 5, isPublicHoliday: true },
  { id: "dl-quoc-te-thieu-nhi", name: "Quốc tế Thiếu nhi", calendarType: "solar", day: 1, month: 6, isPublicHoliday: false },
  { id: "dl-quoc-khanh", name: "Quốc khánh Việt Nam", calendarType: "solar", day: 2, month: 9, isPublicHoliday: true },
  { id: "dl-phu-nu-vn", name: "Ngày Phụ nữ Việt Nam", calendarType: "solar", day: 20, month: 10, isPublicHoliday: false },
  { id: "dl-nha-giao-vn", name: "Ngày Nhà giáo Việt Nam", calendarType: "solar", day: 20, month: 11, isPublicHoliday: false },
  { id: "dl-giang-sinh", name: "Lễ Giáng sinh", calendarType: "solar", day: 25, month: 12, isPublicHoliday: false },

  // Lunar holidays
  { id: "al-tet-1", name: "Mùng 1 Tết Nguyên Đán", calendarType: "lunar", day: 1, month: 1, isPublicHoliday: true },
  { id: "al-tet-2", name: "Mùng 2 Tết Nguyên Đán", calendarType: "lunar", day: 2, month: 1, isPublicHoliday: true },
  { id: "al-tet-3", name: "Mùng 3 Tết Nguyên Đán", calendarType: "lunar", day: 3, month: 1, isPublicHoliday: true },
  { id: "al-ram-thang-gieng", name: "Tết Nguyên Tiêu (Rằm tháng Giêng)", calendarType: "lunar", day: 15, month: 1, isPublicHoliday: false },
  { id: "al-han-thuc", name: "Tết Hàn Thực", calendarType: "lunar", day: 3, month: 3, isPublicHoliday: false },
  { id: "al-gio-to", name: "Giỗ Tổ Hùng Vương", calendarType: "lunar", day: 10, month: 3, isPublicHoliday: true },
  { id: "al-phat-dan", name: "Lễ Phật Đản", calendarType: "lunar", day: 15, month: 4, isPublicHoliday: false },
  { id: "al-doan-ngo", name: "Tết Đoan Ngọ", calendarType: "lunar", day: 5, month: 5, isPublicHoliday: false },
  { id: "al-vu-lan", name: "Lễ Vu Lan (Rằm tháng 7)", calendarType: "lunar", day: 15, month: 7, isPublicHoliday: false },
  { id: "al-trung-thu", name: "Tết Trung Thu", calendarType: "lunar", day: 15, month: 8, isPublicHoliday: false },
  { id: "al-ong-tao", name: "Ông Công Ông Táo", calendarType: "lunar", day: 23, month: 12, isPublicHoliday: false },
  { id: "al-tat-nien", name: "Giao thừa / Tất niên", calendarType: "lunar", day: 30, month: 12, isPublicHoliday: false, day30Policy: "last_day" },
];

export interface HolidayOccurrence {
  holiday: VietnamHoliday;
  solar: SolarDate;
}

/**
 * Get all Vietnamese holidays falling on a specific solar date.
 */
export function getHolidaysForSolarDate(solar: SolarDate): VietnamHoliday[] {
  const lunar = convertSolar2Lunar(solar.day, solar.month, solar.year);
  const matches: VietnamHoliday[] = [];

  for (const h of VIETNAM_HOLIDAYS) {
    if (h.calendarType === "solar") {
      if (h.day === solar.day && h.month === solar.month) {
        matches.push(h);
      }
    } else if (!lunar.isLeap) {
      if (h.day === lunar.day && h.month === lunar.month) {
        matches.push(h);
      } else if (h.day === 30 && h.day30Policy === "last_day" && lunar.month === h.month && lunar.day === 29) {
        const resolved = resolveLunarDateInYear(30, h.month, lunar.year, { day30Policy: "last_day" });
        if (resolved?.adjustedFromDay30 && resolved.solar.day === solar.day && resolved.solar.month === solar.month) {
          matches.push(h);
        }
      }
    }
  }

  return matches;
}

/**
 * Get all Vietnamese holiday occurrences for a given solar year.
 */
export function getHolidaysInSolarYear(solarYear: number): HolidayOccurrence[] {
  const results: HolidayOccurrence[] = [];

  for (const h of VIETNAM_HOLIDAYS) {
    if (h.calendarType === "solar") {
      results.push({
        holiday: h,
        solar: { day: h.day, month: h.month, year: solarYear },
      });
    } else {
      // A solar year can overlap with lunarYear - 1 (e.g. tháng Chạp) and lunarYear
      for (const candidateLunarYear of [solarYear - 1, solarYear]) {
        const resolved = resolveLunarDateInYear(h.day, h.month, candidateLunarYear, {
          day30Policy: h.day30Policy ?? "last_day",
        });
        if (resolved && resolved.solar.year === solarYear) {
          results.push({ holiday: h, solar: resolved.solar });
        }
      }
    }
  }

  return results;
}
