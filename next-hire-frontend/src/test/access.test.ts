import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { navigationFor, sidebarFor } from "@/config/navigation";
import { pageRule } from "@/config/pages";
import { isAllowed, RULE_NAMES } from "@/lib/access";
import { pageAfterSignIn, signInUrl } from "@/lib/signIn";

const SERVER_RULES = join(process.cwd(), "../next-hire-backend/src/access/rules.ts");

describe("access", () => {
  it.runIf(existsSync(SERVER_RULES))("only asks about rules the server has", () => {
    const rules = readFileSync(SERVER_RULES, "utf8");
    expect(RULE_NAMES.filter((name) => !rules.includes(`"${name}":`))).toEqual([]);
  });

  it("knows who may open every page of the dashboard and every menu entry", () => {
    const app = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
    const dashboard = app.slice(app.indexOf("<Route element={<PageAccess />}>"), app.indexOf('path="/preview"'));
    const pages = [...dashboard.matchAll(/path="([^"]+)"/g)].map(([, path]) => `/dashboard/${path}`);
    expect(pages.length).toBeGreaterThan(30);
    const menus = [
      ...["recruiter", "candidate", "vendor"].map((role) => navigationFor(role)),
      sidebarFor("recruiter", "/dashboard/settings"),
    ].flatMap(({ sections }) => sections.flatMap(({ entries }) => entries.map(({ url }) => url)));
    expect([...pages, ...menus].filter((page) => !pageRule(page))).toEqual([]);
  });

  it("tells pages apart and keeps unknown ones closed", () => {
    expect(pageRule("/dashboard/jobs/new")).toBe("job.create");
    expect(pageRule("/dashboard/jobs/123")).toBe("account.own");
    expect(pageRule("/dashboard/settings/?tab=users")).toBe("team.manage");
    expect(pageRule("/dashboard/settings?tab=event-binding")).toBe("automation.use");
    expect(pageRule("/dashboard/settings")).toBe("team.view");
    expect(pageRule("/dashboard/secret")).toBeUndefined();
  });

  it("says no until the server says yes", () => {
    expect(isAllowed(undefined, "job.delete")).toBe(false);
    expect(isAllowed({}, "job.delete")).toBe(false);
    expect(isAllowed({ may: ["job.manage"] }, "job.delete")).toBe(false);
    expect(isAllowed({ may: ["job.delete"] }, "job.delete")).toBe(true);
  });
});

describe("after signing in", () => {
  const opens = (page: string) => pageAfterSignIn(new URL(signInUrl(page), window.location.origin).search);

  it("opens the page that was asked for", () => {
    expect(opens("/dashboard/interviews/1?tab=notes#top")).toBe("/dashboard/interviews/1?tab=notes#top");
    expect(opens("/job/1/apply")).toBe("/job/1/apply");
    expect(pageAfterSignIn("")).toBe("/dashboard");
  });

  it("never opens another site, or the sign-in page again", () => {
    const wrong = [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "javascript:alert(1)",
    ];
    wrong.push("evil", "/", "/auth/login", "/auth", "/x/..//evil.example");
    for (const page of wrong) expect(opens(page), page).toBe("/dashboard");
  });
});
