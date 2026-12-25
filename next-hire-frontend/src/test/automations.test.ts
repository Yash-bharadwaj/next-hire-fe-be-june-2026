import { describe, expect, it } from "vitest";
import { automationParts, conditionText, eventText, findGap, withEvent } from "@/lib/automations";
import type { AutomationInput, Catalogue, Connection } from "@/services/automationService";

const catalogue: Catalogue = {
  modules: [
    {
      key: "job",
      label: "Job",
      fields: [
        { name: "priority", label: "Priority", type: "choice", options: ["low", "high"] },
        { name: "remote", label: "Remote", type: "yes_no" },
      ],
    },
    {
      key: "candidate",
      label: "Candidate",
      fields: [{ name: "phone", label: "Phone", type: "text", isPrivate: true }],
    },
    { key: "submission", label: "Submission", fields: [{ name: "status", label: "Status", type: "choice" }] },
  ],
  events: [
    { type: "job.created", module: "job", label: "Job is created", modules: ["job"], action: "created" },
    {
      type: "submission.hired",
      module: "submission",
      label: "Candidate is hired",
      modules: ["submission", "job", "candidate"],
      field: "status",
      to: ["hired"],
    },
    {
      type: "custom:1",
      module: "job",
      label: "Urgent",
      modules: ["job"],
      field: "priority",
      from: "low",
      to: ["high"],
    },
  ],
  operators: [
    { key: "is", label: "is", types: ["text", "choice", "yes_no"] },
    { key: "is_empty", label: "is empty", types: ["text", "choice"] },
  ],
};
const automation: AutomationInput = {
  name: "",
  event_type: "submission.hired",
  match: "all",
  conditions: [
    { field: "job.priority", operator: "is", value: "high" },
    { field: "candidate.phone", operator: "is_empty" },
  ],
  actions: [{ kind: "webhook", connection_id: "1", include: ["candidate.phone"] }],
  is_active: false,
};

describe("automations", () => {
  it("puts events and conditions in words", () => {
    expect(catalogue.events.map((event) => eventText(catalogue, event))).toEqual([
      "A new job is saved",
      "Status changes to Hired",
      "Priority changes from Low to High",
    ]);
    expect(conditionText(catalogue, { field: "job.remote", operator: "is", value: false })).toBe("Job: Remote is No");
    expect(conditionText(catalogue, { field: "job.priority", operator: "is" })).toBe("…");
    expect(automationParts(catalogue, [{ id: "1", name: "Zapier" } as Connection], automation)).toEqual({
      event: "Candidate is hired",
      conditions: "Job: Priority is High and Candidate: Phone is empty",
      receivers: "Zapier",
    });
  });

  it("keeps only what fits when another event is chosen", () => {
    const changed = withEvent(catalogue, automation, "job.created");
    expect(changed.conditions).toEqual([automation.conditions[0]]);
    expect(changed.actions[0].include).toEqual([]);
  });

  it("says what is still missing", () => {
    expect(findGap(catalogue, automation)).toBeUndefined();
    expect(findGap(catalogue, { ...automation, event_type: "" })).toBe("Choose what starts the automation");
    const conditions = [{ field: "job.priority", operator: "is", value: "" }];
    expect(findGap(catalogue, { ...automation, conditions })).toBe("Finish the condition, or remove it");
    const actions = [{ kind: "webhook" as const, connection_id: "" }];
    expect(findGap(catalogue, { ...automation, actions })).toBe("Choose where to send the webhook");
  });
});
