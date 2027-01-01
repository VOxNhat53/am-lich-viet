import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Bell,
  BellOff,
  Calendar,
  Copy,
  Download,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
  UserCircle2,
  AlertTriangle,
} from "lucide-react";
import { useEvents } from "../../hooks/useEvents";
import {
  downloadIcsFile,
  generateIcsContent,
  type IcsExportMode,
} from "../../features/ics/icsExport";
import {
  downloadBackupJson,
  exportBackupJson,
  restoreBackupJson,
  validateBackupPayload,
} from "../../features/backup/backupService";
import {
  getCalendarFeedUrls,
  loadStoredSessionSync,
  logoutAccount,
  pullUserEventsFromServer,
  pushUserEventsToServer,
  type CalendarFeedUrls,
} from "../../features/auth/authService";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushConfig,
  schedulePushSyncAfterMutation,
  sendTestPush,
  syncRemindersToWorker,
  type PushConfigState,
} from "../../features/push/pushService";

export function SettingsPage() {
  const { events } = useEvents();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const session = loadStoredSessionSync();

  const [icsMode, setIcsMode] = useState<IcsExportMode>("all");
  const [icsYears, setIcsYears] = useState<number>(2);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [statusMessage, setStatusMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [pushCfg, setPushCfg] = useState<PushConfigState>({
    apiUrl: "",
    pairingToken: "",
    subscriptionId: "",
    enabled: false,
    needsSync: false,
    lastSyncedAt: "",
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [feedUrls, setFeedUrls] = useState<CalendarFeedUrls | null>(null);
  const [feedBusy, setFeedBusy] = useState(false);

  const reloadPushConfig = async () => {
    const cfg = await getPushConfig();
    setPushCfg(cfg);
  };

  useEffect(() => {
    void reloadPushConfig();
  }, []);

  const handleSyncAccountNow = async () => {
    setStatusMessage(null);
    setAccountBusy(true);
    try {
      await pushUserEventsToServer();
      const count = await pullUserEventsFromServer();
      setStatusMessage({
        type: "ok",
        text: `Đã đồng bộ thành công ${count} sự kiện của tài khoản @${session?.user.username}.`,
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Không thể đồng bộ lúc này. Dữ liệu vẫn an toàn trên thiết bị.",
      });
    } finally {
      setAccountBusy(false);
    }
  };

  const handleSubscribeLockScreenWidget = async () => {
    setStatusMessage(null);
    setFeedBusy(true);
    try {
      await pushUserEventsToServer().catch(() => {});
      const urls = feedUrls ?? (await getCalendarFeedUrls());
      setFeedUrls(urls);
      window.location.href = urls.webcalUrl;
      setStatusMessage({
        type: "ok",
        text: "Đang mở Apple Calendar để đăng ký lịch tự động cho Tiện ích Màn hình khóa.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không lấy được link lịch tự động.",
      });
    } finally {
      setFeedBusy(false);
    }
  };

  const handleCopyFeedUrl = async () => {
    setStatusMessage(null);
    setFeedBusy(true);
    try {
      const urls = feedUrls ?? (await getCalendarFeedUrls());
      setFeedUrls(urls);
      await navigator.clipboard.writeText(urls.webcalUrl);
      setStatusMessage({
        type: "ok",
        text: "Đã sao chép link webcal:// của riêng bạn.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể sao chép link.",
      });
    } finally {
      setFeedBusy(false);
    }
  };

  const handleLogout = async () => {
    if (
      !window.confirm(
        "Bạn có chắc muốn đăng xuất? Phiên đăng nhập hiện tại sẽ kết thúc và bạn có thể đăng nhập tài khoản khác."
      )
    ) {
      return;
    }
    setAccountBusy(true);
    try {
      await disablePushNotifications().catch(() => {});
      await logoutAccount();
    } finally {
      setAccountBusy(false);
    }
  };

  const handleExportIcs = () => {
    setStatusMessage(null);
    if (icsMode === "single" && !selectedEventId) {
      setStatusMessage({ type: "error", text: "Vui lòng chọn một sự kiện để xuất." });
      return;
    }
    const content = generateIcsContent({
      mode: icsMode,
      events,
      singleEventId: selectedEventId || undefined,
      yearsAhead: icsYears,
      includeHolidays: true,
    });
    const suffix =
      icsMode === "all"
        ? `tat-ca-${icsYears}nam`
        : icsMode === "reminders"
          ? `lich-nhac-${icsYears}nam`
          : "su-kien";
    downloadIcsFile(content, `am-lich-viet-${suffix}.ics`);
    setStatusMessage({
      type: "ok",
      text: "Đã tạo file .ics. Mở file trên iPhone để thêm vào Apple Calendar.",
    });
  };

  const handleExportBackup = async () => {
    setStatusMessage(null);
    const payload = await exportBackupJson();
    downloadBackupJson(payload);
    setStatusMessage({
      type: "ok",
      text: `Đã xuất sao lưu ${payload.events.length} sự kiện ra file JSON.`,
    });
  };

  const handleFileImport = async (e: ChangeEvent<HTMLInputElement>) => {
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const validated = validateBackupPayload(parsed);
      if (!validated.ok) {
        setStatusMessage({ type: "error", text: validated.error });
        return;
      }
      if (
        restoreMode === "replace" &&
        !window.confirm(
          "Chế độ Thay thế sẽ xóa toàn bộ sự kiện hiện tại trước khi khôi phục. Tiếp tục?"
        )
      ) {
        return;
      }
      const count = await restoreBackupJson(validated.data, restoreMode);
      schedulePushSyncAfterMutation();
      setStatusMessage({
        type: "ok",
        text: `Đã khôi phục thành công ${count} sự kiện (${
          restoreMode === "merge" ? "Gộp thêm" : "Thay thế toàn bộ"
        }).`,
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Không đọc được file JSON. Vui lòng kiểm tra lại file sao lưu.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleEnablePush = async () => {
    setStatusMessage(null);
    setPushBusy(true);
    try {
      const { syncedCount } = await enablePushNotifications(pushCfg.apiUrl);
      await reloadPushConfig();
      setStatusMessage({
        type: "ok",
        text: `Đã bật thông báo Web Push và đồng bộ ${syncedCount} mốc nhắc trong 12 tháng tới.`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể bật thông báo.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSyncPushNow = async () => {
    setStatusMessage(null);
    setPushBusy(true);
    try {
      const syncedCount = await syncRemindersToWorker();
      await reloadPushConfig();
      setStatusMessage({
        type: "ok",
        text: `Đã đồng bộ ${syncedCount} mốc nhắc (12 tháng tới) lên Cloudflare.`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Đồng bộ thất bại.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setStatusMessage(null);
    setPushBusy(true);
    try {
      await sendTestPush();
      setStatusMessage({
        type: "ok",
        text: "Đã gửi thông báo thử! Kiểm tra thanh thông báo trên thiết bị.",
      });
    } catch (err) {
      await reloadPushConfig();
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Gửi thông báo thử thất bại.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setStatusMessage(null);
    setPushBusy(true);
    try {
      await disablePushNotifications();
      await reloadPushConfig();
      setStatusMessage({
        type: "ok",
        text: "Đã hủy đăng ký nhận thông báo Web Push trên thiết bị này.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-[#26382F]">Cài đặt & Tài khoản</h2>

      {statusMessage && (
        <div
          className={`p-3 rounded-xl text-xs font-medium ${
            statusMessage.type === "ok"
              ? "bg-[#26382F]/10 text-[#26382F]"
              : "bg-[#B83B2A]/12 text-[#B83B2A]"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* 0. Account & Permanent Session */}
      {session && (
        <section className="bg-white rounded-2xl p-4 border border-[#26382F]/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <UserCircle2 className="w-8 h-8 text-[#26382F]" />
              <div>
                <h3 className="font-bold text-sm text-[#26382F]">
                  @{session.user.username}
                </h3>
                <p className="text-[11px] text-[#1E2B24]/60">
                  Phiên đăng nhập vĩnh viễn · Không tự đăng xuất
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSyncAccountNow}
              disabled={accountBusy}
              className="py-2 rounded-xl bg-[#F7F5EF] border border-[#26382F]/20 text-[#26382F] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Đồng bộ lịch
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={accountBusy}
              className="py-2 rounded-xl text-[#B83B2A] bg-[#B83B2A]/8 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất
            </button>
          </div>
        </section>
      )}

      {/* 0b. iPhone Lock Screen Widget (Native Calendar Subscribed Feed) */}
      {session && (
        <section className="bg-white rounded-2xl p-4 border border-[#26382F]/10 space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#26382F]" />
            <h3 className="font-semibold text-sm text-[#26382F]">
              Tiện ích Màn hình khóa iPhone (Widget)
            </h3>
          </div>

          <p className="text-[11px] text-[#1E2B24]/70 leading-relaxed">
            Hiển thị <strong>sự kiện âm lịch sắp tới</strong> trực tiếp trên màn hình khóa
            giống tiện ích Thời tiết — không cần cài app ngoài, không cần mở Face ID, tự
            động cập nhật khi bạn thêm/sửa sự kiện.
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSubscribeLockScreenWidget}
              disabled={feedBusy}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Calendar className="w-4 h-4" />
              {feedBusy ? "Đang tạo link..." : "Đăng ký lịch cho Widget"}
            </button>
            <button
              type="button"
              onClick={handleCopyFeedUrl}
              disabled={feedBusy}
              title="Sao chép link webcal://"
              className="px-3 py-2.5 rounded-xl bg-[#F7F5EF] border border-[#26382F]/20 text-[#26382F] text-xs font-semibold flex items-center justify-center"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>

          <ol className="text-[11px] text-[#1E2B24]/70 space-y-1 list-decimal list-inside bg-[#F7F5EF] rounded-xl p-2.5">
            <li>
              Bấm <strong>Đăng ký lịch cho Widget</strong> ở trên → chọn{" "}
              <strong>Đăng ký (Subscribe)</strong> trên iPhone.
            </li>
            <li>
              Nhấn giữ <strong>Màn hình khóa</strong> → <strong>Tùy chỉnh</strong> → chọn{" "}
              <strong>Màn hình khóa</strong> → bấm khung tiện ích.
            </li>
            <li>
              Chọn <strong>Lịch (Calendar) → Sự kiện tiếp theo</strong> (đặt cạnh tiện ích
              Thời tiết).
            </li>
          </ol>
        </section>
      )}

      {/* 1. Web Push (Cloudflare Worker + D1) */}
      <section className="bg-white rounded-2xl p-4 border border-[#26382F]/10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#26382F]" />
            <h3 className="font-semibold text-sm text-[#26382F]">
              Thông báo Web Push (iPhone PWA)
            </h3>
          </div>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
              pushCfg.enabled
                ? "bg-[#26382F]/12 text-[#26382F]"
                : "bg-[#1E2B24]/8 text-[#1E2B24]/60"
            }`}
          >
            {pushCfg.enabled ? "Đang bật" : "Chưa bật"}
          </span>
        </div>

        <p className="text-[11px] text-[#1E2B24]/65 leading-relaxed">
          Tự động xác thực theo tài khoản <strong>@{session?.user.username}</strong> —
          hiển thị trực tiếp tên sự kiện sắp tới trên màn hình khóa.
        </p>

        <div className="p-2.5 rounded-xl bg-[#F7F5EF] border border-[#26382F]/10 text-[11px] text-[#1E2B24]/75 leading-relaxed">
          <strong>Xem trên màn hình khóa không cần Face ID (iPhone):</strong> Vào{" "}
          <em>Cài đặt → Thông báo → Âm Lịch Việt</em> → bật{" "}
          <em>Màn hình khóa</em> và chọn{" "}
          <em>Hiển thị bản xem trước → Luôn luôn</em>.
        </div>

        {!pushCfg.enabled ? (
          <button
            type="button"
            onClick={handleEnablePush}
            disabled={pushBusy}
            className="w-full py-2.5 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Bell className="w-4 h-4" />
            {pushBusy ? "Đang kết nối..." : "Bật thông báo trên thiết bị này"}
          </button>
        ) : (
          <div className="space-y-2">
            {pushCfg.needsSync && (
              <p className="text-[11px] text-[#B83B2A] font-medium">
                Có thay đổi chưa đồng bộ khi offline — sẽ tự gửi lại khi có mạng.
              </p>
            )}
            {pushCfg.lastSyncedAt && (
              <p className="text-[11px] text-[#1E2B24]/55">
                Đồng bộ gần nhất:{" "}
                {new Date(pushCfg.lastSyncedAt).toLocaleString("vi-VN")}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleTestPush}
                disabled={pushBusy}
                className="py-2 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Gửi thử
              </button>
              <button
                type="button"
                onClick={handleSyncPushNow}
                disabled={pushBusy}
                className="py-2 rounded-xl bg-[#F7F5EF] border border-[#26382F]/20 text-[#26382F] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Đồng bộ ngay
              </button>
            </div>
            <button
              type="button"
              onClick={handleDisablePush}
              disabled={pushBusy}
              className="w-full py-2 rounded-xl text-[#B83B2A] bg-[#B83B2A]/8 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <BellOff className="w-3.5 h-3.5" />
              Tắt thông báo trên thiết bị này
            </button>
          </div>
        )}
      </section>

      {/* 2. Apple Calendar .ics Export */}
      <section className="bg-white rounded-2xl p-4 border border-[#26382F]/10 space-y-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-[#26382F]" />
          <h3 className="font-semibold text-sm text-[#26382F]">
            Xuất lịch sang Apple Calendar (.ics)
          </h3>
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-medium text-[#1E2B24]/70">Chế độ xuất</label>
          <select
            value={icsMode}
            onChange={(e) => setIcsMode(e.target.value as IcsExportMode)}
            className="w-full rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3 py-2"
          >
            <option value="all">Xuất tất cả (Ngày lễ VN + Sự kiện cá nhân)</option>
            <option value="reminders">Xuất lịch nhắc (kèm giờ nhắc trước sự kiện)</option>
            <option value="single">Xuất một sự kiện cụ thể</option>
          </select>

          {icsMode === "single" && (
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3 py-2"
            >
              <option value="">-- Chọn sự kiện --</option>
              {events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.title} ({evt.day}/{evt.month}{" "}
                  {evt.calendarType === "lunar" ? "ÂL" : "DL"})
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="font-medium text-[#1E2B24]/70">Khoảng thời gian</span>
            <select
              value={icsYears}
              onChange={(e) => setIcsYears(Number(e.target.value))}
              className="rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3 py-1.5"
            >
              <option value={1}>1 năm</option>
              <option value={2}>2 năm</option>
              <option value={3}>3 năm</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportIcs}
          className="w-full py-2.5 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          Tải file .ics
        </button>

        <p className="text-[11px] text-[#1E2B24]/60 leading-relaxed">
          Lưu ý: Mỗi lần xuất sẽ tạo một bản lịch mới với UID ổn định để hạn chế trùng lặp.
          Apple Calendar không tự đồng bộ ngược lại các thay đổi từ PWA — nếu bạn sửa sự
          kiện, hãy xóa bản cũ trong Apple Calendar và nhập lại file mới.
        </p>
      </section>

      {/* 3. JSON Backup & Restore */}
      <section className="bg-white rounded-2xl p-4 border border-[#26382F]/10 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#26382F]" />
          <h3 className="font-semibold text-sm text-[#26382F]">
            Sao lưu & Khôi phục JSON
          </h3>
        </div>

        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#B83B2A]/8 text-[11px] text-[#B83B2A]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Ngoài đồng bộ theo tài khoản, bạn vẫn nên sao lưu JSON định kỳ để phòng trường
            hợp cần khôi phục ngoại tuyến.
          </span>
        </div>

        <button
          type="button"
          onClick={handleExportBackup}
          className="w-full py-2.5 rounded-xl bg-[#26382F] text-[#F7F5EF] text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          Tải file sao lưu JSON ({events.length} sự kiện)
        </button>

        <div className="pt-2 border-t border-[#26382F]/10 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#1E2B24]/70">Khi khôi phục:</span>
            <div className="flex gap-3">
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === "merge"}
                  onChange={() => setRestoreMode("merge")}
                />
                <span>Gộp thêm</span>
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === "replace"}
                  onChange={() => setRestoreMode("replace")}
                />
                <span>Thay thế</span>
              </label>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2.5 rounded-xl bg-[#F7F5EF] border border-[#26382F]/20 text-[#26382F] text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            Chọn file JSON để khôi phục
          </button>
        </div>
      </section>
    </div>
  );
}
