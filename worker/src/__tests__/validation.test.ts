import test from "node:test";
import assert from "node:assert/strict";
import {
  getCorsHeaders,
  isValidPushEndpoint,
  validateSubscriptionPayload,
  validateSyncPayload,
  verifyBearerToken,
} from "../validation.ts";

test("Push endpoint allowlist accepts Apple/FCM/Mozilla HTTPS endpoints and rejects SSRF", () => {
  assert.equal(isValidPushEndpoint("https://web.push.apple.com/QAbc123"), true);
  assert.equal(isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(isValidPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz"), true);

  assert.equal(isValidPushEndpoint("http://web.push.apple.com/QAbc123"), false);
  assert.equal(isValidPushEndpoint("https://evil.example.com/push"), false);
  assert.equal(isValidPushEndpoint("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isValidPushEndpoint("not-a-url"), false);
});

test("Bearer pairing token check is strict", () => {
  assert.equal(verifyBearerToken("Bearer secret-token-123", "secret-token-123"), true);
  assert.equal(verifyBearerToken("Bearer wrong-token-123", "secret-token-123"), false);
  assert.equal(verifyBearerToken("Basic secret-token-123", "secret-token-123"), false);
  assert.equal(verifyBearerToken(null, "secret-token-123"), false);
});

test("CORS only echoes exact allowed GitHub Pages origin", () => {
  const ok = getCorsHeaders("https://user.github.io", "https://user.github.io");
  assert.equal(ok["Access-Control-Allow-Origin"], "https://user.github.io");

  const denied = getCorsHeaders("https://attacker.com", "https://user.github.io");
  assert.equal(denied["Access-Control-Allow-Origin"], undefined);
});

test("Subscription and reminder sync payload validation", () => {
  const subOk = validateSubscriptionPayload({
    endpoint: "https://web.push.apple.com/abc123",
    keys: { p256dh: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9", auth: "tBHItJI5svbpez7KI4CCXg" },
  });
  assert.equal(subOk.ok, true);

  const syncOk = validateSyncPayload({
    subscriptionId: "sub-1",
    reminders: [{ id: "r1", eventRef: "evt-uuid-1", scheduledAt: 1798765432000 }],
  });
  assert.equal(syncOk.ok, true);

  const syncBad = validateSyncPayload({
    subscriptionId: "sub-1",
    reminders: [{ id: "r1", eventRef: "evt-uuid-1", scheduledAt: -1 }],
  });
  assert.equal(syncBad.ok, false);
});
