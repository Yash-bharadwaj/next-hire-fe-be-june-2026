import { modelsForAgents } from "../ai/choices";
import { companyOf } from "../services/companies";
import { connectionStates } from "../automations/integrationStates";
import { isDeepStrictEqual } from "node:util";
import { Response } from "express";
import { Op } from "sequelize";
import { canEmailCandidate } from "../automations/actions";
import { IMPORTS } from "../automations/mappings/targets";
import { EVENTS, RECORD_LISTS, MODULES, modulesOf, toDefinition, type ModuleKey } from "../automations/catalogue";
import { PAGE_SECTIONS, PERMISSIONS, READINGS, REPORT_PLACES, WEB_MODULES } from "../automations/agents";
import { isOn, USUAL_STARTS } from "../automations/agentTriggers";
import { describeConnection as showConnection, readConnection } from "../automations/connectionInput";
import { resumeConnection, runTest } from "../automations/engine";
import { fetchingThrough } from "../automations/fetching";
import { explain } from "../automations/problems";
import { CHANGEABLE, optionsOf } from "../automations/changeable";
import { CHOICES } from "../automations/choices";
import { IDEAS } from "../automations/ideas";
import { resultsOf } from "../automations/results";
import { sampleEvent } from "../automations/sample";
import { encrypt, newSigningSecret } from "../automations/secrets";
import { copyAutomation, listShared } from "../automations/sharing";
import { zoneOf } from "../utils/timeZone";
import { OPERATORS, type CallAction, type WebhookAction } from "../automations/types";
import { readAutomation, readEventType, readSample } from "../automations/validate";
import { createWithVersion, deleteWithVersions, updateWithVersion, versionsOf } from "../automations/versions";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationConnection, AutomationEventType, AutomationRun, AutomationTemplate } from "../models";
import { canSendEmail } from "../utils/email";
import { userNames } from "../utils/userNames";
import { loadRun } from "./automationRunController";

/** All that the editor offers: events, the fields conditions can use, and how to compare them. */
export const getCatalogue = asyncHandler(async (req: AuthRequest, res: Response) => {
  const own = await AutomationEventType.findAll({
    where: { created_by: req.user!.userId },
    order: [["created_at", "ASC"]],
  });
  const agentModels = await modelsForAgents(await companyOf(req.user!.userId));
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
      can_use_ai: agentModels.length > 0,
      /** The model that agents use, first, and those that their owners may choose instead. */
      agent_models: agentModels,
      /** Longer texts that an AI agent can be allowed to read. */
      readings: READINGS.map(({ key, module, label }) => ({ key, module, label })),
      /** What an AI agent can ask of its owner before it runs. */
      permissions: PERMISSIONS.map(({ key, module, label }) => ({ key, module, label })),
      /** The records about which an agent can search the web, and where its answers can be shown. */
      web_modules: WEB_MODULES,
      report_places: REPORT_PLACES,
      page_sections: PAGE_SECTIONS,
      /** What most often starts an agent about each kind of record. */
      usual_starts: USUAL_STARTS,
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
  res.status(201).json({ success: true, message: "Trigger created", data: { eventType } });
});

export const deleteEventType = asyncHandler(async (req: AuthRequest, res: Response) => {
  const using = await Automation.findAll({ where: { event_type: `custom:${req.params.id}` }, attributes: ["name"] });
  if (using.length > 0) {
    throw createError(`Still used by: ${using.map(({ name }) => name).join(", ")}. Change those first.`, 409);
  }
  await AutomationEventType.destroy({ where: { id: req.params.id } });
  res.json({ success: true, message: "Trigger deleted" });
});

const ITS_AGENT = { model: AutomationTemplate, as: "agent", attributes: ["is_active"] };

/** One that lets an agent start is set where the agent is, so that nothing is said in two places. */
const refuseIfOfAgent = ({ agent_id, name }: Automation) => {
  if (agent_id) throw createError(`This belongs to the agent "${name}". Change it in AI Workbench.`, 409);
};

/** With how each went: the newest run that wasn't a test, and what it did in the last 30 days. */
const withResults = async (automations: Automation[]) => {
  const results = await resultsOf(automations.map(({ id }) => id));
  return Promise.all(
    automations.map(async (automation) => ({
      ...automation.toJSON(),
      agent: undefined,
      is_active: isOn(automation),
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
    include: [ITS_AGENT],
    order: [["created_at", "DESC"]],
  });
  res.json({ success: true, data: { automations: await withResults(automations) } });
});

export const getAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = await Automation.findByPk(req.params.id, { include: [ITS_AGENT] });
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
  res.status(201).json({ success: true, message: "Event created", data: { automation } });
});

