import { describe, expect, it } from "vitest";
import {
  answerFields,
  automationParts,
  canHappenTogether,
  conditionText,
  eventText,
  fieldsOf,
  findGap,
  isWrittenByAi,
  findEvent,
  newAutomation,
  withAgents,
  savedText,
  toShownText,
  toStoredText,
  startGap,
  startsFor,
  suggestedTrigger,
  turnedOnText,
  unknownDetail,
  unusedIdeas,
  withAction,
  withAgent,
  withEvent,
  withStart,
} from "@/lib/automations";
import { numbersOf } from "@/components/automation/agents/agentLook";
import { formatExactCurrency } from "@/lib/format";
import { runsWhen, startHint } from "@/components/automation/agents/agentLook";
import { agentFormGap, readParameters } from "@/lib/agents";
import { replaceWords } from "@/lib/ownPage";
import {
  emptyTemplate,
  findOpenPlaces,
  listOptions,
  newBlock,
  templateGap,
  withColumns,
  withKeys,
} from "@/lib/templates";
import type {
  Action,
  AgentAction,
  Automation,
  AutomationInput,
  CatalogueEvent,
  Catalogue,
  Connection,
  Timing,
} from "@/services/automationService";
import type { AgentAnswer, Template, TemplateInput } from "@/services/templateService";

const catalogue: Catalogue = {
  web_modules: ["client", "job"],
  report_places: [{ key: "whats_new", module: "client", label: "What's New" }],
  usual_starts: { job: { event_type: "task.due", timing: null }, submission: { event_type: "submission.hired" } },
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
      label: "Candidate Hired",
      phrase: "a candidate is hired",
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
    fetch_every: [],
    answers: [],
    agent_areas: [],
    agent_types: [],
  },
  permissions: [],
  readings: [
    { key: "job.description", module: "job", label: "Job description" },
    { key: "candidate.career", module: "candidate", label: "Career" },
  ],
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

