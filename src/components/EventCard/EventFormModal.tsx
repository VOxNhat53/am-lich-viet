import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { createEventId, db } from "../../database/db";
import { schedulePushSyncAfterMutation } from "../../features/push/pushService";
import {
  EVENT_CATEGORY_LABELS,
  type CalendarEvent,
  type CalendarType,
  type EventCategory,
} from "../../database/schema";
import type { Day30Policy } from "../../features/lunar/lunarEngine";

interface EventFormModalProps {
  existing?: CalendarEvent;
  initialData?: Partial<CalendarEvent>;
  onClose: () => void;
}

const REMIND_DAY_OPTIONS = [
  { value: 0, label: "Đúng ngày" },
  { value: 1, label: "Trước 1 ngày" },
  { value: 3, label: "Trước 3 ngày" },
  { value: 7, label: "Trước 7 ngày" },
];

export function EventFormModal({
  existing,
  initialData,
  onClose,
}: EventFormModalProps) {
  const [title, setTitle] = useState(existing?.title ?? initialData?.title ?? "");
  const [category, setCategory] = useState<EventCategory>(
    existing?.category ?? initialData?.category ?? "gio"
  );
  const [calendarType, setCalendarType] = useState<CalendarType>(
    existing?.calendarType ?? initialData?.calendarType ?? "lunar"
  );
  const [day, setDay] = useState<number>(existing?.day ?? initialData?.day ?? 15);
  const [month, setMonth] = useState<number>(existing?.month ?? initialData?.month ?? 8);
  const [year, setYear] = useState<string>(
    existing?.year ? String(existing.year) : initialData?.year ? String(initialData.year) : ""
  );
  const [isLeapMonth, setIsLeapMonth] = useState<boolean>(
    existing?.isLeapMonth ?? initialData?.isLeapMonth ?? false
  );
  const [day30Policy, setDay30Policy] = useState<Day30Policy>(
    existing?.day30Policy ?? initialData?.day30Policy ?? "last_day"
  );
  const [repeatYearly, setRepeatYearly] = useState<boolean>(
    existing?.repeatYearly ?? initialData?.repeatYearly ?? true
  );
  const [remindDaysBefore, setRemindDaysBefore] = useState<number[]>(
    existing?.remindDaysBefore ?? initialData?.remindDaysBefore ?? [1, 0]
  );
  const [remindTime, setRemindTime] = useState<string>(
    existing?.remindTime ?? initialData?.remindTime ?? "07:00"
  );
  const [notes, setNotes] = useState<string>(existing?.notes ?? initialData?.notes ?? "");
  const [error, setError] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const maxDay = calendarType === "lunar" ? 30 : 31;

  const toggleRemindDay = (val: number) => {
    setRemindDaysBefore((prev) =>
      prev.includes(val) ? prev.filter((d) => d !== val) : [...prev, val].sort((a, b) => b - a)
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Vui lòng nhập tên sự kiện.");
      return;
    }
    if (day < 1 || day > maxDay || month < 1 || month > 12) {
      setError("Ngày hoặc tháng không hợp lệ.");
      return;
    }
    const parsedYear = year.trim() ? Number(year.trim()) : undefined;
    if (!repeatYearly && (!parsedYear || !Number.isInteger(parsedYear))) {
      setError("Sự kiện không lặp hằng năm cần có năm cụ thể.");
      return;
    }

    setSaving(true);
    try {
      const now = Date.now();
      const record: CalendarEvent = {
        id: existing?.id ?? createEventId(),
        title: trimmedTitle,
        category,
        calendarType,
        day,
        month,
        year: parsedYear,
        isLeapMonth: calendarType === "lunar" ? isLeapMonth : false,
        day30Policy,
        repeatYearly,
        remindDaysBefore: remindDaysBefore.length > 0 ? remindDaysBefore : [0],
        remindTime: remindTime || "07:00",
        notes: notes.trim() || undefined,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await db.events.put(record);
      schedulePushSyncAfterMutation();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu sự kiện.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg bg-[#F7F5EF] rounded-t-3xl sm:rounded-3xl max-h-[90dvh] overflow-y-auto p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[#26382F]">
            {existing ? "Sửa sự kiện" : "Thêm sự kiện mới"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-full hover:bg-[#26382F]/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
              Tên sự kiện *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Ngày giỗ ông nội, Sinh nhật mẹ..."
              className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#26382F]/30"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Phân loại
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
                className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2.5"
              >
                {(Object.keys(EVENT_CATEGORY_LABELS) as EventCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {EVENT_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Loại lịch
              </label>
              <div className="grid grid-cols-2 rounded-xl bg-white border border-[#26382F]/15 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setCalendarType("lunar");
                    if (day > 30) setDay(30);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold ${
                    calendarType === "lunar"
                      ? "bg-[#26382F] text-white"
                      : "text-[#1E2B24]/65"
                  }`}
                >
                  Âm lịch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarType("solar");
                    setIsLeapMonth(false);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold ${
                    calendarType === "solar"
                      ? "bg-[#26382F] text-white"
                      : "text-[#1E2B24]/65"
                  }`}
                >
                  Dương lịch
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Ngày (1–{maxDay})
              </label>
              <input
                type="number"
                min={1}
                max={maxDay}
                value={day}
                onChange={(e) => setDay(Number(e.target.value))}
                className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Tháng (1–12)
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Năm {repeatYearly ? "(tùy chọn)" : "*"}
              </label>
              <input
                type="number"
                min={1900}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="VD: 1995"
                className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2"
              />
            </div>
          </div>

          {/* Explicit Day 30 policy when lunar & day === 30 */}
          {calendarType === "lunar" && day === 30 && (
            <div className="p-3 rounded-xl bg-[#B83B2A]/8 border border-[#B83B2A]/20 space-y-2">
              <p className="text-xs font-semibold text-[#B83B2A]">
                Chính sách năm không có ngày 30 âm lịch (tháng thiếu 29 ngày)
              </p>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="day30Policy"
                  checked={day30Policy === "last_day"}
                  onChange={() => setDay30Policy("last_day")}
                />
                <span>Chuyển về ngày cuối tháng (ngày 29)</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="day30Policy"
                  checked={day30Policy === "skip"}
                  onChange={() => setDay30Policy("skip")}
                />
                <span>Không tạo lần xuất hiện trong năm đó</span>
              </label>
            </div>
          )}

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={repeatYearly}
                onChange={(e) => setRepeatYearly(e.target.checked)}
                className="rounded"
              />
              <span>Lặp lại hằng năm</span>
            </label>

            {calendarType === "lunar" && (
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={isLeapMonth}
                  onChange={(e) => setIsLeapMonth(e.target.checked)}
                  className="rounded"
                />
                <span>Chỉ tính tháng nhuận</span>
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1.5">
              Nhắc trước sự kiện
            </label>
            <div className="flex flex-wrap gap-2">
              {REMIND_DAY_OPTIONS.map((opt) => {
                const active = remindDaysBefore.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleRemindDay(opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                      active
                        ? "bg-[#26382F] text-white border-[#26382F]"
                        : "bg-white text-[#1E2B24]/70 border-[#26382F]/15"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
              Giờ nhắc (giờ Việt Nam UTC+7)
            </label>
            <input
              type="time"
              value={remindTime}
              onChange={(e) => setRemindTime(e.target.value)}
              className="rounded-xl bg-white border border-[#26382F]/15 px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
              Ghi chú (chỉ lưu trên thiết bị)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú cá nhân..."
              className="w-full rounded-xl bg-white border border-[#26382F]/15 px-3 py-2"
            />
          </div>

          {error && (
            <p className="text-xs text-[#B83B2A] font-medium bg-[#B83B2A]/10 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <div className="flex gap-2.5 pt-2 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-white border border-[#26382F]/15 text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-[#26382F] text-[#F7F5EF] text-sm font-semibold disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : existing ? "Lưu thay đổi" : "Thêm sự kiện"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
