import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import { accessTokenIsCurrent, revokeOwnSessions, verifyAccessToken } from "../src/auth.mjs";

const secret = "admin-session-revocation-test-secret-32-plus";
process.env.AUTH_JWT_SECRET = secret;
const userId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const hash = (value) => createHash("sha256").update(value).digest("hex");

function accessToken(id = userId) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ sub: id, iat: now, exp: now + 3600 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

function database() {
  let user = { id: userId, phone: "+918700602524", provider: "phone", user_metadata: {}, created_at: new Date(), updated_at: new Date() };
  const tokens = ["this-device", "other-device"].map((value) => ({ id: value, user_id: userId, token_hash: hash(value), created_at: new Date(), expires_at: new Date(Date.now() + 3600000), revoked_at: null }));
  const db = {
    get user() { return user; }, tokens,
    $transaction: async (fn) => fn(db),
    app_auth_users: {
      findUnique: async ({ where }) => where.id === userId ? user : null,
      update: async ({ data }) => (user = { ...user, ...data }),
    },
    app_auth_refresh_tokens: {
      findUnique: async ({ where }) => tokens.find((row) => row.token_hash === where.token_hash) || null,
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const row of tokens) if (row.user_id === where.user_id && row.revoked_at === null) { Object.assign(row, data); count++; }
        return { count };
      },
      create: async ({ data }) => { tokens.push(data); return data; },
    },
  };
  return db;
}

function request(scope, refreshToken = "this-device", id = userId) {
  return new Request("https://example.test/auth/v1/sessions/revoke", {
    method: "POST", headers: { authorization: `Bearer ${accessToken(id)}`, "content-type": "application/json" },
    body: JSON.stringify({ scope, refresh_token: refreshToken }),
  });
}

test("sign out other devices revokes old credentials and rotates this device", async () => {
  const db = database();
  const oldAccess = verifyAccessToken(accessToken());
  const result = await revokeOwnSessions(request("others"), db);
  assert.equal(result.status, 200);
  assert.equal(db.tokens[0].revoked_at instanceof Date, true);
  assert.equal(db.tokens[1].revoked_at instanceof Date, true);
  assert.equal(db.tokens.length, 3);
  assert.equal(db.tokens[2].revoked_at, undefined);
  assert.equal(hash(result.body.refresh_token), db.tokens[2].token_hash);
  assert.equal(accessTokenIsCurrent(db.user, oldAccess), false);
  assert.equal(accessTokenIsCurrent(db.user, verifyAccessToken(result.body.access_token)), true);
});

test("sign out everywhere revokes every device", async () => {
  const db = database();
  const result = await revokeOwnSessions(request("global"), db);
  assert.equal(result.status, 204);
  assert.equal(db.tokens.every((token) => token.revoked_at instanceof Date), true);
  assert.equal(accessTokenIsCurrent(db.user, verifyAccessToken(accessToken())), false);
});

test("session controls work for a non-admin role and require the current device refresh token", async () => {
  const db = database();
  assert.equal((await revokeOwnSessions(request("global"), db)).status, 204);
  assert.equal(db.tokens.every((token) => token.revoked_at instanceof Date), true);
  await assert.rejects(revokeOwnSessions(request("others", "other-user-token"), database()), { code: "INVALID_REFRESH_TOKEN" });
  await assert.rejects(revokeOwnSessions(request("global", "this-device", otherId), database()), { code: "ADMIN_SESSION_REQUIRED" });
});
