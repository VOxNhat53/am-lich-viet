import { useMemo } from "react";
import { BellRing, CalendarClock, Download } from "lucide-react";
import { useEvents } from "../../hooks/useEvents";
import {
  addDaysToSolar,
  formatLunarFull,
  getTodayInVietnam,
} from "../../features/lunar/lunarEngine";
import {
  getEventOccurrencesInRange,
  getUpcomingReminders,
} from "../../features/events/eventOccurrences";
import { downloadIcsFile, generateIcsContent } from "../../features/ics/icsExport";

export function RemindersPage() {
  const { events } = useEvents();
  const today = useMemo(() => getTodayInVietnam(), []);

  const upcomingOccurrences = useMemo(() => {
    const end = addDaysToSolar(today, 365);
    return getEventOccurrencesInRange(events, today, end, today);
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
          <h2 className="text-lg font-bold text-[#26382F]">Lịch nhắc 12 tháng tới</h2>
          <p className="text-xs text-[#1E2B24]/60">
            Tự động quy đổi ngày âm sang ngày dương thực tế (UTC+7)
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

      {upcomingOccurrences.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#26382F]/10 space-y-2">
          <BellRing className="w-8 h-8 mx-auto text-[#26382F]/40" />
          <p className="text-sm font-medium text-[#26382F]">Chưa có lịch nhắc sắp tới</p>
          <p className="text-xs text-[#1E2B24]/60">
            Hãy thêm sự kiện ở mục Sự kiện để hệ thống tính toán các mốc nhắc nhở.
          </p>
        </div>
      ) : (
        <>
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1E2B24]/55">
              Sự kiện sắp tới ({upcomingOccurrences.length})
            </h3>
            {upcomingOccurrences.map((occ) => (
              <div
                key={`${occ.event.id}-${occ.solar.year}-${occ.solar.month}-${occ.solar.day}`}
                className="bg-white rounded-2xl p-3.5 border border-[#26382F]/10 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-[#26382F] truncate">
                    {occ.event.title}
                  </p>
                  <p className="text-xs text-[#1E2B24]/70 mt-0.5">
                    Dương lịch:{" "}
                    <strong>
                      {occ.solar.day}/{occ.solar.month}/{occ.solar.year}
                    </strong>
                  </p>
                  <p className="text-[11px] text-[#B83B2A]">
                    {formatLunarFull(occ.lunar)}
                    {occ.adjustedFromDay30 && " (chuyển từ ngày 30)"}
                  </p>
                </div>
                <span
                  className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full ${
                    occ.daysUntil <= 3
                      ? "bg-[#B83B2A]/12 text-[#B83B2A]"
                      : "bg-[#26382F]/8 text-[#26382F]"
                  }`}
                >
                  {occ.daysUntil === 0 ? "Hôm nay" : `Còn ${occ.daysUntil} ngày`}
                </span>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1E2B24]/55 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" />
              Các mốc giờ nhắc đã tính ({upcomingReminders.length})
            </h3>
            <div className="bg-white rounded-2xl divide-y divide-[#26382F]/8 border border-[#26382F]/10">
              {upcomingReminders.slice(0, 15).map((rem) => (
                <div key={rem.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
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
        </>
      )}
    </div>
  );
}
