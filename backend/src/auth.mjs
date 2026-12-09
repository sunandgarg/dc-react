import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { prisma } from "./db.mjs";
import { acceptPendingTeamInvite } from "./editor-access.mjs";

const ACCESS_TTL_SECONDS = Number(process.env.AUTH_ACCESS_TTL_SECONDS || 3600);
const REFRESH_TTL_SECONDS = Number(process.env.AUTH_REFRESH_TTL_SECONDS || 60 * 60 * 24 * 180);
const IMPERSONATION_TTL_SECONDS = 15 * 60;
const OWNER_ADMIN_PHONES = new Set(["8700602524", "9990109393"]);

export function isOwnerAdminPhone(phone) {
  return OWNER_ADMIN_PHONES.has(String(phone || "").replace(/\D/g, "").slice(-10));
}

function secret() {
  const value = process.env.AUTH_JWT_SECRET || (process.env.NODE_ENV === "production" ? "" : "dc-local-development-secret-change-me");
  if (value.length < 32) throw Object.assign(new Error("AUTH_JWT_SECRET must contain at least 32 characters"), { status: 503, code: "AUTH_NOT_CONFIGURED" });
  return value;
}

const base64url = (value) => Buffer.from(value).toString("base64url");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const otpDigest = (phone, otp) => createHmac("sha256", secret()).update(`${phone}:${otp}`).digest("hex");

function signJwt(payload) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const signature = createHmac("sha256", secret()).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function verifyAccessToken(token) {
  const [header, body, signature] = String(token || "").split(".");
  if (!header || !body || !signature) return null;
  const expected = createHmac("sha256", secret()).update(`${header}.${body}`).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.exp <= Math.floor(Date.now() / 1000) || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

function authUser(row) {
  const { _sessions_revoked_after: _internalSessionCutoff, ...userMetadata } = providerConfig(row.user_metadata);
  return {
    id: row.id,
    aud: "authenticated",
    role: "authenticated",
    email: row.email || undefined,
    phone: row.phone || undefined,
    app_metadata: { provider: row.provider || "phone", providers: [row.provider || "phone"] },
    user_metadata: userMetadata,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

async function issueSession(userRow, db = prisma) {
  const revokedAfter = Number(providerConfig(userRow?.user_metadata)._sessions_revoked_after || 0);
  const now = Math.max(Math.floor(Date.now() / 1000), revokedAfter + 1);
  const refreshToken = randomBytes(48).toString("base64url");
  await db.app_auth_refresh_tokens.create({
    data: {
      id: randomUUID(),
      user_id: userRow.id,
      token_hash: digest(refreshToken),
      created_at: new Date(now * 1000),
      expires_at: new Date((now + REFRESH_TTL_SECONDS) * 1000),
    },
  });
  return sessionPayload(userRow, refreshToken, now);
}

function sessionPayload(userRow, refreshToken, issuedAt = Math.floor(Date.now() / 1000)) {
  const revokedAfter = Number(providerConfig(userRow?.user_metadata)._sessions_revoked_after || 0);
  const now = Math.max(issuedAt, revokedAfter + 1);
  const accessToken = signJwt({ sub: userRow.id, aud: "authenticated", role: "authenticated", iat: now, exp: now + ACCESS_TTL_SECONDS });
  return { access_token: accessToken, token_type: "bearer", expires_in: ACCESS_TTL_SECONDS, expires_at: now + ACCESS_TTL_SECONDS, refresh_token: refreshToken, user: authUser(userRow) };
}

export function accessTokenIsCurrent(userRow, payload) {
  const revokedAfter = Number(providerConfig(userRow?.user_metadata)._sessions_revoked_after || 0);
  if (!Number.isFinite(revokedAfter) || revokedAfter <= 0) return true;
  const issuedAt = Number(payload?.iat || 0);
  return Number.isFinite(issuedAt) && issuedAt > revokedAfter;
}

async function userFromRequest(request, database = prisma) {
  const value = request.headers.get("authorization") || "";
  const token = value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : "";
  const payload = verifyAccessToken(token);
  if (!payload) return null;
  if (payload.session === "impersonation") {
    if (!payload.admin_id || !payload.impersonation_id || payload.admin_id === payload.sub) return null;
    const session = await database.app_settings.findUnique({ where: { key: `admin-impersonation:${payload.impersonation_id}` } });
    let state;
    try { state = JSON.parse(session?.value || "null"); } catch { return null; }
    if (!state || state.revoked || state.admin_id !== payload.admin_id || state.target_user_id !== payload.sub || state.expires_at !== payload.exp) return null;
    const admin = await database.app_auth_users.findUnique({ where: { id: payload.admin_id } });
    if (!admin || !accessTokenIsCurrent(admin, payload)) return null;
    const role = await database.user_roles.findFirst({ where: { user_id: admin.id, role: "admin" } });
    if (!role) return null;
  } else if (payload.admin_id || payload.impersonation_id || payload.session) {
    return null;
  }
  const user = await database.app_auth_users.findUnique({ where: { id: payload.sub } });
  return user && accessTokenIsCurrent(user, payload) ? user : null;
}

function impersonationFromRequest(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  const payload = verifyAccessToken(token);
  return payload?.session === "impersonation" ? payload : null;
}

async function recordImpersonationEvent(database, payload, eventType, request) {
  await database.system_logs.create({ data: {
    id: randomUUID(), function_name: "admin_impersonation", level: "security", flow: eventType,
    method: request.method, message: new URL(request.url).pathname,
    request_id: payload.impersonation_id,
    context: { target_user_id: payload.sub, admin_user_id: payload.admin_id, user_agent: String(request.headers.get("user-agent") || "").slice(0, 500) },
  } });
}

export async function auditImpersonatedWrite(request, database = prisma) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const payload = impersonationFromRequest(request);
  if (!payload) return;
  if (!await userFromRequest(request, database)) return;
  const path = new URL(request.url).pathname;
  if (path === "/auth/v1/impersonate/stop" || path === "/v1/rest/user_events" || path === "/v1/rest/intent_events") return;
  await recordImpersonationEvent(database, payload, "admin_impersonation_write", request);
}

function providerConfig(value) {
  if (!value) return {};
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return {}; }
  }
  return value;
}

