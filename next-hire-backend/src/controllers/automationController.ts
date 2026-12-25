import { isDeepStrictEqual } from "node:util";
import { Response } from "express";
import { col, fn, Op } from "sequelize";
import { maySee } from "../automations/access";
import { canEmailCandidate } from "../automations/actions";
import { EVENTS, findEvent, MODULES, modulesOf, plainFields, toDefinition } from "../automations/catalogue";
import { retryRun, runTest } from "../automations/engine";
import { explain } from "../automations/problems";
import { encrypt, newSigningSecret } from "../automations/secrets";
import { OPERATORS, type RecordedChanges } from "../automations/types";
import { readAuthHeader, readAutomation, readEventType, readName, readUrl } from "../automations/validate";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import {
  Automation,
  AutomationConnection,
  AutomationEvent,
  AutomationEventType,
  AutomationRun,
  AutomationStep,
} from "../models";
import { RUN_STATUSES } from "../models/Automation";
import type { CountRow } from "../types/records";
import { canSendEmail } from "../utils/email";
import { buildPagination, getFacetOptions, type ListFields, parseListQuery, searchAny } from "../utils/listQuery";

/** All that the editor offers: events, the fields conditions can use, and how to compare them. */
export const getCatalogue = asyncHandler(async (req: AuthRequest, res: Response) => {
  const own = await AutomationEventType.findAll({
    where: { created_by: req.user!.userId },
    order: [["created_at", "ASC"]],
  });
  res.json({
    success: true,
    data: {
      modules: Object.values(MODULES).map(({ key, label, fields }) => ({ key, label, fields })),
      events: [...EVENTS, ...own.map(toDefinition)].map((event) => ({
        ...event,
        modules: modulesOf(event.module),
        can_email_candidate: canEmailCandidate(event.module),
      })),
      can_send_email: canSendEmail(),
      operators: Object.entries(OPERATORS).map(([key, operator]) => ({ key, ...operator })),
    },
  });
});

export const createEventType = asyncHandler(async (req: AuthRequest, res: Response) => {
  const eventType = await AutomationEventType.create({ ...readEventType(req.body), created_by: req.user!.userId });
  res.status(201).json({ success: true, message: "Event created", data: { eventType } });
});

export const deleteEventType = asyncHandler(async (req: AuthRequest, res: Response) => {
  const using = await Automation.findAll({ where: { event_type: `custom:${req.params.id}` }, attributes: ["name"] });
  if (using.length > 0) {
    throw createError(`Still used by: ${using.map(({ name }) => name).join(", ")}. Change those first.`, 409);
  }
  await AutomationEventType.destroy({ where: { id: req.params.id } });
  res.json({ success: true, message: "Event deleted" });
});

/** The newest run of each automation that wasn't a test, and how many need attention. */
const withResults = async (automations: Automation[]) =>
  Promise.all(
    automations.map(async (automation) => {
      const ofThis = { automation_id: automation.id, is_test: false };
      const [last, failed] = await Promise.all([
        AutomationRun.findOne({
          where: { ...ofThis, status: { [Op.ne]: "not_met" } },
          attributes: ["id", "status", "created_at"],
          order: [["created_at", "DESC"]],
        }),
        AutomationRun.count({ where: { ...ofThis, status: "failed" } }),
      ]);
      return { ...automation.toJSON(), last_run: last, failed_runs: failed };
    }),
  );

export const listAutomations = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automations = await Automation.findAll({
    where: { created_by: req.user!.userId },
    order: [["created_at", "DESC"]],
  });
  res.json({ success: true, data: { automations: await withResults(automations) } });
});

export const getAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = await Automation.findByPk(req.params.id);
  res.json({ success: true, data: { automation: (await withResults([automation!]))[0] } });
});

export const createAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const isActive = req.body.is_active === true;
  const automation = await Automation.create({
    ...(await readAutomation(req.body, userId)),
    created_by: userId,
    is_active: isActive,
    active_since: isActive ? new Date() : null,
  });
  res.status(201).json({ success: true, message: "Automation created", data: { automation } });
});

