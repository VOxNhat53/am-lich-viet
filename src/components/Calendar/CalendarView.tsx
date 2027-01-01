import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react";
import {
  convertSolar2Lunar,
  formatLunarFull,
  formatLunarShort,
  formatSolarKey,
  getCanChiDay,
  getCanChiMonth,
  getCanChiYear,
  getTodayInVietnam,
  isSameSolarDate,
  type SolarDate,
} from "../../features/lunar/lunarEngine";
import { getHolidaysForSolarDate } from "../../features/holidays/vietnamHolidays";
import {
  getEventOccurrencesInRange,
  getEventsForSolarDate,
} from "../../features/events/eventOccurrences";
import { EVENT_CATEGORY_LABELS, type CalendarEvent } from "../../database/schema";
import { useEvents } from "../../hooks/useEvents";
import { EventFormModal } from "../EventCard/EventFormModal";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Monday = 0 ... Sunday = 6 */
function getMondayFirstWeekday(year: number, month: number, day: number): number {
  const jsDay = new Date(year, month - 1, day).getDay();
  return (jsDay + 6) % 7;
}

export function CalendarView() {
  const today = useMemo(() => getTodayInVietnam(), []);
  const [viewYear, setViewYear] = useState(today.year);
  const [viewMonth, setViewMonth] = useState(today.month);
  const [selectedDate, setSelectedDate] = useState<SolarDate>(today);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const { events } = useEvents();

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const leadingBlanks = getMondayFirstWeekday(viewYear, viewMonth, 1);

  const monthEventKeys = useMemo(() => {
    const fromSolar: SolarDate = { day: 1, month: viewMonth, year: viewYear };
    const toSolar: SolarDate = { day: daysInMonth, month: viewMonth, year: viewYear };
    const occs = getEventOccurrencesInRange(events, fromSolar, toSolar, today);
    return new Set(occs.map((o) => formatSolarKey(o.solar)));
  }, [events, viewYear, viewMonth, daysInMonth, today]);

  const cells = useMemo(() => {
    const list: Array<SolarDate | null> = [];
    for (let i = 0; i < leadingBlanks; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({ day: d, month: viewMonth, year: viewYear });
    }
    return list;
  }, [leadingBlanks, daysInMonth, viewMonth, viewYear]);

  const selectedLunar = useMemo(
    () => convertSolar2Lunar(selectedDate.day, selectedDate.month, selectedDate.year),
    [selectedDate]
  );

  const selectedHolidays = useMemo(
    () => getHolidaysForSolarDate(selectedDate),
    [selectedDate]
  );

  const selectedEvents = useMemo(
    () => getEventsForSolarDate(events, selectedDate, today),
    [events, selectedDate, today]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(today.year);
    setViewMonth(today.month);
    setSelectedDate(today);
  };

  const defaultNewEvent: Partial<CalendarEvent> = {
    calendarType: "lunar",
    day: selectedLunar.day,
    month: selectedLunar.month,
    isLeapMonth: selectedLunar.isLeap,
  };

  return (
    <div className="space-y-4">
      {/* Month Header */}
      <section className="bg-white rounded-2xl p-3.5 shadow-xs border border-[#26382F]/10">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Tháng trước"
            className="p-2 rounded-xl hover:bg-[#26382F]/5 active:bg-[#26382F]/10"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="text-center">
            <h2 className="text-base font-semibold text-[#26382F]">
              Tháng {viewMonth}, {viewYear}
            </h2>
            <button
              type="button"
              onClick={handleJumpToday}
              className="text-xs text-[#B83B2A] font-medium hover:underline"
            >
              Về hôm nay ({today.day}/{today.month})
            </button>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Tháng sau"
            className="p-2 rounded-xl hover:bg-[#26382F]/5 active:bg-[#26382F]/10"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Weekday headers */}
        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#1E2B24]/55 mb-1.5">
          {WEEKDAYS.map((wd, idx) => (
            <div key={wd} className={idx >= 5 ? "text-[#B83B2A]/80" : ""}>
              {wd}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`blank-${idx}`} className="h-12" />;
            }
            const lunar = convertSolar2Lunar(cell.day, cell.month, cell.year);
            const isToday = isSameSolarDate(cell, today);
            const isSelected = isSameSolarDate(cell, selectedDate);
            const holidays = getHolidaysForSolarDate(cell);
            const hasEvent = monthEventKeys.has(formatSolarKey(cell));
            const isSpecialLunar = lunar.day === 1 || lunar.day === 15;
            const isSunday = (idx % 7) === 6;

            return (
              <button
                key={formatSolarKey(cell)}
                type="button"
                onClick={() => setSelectedDate(cell)}
                className={`relative h-12 rounded-xl flex flex-col items-center justify-center transition-all ${
                  isSelected
                    ? "bg-[#26382F] text-[#F7F5EF] shadow-xs"
                    : isToday
                      ? "bg-[#26382F]/10 text-[#26382F] ring-1 ring-[#26382F]/40"
                      : "hover:bg-[#26382F]/5"
                }`}
              >
                <span
                  className={`text-sm font-semibold leading-none ${
                    !isSelected && (isSunday || holidays.some((h) => h.isPublicHoliday))
                      ? "text-[#B83B2A]"
                      : ""
                  }`}
                >
                  {cell.day}
                </span>
                <span
                  className={`text-[10px] mt-0.5 leading-none ${
                    isSelected
                      ? "text-[#D9C9A3]"
                      : isSpecialLunar
                        ? "text-[#B83B2A] font-semibold"
                        : "text-[#1E2B24]/50"
                  }`}
                >
                  {formatLunarShort(lunar)}
                </span>
                {(hasEvent || holidays.length > 0) && (
                  <span className="absolute bottom-1 flex gap-0.5">
                    {hasEvent && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? "bg-[#F7F5EF]" : "bg-[#26382F]"
                        }`}
                      />
                    )}
                    {holidays.length > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? "bg-[#D9C9A3]" : "bg-[#B83B2A]"
                        }`}
                      />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Day Detail Card */}
      <section className="bg-white rounded-2xl p-4 shadow-xs border border-[#26382F]/10 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#1E2B24]/55">
              Dương lịch
            </p>
            <h3 className="text-xl font-bold text-[#26382F]">
              {selectedDate.day}/{selectedDate.month}/{selectedDate.year}
            </h3>
            <p className="text-sm font-medium text-[#B83B2A] mt-0.5">
              {formatLunarFull(selectedLunar)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-medium active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            Thêm sự kiện
          </button>
        </div>

        {/* Can Chi metadata */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#26382F]/10 text-center">
          <div className="bg-[#F7F5EF] rounded-xl py-2 px-1">
            <p className="text-[10px] text-[#1E2B24]/55">Ngày</p>
            <p className="text-xs font-semibold text-[#26382F]">
              {getCanChiDay(selectedDate.day, selectedDate.month, selectedDate.year)}
            </p>
          </div>
          <div className="bg-[#F7F5EF] rounded-xl py-2 px-1">
            <p className="text-[10px] text-[#1E2B24]/55">Tháng</p>
            <p className="text-xs font-semibold text-[#26382F]">
              {getCanChiMonth(selectedLunar.month, selectedLunar.year)}
            </p>
          </div>
          <div className="bg-[#F7F5EF] rounded-xl py-2 px-1">
            <p className="text-[10px] text-[#1E2B24]/55">Năm</p>
            <p className="text-xs font-semibold text-[#26382F]">
              {getCanChiYear(selectedLunar.year)}
            </p>
          </div>
        </div>

        {/* Holidays on selected date */}
        {selectedHolidays.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {selectedHolidays.map((h) => (
              <div
                key={h.id}
                className="flex items-center gap-2 text-sm px-3 py-2 rounded-xl bg-[#B83B2A]/8 text-[#B83B2A] font-medium"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{h.name}</span>
              </div>
            ))}
          </div>
        )}

        {/* Personal events on selected date */}
        {selectedEvents.length > 0 ? (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-[#1E2B24]/60 uppercase">
              Sự kiện của bạn
            </p>
            {selectedEvents.map((occ) => (
              <div
                key={occ.event.id}
                className="p-3 rounded-xl bg-[#F7F5EF] border border-[#26382F]/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-[#26382F]">
                    {occ.event.title}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#26382F]/10 text-[#26382F]">
                    {EVENT_CATEGORY_LABELS[occ.event.category]}
                  </span>
                </div>
                {occ.adjustedFromDay30 && (
                  <p className="text-[11px] text-[#B83B2A] mt-1">
                    Chuyển từ ngày 30 sang 29 do tháng âm thiếu
                  </p>
                )}
                {occ.event.notes && (
                  <p className="text-xs text-[#1E2B24]/70 mt-1">{occ.event.notes}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          selectedHolidays.length === 0 && (
            <p className="text-xs text-[#1E2B24]/50 text-center py-1">
              Không có ngày lễ hay sự kiện nào trong ngày này.
            </p>
          )
        )}
      </section>

      {isModalOpen && (
        <EventFormModal
          initialData={defaultNewEvent}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  );
}
