import { describe, expect, it } from "vitest";
import {
  answerFields,
  automationParts,
  conditionText,
  eventText,
  fieldsOf,
  findGap,
  newAutomation,
  savedText,
  toShownText,
  toStoredText,
  unusedIdeas,
  withEvent,
} from "@/lib/automations";
import { emptyTemplate, listOptions, templateGap } from "@/lib/templates";
import type { Automation, AutomationInput, Catalogue, Connection, Timing } from "@/services/automationService";
import type { Template, TemplateInput } from "@/services/templateService";

const catalogue: Catalogue = {
  modules: [
    {
      key: "job",
      label: "Job",
      comes_with: ["job"],
      fields: [
        { name: "priority", label: "Priority", type: "choice", options: ["low", "high"] },
        { name: "remote", label: "Remote", type: "yes_no" },
      ],
    },
    {
      key: "candidate",
      label: "Candidate",
      comes_with: ["candidate"],
      fields: [{ name: "phone", label: "Phone", type: "text", isPrivate: true }],
    },
    {
      key: "submission",
      label: "Submission",
      comes_with: ["submission", "job", "candidate"],
      fields: [
        { name: "status", label: "Status", type: "choice" },
        { name: "skills", label: "Skills", type: "list" },
      ],
    },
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
  choices: {
    matches: [],
    actions: [],
    formats: [],
    sources: [],
    units: [],
    priorities: [],
    templates: [],
    blocks: [],
    paper_sizes: [{ key: "A4", label: "A4" }],
    paper_directions: [{ key: "portrait", label: "Upright" }],
    changes: [],
  },
  imports: [],
  lists: [{ key: "job.submissions", module: "job", label: "Submissions of the job" }],
  changeable: [{ field: "submission.status", options: ["hired"], final: [] }],
  ideas: [],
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

const gapOf = (value: AutomationInput, templates: Template[] = []) => findGap(catalogue, value, templates);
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
    expect(gapOf({ ...forPerson, conditions: [] })).toContain("candidate.phone");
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
    expect(gapOf({ ...automation, event_type: "task.due", conditions: [], timing: null })).toBe("Enter how much time");
  });

  it("shows details in a text by name", () => {
    const fields = fieldsOf(catalogue, "job");
    const stored = "About {{job.priority}} and {{job.gone}} {x}";
    const shown = "About {Job: Priority} and {{job.gone}} {x}";
    expect(toShownText(stored, fields)).toBe(shown);
    expect(toStoredText(shown, fields)).toBe(stored);
  });

  it("says what is still missing", () => {
    expect(gapOf(automation)).toBeUndefined();
    expect(gapOf({ ...automation, event_type: "" })).toBe("Choose what starts the automation");
    const conditions = [{ field: "job.priority", operator: "is", value: "" }];
    expect(gapOf({ ...automation, conditions })).toBe("Finish the condition, or remove it");
    const actions = [{ kind: "webhook" as const, connection_id: "" }];
    expect(gapOf({ ...automation, actions })).toBe("Choose where to send the webhook");
  });

  it("changes a record only when the event brings one", () => {
    const change = { kind: "change" as const, field: "submission.status", value: "hired" };
    const withChange = { ...automation, actions: [change] };
    expect(automationParts(catalogue, names, withChange).actions).toBe("set Submission: Status to Hired");
    expect(gapOf(withChange)).toBeUndefined();
    expect(gapOf({ ...withChange, actions: [{ ...change, value: "" }] })).toBe("Choose the new value");
    expect(withEvent(catalogue, withChange, "job.created").actions).toEqual([]);
  });

  it("offers the ready-made ones that aren't used, and starts filled in", () => {
    const idea = { key: "tell-me", problem: "", name: "Tell me", event_type: "submission.hired", actions: [email] };
    const known = { ...catalogue, ideas: [idea] };
    const own = (kind: "email" | "webhook") =>
      [{ event_type: "submission.hired", actions: [{ kind }] }] as unknown as Automation[];
    expect(unusedIdeas(known, own("webhook"))).toEqual([idea]);
    expect(unusedIdeas(known, own("email"))).toEqual([]);
    expect(newAutomation(known, { idea: "tell-me" })).toMatchObject({ name: "Tell me", actions: [email] });
    expect(newAutomation(known, { event: "task.due" }).timing?.unit).toBe("days");
  });

  it("puts saved time in words", () => {
    expect([0, 1, 40, 60, 95, 1500].map(savedText)).toEqual([
      "None yet",
      "About 1 minute",
      "About 40 minutes",
      "About 1 hour",
      "About 1.6 hours",
      "About 25 hours",
    ]);
  });

  it("asks for a template that the event can fill", () => {
    const template = { id: "1", kind: "email", module: "submission", is_active: true } as Template;
    const withTemplate = { ...automation, actions: [{ kind: "email" as const, to: "me", template_id: "1" }] };
    expect(gapOf(withTemplate, [template])).toBeUndefined();
    expect(gapOf(withTemplate, [{ ...template, is_active: false }])).toBe("Choose an email that fits this event");
    expect(gapOf(withTemplate, [{ ...template, module: "interview" }])).toBe("Choose an email that fits this event");
    expect(gapOf(withTemplate)).toBe("Choose an email that fits this event");
  });

  it("offers a kept answer only to the actions after it", () => {
    const keep = [{ key: "detail_1", label: "Employee number", path: "id" }];
    const ask = { kind: "webhook" as const, connection_id: "1", awaits_answer: true, keep };
    const tell = { kind: "notice" as const, to: "me", title: "Number {{answer.detail_1}}" };
    expect(answerFields([ask, tell], 1).map(({ fullLabel }) => fullLabel)).toEqual(["Answer: Employee number"]);
    expect(gapOf({ ...automation, actions: [ask, tell] })).toBeUndefined();
    expect(gapOf({ ...automation, actions: [tell, ask] })).toContain("answer.detail_1");
    expect(gapOf({ ...automation, actions: [{ ...ask, awaits_answer: undefined }, tell] })).toContain("detail_1");
  });
});

describe("templates", () => {
  const letter: TemplateInput = {
    ...emptyTemplate("document", catalogue),
    module: "submission",
    title: "For {{job.priority}}",
    content: { blocks: [{ type: "text", text: "Hello" }] },
  };

  it("say what is still missing", () => {
    expect(templateGap(catalogue, letter)).toBeUndefined();
    expect(templateGap(catalogue, { ...letter, module: "" })).toBe("Choose what it is about");
    expect(templateGap(catalogue, { ...letter, module: "candidate" })).toContain("job.priority");
    const blocks = [{ type: "list" as const, list: "job.submissions" }];
    expect(templateGap(catalogue, { ...letter, content: { blocks } })).toBe("Choose which list to show");
    expect(templateGap(catalogue, { ...letter, module: "job", content: { blocks } })).toBeUndefined();
  });

  it("offer the lists of their record", () => {
    expect(listOptions(catalogue, "job").map(({ label }) => label)).toEqual(["Submissions of the job"]);
    expect(listOptions(catalogue, "submission").map(({ value }) => value)).toEqual(["submission.skills"]);
  });
});
