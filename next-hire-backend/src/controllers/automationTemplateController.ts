import { Response } from "express";
import { answersInWords, askAgent, mayRun, readFor, withDetails } from "../automations/agents";
import { saveTrigger, triggersOf } from "../automations/agentTriggers";
import { explain } from "../automations/problems";
import { agentResultsOf } from "../automations/results";
import { createFiller } from "../automations/texts";
import { zoneOf } from "../utils/timeZone";
import { isModule, labelOf, MODULES, modulesOf, type ModuleKey } from "../automations/catalogue";
import { bringIn, checkFile, readRecord } from "../automations/mappings/importer";
import { suggestImport, suggestKey, suggestMapping } from "../automations/mappings/suggest";
import { findTarget } from "../automations/mappings/targets";
import { exampleRecord, readTheirs, type FlatRecord } from "../automations/mappings/theirs";
import { mayUse } from "../access/permissions";
import { layOutEmail } from "../automations/documents/email";
import { sendDocument } from "../automations/documents/send";
import { toHtmlDocument, toHtmlEmail } from "../automations/documents/html";
import { pageOfFile } from "../automations/documents/ownPage";
import { keepLogo } from "../automations/documents/pictures";
import { toPlainText } from "../automations/documents/text";
import { findTeamMember } from "../automations/people";
import { PROBLEMS } from "../automations/problems";
import { sampleSource } from "../automations/sample";
import { STARTERS } from "../automations/starters";
import { fillMapping, fillTemplate, isMappingName } from "../automations/templates";
import type { Action, AgentContent, MappingContent, TemplateContent } from "../automations/types";
import { readName, readTemplate, readTrigger, withNewAnswers } from "../automations/validate";
import { createWithVersion, deleteWithVersions, updateWithVersion } from "../automations/versions";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { mayUseAi } from "../middleware/rateLimits";
import { Automation, AutomationPicture, AutomationTemplate, sequelize } from "../models";
import { writeTemplate } from "../ai/work/templates";
import { materialOf } from "../services/documentText";
import { getHourlyCostOf, saveHourlyCostOf } from "../services/settingsService";
import { canSendEmail, deliverEmail, inboxOf } from "../utils/email";
import { searchAny } from "../utils/listQuery";

const usesTemplate = (action: Action, id: string) =>
  Object.entries(action).some(([key, value]) => /^(template|attachment|mapping|agent)_id$/.test(key) && value === id);

/** The automations that use a template, by name. */
const usersOf = (automations: Automation[], id: string) =>
  automations.filter(({ actions }) => actions.some((action) => usesTemplate(action, id))).map(({ name }) => name);

/** Without those that belong to an agent, which are changed and deleted with it. */
const automationsOf = (userId: string) =>
  Automation.findAll({
    where: { created_by: userId, agent_id: null },
    attributes: ["id", "name", "actions", "is_active"],
  });

const withUsers = async (userId: string, templates: AutomationTemplate[]) => {
  const agentIds = templates.filter(({ kind }) => kind === "agent").map(({ id }) => id);
  const [automations, hourlyCost, triggers] = await Promise.all([
    automationsOf(userId),
    getHourlyCostOf(userId),
    triggersOf(agentIds),
  ]);
  return Promise.all(
    templates.map(async (template) => ({
      ...template.toJSON(),
      used_by: usersOf(automations, template.id),
      ...(template.kind === "agent" && {
        trigger: triggers.get(template.id) ?? null,
        /** The events that start it besides. */
        started_by: usersOf(
          automations.filter(({ is_active }) => is_active),
          template.id,
        ),
        results: await agentResultsOf(template, hourlyCost),
      }),
    })),
  );
};

/** The person's templates, and examples to start a new one from. */
export const listTemplates = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { search } = req.query;
  const templates = await AutomationTemplate.findAll({
    where: { created_by: req.user!.userId, ...(search ? searchAny(search, ["name", "title"]) : {}) },
    order: [["name", "ASC"]],
  });
  res.json({
    success: true,
    data: {
      templates: await withUsers(req.user!.userId, templates),
      starters: STARTERS,
      hourly_cost: await getHourlyCostOf(req.user!.userId),
    },
  });
});

