function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export interface PushSubscribeResult {
  subscription: PushSubscription;
  subscriptionId: string;
}

export async function subscribeToPush(
  workerUrl: string,
  apiUrl: string,
  pairingToken: string
): Promise<PushSubscribeResult> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Thiết bị không hỗ trợ Service Worker.");
  }
  if (!("PushManager" in window)) {
    throw new Error(
      "Thiết bị không hỗ trợ Web Push. Trên iPhone, hãy mở bằng Safari → Chia sẻ → Thêm vào MH chính rồi mở từ icon PWA."
    );
  }

  const normalizedApi = apiUrl.replace(/\/+$/, "");
  const registration = await navigator.serviceWorker.register(workerUrl);
  await navigator.serviceWorker.ready;

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Bạn chưa cấp quyền thông báo.");
  }

  const keyResponse = await fetch(`${normalizedApi}/api/vapid-public-key`);
  if (!keyResponse.ok) {
    throw new Error("Không lấy được VAPID public key từ Cloudflare Worker.");
  }

  const publicKey = (await keyResponse.text()).trim();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });

  const response = await fetch(`${normalizedApi}/api/subscribe`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${pairingToken}`,
    },
    body: JSON.stringify(subscription),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      response.status === 401
        ? "Token ghép nối (PAIRING_TOKEN) không chính xác."
        : `Không thể đăng ký thiết bị nhận thông báo (${response.status} ${errText}).`
    );
  }

  const data = (await response.json()) as { subscriptionId?: string };
  if (!data.subscriptionId) {
    throw new Error("Phản hồi từ máy chủ thiếu subscriptionId.");
  }

  return { subscription, subscriptionId: data.subscriptionId };
}
