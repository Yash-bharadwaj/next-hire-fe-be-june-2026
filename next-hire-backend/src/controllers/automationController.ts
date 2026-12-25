import { isDeepStrictEqual } from "node:util";
import { Response } from "express";
import { Op } from "sequelize";
import { canEmailCandidate } from "../automations/actions";
import { IMPORTS } from "../automations/mappings/targets";
import { EVENTS, RECORD_LISTS, MODULES, modulesOf, toDefinition, type ModuleKey } from "../automations/catalogue";
import { PERMISSIONS, READINGS } from "../automations/agents";
import { resumeConnection, runTest } from "../automations/engine";
import { explain } from "../automations/problems";
import { CHANGEABLE, optionsOf } from "../automations/changeable";
import { CHOICES } from "../automations/choices";
import { IDEAS } from "../automations/ideas";
import { integrationOf } from "../automations/integrations";
import { resultsOf } from "../automations/results";
import { sampleEvent } from "../automations/sample";
import { encrypt, newSigningSecret } from "../automations/secrets";
import { copyAutomation, listShared } from "../automations/sharing";
import { isTimeZone } from "../automations/texts";
import { OPERATORS } from "../automations/types";
import {
  readAuthHeader,
  readAutomation,
  readEventType,
  readIntegration,
  readName,
  readSample,
  readUrl,
} from "../automations/validate";
import { createWithVersion, deleteWithVersions, updateWithVersion, versionsOf } from "../automations/versions";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationConnection, AutomationEventType, AutomationRun } from "../models";
import { AI_IS_SET_UP } from "../services/aiParsingService";
import { canSendEmail } from "../utils/email";
import { userNames } from "../utils/userNames";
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
      can_use_ai: AI_IS_SET_UP,
      /** Longer texts that an AI agent can be allowed to read. */
      readings: READINGS.map(({ key, module, label }) => ({ key, module, label })),
      /** What an AI agent can ask of its owner before it runs. */
      permissions: PERMISSIONS.map(({ key, module, label }) => ({ key, module, label })),
      choices: CHOICES,
      /** What an action can change on a record. */
      changeable: CHANGEABLE.map((one) => ({ field: one.field, options: optionsOf(one), final: one.final ?? [] })),
      ideas: IDEAS,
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

/** With how each went: the newest run that wasn't a test, and what it did in the last 30 days. */
const withResults = async (automations: Automation[]) => {
  const results = await resultsOf(automations.map(({ id }) => id));
  return Promise.all(
    automations.map(async (automation) => ({
      ...automation.toJSON(),
      results: results(automation.id),
      last_run: await AutomationRun.findOne({
        where: { automation_id: automation.id, is_test: false, status: { [Op.ne]: "not_met" } },
        attributes: ["id", "status", "created_at"],
        order: [["created_at", "DESC"]],
      }),
    })),
  );
};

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
  const values = await readAutomation(req.body, userId);
  const automation = await createWithVersion((transaction) =>
    Automation.create(
      { ...values, created_by: userId, is_active: isActive, active_since: isActive ? new Date() : null },
      { transaction },
    ),
  );
  res.status(201).json({ success: true, message: "Automation created", data: { automation } });
});

const SWITCHES = ["is_active", "is_shared"];

/** Changes the parts that are sent along. Switching on and off is `{ is_active }` alone. */
export const updateAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const automation = (await Automation.findByPk(req.params.id))!;
  const { is_active, is_shared } = req.body;
  // Turning it off has to work also when something it needs is gone.
  const isOnlySwitched = is_active !== true && Object.keys(req.body).every((key) => SWITCHES.includes(key));
  const values = isOnlySwitched ? undefined : await readAutomation({ ...automation.toJSON(), ...req.body }, userId);
  const isActive = typeof is_active === "boolean" ? is_active : automation.is_active;
  // Another event or time starts from now as well, not with what came up before.
  const isAnotherStart =
    !!values && (values.event_type !== automation.event_type || !isDeepStrictEqual(values.timing, automation.timing));
  await updateWithVersion(
    automation,
    {
      ...values,
      is_active: isActive,
      ...(typeof is_shared === "boolean" && { is_shared }),
      active_since: isActive && (!automation.is_active || isAnotherStart) ? new Date() : automation.active_since,
    },
    userId,
  );
  res.json({ success: true, message: "Automation saved", data: { automation } });
});

