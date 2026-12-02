import { describe, it, expect } from "vitest";
import { can, canAccessModule, highestRole, AppRole } from "@/lib/rbac";

describe("RBAC capability matrix", () => {
  it("admin can do everything", () => {
    const roles: AppRole[] = ["admin"];
    expect(can(roles, "articles", "delete")).toBe(true);
    expect(can(roles, "leads", "edit")).toBe(true);
    expect(can(roles, "integrations", "create")).toBe(true);
  });

  it("manager cannot delete but can edit content", () => {
    const roles: AppRole[] = ["manager"];
    expect(can(roles, "articles", "edit")).toBe(true);
    expect(can(roles, "articles", "delete")).toBe(false);
    expect(can(roles, "media", "create")).toBe(true);
    expect(can(roles, "media", "delete")).toBe(false);
    expect(can(roles, "articles", "publish")).toBe(true);
    expect(can(roles, "leads", "view")).toBe(true);
    expect(can(roles, "leads", "edit")).toBe(false);
  });

  it("Content Head publishes only articles, colleges, courses, and exams", () => {
    const roles: AppRole[] = ["content_head"];
    expect(can(roles, "articles", "publish")).toBe(true);
    expect(can(roles, "colleges", "create")).toBe(true);
    expect(can(roles, "courses", "edit")).toBe(true);
    expect(can(roles, "exams", "publish")).toBe(true);
    expect(can(roles, "articles", "delete")).toBe(false);
    expect(can(roles, "leads", "view")).toBe(false);
    expect(can(roles, "media", "edit")).toBe(true);
    expect(can(roles, "scholarships", "view")).toBe(false);
    expect(can(roles, "faqs", "delete")).toBe(true);
    for (const module of ["articles", "colleges", "courses", "exams", "media"] as const) {
      expect(can(roles, module, "delete")).toBe(false);
    }
    for (const role of ["manager", "content", "content_writer"] as const) {
      expect(can([role], "faqs", "delete")).toBe(false);
    }
  });

  it("article writer has Content Head article controls without other admin modules", () => {
    const roles: AppRole[] = ["article_writer"];
    for (const action of ["view", "create", "edit", "publish"] as const) expect(can(roles, "articles", action)).toBe(true);
    expect(can(roles, "faqs", "delete")).toBe(true);
    for (const module of ["colleges", "courses", "exams", "users", "leads"] as const) expect(canAccessModule(roles, module)).toBe(false);
    expect(can(roles, "media", "view")).toBe(true);
    expect(can(roles, "media", "create")).toBe(true);
    expect(can(roles, "media", "delete")).toBe(false);
    expect(can(roles, "articles", "delete")).toBe(false);
  });

  it("content editor can manage all editorial modules but cannot publish", () => {
    const roles: AppRole[] = ["content"];
    expect(can(roles, "colleges", "edit")).toBe(true);
    expect(can(roles, "course_fees", "create")).toBe(true);
    expect(can(roles, "scholarships", "edit")).toBe(true);
    expect(can(roles, "jobs", "edit")).toBe(true);
    expect(can(roles, "articles", "publish")).toBe(false);
    expect(can(roles, "articles", "delete")).toBe(false);
    expect(can(roles, "leads", "view")).toBe(false);
  });

  it("content writer can create four content types but cannot change existing records", () => {
    const roles: AppRole[] = ["content_writer"];
    for (const module of ["articles", "colleges", "courses", "exams"] as const) {
      expect(can(roles, module, "create")).toBe(true);
      expect(can(roles, module, "view")).toBe(true);
      expect(can(roles, module, "edit")).toBe(false);
      expect(can(roles, module, "delete")).toBe(false);
      expect(can(roles, module, "publish")).toBe(false);
    }
    expect(can(roles, "leads", "view")).toBe(false);
  });

  it("editor has scoped access", () => {
    const roles: AppRole[] = ["editor"];
    expect(can(roles, "articles", "edit")).toBe(true);
    expect(can(roles, "articles", "delete")).toBe(false);
    expect(can(roles, "colleges", "create")).toBe(true);
    expect(can(roles, "colleges", "edit")).toBe(false);
    expect(can(roles, "leads", "view")).toBe(false);
  });

  it("contributor only edits own articles", () => {
    const roles: AppRole[] = ["contributor"];
    expect(can(roles, "articles", "create")).toBe(true);
    expect(can(roles, "articles", "edit_own")).toBe(true);
    expect(can(roles, "articles", "edit")).toBe(false);
    expect(can(roles, "articles", "delete")).toBe(false);
    expect(can(roles, "colleges", "view")).toBe(false);
  });

  it("plain user has no admin module access", () => {
    expect(canAccessModule(["user"], "articles")).toBe(false);
    expect(canAccessModule(["user"], "leads")).toBe(false);
  });

  it("highestRole picks correct precedence", () => {
    expect(highestRole(["user", "editor", "admin"])).toBe("admin");
    expect(highestRole(["content", "content_head"])).toBe("content_head");
    expect(highestRole(["contributor", "editor"])).toBe("editor");
    expect(highestRole([])).toBe("user");
  });

  it("multi-role union: contributor + manager gets manager edit on articles", () => {
    expect(can(["contributor", "manager"], "articles", "edit")).toBe(true);
  });
});
