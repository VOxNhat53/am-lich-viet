import { useEffect, useState } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { AuthScreen } from "../components/Auth/AuthScreen";
import {
  AUTH_CHANGED_EVENT,
  loadStoredSessionSync,
  pullUserEventsFromServer,
  restoreSessionFromIndexedDB,
  type AuthSession,
} from "../features/auth/authService";
import { flushPendingPushSync } from "../features/push/pushService";

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() =>
    loadStoredSessionSync()
  );
  const [checkingIdb, setCheckingIdb] = useState<boolean>(() => !loadStoredSessionSync());

  useEffect(() => {
    let mounted = true;
    if (!session) {
      void restoreSessionFromIndexedDB().then((restored) => {
        if (!mounted) return;
        if (restored) setSession(restored);
        setCheckingIdb(false);
      });
    }

    const onAuthChanged = () => {
      setSession(loadStoredSessionSync());
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      mounted = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const syncAll = () => {
      void pullUserEventsFromServer().catch(() => {});
      void flushPendingPushSync();
    };
    syncAll();
    window.addEventListener("online", syncAll);
    return () => window.removeEventListener("online", syncAll);
  }, [session]);

  if (checkingIdb) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F7F5EF] text-sm text-[#26382F]">
        Đang mở Âm Lịch Việt...
      </div>
    );
  }

  if (!session) {
    return <AuthScreen onAuthenticated={(s) => setSession(s)} />;
  }

  return <RouterProvider router={router} />;
}
