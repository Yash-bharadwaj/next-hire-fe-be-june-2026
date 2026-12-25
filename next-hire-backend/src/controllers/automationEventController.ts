import { Response } from "express";
import { Op } from "sequelize";
import { findEvent, isModule, labelOf, MODULES } from "../automations/catalogue";
import { CHOICES, labelsOf } from "../automations/choices";
import { BY_ATTENTION, eventsReaching, ofOwner, summarizeOutput } from "../automations/lists";
import { findRecords, sampleEvent } from "../automations/sample";
import { simulate } from "../automations/simulate";
import { findOwnEvent, readSample } from "../automations/validate";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationEvent, AutomationRun, AutomationStep } from "../models";
import type { RunStatus } from "../models/Automation";
import type { Conditions } from "../types/records";
import { buildPagination, getFacetOptions, type ListFields, parseListQuery, searchNumbered } from "../utils/listQuery";
import { userNames } from "../utils/userNames";
import { isUuid } from "../utils/uuid";

/** No automation of this person took the event up. */
const UNUSED = "unused";
type EventStatus = RunStatus | typeof UNUSED;
const STATUSES: EventStatus[] = [...BY_ATTENTION, UNUSED];

/** What someone did themselves, and what reached their automations. The same as the rule "automationEvent.view". */
const visibleTo = (userId: string): Conditions => ({
  [Op.or]: [{ actor_id: userId }, { id: { [Op.in]: eventsReaching(userId) } }],
});

/** An event has the status of its run that needs the most attention, or none. */
const withStatus = (userId: string, status: string): Conditions => {
  if (status === UNUSED) return { id: { [Op.notIn]: eventsReaching(userId) } };
  const place = BY_ATTENTION.indexOf(status as RunStatus);
  if (place < 0) throw createError(`Cannot filter by ${status}`, 400);
  const before = BY_ATTENTION.slice(0, place);
  return {
    id: {
      [Op.in]: eventsReaching(userId, { statuses: [status as RunStatus] }),
      ...(before.length && { [Op.notIn]: eventsReaching(userId, { statuses: before }) }),
    },
  };
};

const fieldsFor = (userId: string): ListFields => ({
  number: { path: "number", filterable: false },
  event_type: {
    path: "event_type",
    labels: async (types) => new Map(await Promise.all(types.map(async (type) => [type, await nameOf(type)] as const))),
  },
  source: { path: "source", labels: async () => labelsOf(CHOICES.sources) },
  record_label: { path: "record_label", filterable: false },
  status: {
    path: "status",
    workedOut: {
      options: STATUSES.map((status) => ({ value: status, label: status })),
      where: (statuses) => ({ [Op.or]: statuses.map((status) => withStatus(userId, status)) }),
    },
  },
  created_at: { path: "created_at", filterable: false },
});

const nameOf = async (type: string) => (await findEvent(type))?.label ?? "Deleted trigger";

/** Who or what brought the events about, in words. */
const causesOf = async (events: AutomationEvent[], userId: string) => {
  const names = await userNames([...new Set(events.flatMap(({ actor_id }) => actor_id ?? []))]);
  const chains = events.flatMap(({ chain }) => chain?.at(-1) ?? []);
  const automations = await Automation.findAll({
    where: { id: chains, created_by: userId },
    attributes: ["id", "name"],
  });
  return ({ source, chain, actor_id }: AutomationEvent) => {
    if (source === "time") return "Time";
    const person = (actor_id && names.get(actor_id)) || "Someone without an account";
    const last = chain?.at(-1);
    if (!last) return person;
    const own = automations.find(({ id }) => id === last);
    return own ? `Event: ${own.name}` : `An event of ${person}`;
  };
};

/** The runs these events led to in this person's own automations, with their outputs. */
const runsOf = (events: AutomationEvent[], userId: string) =>
  AutomationRun.findAll({
    where: { event_id: events.map(({ id }) => id) },
    attributes: ["id", "event_id", "event_type", "status", "is_test", "finished_at"],
    include: [ofOwner(userId), { model: AutomationStep, as: "steps", attributes: { exclude: ["request"] } }],
    order: [
      ["created_at", "ASC"],
      [{ model: AutomationStep, as: "steps" }, "position", "ASC"],
    ],
  });

