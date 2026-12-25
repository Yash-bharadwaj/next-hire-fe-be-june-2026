import { Response } from "express";
import { col, fn, Op } from "sequelize";
import { findEvent } from "../automations/catalogue";
import { CHOICES, labelsOf } from "../automations/choices";
import { editedEmail } from "../automations/edits";
import { sendDocument } from "../automations/documents/send";
import { cancelStep, decideStep, retrySteps, runStepNow } from "../automations/engine";
import { describeOutput, ofOwner, summarizeOutput } from "../automations/lists";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationEvent, AutomationRun, AutomationStep } from "../models";
import type { StepStatus } from "../models/Automation";
import type { CountRow } from "../types/records";
import { buildPagination, getFacetOptions, type ListFields, parseListQuery, searchNumbered } from "../utils/listQuery";
import { isUuid } from "../utils/uuid";

const STATUSES: StepStatus[] = ["waiting", "retrying", "to_approve", "done", "failed", "skipped"];
/** What the engine does by itself when its time comes. */
const QUEUED: StepStatus[] = ["waiting", "retrying"];

const fields: ListFields = {
  number: { path: "number", filterable: false },
  event_number: { path: "run.event.number", filterable: false },
  kind: { path: "kind", labels: async () => labelsOf(CHOICES.formats) },
  template: { path: "template" },
  receiver: { path: "receiver" },
  status: { path: "status" },
  automation: { path: "run.automation.name" },
  record_label: { path: "run.record_label", filterable: false },
  created_at: { path: "created_at", filterable: false },
  next_attempt_at: { path: "next_attempt_at", filterable: false },
  finished_at: { path: "finished_at", filterable: false },
};

const ofRunsOf = (userId: string, isOnlyCounted = false) => ({
  model: AutomationRun,
  as: "run",
  required: true,
  attributes: isOnlyCounted ? [] : ["id", "is_test", "event_type", "record_label", "record_id"],
  include: [
    ofOwner(userId, isOnlyCounted ? [] : ["id", "name", "is_active"]),
    { model: AutomationEvent, as: "event", attributes: isOnlyCounted ? [] : ["id", "number"] },
  ],
});

/** How many outputs there are of each status. Tests don't count. */
export const getOutputStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const rows = (await AutomationStep.findAll({
    where: { "$run.is_test$": false },
    include: [ofRunsOf(req.user!.userId, true)],
    attributes: ["status", [fn("COUNT", col("AutomationStep.id")), "count"]],
    group: ["AutomationStep.status"],
    raw: true,
  })) as unknown as CountRow<"status">[];
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  rows.forEach(({ status, count }) => (counts[status] = Number(count)));
  res.json({ success: true, data: { stats: counts } });
});

/** Everything automations did or will do. `?queue=1` keeps what still waits for its time, the next first. */
export const listOutputs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { search, facet, automation_id, status, queue } = req.query;
  if (automation_id && !isUuid(automation_id)) throw createError("This event doesn't exist", 400);
  const { page, limit, offset, order, filterConditions } = parseListQuery(
    { ...(queue && { sort_by: "next_attempt_at", sort_order: "ASC" }), ...req.query },
    { fields, defaultSort: "number" },
  );
  const where = {
    [Op.and]: [
      ...(queue ? [{ status: QUEUED }] : []),
      ...(automation_id ? [{ "$run.automation_id$": String(automation_id) }] : []),
      // From the cards above the list, which don't count tests.
      ...(status ? [{ status: String(status), "$run.is_test$": false }] : []),
      ...(search
        ? [searchNumbered(search, "number", ["receiver", "template", "run.record_label", "run.automation.name"])]
        : []),
      ...filterConditions,
    ],
  };
  if (facet) {
    const options = await getFacetOptions(AutomationStep, fields, String(facet), where, [
      ofRunsOf(req.user!.userId, true),
    ]);
    res.json({ success: true, data: { options } });
    return;
  }
  const { rows, count } = await AutomationStep.findAndCountAll({
    where,
    include: [ofRunsOf(req.user!.userId)],
    attributes: { exclude: ["request"] },
    order,
    limit,
    offset,
    subQuery: false,
  });
  res.json({
    success: true,
    data: { outputs: rows.map(summarizeOutput), pagination: buildPagination(count, page, limit) },
  });
});

const findOutput = async (id: string) => {
  const step = await AutomationStep.findByPk(id, {
    include: [
      {
        model: AutomationRun,
        as: "run",
        include: [
          { model: Automation, as: "automation" },
          { model: AutomationEvent, as: "event", attributes: ["id", "number", "created_at", "source"] },
        ],
      },
    ],
  });
  if (!step?.run?.automation) throw createError("Output not found", 404);
  return { step, run: step.run, automation: step.run.automation };
};

/** An output with all that is known about it: what it was made from, what filled it, and every attempt. */
const loadOutput = async (id: string) => {
  const { step, run, automation } = await findOutput(id);
  const { context, is_test, event, event_type, record_id, record_label } = run;
  return {
    ...describeOutput(step),
    run: {
      id: run.id,
      is_test,
      event_type,
      event_label: (await findEvent(event_type))?.label ?? "Deleted trigger",
      record_id,
      record_label,
      context,
      event,
      automation: { id: automation.id, name: automation.name, is_active: automation.is_active },
    },
  };
};

export const getOutput = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { output: await loadOutput(req.params.id) } });
});

/** The output in the address with its automation, which has to be on for anything to be done. */
const findToDo = async (req: AuthRequest) => {
  const found = await findOutput(req.params.id);
  if (found.run.is_test) throw createError("This was a manual run. Start it again from the event.", 409);
  if (!found.automation.is_active) throw createError("Turn the event on first", 409);
  return found;
};

const answerWith = async (req: AuthRequest, res: Response, message: string) => {
  res.json({ success: true, message, data: { output: await loadOutput(req.params.id) } });
};

export const retryOutput = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { step, automation } = await findToDo(req);
  if (!(await retrySteps([step], automation))) throw createError("There is nothing to do again", 409);
  await answerWith(req, res, "Trying again");
});

export const runOutputNow = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { step } = await findToDo(req);
  if (!(await runStepNow(step))) throw createError("It doesn't wait for a time any more", 409);
  await answerWith(req, res, "Doing it now");
});

export const cancelOutput = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { step, run } = await findOutput(req.params.id);
  if (!(await cancelStep(step, run))) throw createError("It is no longer waiting", 409);
  await answerWith(req, res, "Cancelled");
});

/** Says yes or no to an action that was prepared and waits. An email can be changed with the yes. */
export const decideOnOutput = asyncHandler(async (req: AuthRequest, res: Response) => {
  const isYes = req.body.approve === true;
  const { step, run, automation } = await findOutput(req.params.id);
  if (isYes && !automation.is_active) throw createError("Turn the event on first", 409);
  const isEdited = isYes && step.kind === "email" && req.body.title !== undefined;
  const edited = isEdited ? editedEmail(step.request, req.body.title, req.body.texts) : undefined;
  if (!(await decideStep(step, run, isYes, edited))) throw createError("This was already decided", 409);
  await answerWith(req, res, isYes ? "Approved" : "Nothing will be done");
});

/** The finished email or document of an output, or the document attached to it. */
export const getOutputDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { request, kind } = (await findOutput(req.params.id)).step;
  const { document, attachment } = request && "title" in request ? request : {};
  const isAttachment = req.query.part === "attachment";
  const wanted = isAttachment ? attachment : document;
  if (!wanted) throw createError("This action created no document", 404);
  await sendDocument(res, wanted, { isEmail: kind === "email" && !isAttachment, ...req.query });
});