const HIGHEST_HOURLY_COST = 10_000;

/** What an hour of work costs, with which all agents count what they save. Null takes it away. */
export const saveHourlyCost = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { hourly_cost: cost } = req.body;
  if (cost !== null && !(typeof cost === "number" && cost > 0 && cost <= HIGHEST_HOURLY_COST)) {
    throw createError(`The cost per hour has to be more than 0, up to ${HIGHEST_HOURLY_COST}`, 400);
  }
  await saveHourlyCostOf(req.user!.userId, cost);
  res.json({ success: true, message: "Cost per hour saved", data: { hourly_cost: cost } });
});

export const getTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  res.json({ success: true, data: { template: (await withUsers(req.user!.userId, [template]))[0] } });
});

/** When an agent starts by itself, as it was sent. Undefined: nothing was said about it. */
const sentTrigger = ({ body, user }: AuthRequest, module: ModuleKey) =>
  body.trigger === undefined ? undefined : readTrigger(module, body.trigger, user!.userId);

export const createTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const values = {
    ...(await readTemplate(req.body)),
    name: readName(req.body.name),
    created_by: userId,
  };
  const trigger = values.kind === "agent" ? await sentTrigger(req, values.module) : undefined;
  const template = await sequelize.transaction(async (transaction) => {
    const created = await createWithVersion(
      (within) => AutomationTemplate.create(values, { transaction: within }),
      transaction,
    );
    if (trigger) await saveTrigger(created, { trigger, isTurnedOn: true, userId, timeZone: zoneOf(req) }, transaction);
    return created;
  });
  res.status(201).json({ success: true, message: "Template created", data: { template } });
});

const refuseIfUsed = (automations: Automation[], id: string) => {
  const using = usersOf(automations, id);
  if (using.length > 0) throw createError(`Still used by: ${using.join(", ")}. Change those first.`, 409);
};

/**
 * Changes a template. With `{ is_active }` alone it is turned on or off, and with
 * `{ trigger }` alone an agent starts by itself from now on, or no longer. What it
 * is and what it is about stay the same, because automations rely on both.
 */
export const updateTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  const { is_active, trigger: _trigger, time_zone: _zone, ...content } = req.body;
  if (is_active === false) {
    refuseIfUsed(
      (await automationsOf(userId)).filter((automation) => automation.is_active),
      template.id,
    );
  }
  const { kind, module } = template;
  const values = Object.keys(content).length
    ? { ...(await readTemplate({ ...content, kind, module })), name: readName(content.name) }
    : undefined;
  const using = kind === "agent" && values ? await automationsOf(userId) : [];
  const changed = using.map((automation) => ({
    automation,
    actions: withNewAnswers(automation.name, automation.actions, template.id, values!.content as AgentContent),
  }));
  const trigger = kind === "agent" ? await sentTrigger(req, module as ModuleKey) : undefined;
  const isTurnedOn = is_active === true && !template.is_active;
  await sequelize.transaction(async (transaction) => {
    const switched = typeof is_active === "boolean" && { is_active };
    await updateWithVersion(template, { ...values, ...switched }, userId, transaction);
    for (const { automation, actions } of changed) await automation.update({ actions }, { transaction });
    if (kind === "agent") {
      await saveTrigger(template, { trigger, isTurnedOn, userId, timeZone: zoneOf(req) }, transaction);
    }
  });
  res.json({ success: true, message: "Template saved", data: { template } });
});

export const deleteTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  refuseIfUsed(await automationsOf(req.user!.userId), req.params.id);
  await deleteWithVersions((await AutomationTemplate.findByPk(req.params.id))!);
  res.json({ success: true, message: "Template deleted" });
});

const showLogo = ({ id, data }: AutomationPicture) => ({ id, url: `data:image/jpeg;base64,${data}` });

/** The logos this person has used, the newest first. */
export const listLogos = asyncHandler(async (req: AuthRequest, res: Response) => {
  const logos = await AutomationPicture.findAll({
    where: { created_by: req.user!.userId },
    order: [["created_at", "DESC"]],
    limit: 6,
  });
  res.json({ success: true, data: { logos: logos.map(showLogo) } });
});