const describeEvents = async (events: AutomationEvent[], userId: string) => {
  const [causeOf, runs] = await Promise.all([causesOf(events, userId), runsOf(events, userId)]);
  return Promise.all(
    events.map(async (event) => {
      const { id, number, source, module, action, event_type, record_id, record_label, created_at } = event;
      const own = runs.filter(({ event_id }) => event_id === id);
      const isOver = own.length > 0 && own.every(({ finished_at }) => finished_at);
      const end = Math.max(...own.map(({ finished_at }) => finished_at?.getTime() ?? 0));
      return {
        id,
        number,
        source,
        module,
        action,
        event_type,
        event_label: event_type ? await nameOf(event_type) : isModule(module) ? MODULES[module].label : module,
        record_id,
        record_label,
        cause: causeOf(event),
        created_at,
        status: (BY_ATTENTION.find((status) => own.some((run) => run.status === status)) ?? UNUSED) as EventStatus,
        /** From the moment it happened until the last output was done. */
        ms: isOver ? end - created_at.getTime() : null,
        outputs: own.reduce((sum, { steps }) => sum + (steps?.length ?? 0), 0),
        runs: own,
      };
    }),
  );
};

export const listEvents = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const { search, facet, automation_id } = req.query;
  if (automation_id && !isUuid(automation_id)) throw createError("This event doesn't exist", 400);
  const fields = fieldsFor(userId);
  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, { fields });
  const where = {
    [Op.and]: [
      visibleTo(userId),
      ...(automation_id ? [{ id: { [Op.in]: eventsReaching(userId, { automationId: String(automation_id) }) } }] : []),
      ...(search ? [searchNumbered(search, "number", ["record_label", "event_type"])] : []),
      ...filterConditions,
    ],
  };
  if (facet) {
    res.json({
      success: true,
      data: { options: await getFacetOptions(AutomationEvent, fields, String(facet), where) },
    });
    return;
  }
  const { rows, count } = await AutomationEvent.findAndCountAll({ where, order, limit, offset });
  const events = await describeEvents(rows, userId);
  res.json({
    success: true,
    data: {
      automationEvents: events.map(({ runs, ...event }) => ({
        ...event,
        runs: runs.map(({ id, status, is_test, automation }) => ({ id, status, is_test, automation })),
      })),
      pagination: buildPagination(count, page, limit),
    },
  });
});

/** One event: what changed, and what each automation of this person made of it. */
export const getEvent = asyncHandler(async (req: AuthRequest, res: Response) => {
  const event = (await AutomationEvent.findByPk(req.params.id))!;
  const [{ runs, ...described }] = await describeEvents([event], req.user!.userId);
  res.json({
    success: true,
    data: {
      automationEvent: {
        ...described,
        changes: event.changes,
        snapshot: event.snapshot,
        runs: await Promise.all(
          runs.map(async (run) => ({
            ...run.toJSON(),
            event_label: await nameOf(run.event_type),
            steps: (run.steps ?? []).map(summarizeOutput),
          })),
        ),
      },
    },
  });
});

// Trying an event

/** Records to try an event with. */
export const listSampleRecords = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { module, search } = req.query;
  if (!isModule(String(module))) throw createError("Choose a trigger first", 400);
  const records = await findRecords(req.user!.userId, module as keyof typeof MODULES, String(search ?? ""), 20);
  res.json({ success: true, data: { records } });
});

/** What would happen if this event came now. Nothing is saved or sent. */
export const simulateEvent = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const type = String(req.body.event_type);
  if (!(await findOwnEvent(type, userId))) throw createError("Choose a trigger", 400);
  const event = await sampleEvent(userId, type, await readSample(type, req.body));
  const { module, context, record_id } = event;
  res.json({
    success: true,
    data: {
      record: { id: record_id, label: labelOf(module, context) },
      context,
      simulated: await simulate(userId, type, event),
    },
  });
});
