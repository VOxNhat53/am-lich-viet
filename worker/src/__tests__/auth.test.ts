import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSessionToken,
  hashPassword,
  normalizeUsername,
  sha256Base64Url,
  validatePassword,
  verifyPassword,
} from "../auth.ts";

test("Username and password validation", () => {
  assert.equal(normalizeUsername("  MinhNhat_05 "), "minhnhat_05");
  assert.equal(normalizeUsername("ab"), null);
  assert.equal(normalizeUsername("user with space"), null);
  assert.equal(validatePassword("12345"), null);
  assert.equal(validatePassword("123456"), "123456");
});

test("PBKDF2 password hashing and verification", async () => {
  const { hash, salt } = await hashPassword("my-secret-pass");
  assert.equal(await verifyPassword("my-secret-pass", hash, salt), true);
  assert.equal(await verifyPassword("wrong-password", hash, salt), false);
});

test("Permanent session token generation and SHA-256 hashing", async () => {
  const t1 = generateSessionToken();
  const t2 = generateSessionToken();
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 40);
  const h1 = await sha256Base64Url(t1);
  const h2 = await sha256Base64Url(t1);
  assert.equal(h1, h2);
  assert.notEqual(h1, t1);
});
