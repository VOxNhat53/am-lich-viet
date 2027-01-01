import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { flushPendingPushSync } from "../features/push/pushService";

export function App() {
  useEffect(() => {
    void flushPendingPushSync();
    const onOnline = () => {
      void flushPendingPushSync();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  return <RouterProvider router={router} />;
}
