import { findSignupErrors, splitFullName } from "@/lib/signup";
import { AxiosError, type AxiosResponse } from "axios";
import { strFromU8, unzipSync } from "fflate";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { describeFilters, NO_FILTERS, toSearchParams, wrongRanges } from "@/components/search/searchFilters";
import { findTopic, topicsFor } from "@/components/maya/helpTopics";
import { getNextStep } from "@/components/submission/nextStep";
import { activeUrl, navigationFor } from "@/config/navigation";
import { runBulk } from "@/lib/bulk";
import { getErrorMessage } from "@/lib/errors";
import { formatDay, parseDay, toDayValue } from "@/lib/format";
import { getStatus } from "@/lib/status";
import { buildCsv } from "@/utils/csv";
import { buildXlsx } from "@/utils/xlsx";

describe("search filters", () => {
  it("makes a chip for each filter that is used", () => {
    const filters = { ...NO_FILTERS, search: " react ", experienceMin: "2", experienceMax: "5", location: "Pune" };
    expect(describeFilters(filters).map((chip) => chip.label)).toEqual(['"react"', "Pune", "2 - 5 yrs exp"]);
    expect(toSearchParams(filters)).toMatchObject({ search: "react", experience_min: 2, salary_min: undefined });
  });

  it("notices a range the wrong way round", () => {
    const filters = { ...NO_FILTERS, salaryMin: "900", salaryMax: "1000", experienceMin: "9", experienceMax: "1" };
    expect(wrongRanges(filters)).toEqual({ experience: true, salary: false });
    expect(describeFilters(filters)).toHaveLength(1);
  });
});

describe("error messages", () => {
  const answered = (data: unknown) =>
    new AxiosError("The request didn't go through", "", undefined, undefined, { data } as AxiosResponse);

  it("prefers the server's reason over technical text", () => {
    expect(getErrorMessage(answered({ message: "Job not found" }), "Couldn't load")).toBe("Job not found");
    expect(getErrorMessage(answered({ message: "Invalid", errors: [{ message: "Enter a title" }] }), "")).toBe(
      "Enter a title",
    );
    expect(getErrorMessage(new AxiosError("Network Error"), "Couldn't load")).toBe("Couldn't load");
  });
});

describe("days", () => {
  it("never move to another day because of the time zone", () => {
    for (const day of ["2026-01-01", "2026-03-29", "2026-12-31"]) expect(toDayValue(parseDay(day)!)).toBe(day);
    expect(formatDay("2026-01-31")).toContain("31");
  });
});

describe("statuses", () => {
  it("have a readable name, also when they are new", () => {
    expect(getStatus("job", "ACTIVE").label).toBe("Active");
    expect(getStatus("job", "on_ice")).toEqual({ label: "On Ice", tone: "gray" });
    expect(getStatus("job", null).label).toBe("Not Set");
  });
});

describe("exports", () => {
  const columns = [
    { header: "Name", accessor: (row: string[]) => row[0] },
    { header: "Phone", accessor: (row: string[]) => row[1] },
  ];

  it("keeps commas, quotes and line breaks in one CSV cell", () => {
    expect(buildCsv([['Rao, "Asha"', "a\nb"]], columns)).toBe('Name,Phone\n"Rao, ""Asha""","a\nb"');
  });

  it("doesn't let a spreadsheet run text from a record as a formula", () => {
    expect(buildCsv([["=HYPERLINK(1)", "+1 (555) 100-2000"]], columns)).toBe(
      "Name,Phone\n'=HYPERLINK(1),+1 (555) 100-2000",
    );
  });

  it("writes an Excel file with escaped text and real numbers", () => {
    const files = unzipSync(buildXlsx("Jobs/2026", ["Title", "Pay"], [["R&D <lead>", 5]]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("R&amp;D &lt;lead&gt;");
    expect(sheet).toContain("<v>5</v>");
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Jobs 2026"');
  });
});

describe("menus", () => {
  it("mark the entry of the open page, for every role", () => {
    for (const role of ["recruiter", "candidate", "vendor"]) {
      const { sections } = navigationFor(role);
      const urls = sections.flatMap((section) => section.entries).map((entry) => entry.url);
      expect(new Set(urls).size).toBe(urls.length);
      const [pathname, search = ""] = urls[1].split("?");
      expect(activeUrl(sections, pathname, search && `?${search}`)).toBe(urls[1]);
    }
  });
});

describe("what happens next with an application", () => {
  it("says something for every open status and nothing for a closed one", () => {
    expect(getNextStep({ status: "shortlisted" })).toBe("An interview invitation.");
    expect(getNextStep({ status: "technical_round" })).toMatch(/^The result of the /);
    expect(getNextStep({ status: "hired" })).toBeNull();
    expect(getNextStep({ status: "rejected" })).toBeNull();
    expect(getNextStep({ status: "withdrawn" })).toBeNull();
  });
});

describe("the guide", () => {
  it("answers by topic, and admits when it has no answer", () => {
    const topics = topicsFor("candidate");
    expect(findTopic(topics, "When is my interview?")?.link?.to).toBe("/dashboard/interviews");
    expect(findTopic(topics, "zzz")).toBeUndefined();
    expect(topicsFor("client")).toEqual([]);
  });
});

describe("sign-up", () => {
  it("keeps every part of a long name", () => {
    expect(splitFullName(" Maria  De La Cruz ")).toEqual({ first_name: "Maria", last_name: "De La Cruz" });
    expect(splitFullName("Cher")).toEqual({ first_name: "Cher", last_name: "" });
  });

  it("says what is wrong in each field", () => {
    expect(findSignupErrors({ email: "a@b", password: "short", confirmPassword: "other" }, ["email", "name"])).toEqual({
      email: "Enter a valid email address",
      password: "Min. 8 characters",
      confirmPassword: "Doesn't match",
      name: "Required",
    });
    expect(
      findSignupErrors({ email: "a@b.com", password: "Password1", confirmPassword: "Password1" }, ["email"]),
    ).toEqual({});
  });
});

describe("bulk changes", () => {
  it("offers Undo when everything that changed can be put back", async () => {
    const warning = vi.spyOn(toast, "warning").mockReturnValue(1);
    const run = (allowed: string[]) =>
      runBulk(["a", "b", "c"], (item) => (item === "c" ? Promise.reject(new Error("No")) : Promise.resolve()), {
        noun: "job",
        verb: "updated",
        nameOf: (item) => item,
        undo: () => {},
        canUndo: (item) => allowed.includes(item),
      });
    await run(["a", "b"]);
    await run(["a"]);
    expect(warning.mock.calls.map(([, options]) => !!options?.action)).toEqual([true, false]);
    warning.mockRestore();
  });
});
