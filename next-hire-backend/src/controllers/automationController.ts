import { isDeepStrictEqual } from "node:util";
import { Response } from "express";
import { Op } from "sequelize";
import { canEmailCandidate } from "../automations/actions";
import { IMPORTS } from "../automations/mappings/targets";
import { EVENTS, RECORD_LISTS, MODULES, modulesOf, toDefinition, type ModuleKey } from "../automations/catalogue";
import { runTest } from "../automations/engine";
import { CHOICES, FIRST_IDEAS } from "../automations/choices";
import { sampleEvent } from "../automations/sample";
import { encrypt, newSigningSecret } from "../automations/secrets";
import { OPERATORS } from "../automations/types";
import { readAuthHeader, readAutomation, readEventType, readName, readSample, readUrl } from "../automations/validate";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationConnection, AutomationEventType, AutomationRun } from "../models";
import { canSendEmail } from "../utils/email";
import { loadRun } from "./automationRunController";

/** All that the editor offers: events, the fields conditions can use, and how to compare them. */
export const getCatalogue = asyncHandler(async (req: AuthRequest, res: Response) => {
  const own = await AutomationEventType.findAll({
    where: { created_by: req.user!.userId },
    order: [["created_at", "ASC"]],
  });
  res.json({
    success: true,
    data: {
      modules: Object.values(MODULES).map(({ key, label, fields }) => ({
        key,
        label,
        fields,
        /** Whose details come along: its own, and those of what it belongs to. */
        comes_with: modulesOf(key as ModuleKey),
      })),
      events: [...EVENTS, ...own.map(toDefinition)].map((event) => ({
        ...event,
        modules: modulesOf(event.module),
        can_email_candidate: canEmailCandidate(event.module),
      })),
      can_send_email: canSendEmail(),
      choices: CHOICES,
      first_ideas: FIRST_IDEAS,
      /** Lists that a template about this module can show. */
      lists: Object.entries(RECORD_LISTS).map(([key, { module, label }]) => ({ key, module, label })),
      /** What data from outside can become. */
      imports: IMPORTS,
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

export const testAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = (await Automation.findByPk(req.params.id))!;
  const { event_type } = automation;
  const event = await sampleEvent(req.user!.userId, event_type, await readSample(event_type, req.body ?? {}));
  res.json({ success: true, data: { run: await loadRun(await runTest(automation, event)) } });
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
