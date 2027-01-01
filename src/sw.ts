/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

interface PushPayload {
  title?: string;
  body?: string;
  reminderId?: string;
  eventRef?: string;
  url?: string;
}

self.addEventListener("push", (event: PushEvent) => {
  let payload: PushPayload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = { body: event.data?.text() };
  }

  const targetUrl = payload.eventRef
    ? `${self.registration.scope}#/events?ref=${encodeURIComponent(payload.eventRef)}`
    : (payload.url ?? self.registration.scope);

  event.waitUntil(
    self.registration.showNotification(payload.title ?? "Âm Lịch Việt", {
      body:
        payload.body ??
        "Hôm nay bạn có một ngày cần ghi nhớ. Mở Âm Lịch Việt để xem chi tiết.",
      icon: `${self.registration.scope}icons/icon-192.png`,
      badge: `${self.registration.scope}icons/icon-192.png`,
      tag: payload.reminderId ?? "am-lich-viet-reminder",
      data: { url: targetUrl },
    })
  );
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const targetUrl: string =
    (event.notification.data as { url?: string } | undefined)?.url ??
    self.registration.scope;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client && client.url.startsWith(self.registration.scope)) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
