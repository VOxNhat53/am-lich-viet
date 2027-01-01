import test from "node:test";
import assert from "node:assert/strict";
import {
  convertSolar2Lunar,
  convertLunar2Solar,
  getLunarMonthLength,
  getLeapMonthOfLunarYear,
  resolveLunarDateInYear,
  getCanChiYear,
  addDaysToSolar,
} from "../lunarEngine.ts";

test("Tết Nguyên Đán dates match Vietnamese UTC+7 calendar", () => {
  // Tết Giáp Thìn 2024: 10/02/2024
  assert.deepEqual(convertSolar2Lunar(10, 2, 2024), {
    day: 1,
    month: 1,
    year: 2024,
    isLeap: false,
  });
  // Tết Ất Tỵ 2025: 29/01/2025
  assert.deepEqual(convertSolar2Lunar(29, 1, 2025), {
    day: 1,
    month: 1,
    year: 2025,
    isLeap: false,
  });
  // Tết Bính Ngọ 2026: 17/02/2026
  assert.deepEqual(convertSolar2Lunar(17, 2, 2026), {
    day: 1,
    month: 1,
    year: 2026,
    isLeap: false,
  });
  // Tết Đinh Mùi 2027: 06/02/2027
  assert.deepEqual(convertSolar2Lunar(6, 2, 2027), {
    day: 1,
    month: 1,
    year: 2027,
    isLeap: false,
  });
});

test("Leap month handling in 2025 (nhuận tháng 6)", () => {
  assert.equal(getLeapMonthOfLunarYear(2025), 6);
  const leap1 = convertLunar2Solar(1, 6, 2025, true);
  assert.deepEqual(leap1, { day: 25, month: 7, year: 2025 });
  assert.deepEqual(convertSolar2Lunar(25, 7, 2025), {
    day: 1,
    month: 6,
    year: 2025,
    isLeap: true,
  });
  // Non-leap month returns null if isLeap=true
  assert.equal(convertLunar2Solar(1, 5, 2025, true), null);
});

test("Day 30 policy explicitly respects last_day vs skip", () => {
  // Tháng Chạp năm Giáp Thìn 2024 (tức cuối năm 2024 ÂL, tháng 1/2025 DL) là tháng thiếu 29 ngày (không có 30 Tết)
  assert.equal(getLunarMonthLength(12, 2024, false), 29);
  assert.equal(convertLunar2Solar(30, 12, 2024, false), null);

  const lastDay = resolveLunarDateInYear(30, 12, 2024, { day30Policy: "last_day" });
  assert.ok(lastDay);
  assert.equal(lastDay.adjustedFromDay30, true);
  assert.equal(lastDay.lunar.day, 29);
  assert.deepEqual(lastDay.solar, { day: 28, month: 1, year: 2025 });

  const skipped = resolveLunarDateInYear(30, 12, 2024, { day30Policy: "skip" });
  assert.equal(skipped, null);
});

test("Can Chi year calculation", () => {
  assert.equal(getCanChiYear(2024), "Giáp Thìn");
  assert.equal(getCanChiYear(2025), "Ất Tỵ");
  assert.equal(getCanChiYear(2026), "Bính Ngọ");
  assert.equal(getCanChiYear(2027), "Đinh Mùi");
});

test("Round-trip solar -> lunar -> solar across all days of 2025-2026", () => {
  let current = { day: 1, month: 1, year: 2025 };
  for (let i = 0; i < 730; i++) {
    const lunar = convertSolar2Lunar(current.day, current.month, current.year);
    const back = convertLunar2Solar(lunar.day, lunar.month, lunar.year, lunar.isLeap);
    assert.deepEqual(back, current);
    current = addDaysToSolar(current, 1);
  }
});
