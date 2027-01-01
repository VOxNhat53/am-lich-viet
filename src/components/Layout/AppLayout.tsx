import { NavLink, Outlet } from "react-router-dom";
import { CalendarDays, HeartHandshake, Bell, Settings } from "lucide-react";
import { loadStoredSessionSync } from "../../features/auth/authService";

const NAV_ITEMS = [
  { to: "/", label: "Lịch", icon: CalendarDays, end: true },
  { to: "/events", label: "Sự kiện", icon: HeartHandshake, end: false },
  { to: "/reminders", label: "Nhắc nhở", icon: Bell, end: false },
  { to: "/settings", label: "Cài đặt", icon: Settings, end: false },
] as const;

export function AppLayout() {
  const username = loadStoredSessionSync()?.user.username;

  return (
    <div className="min-h-dvh flex flex-col bg-[#F7F5EF] text-[#1E2B24]">
      <header className="sticky top-0 z-20 bg-[#26382F] text-[#F7F5EF] pt-safe pb-3 px-4 shadow-sm">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight leading-tight">
              Âm Lịch Việt
            </h1>
            <p className="text-[11px] text-[#D9C9A3]">
              Giờ Việt Nam (UTC+7) · Lịch cá nhân riêng biệt
            </p>
          </div>
          {username && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/12 text-[#F7F5EF] font-medium">
              @{username}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-4 pb-24">
        <Outlet />
      </main>

      <nav
        aria-label="Điều hướng chính"
        className="fixed bottom-0 inset-x-0 z-30 bg-[#FBF9F4]/95 backdrop-blur border-t border-[#26382F]/10 pb-safe"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-[#26382F]"
                    : "text-[#1E2B24]/50 hover:text-[#1E2B24]/80"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`p-1 rounded-xl mb-0.5 ${
                      isActive ? "bg-[#26382F]/10" : ""
                    }`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.8} />
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
