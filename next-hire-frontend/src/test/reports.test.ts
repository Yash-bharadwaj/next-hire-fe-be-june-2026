import type { Catalogue } from "@/services/automationService";
import { describe, expect, it } from "vitest";
import { whereToFind } from "@/components/automation/agents/agentLook";
import { exportOf } from "@/components/reports/reportExport";
import { narrowedTo, NO_REPORT_FILTERS } from "@/components/reports/ReportFilters";
import { barTitle, beforeOf, shortDay } from "@/components/reports/reportView";
import { documentTypeOf, endingOf } from "@/lib/documents";
import type { Report } from "@/services/reportService";
import type { Template } from "@/services/templateService";
import { buildCsv } from "@/utils/csv";

const bar = {
  day: "2026-12-01",
  applications: 3,
  rejected: 1,
  withdrawn: 1,
  interviews: 1,
  placements: 1,
  revenue: { INR: 180000 },
};
const client = { id: "c1", name: "Harbor", industry: "Logistics", active_jobs: 2, applications: 3, placements: 1 };
const report = {
  from: "2026-12-01",
  to: "2026-12-29",
  step: "week",
  currencies: ["INR", "USD"],
  series: [bar],
  clients: [{ ...client, revenue: { INR: 180000 } }],
  industries: [{ ...client, name: "Logistics", clients: 1, revenue: {} }],
  choices: {
    clients: [{ value: "c1", label: "Harbor" }],
    recruiters: [{ value: "r1", label: "Rhea Kapoor" }],
    job_types: ["contract"],
  },
} as unknown as Report;

describe("reports", () => {
  it("names the days that a bar stands for", () => {
    expect(shortDay("2026-12-01", { step: "day", series: [bar] })).toBe("Dec 1");
    expect(shortDay("2026-12-01", { step: "month", series: [bar] })).toBe("Dec");
    const twoYears = Array.from({ length: 24 }, () => bar);
    expect(shortDay("2026-12-01", { step: "month", series: twoYears })).toBe("Dec 2026");
    expect(barTitle(bar, { step: "week" })).toBe("Week from Dec 1, 2026");
  });

  it("says what a period is compared with", () => {
    expect(beforeOf(report, "custom")).toBe("the 29 days before");
    expect(beforeOf({ from: "2026-12-01", to: "2026-12-01" }, "custom")).toBe("the day before");
    expect(beforeOf(report, "year")).toBe("the year before");
  });

  it("exports what the open tab shows, with a column for each currency", () => {
    const csvOf = (tab: string) => {
      const { columns, fetchRows } = exportOf(report, tab, (one) => barTitle(one, report));
      return buildCsv(fetchRows() as never[], columns).split("\n");
    };
    expect(csvOf("performance")).toEqual([
      "Period,Applications,Of These Rejected,Of These Withdrawn,Interviews,Placements,Revenue (INR),Revenue (USD)",
      '"Week from Dec 1, 2026",3,1,1,1,1,180000,0',
    ]);
    expect(csvOf("clients")[1]).toBe("Harbor,Logistics,2,3,1,180000,0");
    expect(csvOf("industries")[1]).toBe("Logistics,1,2,3,1,0,0");
  });

  it("says in words what it is narrowed to", () => {
    expect(narrowedTo(NO_REPORT_FILTERS, report)).toEqual([]);
    const filters = { ...NO_REPORT_FILTERS, client: "c1", recruiter: "r1", job_type: "contract" };
    expect(narrowedTo(filters, report)).toEqual(["Client: Harbor", "Recruiter: Rhea Kapoor", "Job type: Contract"]);
  });
});

describe("documents", () => {
  it("knows a file by its ending", () => {
    expect(["Resume.PDF", "cv.doc", "cv.docx", "photo.JPEG", "notes.rtf", "Offer letter"].map(documentTypeOf)).toEqual([
      "PDF",
      "DOC",
      "DOCX",
      "IMG",
      "OTHER",
      "OTHER",
    ]);
    expect(endingOf("documents/a1-9.doc?expires=1&signature=x.pdf")).toBe(".doc");
    expect(endingOf("v1.2 final version")).toBe("");
  });
});

describe("agents", () => {
  it("says where an agent is once it is on", () => {
    const catalogue = {
      page_sections: {
        job: [
          { key: "overview", label: "Overview" },
          { key: "notes", label: "Notes" },
        ],
      },
    } as unknown as Catalogue;
    const agent = (module: string, content = {}) => ({ module, content }) as Template;
    expect(whereToFind(catalogue, agent("job"))).toBe("Its answers are in the Overview of a job, under AI Agents.");
    expect(whereToFind(catalogue, agent("job", { section: "notes", popup: true }))).toBe(
      "Its answers are in the Notes of a job, under AI Agents, and open in a popup.",
    );
    expect(whereToFind(catalogue, agent("client", { shown_in: "whats_new" }))).toMatch(/What's New/);
    expect(whereToFind(catalogue, agent("task"))).toBe("Its answers are in Event Manager.");
  });
});