/** Changes the parts that are sent along. Switching on and off is `{ is_active }` alone. */
export const updateAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = (await Automation.findByPk(req.params.id))!;
  const { is_active } = req.body;
  const values = await readAutomation({ ...automation.toJSON(), ...req.body }, req.user!.userId);
  const isActive = typeof is_active === "boolean" ? is_active : automation.is_active;
  // Another event or time starts from now as well, not with what came up before.
  const isAnotherStart =
    values.event_type !== automation.event_type || !isDeepStrictEqual(values.timing, automation.timing);
  await automation.update({
    ...values,
    is_active: isActive,
    active_since: isActive && (!automation.is_active || isAnotherStart) ? new Date() : automation.active_since,
  });
  res.json({ success: true, message: "Automation saved", data: { automation } });
});

export const deleteAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  await Automation.destroy({ where: { id: req.params.id } });
  res.json({ success: true, message: "Automation deleted" });
});

const NEWEST = 25;

/** The newest record this person may see, as if the event had just happened to it. */
const sampleEvent = async (userId: string, eventType: string) => {
  const event = await findEvent(eventType);
  if (!event) throw createError("This event no longer exists. Choose another one.", 400);
  const { model, label } = MODULES[event.module];
  const newest = await model.findAll({ order: [["created_at", "DESC"]], limit: NEWEST });
  for (const record of newest) {
    const id = record.get("id") as string;
    if (!(await maySee(userId, event.module, id))) continue;
    const snapshot = plainFields(event.module, (name) => record.get(name));
    const changes: RecordedChanges = {};
    if (event.field) {
      const now = snapshot[event.field];
      snapshot[event.field] = event.to?.[0] ?? now;
      const from = event.from ?? (event.to?.includes(String(now)) ? null : now);
      changes[event.field] = { from, to: snapshot[event.field] };
    }
    return { module: event.module, record_id: id, snapshot, changes };
  }
  throw createError(`A test needs a real record. Add a ${label.toLowerCase()} first.`, 409);
};

export const testAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = (await Automation.findByPk(req.params.id))!;
  const id = await runTest(automation, await sampleEvent(req.user!.userId, automation.event_type));
  res.json({ success: true, data: { run: await loadRun(id) } });
});

// Connections

export const listConnections = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connections = await AutomationConnection.findAll({
    where: { created_by: req.user!.userId },
    order: [["name", "ASC"]],
  });
  res.json({ success: true, data: { connections } });
});

/** The signing secret is only shown here and when it is replaced. */
export const createConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const secret = newSigningSecret();
  const header = readAuthHeader(req.body);
  if (header && !header.value) throw createError("Enter the value of the header too", 400);
  const connection = await AutomationConnection.create({
    created_by: req.user!.userId,
    name: readName(req.body.name),
    url: readUrl(req.body.url),
    signing_secret: encrypt(secret),
    auth_header_name: header?.name,
    auth_header_value: header && encrypt(header.value),
  });
  res.status(201).json({
    success: true,
    message: "Connection created",
    data: { connection, signing_secret: secret },
  });
});

export const updateConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const { name, url } = req.body;
  const header = readAuthHeader(req.body);
  const newUrl = url === undefined ? connection.url : readUrl(url);
  // The stored key was meant for the old receiver. Whoever changes the address has to know it.
  const isElsewhere = new URL(newUrl).origin !== new URL(connection.url).origin;
  const keepsKey = connection.auth_header_value && (header === undefined || (header && !header.value));
  if (isElsewhere && keepsKey) throw createError("Enter the key again, because the address is of another system", 400);
  if (header && !header.value && !connection.auth_header_value) {
    throw createError("Enter the value of the header too", 400);
  }
  await connection.update({
    name: name === undefined ? connection.name : readName(name),
    url: newUrl,
    ...(header === null && { auth_header_name: null, auth_header_value: null }),
    ...(header && {
      auth_header_name: header.name,
      ...(header.value && { auth_header_value: encrypt(header.value) }),
    }),
  });
  res.json({ success: true, message: "Connection saved", data: { connection } });
});

export const deleteConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const automations = await Automation.findAll({ where: { created_by: req.user!.userId } });
  const using = automations.filter(({ actions }) =>
    actions.some((action) => action.kind === "webhook" && action.connection_id === id),
  );
  if (using.length > 0) {
    throw createError(`Still used by: ${using.map(({ name }) => name).join(", ")}. Change those first.`, 409);
  }
  await AutomationConnection.destroy({ where: { id } });
  res.json({ success: true, message: "Connection deleted" });
});

export const replaceSigningSecret = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const secret = newSigningSecret();
  await connection.update({ signing_secret: encrypt(secret) });
  res.json({ success: true, message: "New signing secret made", data: { connection, signing_secret: secret } });
});