const SWITCHES = ["is_active", "is_shared"];

/** Changes the parts that are sent along. Switching on and off is `{ is_active }` alone. */
export const updateAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const automation = (await Automation.findByPk(req.params.id))!;
  refuseIfOfAgent(automation);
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
  res.json({ success: true, message: "Event saved", data: { automation } });
});

export const deleteAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const automation = (await Automation.findByPk(req.params.id))!;
  refuseIfOfAgent(automation);
  await deleteWithVersions(automation);
  res.json({ success: true, message: "Event deleted" });
});

export const listSharedAutomations = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { shared: await listShared(req.user!.userId) } });
});

/** Takes a colleague's shared automation, or makes a second one of an own. */
export const copyOneAutomation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const original = (await Automation.findByPk(req.params.id))!;
  const automation = await copyAutomation(original, req.user!.userId, zoneOf(req));
  res.status(201).json({ success: true, message: "Copy created. It is turned off.", data: { automation } });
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
  ...showConnection(connection),
  paused_by: explain(connection.paused_by) ?? null,
});

const waitingInWords = (count: number) =>
  count === 1 ? "The message that waited is sent now." : `The ${count} messages that waited are sent now.`;

export const listConnections = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connections = await AutomationConnection.findAll({
    where: { created_by: req.user!.userId },
    order: [["name", "ASC"]],
  });
  const states = await connectionStates(req.user!.userId, connections);
  res.json({
    success: true,
    data: { connections: connections.map((one) => ({ ...describeConnection(one), state: states.get(one.id) })) },
  });
});

/** The signing secret is only shown here and when it is replaced. */
export const createConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const secret = newSigningSecret();
  const connection = await AutomationConnection.create({
    ...readConnection(req.body),
    created_by: req.user!.userId,
    signing_secret: encrypt(secret),
  });
  res.status(201).json({
    success: true,
    message: "Connection created",
    data: { connection: describeConnection(connection), signing_secret: secret },
  });
});

const usersOf = async (connection: AutomationConnection, uses: (action: CallAction | WebhookAction) => boolean) => {
  const automations = await Automation.findAll({ where: { created_by: connection.created_by } });
  return automations.filter(({ actions }) =>
    actions.some(
      (action) =>
        (action.kind === "webhook" || action.kind === "call") && action.connection_id === connection.id && uses(action),
    ),
  );
};

export const updateConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const values = readConnection(req.body, connection);
  const { operations } = values;
  if (operations && req.body.operations !== undefined) {
    const isGone = (action: CallAction | WebhookAction) =>
      action.kind === "call" && !operations.some(({ key }) => key === action.operation);
    const using = [
      ...(await usersOf(connection, isGone)),
      ...(await fetchingThrough(connection, (key) => !operations.some((one) => one.key === key))),
    ];
    if (using.length > 0) {
      const names = using.map(({ name }) => name).join(", ");
      throw createError(`An action that you removed is still used by: ${names}. Change those first.`, 409);
    }
  }
  const isChanged = values.url !== connection.url || values.secret !== connection.secret;
  const isAnother =
    isChanged ||
    !isDeepStrictEqual(values.sign_in, connection.sign_in ?? { type: "none" }) ||
    !isDeepStrictEqual(operations, connection.operations ?? null);
  // The last test says nothing about what is new.
  await connection.update({ ...values, ...(isAnother && { last_test: null }) });
  // Whatever was wrong with it has probably been put right.
  const isRepaired = connection.failures > 0 && isChanged;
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
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const using = [...(await usersOf(connection, () => true)), ...(await fetchingThrough(connection))];
  if (using.length > 0) {
    throw createError(`Still used by: ${using.map(({ name }) => name).join(", ")}. Change those first.`, 409);
  }
  await connection.destroy();
  res.json({ success: true, message: "Connection deleted" });
});

export const replaceSigningSecret = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const secret = newSigningSecret();
  await connection.update({ signing_secret: encrypt(secret) });
  res.json({
    success: true,
    message: "New signing secret created",
    data: { connection: describeConnection(connection), signing_secret: secret },
  });
});