export const addLogo = asyncHandler(async (req: AuthRequest, res: Response) => {
  const logo = await keepLogo(req.body.data, req.user!.userId);
  res.status(201).json({ success: true, message: "Logo added", data: { logo: showLogo(logo) } });
});

const fillWithNewest = async (req: AuthRequest, template: Pick<AutomationTemplate, "module" | "title" | "content">) => {
  const source = await sampleSource(req.user!.userId, template.module as ModuleKey, zoneOf(req));
  return { source, ...(await fillTemplate({ ...template, content: template.content as TemplateContent }, source)) };
};

/** What another system's file or schema holds, and which of its fields most likely belong to ours. */
export const readTheirFile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { kind, module, text, list } = req.body;
  if (!isModule(module)) throw createError("Choose what it is about first", 400);
  const { theirs, ...file } = readTheirs(text, typeof list === "string" ? list : undefined);
  if (kind === "import") {
    const target = findTarget(module);
    if (!target) throw createError("The source can't become this", 400);
    res.json({
      success: true,
      data: { ...file, theirs, fields: suggestImport(target, theirs), key: suggestKey(theirs) ?? null },
    });
    return;
  }
  // A list of things inside a record has no counterpart in ours.
  const fields = theirs.fields.filter(({ path }) => isMappingName(path));
  if (!fields.length) throw createError("There are no names in this that we can fill", 400);
  const fitting = { ...theirs, fields };
  res.json({
    success: true,
    data: {
      ...file,
      theirs: fitting,
      left_out: theirs.fields.length - fields.length,
      fields: suggestMapping(module, fitting),
      key: null,
    },
  });
});

/** What our details say for the person's newest record, to choose from with an example in sight. */
export const getSample = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!isModule(req.body.module)) throw createError("Choose what it is about first", 400);
  const { module, context, timeZone } = await sampleSource(req.user!.userId, req.body.module, zoneOf(req));
  const { fill } = createFiller(module, context, timeZone);
  const paths = modulesOf(module).flatMap((part) => MODULES[part].fields.map(({ name }) => `${part}.${name}`));
  const examples = Object.fromEntries(paths.map((path) => [path, fill(`{{${path}}}`).slice(0, 300)]));
  res.json({ success: true, data: { record: labelOf(module, context), examples } });
});

/** A file as it was sent, in base64. */
const sentFile = (value: unknown): Buffer => {
  const file = typeof value === "string" ? Buffer.from(value, "base64") : undefined;
  if (!file?.length) throw createError("Choose a file", 400);
  return file;
};

/** An HTML or Word file as the page of a document. Nothing is saved. */
export const readPageFile = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { page: await pageOfFile(sentFile(req.body.data)) } });
});

const LONGEST_WISH = 2000;

/** Has the AI write a first version, also from an older document. Nothing is saved. */
export const suggestTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { kind, module, wish, data } = req.body;
  if (kind !== "email" && kind !== "document") throw createError("The AI writes emails and documents", 400);
  if (!isModule(module)) throw createError("Choose what it is about first", 400);
  const words = typeof wish === "string" ? wish.trim() : "";
  if (!words) throw createError("Say what you need", 400);
  if (words.length > LONGEST_WISH) throw createError(`Say it in up to ${LONGEST_WISH} characters`, 400);
  const details = modulesOf(module).flatMap((part) =>
    MODULES[part].fields.map(({ name, label }) => ({
      path: `${part}.${name}`,
      label: `${MODULES[part].label}: ${label}`,
    })),
  );
  const reference = data ? await materialOf(sentFile(data)) : undefined;
  const { name, title, parts } = await writeTemplate(req.user!.userId, { kind, wish: words, details, reference });
  res.json({ success: true, data: { name, title, blocks: parts } });
});

const isValue = (value: unknown) => value === null || ["string", "number", "boolean"].includes(typeof value);