async function revokeUserSessions(where, database = prisma) {
  return database.$transaction(async (tx) => {
    const user = await tx.app_auth_users.findUnique({ where });
    if (!user) throw Object.assign(new Error("User not found"), { status: 404, code: "USER_NOT_FOUND" });

    const revokedAfter = Math.floor(Date.now() / 1000);
    const metadata = providerConfig(user.user_metadata);
    await tx.app_auth_users.update({
      where: { id: user.id },
      data: { user_metadata: { ...metadata, _sessions_revoked_after: revokedAfter } },
    });
    const revoked = await tx.app_auth_refresh_tokens.updateMany({
      where: { user_id: user.id, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    return { user_id: user.id, revoked_refresh_tokens: revoked.count, revoked_after: revokedAfter };
  });
}

export async function revokeOwnSessions(request, database = prisma) {
  const user = await userFromRequest(request, database);
  if (!user || impersonationFromRequest(request)) throw Object.assign(new Error("Sign in to your admin account"), { status: 401, code: "ADMIN_SESSION_REQUIRED" });
  const role = await database.user_roles.findFirst({ where: { user_id: user.id, role: "admin" } });
  if (!role) throw Object.assign(new Error("Administrator access required"), { status: 403, code: "ADMIN_REQUIRED" });
  const { scope, refresh_token: refreshToken } = await request.json().catch(() => ({}));
  if (scope === "global") {
    await revokeUserSessions({ id: user.id }, database);
    return { status: 204, body: null };
  }
  if (scope !== "others" || typeof refreshToken !== "string" || !refreshToken) {
    throw Object.assign(new Error("Choose a valid session action"), { status: 400, code: "INVALID_SESSION_ACTION" });
  }
  const session = await database.$transaction(async (tx) => {
    const current = await tx.app_auth_refresh_tokens.findUnique({ where: { token_hash: digest(refreshToken) } });
    if (!current || current.user_id !== user.id || current.revoked_at || current.expires_at <= new Date()) {
      throw Object.assign(new Error("Current device session is no longer valid"), { status: 401, code: "INVALID_REFRESH_TOKEN" });
    }
    const revokedAfter = Math.floor(Date.now() / 1000);
    const updated = await tx.app_auth_users.update({
      where: { id: user.id },
      data: { user_metadata: { ...providerConfig(user.user_metadata), _sessions_revoked_after: revokedAfter } },
    });
    await tx.app_auth_refresh_tokens.updateMany({
      where: { user_id: user.id, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    return issueSession(updated, tx);
  });
  return { status: 200, body: session };
}

export async function revokeUserSessionsByPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const mobile = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw Object.assign(new Error("Enter a valid Indian mobile number"), { status: 400, code: "INVALID_PHONE" });
  }
  return revokeUserSessions({ phone: `+91${mobile}` });
}

function fast2SmsError(text, fallback) {
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.message === "string") return parsed.message;
    if (typeof parsed?.message?.description === "string") return parsed.message.description;
  } catch {}
  return fallback;
}

async function sendFast2SmsOtp(phone, otp) {
  const provider = await prisma.otp_providers.findFirst({
    where: { provider_name: "fast2sms", channel: "sms", is_active: true },
  });
  const apiKey = String(process.env.SMS_FAST2SMS_API_KEY || "").trim();
  if (!provider || !apiKey) return false;

  const config = providerConfig(provider.config_json);
  const mobile = phone.replace(/^\+91/, "");
  const templateId = String(provider.template_id || config.otp_id || "").trim();
  if (!/^\d{10}$/.test(mobile) || !templateId) {
    throw Object.assign(new Error("Fast2SMS configuration is incomplete"), { status: 503, code: "SMS_NOT_CONFIGURED" });
  }

  const response = await fetch(`${String(provider.base_url || "https://www.fast2sms.com").replace(/\/$/, "")}/dev/otp/send`, {
    method: "POST",
    signal: AbortSignal.timeout(8_000),
    headers: { authorization: apiKey, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      mobile,
      otp_id: templateId,
      otp,
      otp_expiry: Math.min(1440, Math.max(1, Number(config.otp_expiry_minutes || 10))),
      otp_length: Math.min(10, Math.max(4, Number(config.otp_length || otp.length))),
      ...(Array.isArray(config.otp_variables_values) && config.otp_variables_values.length
        ? { variables_values: config.otp_variables_values.join("|") }
        : {}),
    }),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  if (!response.ok || parsed?.return !== true) {
    throw Object.assign(new Error(fast2SmsError(text, "Fast2SMS rejected the OTP request")), { status: 502, code: "SMS_DELIVERY_FAILED" });
  }
  return true;
}

export async function resolveNativeIdentity(request, database = prisma) {
  const user = await userFromRequest(request, database);
  if (!user) return null;
  const identity = authUser(user);
  const delegated = impersonationFromRequest(request);
  return delegated ? { ...identity, impersonation: { admin_user_id: delegated.admin_id, session_id: delegated.impersonation_id, expires_at: delegated.exp } } : identity;
}

export async function startAdminImpersonation(request, database = prisma) {
  const admin = await userFromRequest(request, database);
  const current = impersonationFromRequest(request);
  if (!admin || current) throw Object.assign(new Error("Sign in with your own administrator account first"), { status: 403, code: "ADMIN_SESSION_REQUIRED" });
  const role = await database.user_roles.findFirst({ where: { user_id: admin.id, role: "admin" } });
  if (!role) throw Object.assign(new Error("Administrator access is required"), { status: 403, code: "ADMIN_REQUIRED" });
  const body = await request.json().catch(() => ({}));
  const targetId = String(body.user_id || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(targetId) || targetId === admin.id) {
    throw Object.assign(new Error("Select another valid user account"), { status: 400, code: "INVALID_TARGET" });
  }
  const target = await database.app_auth_users.findUnique({ where: { id: targetId } });
  if (!target) throw Object.assign(new Error("This user has no login account to open"), { status: 404, code: "TARGET_AUTH_NOT_FOUND" });
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: target.id, admin_id: admin.id, impersonation_id: randomUUID(),
    session: "impersonation", aud: "authenticated", role: "authenticated", iat: now,
    exp: now + IMPERSONATION_TTL_SECONDS,
  };
  await database.$transaction(async (tx) => {
    await tx.app_settings.create({ data: {
      key: `admin-impersonation:${payload.impersonation_id}`,
      value: JSON.stringify({ admin_id: admin.id, target_user_id: target.id, expires_at: payload.exp, revoked: false }),
    } });
    await recordImpersonationEvent(tx, payload, "started", request);
  });
  return {
    access_token: signJwt(payload), token_type: "bearer", expires_at: payload.exp,
    expires_in: IMPERSONATION_TTL_SECONDS, user: authUser(target),
    impersonation: { admin_user_id: admin.id, session_id: payload.impersonation_id, expires_at: payload.exp },
  };
}

export async function stopAdminImpersonation(request, database = prisma) {
  const delegated = impersonationFromRequest(request);
  if (!delegated || !await userFromRequest(request, database)) {
    throw Object.assign(new Error("No active view-as session"), { status: 401, code: "IMPERSONATION_REQUIRED" });
  }
  await database.$transaction(async (tx) => {
    await tx.app_settings.update({
      where: { key: `admin-impersonation:${delegated.impersonation_id}` },
      data: { value: JSON.stringify({ admin_id: delegated.admin_id, target_user_id: delegated.sub, expires_at: delegated.exp, revoked: true }) },
    });
    await recordImpersonationEvent(tx, delegated, "stopped", request);
  });
  return { success: true };
}

function normalizedOtpPhone(value) {
  return String(value || "").replace(/\s+/g, "");
}

async function consumePhoneOtp(phone, otp) {
  if (!/^\+91[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(otp)) {
    throw Object.assign(new Error("Invalid or expired OTP"), { status: 401, code: "INVALID_OTP" });
  }
  const challenge = await prisma.app_auth_otps.findFirst({
    where: { phone, consumed_at: null, expires_at: { gt: new Date() } },
    orderBy: { created_at: "desc" },
  });
  if (!challenge || challenge.attempts >= 5 || challenge.otp_hash !== otpDigest(phone, otp)) {
    if (challenge) {
      await prisma.app_auth_otps.updateMany({
        where: { id: challenge.id, consumed_at: null },
        data: { attempts: { increment: 1 } },
      });
    }
    throw Object.assign(new Error("Invalid or expired OTP"), { status: 401, code: "INVALID_OTP" });
  }
  const consumed = await prisma.app_auth_otps.updateMany({
    where: { id: challenge.id, consumed_at: null },
    data: { consumed_at: new Date() },
  });
  if (consumed.count !== 1) {
    throw Object.assign(new Error("Invalid or expired OTP"), { status: 401, code: "INVALID_OTP" });
  }
}

function issueLeadOtpProof(phone, purpose = "lead_otp") {
  const now = Math.floor(Date.now() / 1000);
  return signJwt({
    sub: `lead:${phone}`,
    phone,
    purpose,
    iat: now,
    exp: now + (purpose === "study_bundle" ? 365 * 24 * 60 * 60 : 15 * 60),
  });
}

export function verifyLeadOtpProof(value, phone) {
  const payload = verifyAccessToken(String(value || ""));
  const normalizedPhone = normalizedOtpPhone(phone);
  return Boolean(payload
    && payload.purpose === "lead_otp"
    && payload.phone === normalizedPhone
    && payload.sub === `lead:${normalizedPhone}`);
}

export function verifyStudyBundleProof(value, phone) {
  const payload = verifyAccessToken(String(value || ""));
  const normalizedPhone = normalizedOtpPhone(phone);
  return Boolean(payload
    && payload.purpose === "study_bundle"
    && payload.phone === normalizedPhone
    && payload.sub === `lead:${normalizedPhone}`);
}

export async function sendPhoneOtp(request) {
  const body = await request.json().catch(() => ({}));
  const phone = normalizedOtpPhone(body.phone);
  if (!/^\+91[6-9]\d{9}$/.test(phone)) throw Object.assign(new Error("Enter a valid Indian mobile number"), { status: 400, code: "INVALID_PHONE" });
  if (body.action === "verify") {
    await consumePhoneOtp(phone, String(body.otp || ""));
    return {
      success: true,
      verified: true,
      verification_token: issueLeadOtpProof(phone),
      ...(body.purpose === "study_bundle" ? { study_bundle_token: issueLeadOtpProof(phone, "study_bundle") } : {}),
    };
  }
  const recent = await prisma.app_auth_otps.findFirst({ where: { phone, created_at: { gt: new Date(Date.now() - 45_000) } }, orderBy: { created_at: "desc" } });
  if (recent) throw Object.assign(new Error("Please wait before requesting another OTP"), { status: 429, code: "OTP_RATE_LIMIT" });
  const otp = String(randomInt(100000, 1000000));
  // Persist before delivery so a received code is already verifiable.
  const challengeId = randomUUID();
  await prisma.app_auth_otps.create({ data: { id: challengeId, phone, otp_hash: otpDigest(phone, otp), expires_at: new Date(Date.now() + 10 * 60_000) } });
  try {
    const webhook = String(process.env.SMS_WEBHOOK_URL || "").trim();
    if (webhook) {
      const response = await fetch(webhook, { method: "POST", signal: AbortSignal.timeout(8_000), headers: { "content-type": "application/json", ...(process.env.SMS_WEBHOOK_BEARER_TOKEN ? { authorization: `Bearer ${process.env.SMS_WEBHOOK_BEARER_TOKEN}` } : {}) }, body: JSON.stringify({ phone, message: `Your DekhoCampus verification code is ${otp}. It expires in 10 minutes.` }) });
      if (!response.ok) throw Object.assign(new Error("SMS provider rejected the OTP request"), { status: 502, code: "SMS_DELIVERY_FAILED" });
    } else if (await sendFast2SmsOtp(phone, otp)) {
      // The active provider configuration lives in MySQL; the API credential is injected from Secrets Manager.
    } else if (process.env.NODE_ENV === "production") {
      throw Object.assign(new Error("SMS provider is not configured"), { status: 503, code: "SMS_NOT_CONFIGURED" });
    }
  } catch (error) {
    if (error?.name === "TimeoutError") {
      // A timeout is ambiguous: the provider may still deliver this code.
      throw Object.assign(new Error("The SMS provider took too long. Please wait before requesting another code."), { status: 504, code: "SMS_DELIVERY_TIMEOUT" });
    }
    await prisma.app_auth_otps.updateMany({ where: { id: challengeId, consumed_at: null }, data: { consumed_at: new Date() } });
    throw error;
  }
  return { success: true, ...(process.env.NODE_ENV === "production" ? {} : { development_otp: otp }) };
}

export async function verifyPhoneOtp(request) {
  const body = await request.json().catch(() => ({}));
  const phone = normalizedOtpPhone(body.phone);
  const otp = String(body.otp || "");
  await consumePhoneOtp(phone, otp);
  let user = await prisma.app_auth_users.findUnique({ where: { phone } });
  if (!user) user = await prisma.app_auth_users.create({ data: { id: randomUUID(), phone, provider: "phone", user_metadata: {} } });
  await prisma.$executeRawUnsafe("INSERT INTO `profiles` (`id`,`user_id`,`phone`,`created_at`,`updated_at`) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE `phone`=VALUES(`phone`),`updated_at`=VALUES(`updated_at`)", user.id, user.id, phone, new Date(), new Date());
  if (isOwnerAdminPhone(phone)) {
    await prisma.$executeRawUnsafe(
      "INSERT INTO `user_roles` (`id`,`user_id`,`role`,`created_at`) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE `role`=VALUES(`role`)",
      randomUUID(), user.id, "admin", new Date(),
    );
  }
  await acceptPendingTeamInvite(user);
  return { session: await issueSession(user), user: authUser(user) };
}

export async function handleAuth(request) {
  const url = new URL(request.url);
  if (url.pathname === "/auth/v1/settings" && request.method === "GET") return { status: 200, body: { disable_signup: false, external: { google: Boolean(process.env.GOOGLE_CLIENT_ID) }, phone: true } };
  if (url.pathname === "/auth/v1/user" && request.method === "GET") {
    const user = await userFromRequest(request);
    if (!user) return { status: 401, body: { code: "bad_jwt", msg: "Invalid session" } };
    const delegated = impersonationFromRequest(request);
    return { status: 200, body: delegated
      ? { ...authUser(user), impersonation: { admin_user_id: delegated.admin_id, session_id: delegated.impersonation_id, expires_at: delegated.exp } }
      : authUser(user) };
  }
  if (url.pathname === "/auth/v1/impersonate" && request.method === "POST") {
    return { status: 200, body: await startAdminImpersonation(request) };
  }
  if (url.pathname === "/auth/v1/impersonate/stop" && request.method === "POST") {
    return { status: 200, body: await stopAdminImpersonation(request) };
  }
  if (url.pathname === "/auth/v1/sessions/revoke" && request.method === "POST") {
    return revokeOwnSessions(request);
  }
  if (url.pathname === "/auth/v1/logout" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const refreshToken = String(body.refresh_token || "");
    if (refreshToken) {
      await prisma.app_auth_refresh_tokens.updateMany({
        where: { token_hash: digest(refreshToken), revoked_at: null },
        data: { revoked_at: new Date() },
      });
    }
    return { status: 204, body: null };
  }
  if (url.pathname === "/auth/v1/token" && request.method === "POST" && url.searchParams.get("grant_type") === "refresh_token") {
    const body = await request.json().catch(() => ({}));
    const session = await prisma.$transaction(async (tx) => {
      const row = await tx.app_auth_refresh_tokens.findUnique({ where: { token_hash: digest(String(body.refresh_token || "")) } });
      if (!row || row.revoked_at || row.expires_at <= new Date()) return null;
      const user = await tx.app_auth_users.findUnique({ where: { id: row.user_id } });
      const revokedAfter = Number(providerConfig(user?.user_metadata)._sessions_revoked_after || 0);
      const refreshIssuedAt = Math.floor(new Date(row.created_at).getTime() / 1000);
      if (!user || (revokedAfter > 0 && refreshIssuedAt <= revokedAfter)) return null;
      const extended = await tx.app_auth_refresh_tokens.updateMany({
        where: { id: row.id, revoked_at: null },
        data: { expires_at: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000) },
      });
      return extended.count === 1 ? sessionPayload(user, String(body.refresh_token || "")) : null;
    });
    if (!session) return { status: 401, body: { code: "refresh_token_not_found", msg: "Invalid refresh token" } };
    return { status: 200, body: session };
  }
  if (url.pathname === "/auth/v1/authorize") return { status: 501, body: { code: "OAUTH_NOT_CONFIGURED", msg: "Native Google OAuth needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET" } };
  return null;
}

export const authSecurityInternals = { issueLeadOtpProof };