// Runs

const runFields: ListFields = {
  automation: { path: "automation.name" },
  event_type: { path: "event_type" },
  record_label: { path: "record_label", filterable: false },
  status: { path: "status" },
  is_test: { path: "is_test", filterable: false },
  created_at: { path: "created_at", filterable: false },
  finished_at: { path: "finished_at", filterable: false },
};

const ofOwner = (userId: string, attributes = ["id", "name"]) => ({
  model: Automation,
  as: "automation",
  attributes,
  where: { created_by: userId },
  required: true,
});

const withEvent = async (run: AutomationRun) => {
  const event = await findEvent(run.event_type);
  return { ...run.toJSON(), event_label: event?.label ?? "Deleted event" };
};

/** How many runs there are of each status, for the cards above the list. Tests don't count. */
export const getRunStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const rows = (await AutomationRun.findAll({
    where: { is_test: false },
    include: [ofOwner(req.user!.userId, [])],
    attributes: ["status", [fn("COUNT", col("AutomationRun.id")), "count"]],
    group: ["AutomationRun.status"],
    raw: true,
  })) as unknown as CountRow<"status">[];
  const counts = Object.fromEntries(RUN_STATUSES.map((status) => [status, 0]));
  rows.forEach(({ status, count }) => (counts[status] = Number(count)));
  res.json({ success: true, data: { stats: counts } });
});

export const listRuns = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { search, facet, automation_id, status } = req.query;
  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, { fields: runFields });
  const where = {
    [Op.and]: [
      ...(automation_id ? [{ automation_id: String(automation_id) }] : []),
      // From the cards above the list, which don't count tests.
      ...(status ? [{ status: String(status), is_test: false }] : []),
      ...(search ? [searchAny(search, ["record_label", "automation.name"])] : []),
      ...filterConditions,
    ],
  };
  if (facet) {
    const options = await getFacetOptions(AutomationRun, runFields, String(facet), where, [
      ofOwner(req.user!.userId, []),
    ]);
    res.json({ success: true, data: { options } });
    return;
  }
  const { rows, count } = await AutomationRun.findAndCountAll({
    where,
    include: [ofOwner(req.user!.userId)],
    // What was sent and read belongs on the run's own page.
    attributes: { exclude: ["context", "checks"] },
    order,
    limit,
    offset,
  });
  res.json({
    success: true,
    data: { runs: await Promise.all(rows.map(withEvent)), pagination: buildPagination(count, page, limit) },
  });
});

/** A run with its whole path: what happened, which conditions were met, and every attempt to send. */
const loadRun = async (id: string) => {
  const run = await AutomationRun.findByPk(id, {
    include: [
      { model: Automation, as: "automation", attributes: ["id", "name", "match"] },
      { model: AutomationEvent, as: "event", attributes: ["id", "created_at", "action"] },
      { model: AutomationStep, as: "steps" },
    ],
    order: [[{ model: AutomationStep, as: "steps" }, "position", "ASC"]],
  });
  if (!run) throw createError("Run not found", 404);
  const { steps = [], ...rest } = (await withEvent(run)) as ReturnType<AutomationRun["toJSON"]> & {
    steps?: AutomationStep[];
  };
  const names = await AutomationConnection.findAll({
    where: { id: steps.flatMap(({ action }) => (action.kind === "webhook" ? action.connection_id : [])) },
    attributes: ["id", "name"],
  });
  return {
    ...rest,
    steps: steps.map((step) => ({
      ...(step instanceof AutomationStep ? step.toJSON() : step),
      connection_name: names.find(({ id }) => step.action.kind === "webhook" && id === step.action.connection_id)?.name,
      problem: explain(step.problem),
      attempts: step.attempts.map((attempt) => ({ ...attempt, problem: explain(attempt.problem) })),
    })),
  };
};

export const getRun = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { run: await loadRun(req.params.id) } });
});

export const retryAutomationRun = asyncHandler(async (req: AuthRequest, res: Response) => {
  const run = (await AutomationRun.findByPk(req.params.id, { include: [{ model: Automation, as: "automation" }] }))!;
  if (run.is_test) throw createError("Send a new test instead", 409);
  if (!run.automation!.is_active) throw createError("Turn the automation on first", 409);
  if (!(await retryRun(run))) throw createError("There is nothing to send again", 409);
  res.json({ success: true, message: "Sending again", data: { run: await loadRun(run.id) } });
});
