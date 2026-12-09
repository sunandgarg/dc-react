import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAdminUserEmail, normalizeAdminUserPhone, setAdminUserRole, setContentWriterPublish, transferArticleWriter } from "../src/admin-users.mjs";

test("administrator user edits normalize login identities", () => {
  assert.equal(normalizeAdminUserEmail("  Writer@Example.COM "), "writer@example.com");
  assert.equal(normalizeAdminUserPhone("+91 88103 23087"), "+918810323087");
  assert.equal(normalizeAdminUserEmail(""), null);
  assert.equal(normalizeAdminUserPhone(""), null);
  assert.throws(() => normalizeAdminUserEmail("not-an-email"), (error) => error?.code === "INVALID_USER_EMAIL");
  assert.throws(() => normalizeAdminUserPhone("123"), (error) => error?.code === "INVALID_USER_PHONE");
});

test("an administrator cannot remove their own active admin role", async () => {
  await assert.rejects(
    setAdminUserRole({}, "admin-1", { user_id: "admin-1", role: "admin", enabled: false }),
    (error) => error?.code === "CURRENT_ADMIN_PROTECTED",
  );
});

test("role grants are idempotent and never create duplicate rows", async () => {
  let creates = 0;
  const tx = {
    $queryRawUnsafe: async (sql) => sql.includes("app_auth_users")
      ? [{ id: "user-1", email: "user@example.com", phone: null, provider: "email", user_metadata: {} }]
      : [{ id: "profile-1", user_id: "user-1", display_name: "User", email: "user@example.com", phone: null }],
    user_roles: {
      findFirst: async () => ({ id: "existing-role" }),
      create: async () => { creates += 1; },
    },
  };
  const database = { $transaction: async (callback) => callback(tx) };

  const result = await setAdminUserRole(database, "admin-1", { user_id: "user-1", role: "content", enabled: true });

  assert.equal(result.enabled, true);
  assert.equal(creates, 0);
});

test("articles-only grant atomically replaces old roles and permissions", async () => {
  const changes = [];
  const tx = {
    $queryRawUnsafe: async (sql) => sql.includes("app_auth_users")
      ? [{ id: "manav", phone: "+918810323087" }]
      : sql.includes("profiles") ? [{ user_id: "manav" }] : [],
    user_roles: {
      deleteMany: async (args) => changes.push(["roles", args.where.user_id]),
      create: async (args) => changes.push(["create", args.data.role]),
    },
    user_permissions: { deleteMany: async (args) => changes.push(["permissions", args.where.user_id]) },
  };
  await setAdminUserRole({ $transaction: async (fn) => fn(tx) }, "admin", {
    user_id: "manav", role: "article_writer", enabled: true,
  });
  assert.deepEqual(changes, [["roles", "manav"], ["permissions", "manav"], ["create", "article_writer"]]);
});

test("writer publishing switch changes only publishing and never edit or delete", async () => {
  let invitePermissions;
  let applied;
  const tx = {
    team_invites: {
      findUnique: async () => ({ id: "invite-1", role: "content_writer", status: "accepted", accepted_user_id: "writer-1" }),
      update: async ({ data }) => { invitePermissions = data.permissions; },
    },
    user_roles: { findFirst: async () => ({ id: "role-1" }) },
    user_permissions: { updateMany: async ({ where, data }) => { applied = { where, data }; } },
  };
  const database = { $transaction: async (callback) => callback(tx) };
  await setContentWriterPublish(database, { invite_id: "invite-1", direct_publish: true });
  assert.equal(invitePermissions.length, 4);
  assert.equal(invitePermissions.every((permission) => permission.can_publish && !permission.can_edit && !permission.can_delete), true);
  assert.equal(applied.data.can_publish, true);
  assert.equal(applied.data.can_edit, false);
  assert.equal(applied.data.can_delete, false);
});

test("article writer transfer moves ownership and role without changing public articles", async () => {
  const changes = [];
  const source = { id: "source", phone: "+918810323087", user_metadata: {} };
  const tx = {
    $queryRawUnsafe: async (sql) => sql.includes("app_auth_users") ? [source] : [{ user_id: source.id }],
    user_roles: {
      findMany: async () => [{ role: "article_writer" }], count: async () => 0,
      create: async ({ data }) => changes.push(["grant", data.user_id, data.role]),
      deleteMany: async ({ where }) => changes.push(["revoke", where.user_id]),
    },
    user_permissions: { count: async () => 0 },
    app_auth_users: {
      findUnique: async () => null,
      create: async ({ data }) => { changes.push(["account", data.phone]); return data; },
      update: async ({ where, data }) => changes.push(["sessions", where.id, Boolean(data.user_metadata._sessions_revoked_after)]),
    },
    profiles: { findFirst: async () => null, create: async ({ data }) => changes.push(["profile", data.display_name]) },
    articles: { updateMany: async ({ where, data }) => { changes.push(["articles", where.created_by, data.created_by, where.site_scope]); return { count: 53 }; } },
    app_auth_refresh_tokens: { updateMany: async ({ where }) => changes.push(["refresh", where.user_id]) },
    system_logs: { create: async ({ data }) => changes.push(["audit", data.context.articles_moved]) },
  };
  const result = await transferArticleWriter({ $transaction: async (fn) => fn(tx) }, "admin", {
    source_user_id: source.id, target_phone: "7404199128", target_name: "Abhishek Yadav",
  });
  assert.equal(result.articles_moved, 53);
  assert.deepEqual(changes.map(([action]) => action), ["account", "profile", "articles", "grant", "revoke", "sessions", "refresh", "audit"]);
  assert.deepEqual(changes.find(([action]) => action === "articles").slice(1, 2), ["source"]);
  assert.ok(changes.some(([action, phone]) => action === "account" && phone === "+917404199128"));
});

test("article writer transfer rejects a target with existing privileges", async () => {
  const tx = {
    $queryRawUnsafe: async (sql) => sql.includes("app_auth_users") ? [{ id: "source", phone: "+918810323087" }] : [{ user_id: "source" }],
    user_roles: { findMany: async () => [{ role: "article_writer" }], count: async () => 1 },
    user_permissions: { count: async () => 0 },
    app_auth_users: { findUnique: async () => ({ id: "other", phone: "+917404199128" }) },
  };
  await assert.rejects(transferArticleWriter({ $transaction: async (fn) => fn(tx) }, "admin", {
    source_user_id: "source", target_phone: "7404199128", target_name: "Abhishek Yadav",
  }), (error) => error?.code === "TARGET_ACCESS_EXISTS");
});
