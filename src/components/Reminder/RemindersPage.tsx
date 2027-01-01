import { useMemo } from "react";
import { CalendarClock, Download, Sparkles } from "lucide-react";
import { useEvents } from "../../hooks/useEvents";
import {
  addDaysToSolar,
  convertSolar2Lunar,
  diffSolarDays,
  formatLunarFull,
  getTodayInVietnam,
  type LunarDate,
  type SolarDate,
} from "../../features/lunar/lunarEngine";
import { getHolidaysInSolarYear } from "../../features/holidays/vietnamHolidays";
import {
  getEventOccurrencesInRange,
  getUpcomingReminders,
} from "../../features/events/eventOccurrences";
import { downloadIcsFile, generateIcsContent } from "../../features/ics/icsExport";

interface MergedUpcomingItem {
  key: string;
  source: "user" | "holiday";
  title: string;
  solar: SolarDate;
  lunar: LunarDate;
  daysUntil: number;
  adjustedFromDay30?: boolean;
}

export function RemindersPage() {
  const { events } = useEvents();
  const today = useMemo(() => getTodayInVietnam(), []);

  const upcomingItems = useMemo<MergedUpcomingItem[]>(() => {
    const end = addDaysToSolar(today, 365);
    const userOccs = getEventOccurrencesInRange(events, today, end, today).map((occ) => ({
      key: `u-${occ.event.id}-${occ.solar.year}-${occ.solar.month}-${occ.solar.day}`,
      source: "user" as const,
      title: occ.event.title,
      solar: occ.solar,
      lunar: occ.lunar,
      daysUntil: occ.daysUntil,
      adjustedFromDay30: occ.adjustedFromDay30,
    }));

    const holidayOccs: MergedUpcomingItem[] = [];
    for (const y of [today.year, today.year + 1]) {
      for (const h of getHolidaysInSolarYear(y)) {
        const daysUntil = diffSolarDays(today, h.solar);
        if (daysUntil < 0 || daysUntil > 365) continue;
        holidayOccs.push({
          key: `h-${h.holiday.id}-${h.solar.year}-${h.solar.month}-${h.solar.day}`,
          source: "holiday",
          title: h.holiday.name,
          solar: h.solar,
          lunar: convertSolar2Lunar(h.solar.day, h.solar.month, h.solar.year),
          daysUntil,
        });
      }
    }

    const merged = [...userOccs, ...holidayOccs];
    merged.sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      // Same day: user personal event ALWAYS comes before Vietnamese holiday
      if (a.source !== b.source) return a.source === "user" ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
    return merged;
  }, [events, today]);

  const upcomingReminders = useMemo(
    () => getUpcomingReminders(events, 12),
    [events]
  );

  const handleExportRemindersIcs = () => {
    const content = generateIcsContent({
      mode: "reminders",
      events,
      yearsAhead: 2,
    });
    downloadIcsFile(content, "am-lich-viet-lich-nhac.ics");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#26382F]">Sự kiện & Nhắc nhở</h2>
          <p className="text-xs text-[#1E2B24]/60">
            Gộp ngày lễ VN & sự kiện cá nhân (ưu tiên sự kiện của bạn khi trùng ngày)
          </p>
        </div>
        {events.length > 0 && (
          <button
            type="button"
            onClick={handleExportRemindersIcs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-medium shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất .ics
          </button>
        )}
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1E2B24]/55">
          Sự kiện & Ngày lễ sắp tới ({upcomingItems.length})
        </h3>
        {upcomingItems.slice(0, 25).map((item) => (
          <div
            key={item.key}
            className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
              item.source === "user"
                ? "bg-white border-[#26382F]/20 shadow-xs"
                : "bg-white/75 border-[#26382F]/10"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {item.source === "holiday" && (
                  <Sparkles className="w-3.5 h-3.5 text-[#B83B2A] shrink-0" />
                )}
                <p className="font-semibold text-sm text-[#26382F] truncate">
                  {item.title}
                </p>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                    item.source === "user"
                      ? "bg-[#26382F]/10 text-[#26382F]"
                      : "bg-[#B83B2A]/10 text-[#B83B2A]"
                  }`}
                >
                  {item.source === "user" ? "Của bạn" : "Ngày lễ VN"}
                </span>
              </div>
              <p className="text-xs text-[#1E2B24]/70 mt-0.5">
                Dương lịch:{" "}
                <strong>
                  {item.solar.day}/{item.solar.month}/{item.solar.year}
                </strong>
              </p>
              <p className="text-[11px] text-[#B83B2A]">
                {formatLunarFull(item.lunar)}
                {item.adjustedFromDay30 && " (chuyển từ ngày 30)"}
              </p>
            </div>
            <span
              className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full ${
                item.daysUntil <= 3
                  ? "bg-[#B83B2A]/12 text-[#B83B2A]"
                  : "bg-[#26382F]/8 text-[#26382F]"
              }`}
            >
              {item.daysUntil === 0 ? "Hôm nay" : `Còn ${item.daysUntil} ngày`}
            </span>
          </div>
        ))}
      </section>

      {upcomingReminders.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1E2B24]/55 flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5" />
            Lịch gửi thông báo nhắc nhở ({upcomingReminders.length})
          </h3>
          <div className="bg-white rounded-2xl divide-y divide-[#26382F]/8 border border-[#26382F]/10">
            {upcomingReminders.slice(0, 15).map((rem) => (
              <div
                key={rem.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#26382F] truncate">
                    {rem.eventTitle}
                  </p>
                  <p className="text-[11px] text-[#1E2B24]/60">
                    {rem.daysBefore === 0
                      ? "Nhắc đúng ngày"
                      : `Nhắc trước ${rem.daysBefore} ngày`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-semibold text-[#26382F]">
                    {rem.remindSolar.day}/{rem.remindSolar.month}/{rem.remindSolar.year}
                  </p>
                  <p className="text-[11px] text-[#1E2B24]/55">{rem.remindTime} UTC+7</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
