import { describe, expect, it } from "vitest";
import {
  automationParts,
  conditionText,
  eventText,
  fieldsOf,
  findGap,
  toShownText,
  toStoredText,
  withEvent,
} from "@/lib/automations";
import type { AutomationInput, Catalogue, Connection, Timing } from "@/services/automationService";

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
    ...(["date", "silence"] as const).map((kind) => ({
      type: kind === "date" ? "task.due" : "task.waiting",
      module: "job",
      label: "Time",
      modules: ["job"],
      time: {
        phrase: kind === "date" ? "{time} a task" : "a task waits for {time}",
        kind,
        units: ["days" as const],
        usual: { amount: 1, unit: "days" as const, direction: "after" as const },
      },
    })),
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

const names = { connections: [{ id: "1", name: "Zapier" } as Connection], team: [] };
const email = { kind: "email" as const, to: "candidate", title: "Hi {{candidate.phone}}", text: "Text" };

describe("automations", () => {
  it("puts events and conditions in words", () => {
    expect(catalogue.events.map((event) => eventText(catalogue, event))).toEqual([
      "A new job is saved",
      "Status changes to Hired",
      "Priority changes from Low to High",
      "Some time before or after a task",
      "A task waits for some time",
    ]);
    expect(conditionText(catalogue, { field: "job.remote", operator: "is", value: false })).toBe("Job: Remote is No");
    expect(conditionText(catalogue, { field: "job.priority", operator: "is" })).toBe("…");
    expect(automationParts(catalogue, names, automation)).toEqual({
      event: "Candidate is hired",
      isMoment: false,
      conditions: "Job: Priority is High and Candidate: Phone is empty",
      actions: "send a webhook to Zapier",
    });
  });

  it("keeps only what fits when another event is chosen", () => {
    const changed = withEvent(catalogue, automation, "job.created");
    expect(changed.conditions).toEqual([automation.conditions[0]]);
    expect(changed.actions).toEqual([{ kind: "webhook", connection_id: "1", include: [] }]);
    const forPerson = withEvent(catalogue, { ...automation, actions: [email] }, "job.created");
    expect(forPerson.actions).toEqual([{ ...email, to: "me" }]);
    expect(findGap(catalogue, { ...forPerson, conditions: [] })).toContain("candidate.phone");
  });

  it("puts time and several actions in words", () => {
    const actions = [
      { kind: "task" as const, to: "me", title: "Prepare", priority: "low" as const },
      { ...email, wait: { amount: 2, unit: "hours" as const } },
    ];
    const say = (event_type: string, timing: Timing) => {
      const parts = automationParts(catalogue, names, { ...automation, event_type, timing, conditions: [], actions });
      return `${parts.event}: ${parts.actions}`;
    };
    const does = "create a task for me and send an email to the candidate after 2 hours";
    const before: Timing = { amount: 1, unit: "days", direction: "before" };
    expect(say("task.due", before)).toBe(`1 day before a task: ${does}`);
    expect(say("task.due", { ...before, amount: 0, direction: "after" })).toBe(`On the day of a task: ${does}`);
    expect(say("task.waiting", { ...before, amount: 3 })).toBe(`a task waits for 3 days: ${does}`);
    expect(findGap(catalogue, { ...automation, event_type: "task.due", conditions: [], timing: null })).toBe(
      "Enter how much time",
    );
  });

  it("shows details in a text by name", () => {
    const fields = fieldsOf(catalogue, "job");
    const stored = "About {{job.priority}} and {{job.gone}} {x}";
    const shown = "About {Job: Priority} and {{job.gone}} {x}";
    expect(toShownText(stored, fields)).toBe(shown);
    expect(toStoredText(shown, fields)).toBe(stored);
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
