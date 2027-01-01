import { useState, type FormEvent } from "react";
import { Lock, LogIn, UserPlus } from "lucide-react";
import {
  loginAccount,
  registerAccount,
  type AuthSession,
} from "../../features/auth/authService";

interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (mode === "register" && password !== confirmPassword) {
      setError("Mật khẩu nhập lại không khớp.");
      return;
    }

    setBusy(true);
    try {
      const session =
        mode === "login"
          ? await loginAccount(username, password)
          : await registerAccount(username, password);
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể kết nối máy chủ."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center bg-[#F7F5EF] text-[#1E2B24] px-5 py-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#26382F] flex items-center justify-center shadow-md">
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt="Âm Lịch Việt"
              className="w-14 h-14 rounded-xl"
            />
          </div>
          <h1 className="text-2xl font-bold text-[#26382F]">Âm Lịch Việt</h1>
          <p className="text-xs text-[#1E2B24]/65">
            Mỗi tài khoản lưu bộ ngày giỗ, sinh nhật & lịch nhắc riêng biệt.
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-xs border border-[#26382F]/10 space-y-4">
          <div className="grid grid-cols-2 rounded-xl bg-[#F7F5EF] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                mode === "login"
                  ? "bg-[#26382F] text-[#F7F5EF]"
                  : "text-[#1E2B24]/65"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                mode === "register"
                  ? "bg-[#26382F] text-[#F7F5EF]"
                  : "text-[#1E2B24]/65"
              }`}
            >
              Tạo tài khoản
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Tên đăng nhập
              </label>
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="vd: minhnhat"
                className="w-full rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#26382F]/30"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                Mật khẩu
              </label>
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className="w-full rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#26382F]/30"
                required
                minLength={6}
              />
            </div>

            {mode === "register" && (
              <div>
                <label className="block text-xs font-medium text-[#1E2B24]/70 mb-1">
                  Nhập lại mật khẩu
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className="w-full rounded-xl bg-[#F7F5EF] border border-[#26382F]/15 px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#26382F]/30"
                  required
                  minLength={6}
                />
              </div>
            )}

            {error && (
              <p className="text-xs text-[#B83B2A] font-medium bg-[#B83B2A]/10 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#26382F] text-[#F7F5EF] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {mode === "login" ? (
                <LogIn className="w-4 h-4" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              {busy
                ? "Đang xử lý..."
                : mode === "login"
                  ? "Đăng nhập"
                  : "Tạo tài khoản & vào lịch"}
            </button>
          </form>

          <div className="flex items-center gap-2 text-[11px] text-[#1E2B24]/60 pt-1">
            <Lock className="w-3.5 h-3.5 shrink-0 text-[#26382F]" />
            <span>
              Phiên đăng nhập được giữ vĩnh viễn trên thiết bị này, không tự
              đăng xuất kể cả khi dùng offline.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