export const deleteAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  await deleteWithVersions((await Automation.findByPk(req.params.id))!);
  res.json({ success: true, message: "Automation deleted" });
});

export const listSharedAutomations = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { shared: await listShared(req.user!.userId) } });
});

/** Takes a colleague's shared automation, or makes a second one of an own. */
export const copyOneAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const original = (await Automation.findByPk(req.params.id))!;
  const timeZone = isTimeZone(req.body?.time_zone) ? req.body.time_zone : undefined;
  const automation = await copyAutomation(original, req.user!.userId, timeZone);
  res.status(201).json({ success: true, message: "Copy made. It is turned off.", data: { automation } });
});

/** Who changed an automation or template, when, and how it was afterwards. */
export const listVersions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const versions = await versionsOf(req.params.id);
  const names = await userNames([...new Set(versions.flatMap(({ changed_by }) => changed_by ?? []))]);
  res.json({
    success: true,
    data: {
      versions: versions.map(({ id, number, what, parts, content, changed_by, created_at }) => ({
        id,
        number,
        what,
        parts,
        content,
        changed_by: (changed_by && names.get(changed_by)) ?? null,
        created_at,
      })),
    },
  });
});

export const testAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = (await Automation.findByPk(req.params.id))!;
  const { event_type } = automation;
  const event = await sampleEvent(req.user!.userId, event_type, await readSample(event_type, req.body ?? {}));
  res.json({ success: true, data: { run: await loadRun(await runTest(automation, event)) } });
});

// Connections

const describeConnection = (connection: AutomationConnection) => ({
  ...connection.toJSON(),
  paused_by: explain(connection.paused_by) ?? null,
});

const waitingInWords = (count: number) =>
  count === 1 ? "The message that waited is sent now." : `The ${count} messages that waited are sent now.`;

export const listConnections = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connections = await AutomationConnection.findAll({
    where: { created_by: req.user!.userId },
    order: [["name", "ASC"]],
  });
  res.json({ success: true, data: { connections: connections.map(describeConnection) } });
});

/** The signing secret is only shown here and when it is replaced. */
export const createConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const secret = newSigningSecret();
  const header = readAuthHeader(req.body);
  if (header && !header.value) throw createError("Enter the value of the header too", 400);
  const url = readUrl(req.body.url);
  const { integration } = req.body;
  const connection = await AutomationConnection.create({
    created_by: req.user!.userId,
    integration: integration === undefined ? integrationOf(url) : readIntegration(integration, url),
    name: readName(req.body.name),
    url,
    signing_secret: encrypt(secret),
    auth_header_name: header?.name,
    auth_header_value: header && encrypt(header.value),
  });
  res.status(201).json({
    success: true,
    message: "Connection created",
    data: { connection: describeConnection(connection), signing_secret: secret },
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
  const oldUrl = connection.url;
  await connection.update({
    name: name === undefined ? connection.name : readName(name),
    url: newUrl,
    integration: integrationOf(newUrl) === "webhook" ? connection.integration : integrationOf(newUrl),
    ...(header === null && { auth_header_name: null, auth_header_value: null }),
    ...(header && {
      auth_header_name: header.name,
      ...(header.value && { auth_header_value: encrypt(header.value) }),
    }),
  });
  // Whatever was wrong with it has probably been put right.
  const isRepaired = connection.failures > 0 && (newUrl !== oldUrl || !!header);
  const sent = isRepaired ? await resumeConnection(connection) : 0;
  const message = sent ? `Connection saved. ${waitingInWords(sent)}` : "Connection saved";
  res.json({ success: true, message, data: { connection: describeConnection(connection) } });
});

/** What should be sent waits until its owner turns it on again. */
export const pauseConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  if (!connection.paused_at) await connection.update({ paused_at: new Date(), paused_by: null });
  res.json({ success: true, message: "Paused", data: { connection: describeConnection(connection) } });
});

/** Goes on with a connection that paused itself, or that its owner paused. */
export const resumeOneConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const sent = await resumeConnection(connection);
  res.json({
    success: true,
    message: ["Turned on again.", ...(sent ? [waitingInWords(sent)] : [])].join(" "),
    data: { connection: describeConnection(connection) },
  });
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
  res.json({
    success: true,
    message: "New signing secret made",
    data: { connection: describeConnection(connection), signing_secret: secret },
  });
});
