import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarPlus, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { db } from "../../database/db";
import { schedulePushSyncAfterMutation } from "../../features/push/pushService";
import {
  EVENT_CATEGORY_LABELS,
  type CalendarEvent,
  type EventCategory,
} from "../../database/schema";
import { useEvents } from "../../hooks/useEvents";
import {
  addDaysToSolar,
  getTodayInVietnam,
} from "../../features/lunar/lunarEngine";
import { getSingleEventOccurrencesInRange } from "../../features/events/eventOccurrences";
import { downloadIcsFile, generateIcsContent } from "../../features/ics/icsExport";
import { EventFormModal } from "./EventFormModal";

export function EventsPage() {
  const { events, loading } = useEvents();
  const [searchParams] = useSearchParams();
  const highlightedRef = searchParams.get("ref");

  const [filter, setFilter] = useState<"all" | EventCategory>("all");
  const [editing, setEditing] = useState<CalendarEvent | undefined>(undefined);
  const [isCreating, setIsCreating] = useState(false);

  const today = useMemo(() => getTodayInVietnam(), []);
  const nextYear = useMemo(() => addDaysToSolar(today, 370), [today]);

  const filtered = useMemo(() => {
    if (filter === "all") return events;
    return events.filter((e) => e.category === filter);
  }, [events, filter]);

  const handleDelete = async (evt: CalendarEvent) => {
    if (!window.confirm(`Xóa sự kiện "${evt.title}"?`)) return;
    await db.events.delete(evt.id);
    schedulePushSyncAfterMutation();
  };

  const handleExportSingleIcs = (evt: CalendarEvent) => {
    const content = generateIcsContent({
      mode: "single",
      events,
      singleEventId: evt.id,
      yearsAhead: 3,
    });
    const safeName = evt.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    downloadIcsFile(content, `am-lich-viet-${safeName || "su-kien"}.ics`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#26382F]">Sự kiện cá nhân</h2>
          <p className="text-xs text-[#1E2B24]/60">
            Ngày giỗ, sinh nhật & ghi nhớ lưu cục bộ trong IndexedDB
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Thêm mới
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["all", "gio", "sinh_nhat", "le", "khac"] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              filter === cat
                ? "bg-[#26382F] text-white"
                : "bg-white text-[#1E2B24]/70 border border-[#26382F]/10"
            }`}
          >
            {cat === "all" ? `Tất cả (${events.length})` : EVENT_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-center text-[#1E2B24]/55 py-8">Đang tải dữ liệu...</p>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#26382F]/10 space-y-2">
          <CalendarPlus className="w-8 h-8 mx-auto text-[#26382F]/40" />
          <p className="text-sm font-medium text-[#26382F]">Chưa có sự kiện nào</p>
          <p className="text-xs text-[#1E2B24]/60">
            Thêm ngày giỗ âm lịch hoặc sinh nhật để ứng dụng tự quy đổi ngày dương hằng năm.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((evt) => {
            const nextOcc = getSingleEventOccurrencesInRange(evt, today, nextYear, today)[0];
            const isHighlighted = highlightedRef === evt.id;

            return (
              <article
                key={evt.id}
                className={`bg-white rounded-2xl p-4 border shadow-xs space-y-2 ${
                  isHighlighted
                    ? "border-[#B83B2A] ring-2 ring-[#B83B2A]/25"
                    : "border-[#26382F]/10"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-sm text-[#26382F]">
                        {evt.title}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#26382F]/10 text-[#26382F] font-medium">
                        {EVENT_CATEGORY_LABELS[evt.category]}
                      </span>
                    </div>
                    <p className="text-xs text-[#B83B2A] font-medium mt-0.5">
                      {evt.day}/{evt.month}
                      {evt.year ? `/${evt.year}` : ""}{" "}
                      {evt.calendarType === "lunar"
                        ? evt.isLeapMonth
                          ? "Âm lịch (tháng nhuận)"
                          : "Âm lịch"
                        : "Dương lịch"}
                      {evt.repeatYearly ? " · Hằng năm" : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleExportSingleIcs(evt)}
                      title="Xuất file .ics cho sự kiện này"
                      className="p-2 rounded-lg text-[#26382F]/70 hover:bg-[#26382F]/8"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(evt)}
                      title="Sửa"
                      className="p-2 rounded-lg text-[#26382F]/70 hover:bg-[#26382F]/8"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(evt)}
                      title="Xóa"
                      className="p-2 rounded-lg text-[#B83B2A]/80 hover:bg-[#B83B2A]/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {nextOcc && (
                  <div className="text-xs bg-[#F7F5EF] rounded-xl px-3 py-2 flex items-center justify-between">
                    <span>
                      Lần tới:{" "}
                      <strong>
                        {nextOcc.solar.day}/{nextOcc.solar.month}/{nextOcc.solar.year} DL
                      </strong>
                      {nextOcc.adjustedFromDay30 && " (từ ngày 30→29 ÂL)"}
                    </span>
                    <span className="font-semibold text-[#26382F]">
                      {nextOcc.daysUntil === 0
                        ? "Hôm nay"
                        : `Còn ${nextOcc.daysUntil} ngày`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-[#1E2B24]/60">
                  <span>
                    Nhắc lúc {evt.remindTime} (trước{" "}
                    {evt.remindDaysBefore.join(", ")} ngày)
                  </span>
                </div>

                {evt.notes && (
                  <p className="text-xs text-[#1E2B24]/70 border-t border-[#26382F]/8 pt-2">
                    {evt.notes}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {(isCreating || editing) && (
        <EventFormModal
          existing={editing}
          onClose={() => {
            setIsCreating(false);
            setEditing(undefined);
          }}
        />
      )}
    </div>
  );
}