const gapOf = (value: AutomationInput, templates: Template[] = []) => findGap(catalogue, value, templates, []);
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
      event: "a candidate is hired",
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

  it("says when an event will run once it is turned on", () => {
    const phrased = {
      ...catalogue,
      events: catalogue.events.map((event) => ({ ...event, phrase: `${event.module} news arrives` })),
    };
    expect(turnedOnText(phrased, { event_type: "job.created" })).toBe("Turned on. It runs when job news arrives.");
    const timing: Timing = { amount: 1, unit: "days", direction: "before" };
    expect(turnedOnText(catalogue, { event_type: "task.due", timing })).toBe("Turned on. It runs 1 day before a task.");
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
    expect(gapOf({ ...automation, event_type: "" })).toBe("Choose a trigger");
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

  it("fills in an agent where a ready-made one needs one", () => {
    const agent = { id: "a", kind: "agent", module: "submission", is_active: true } as Template;
    const start = { ...automation, actions: [{ kind: "agent" as const, agent_id: "", keep: [] }] };
    const event = findEvent(catalogue, automation.event_type);
    expect(withAgents(start, [{ ...agent, is_active: false }], event).actions).toMatchObject([{ agent_id: "" }]);
    expect(withAgents(start, [agent], event).actions).toMatchObject([{ agent_id: "a" }]);
  });

  it("asks for a template that the event can fill", () => {
    const template = { id: "1", kind: "email", module: "submission", is_active: true } as Template;
    const withTemplate = { ...automation, actions: [{ kind: "email" as const, to: "me", template_id: "1" }] };
    expect(gapOf(withTemplate, [template])).toBeUndefined();
    expect(gapOf(withTemplate, [{ ...template, is_active: false }])).toBe("Choose an email that fits this trigger");
    expect(gapOf(withTemplate, [{ ...template, module: "interview" }])).toBe("Choose an email that fits this trigger");
    expect(gapOf(withTemplate)).toBe("Choose an email that fits this trigger");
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

describe("AI agents", () => {
  const answers: AgentAnswer[] = [
    { key: "fit", label: "Fit", type: "choice", options: ["Strong", "Weak"] },
    { key: "summary", label: "Summary", type: "text" },
  ];
  const agent = { id: "a1", kind: "agent", module: "job", content: { instructions: "Read it", answers } } as Template;
  const empty: AgentAction = { kind: "agent", agent_id: "", keep: [] };

  it("names the answers of a second agent apart from those of the first", () => {
    const first = withAgent(empty, agent, []);
    expect(first.keep.map(({ key }) => key)).toEqual(["fit", "summary"]);
    expect(withAgent(empty, agent, ["fit"]).keep).toEqual([
      { key: "fit_2", label: "Fit (2)", path: "fit" },
      { key: "summary", label: "Summary", path: "summary" },
    ]);
  });

  it("lets the notice after a new agent say what the agent found", () => {
    const notice: Action = { kind: "notice", to: "me", title: "Screened" };
    const chosen = withAgent(empty, agent, []);
    expect(withAction([empty, notice], 0, chosen, [agent])[1]).toEqual({
      ...notice,
      title: "Screened: {{answer.fit}}",
    });
    // Another choice later leaves the text as the person has it.
    expect(withAction([chosen, notice], 0, chosen, [agent])[1]).toEqual(notice);
  });

  it("knows which emails tell a candidate what an AI wrote", () => {
    const before = [withAgent(empty, agent, [])];
    const email: Action = { kind: "email", to: "candidate", title: "Hello", text: "{{answer.summary}}" };
    expect(isWrittenByAi(email, before, [])).toBe(true);
    expect(isWrittenByAi({ ...email, text: "Hello" }, before, [])).toBe(false);
    expect(isWrittenByAi(email, [], [])).toBe(false);
    expect(isWrittenByAi({ ...email, to: "me" }, before, [])).toBe(false);
  });

  it("gives new answers a key and leaves the known ones alone", () => {
    const named = (label: string, key = ""): AgentAnswer => ({ key, label, type: "text" });
    expect(
      withKeys([named("Renamed", "fit"), named("What is missing?"), named("Fit"), named("कौशल")]).map(({ key }) => key),
    ).toEqual(["fit", "what_is_missing", "fit_2", "answer"]);
  });

  it("says what an agent still needs", () => {
    const gap = (content: object) =>
      templateGap(catalogue, { kind: "agent", module: "job", name: "", title: "", content });
    expect(gap({ instructions: " ", answers })).toBe("Tell the agent what to do");
    expect(gap({ instructions: "Read", answers: [] })).toBe("Add an answer");
    expect(gap({ instructions: "Read", answers: [...answers, answers[1]] })).toBe("Two answers have the same name");
    expect(gap({ instructions: "Read", answers: [{ ...answers[0], options: ["Yes", " "] }] })).toBe(
      'Give "Fit" at least two choices',
    );
    expect(gap({ instructions: "Read", answers })).toBeUndefined();
  });
});

it("notices details that were typed with a wrong name", () => {
  const fields = [{ name: "title", label: "Title", type: "text" as const, path: "job.title", fullLabel: "Job: Title" }];
  expect(unknownDetail("Hi {{job.title}}", fields)).toBeUndefined();
  expect(unknownDetail("Hi {Title}", fields)).toContain("There is no detail {Title}");
});

describe("the form of an AI agent", () => {
  const form = {
    name: "Matcher",
    module: "submission",
    parameters: "",
    isNew: true,
    content: {
      type: "analyzer",
      description: "Compares people with jobs",
      permission: "jobs.view",
      instructions: "Compare the candidate with the job.",
    },
  };

  it("says what is missing, in the order of the form", () => {
    expect(agentFormGap(form)).toBeUndefined();
    expect(agentFormGap({ ...form, name: " " })).toBe("Agent name is required");
    expect(agentFormGap({ ...form, content: { ...form.content, instructions: "Short" } })).toMatch(/20 characters/);
    expect(agentFormGap({ ...form, parameters: "{max_tokens}" })).toMatch(/as JSON/);
    expect(agentFormGap({ ...form, parameters: '{"hourly_cost": 20}' })).toMatch(/top of the AI Workbench/);
    // One from the editor has no type or permission, and can still be configured.
    expect(agentFormGap({ ...form, isNew: false, content: { instructions: form.content.instructions } })).toBe(
      undefined,
    );
  });

  it("reads parameters only when they are names with values", () => {
    expect(readParameters('{"max_tokens": 1000}')).toEqual({ max_tokens: 1000 });
    expect(readParameters("  ")).toEqual({});
    expect(readParameters("[1]")).toBeUndefined();
  });
});

describe("the numbers of an AI agent", () => {
  const starter = { kind: "agent" as const, name: "A", module: "job", title: "", purpose: "", content: {} };
  const by_day = Array.from({ length: 30 }, (_, day) => (day < 15 ? 2 : 3));

  it("shows nothing done as nothing saved, and rates as unknown", () => {
    expect(numbersOf(starter)).toMatchObject({ tasks: 0, successRate: null, savedCost: 0, trend: null });
  });

  it("counts from what the server says", () => {
    const results = {
      done: 60,
      failed: 15,
      average_ms: 1200,
      last_used: null,
      saved_minutes: 600,
      saved_cost: null,
      ai_cost: 0.4,
      without_cost: 0,
    };
    const agent = { ...starter, id: "1", updated_at: "", used_by: [], is_active: true, version: 1 };
    const numbers = numbersOf({ ...agent, results: { ...results, by_day } });
    expect(numbers).toMatchObject({
      tasks: 75,
      successRate: 80,
      errorRate: 20,
      savedCost: null,
      perDay: 2.5,
      trend: 50,
    });
    const priced = numbersOf({ ...agent, results: { ...results, by_day, saved_cost: 200, without_cost: 3 } });
    expect(priced).toMatchObject({ savedCost: 199.6, aiCost: 0.4, withoutCost: 3 });
  });

  it("shows small amounts as exactly as they need", () => {
    expect([1240.4, 30, 12.4, 0.00093, 0, -0.0004].map((amount) => formatExactCurrency(amount))).toEqual([
      "$1,240",
      "$30",
      "$12.40",
      "$0.0009",
      "$0",
      "-$0.0004",
    ]);
  });
});

describe("events that one save can start together", () => {
  const event = (type: string, more = {}) =>
    ({ type, module: "submission", label: type, modules: ["submission"], ...more }) as CatalogueEvent;
  const changed = event("submission.status_changed", { action: "updated", field: "status" });
  const offered = event("submission.offered", { action: "updated", field: "status", to: ["offered"] });
  const hired = event("submission.hired", { action: "updated", field: "status", to: ["hired"] });

  it("knows that an offer is also a change of status, but not a hire", () => {
    expect(canHappenTogether(offered, changed)).toBe(true);
    expect(canHappenTogether(changed, offered)).toBe(true);
    expect(canHappenTogether(offered, hired)).toBe(false);
    expect(canHappenTogether(changed, event("submission.waiting", { time: { unit: "days" } }))).toBe(false);
    expect(canHappenTogether(event("submission.created", { action: "created" }), changed)).toBe(false);
  });

  it("knows that a new candidate can come with a resume", () => {
    const uploaded = event("resume_uploaded", { field: "resume_added_at" });
    const added = event("created", { action: "created" });
    expect(canHappenTogether(added, uploaded)).toBe(false);
    expect(canHappenTogether(added, { ...uploaded, alsoNew: true })).toBe(true);
  });
});

describe("when an agent runs", () => {
  const agent = (more: Partial<Template>) =>
    ({ trigger: null, started_by: [], content: {}, ...more }) as unknown as Template;
  const hired = { event_type: "submission.hired", timing: null, tell_me: true };

  it("offers what happens to the record first, then what happens to those that belong to it", () => {
    expect(startsFor(catalogue, "job").map(({ type }) => type)).toEqual([
      "job.created",
      "custom:1",
      "task.due",
      "task.waiting",
      "submission.hired",
    ]);
    const withDeletion = {
      ...catalogue,
      events: [{ ...catalogue.events[0], type: "job.deleted", action: "deleted" as const }],
    };
    expect(startsFor(withDeletion, "job")).toEqual([]);
    expect(startsFor(catalogue, "")).toEqual([]);
  });

  it("suggests the usual start, or the one of a ready-made agent, with its usual time", () => {
    expect(suggestedTrigger(catalogue, { module: "submission" })).toEqual(hired);
    const due = { event_type: "task.due", timing: { amount: 1, unit: "days", direction: "after" }, tell_me: true };
    expect(suggestedTrigger(catalogue, { module: "job" })).toEqual(due);
    expect(suggestedTrigger(catalogue, { module: "job", start: { event_type: "job.created" } })?.event_type).toBe(
      "job.created",
    );
    expect(suggestedTrigger(catalogue, { module: "ticket" })).toBeNull();
  });

  it("keeps whether its owner wants to hear about it when the start changes", () => {
    const quiet = { ...hired, tell_me: false };
    expect(withStart(catalogue, quiet, "task.due")).toMatchObject({ tell_me: false, timing: { amount: 1 } });
    expect(startGap(catalogue, null)).toBeUndefined();
    expect(startGap(catalogue, hired)).toBeUndefined();
    const empty: Timing = { amount: NaN, unit: "days", direction: "before" };
    expect(startGap(catalogue, { event_type: "task.due", timing: empty, tell_me: true })).toBe("Enter how much time");
    expect(startGap(catalogue, { event_type: "custom:gone", tell_me: true })).toBe("Choose a trigger");
  });

  it("says it in words", () => {
    expect(runsWhen(catalogue, agent({ trigger: hired }))).toBe("Runs when a candidate is hired");
    expect(runsWhen(catalogue, agent({ trigger: hired, started_by: ["Mine"] }))).toBe(
      "Runs when a candidate is hired, and in Mine",
    );
    expect(runsWhen(catalogue, agent({ started_by: ["Mine", "Other"] }))).toBe("Runs in Mine, Other");
    expect(runsWhen(catalogue, agent({}))).toBe("Runs only when you press Run");
    expect(startHint(catalogue, "submission", hired)).toBe(
      "It starts by itself when a candidate is hired. You can also press Run in the Overview of a submission.",
    );
    expect(startHint(catalogue, "submission", null)).toBe(
      "It waits until you press Run in the Overview of a submission.",
    );
    const news = { shown_in: "whats_new" };
    expect(runsWhen(catalogue, agent({ content: news }))).toBe("Runs when you open What's New");
    expect(startHint(catalogue, "client", null, news)).toBe(
      "It starts when you open What's New of a business partner and the last news is a day old.",
    );
    expect(startHint(catalogue, "task", null)).toBe("Nothing starts it, unless one of your events uses it.");
  });
});

describe("a table and a page of one's own", () => {
  const document = (content: object) => ({
    kind: "document" as const,
    module: "job",
    name: "Offer",
    title: "Offer",
    content,
  });

  it("says what is missing in a table, and keeps the cells when a column is added or taken off", () => {
    const empty = newBlock("table") as Extract<ReturnType<typeof newBlock>, { type: "table" }>;
    expect(templateGap(catalogue, document({ blocks: [empty] }))).toBe("Give each column of the table a name");
    const table = { ...empty, columns: ["Part", "Amount"], rows: [["Basic", "40%"]] };
    expect(templateGap(catalogue, document({ blocks: [table] }))).toBeUndefined();
    expect(templateGap(catalogue, document({ blocks: [{ ...table, rows: [] }] }))).toContain("Add a row");
    expect(withColumns(table, 3)).toEqual({
      type: "table",
      columns: ["Part", "Amount", ""],
      rows: [["Basic", "40%", ""]],
    });
    expect(withColumns(table, 1).rows).toEqual([["Basic"]]);
  });

  it("checks the details in a page, and needs no parts beside it", () => {
    expect(templateGap(catalogue, document({ page: "<p>{{job.priority}}</p>" }))).toBeUndefined();
    expect(templateGap(catalogue, document({ page: "<p>{{job.nothing}}</p>" }))).toContain("job.nothing");
  });

  it("finds what still has to be written by hand, and not what looks like it", () => {
    const text = "Dear {{job.priority}}, regards [Recruiter Name] and [Recruiter Name]. See [1].";
    expect(findOpenPlaces(document({ blocks: [{ type: "text", text }] }))).toEqual(["[Recruiter Name]"]);
    expect(findOpenPlaces(document({ page: '<p title="[no]">On [Start Date]</p>' }))).toEqual(["[Start Date]"]);
    expect(findOpenPlaces(document({ blocks: [{ type: "text", text: "Kind regards" }] }))).toEqual([]);
  });

  it("puts a detail in the place of words, and only where people read them", () => {
    const page = '<p class="Asha">Dear Asha, Asha &amp; Co</p><p>{{Asha}}</p>';
    expect(replaceWords(page, "Asha", "{{candidate.first_name}}")).toEqual({
      page: '<p class="Asha">Dear {{candidate.first_name}}, {{candidate.first_name}} &amp; Co</p><p>{{Asha}}</p>',
      count: 2,
    });
    expect(replaceWords(page, "& Co", "x").count).toBe(1);
    expect(replaceWords(page, " ", "x").count).toBe(0);
  });
});