/** One of their records to look at, as the app got it from `readTheirFile`. */
const readFlatRecord = (value: unknown): FlatRecord | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const usable = Object.entries(value).filter(([, one]) => (Array.isArray(one) ? one.every(isValue) : isValue(one)));
  return Object.fromEntries(usable);
};

/** A file through a mapping: what it would add and change. Nothing is saved. */
export const checkImport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  res.json({
    success: true,
    data: { rows: await checkFile(template, req.body.text, req.body.replace_edits === true) },
  });
});

/** The same, and saves what has no problem. */
export const importFile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  const target = findTarget(template.module);
  if (!target || !mayUse(req.user!, target.addRule)) {
    throw createError("You can't add these records", 403);
  }
  res.json({ success: true, data: { rows: await bringIn(template, req.body.text, req.body.replace_edits === true) } });
});

/** What an agent says about the person's newest record. This one does ask the AI. */
const tryAgent = async (req: AuthRequest, module: ModuleKey, saved: AgentContent) => {
  const { context } = await sampleSource(req.user!.userId, module, zoneOf(req));
  const content = withDetails(saved, module, context);
  if (!(await mayRun(content, req.user!.userId, context))) throw createError(PROBLEMS.no_permission.title, 403);
  const data = await readFor(content, module, context);
  if (!(await mayUseAi(req.user!.userId))) {
    throw createError("That's a lot of AI requests at once. Please wait 15 minutes and try again.", 429);
  }
  const reply = await askAgent(req.user!.userId, content, data);
  return {
    record: labelOf(module, context),
    data,
    ...("problem" in reply
      ? { answers: [], problem: explain({ code: reply.problem }) }
      : { answers: answersInWords(content.answers, reply.values), web: reply.web }),
  };
};

/**
 * What someone is writing, filled with their newest record. Nothing is saved or
 * sent. With `?format=` the finished file, otherwise what the editor shows.
 */
export const previewTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = await readTemplate(req.body);
  if (template.kind === "import") {
    const content = template.content as MappingContent;
    const record = readFlatRecord(req.body.record) ?? exampleRecord(content.theirs!);
    const { fields, isComplete } = await readRecord(findTarget(template.module)!, content, record);
    res.json({ success: true, data: { fields, is_complete: isComplete } });
    return;
  }
  if (template.kind === "mapping") {
    const { module, context, timeZone } = await sampleSource(req.user!.userId, template.module, zoneOf(req));
    const filler = createFiller(module, context, timeZone);
    const { data, places } = fillMapping(template.content as MappingContent, filler);
    res.json({ success: true, data: { places, body: data, record: labelOf(module, context) } });
    return;
  }
  if (template.kind === "agent") {
    res.json({ success: true, data: await tryAgent(req, template.module, template.content as AgentContent) });
    return;
  }
  const isEmail = template.kind === "email";
  const { document, places, source } = await fillWithNewest(req, template);
  if (req.query.format) {
    await sendDocument(res, document, { isEmail, ...req.query });
    return;
  }
  const html = await (isEmail ? toHtmlEmail(document) : toHtmlDocument(document));
  res.json({
    success: true,
    data: { places, title: document.title, html, record: labelOf(source.module, source.context) },
  });
});

/** Sends an email template to the person themselves. */
export const sendTestTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  if (template.kind !== "email") throw createError("Only email templates can be sent", 409);
  if (!canSendEmail()) throw createError("Emails are not set up yet. Ask an administrator to do so.", 409);
  const { document } = await fillWithNewest(req, template.toJSON());
  const { html, pictures } = await layOutEmail(document);
  const me = await findTeamMember(req.user!.userId);
  if (!me) throw createError("The email could not be sent. Try again later.", 502);
  const problem = await deliverEmail({
    to: me.email,
    subject: document.title,
    text: toPlainText(document.blocks),
    html,
    attachments: pictures,
  });
  if (problem === "unverified") throw createError(PROBLEMS.email_unverified.title, 502);
  if (problem) throw createError("The email could not be sent. Try again later.", 502);
  res.json({
    success: true,
    message: `Email sent to ${inboxOf(me.email)}. If you don't see it, check your spam folder.`,
  });
});
