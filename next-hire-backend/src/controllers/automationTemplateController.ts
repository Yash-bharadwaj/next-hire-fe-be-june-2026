import { Response } from "express";
import { createFiller, isTimeZone } from "../automations/texts";
import { isModule, labelOf, MODULES, modulesOf, type ModuleKey } from "../automations/catalogue";
import { bringIn, checkFile, readRecord } from "../automations/mappings/importer";
import { suggestImport, suggestKey, suggestMapping } from "../automations/mappings/suggest";
import { findTarget } from "../automations/mappings/targets";
import { exampleRecord, readTheirs, type FlatRecord } from "../automations/mappings/theirs";
import { RULES } from "../access/rules";
import { sendDocument } from "../automations/documents/send";
import { toHtmlDocument, toHtmlEmail } from "../automations/documents/html";
import { toPlainText } from "../automations/documents/text";
import { findTeamMember } from "../automations/people";
import { sampleSource } from "../automations/sample";
import { STARTERS } from "../automations/starters";
import { fillMapping, fillTemplate, isMappingName } from "../automations/templates";
import type { Action, MappingContent, TemplateContent } from "../automations/types";
import { readName, readTemplate } from "../automations/validate";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationTemplate } from "../models";
import { canSendEmail, sendEmail } from "../utils/email";
import { searchAny } from "../utils/listQuery";

const usesTemplate = (action: Action, id: string) =>
  Object.entries(action).some(([key, value]) => /^(template|attachment|mapping)_id$/.test(key) && value === id);

/** The automations that use a template, by name. */
const usersOf = (automations: Automation[], id: string) =>
  automations.filter(({ actions }) => actions.some((action) => usesTemplate(action, id))).map(({ name }) => name);

const automationsOf = (userId: string) =>
  Automation.findAll({ where: { created_by: userId }, attributes: ["name", "actions"] });

const withUsers = async (userId: string, templates: AutomationTemplate[]) => {
  const automations = await automationsOf(userId);
  return templates.map((template) => ({ ...template.toJSON(), used_by: usersOf(automations, template.id) }));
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
    data: { templates: await withUsers(req.user!.userId, templates), starters: STARTERS },
  });
});

export const getTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  res.json({ success: true, data: { template: (await withUsers(req.user!.userId, [template]))[0] } });
});

export const createTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = await AutomationTemplate.create({
    ...readTemplate(req.body),
    name: readName(req.body.name),
    created_by: req.user!.userId,
  });
  res.status(201).json({ success: true, message: "Template created", data: { template } });
});

/** What it is and what it is about stay the same, because automations rely on both. */
export const updateTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  const { kind, module } = template;
  await template.update({ ...readTemplate({ ...req.body, kind, module }), name: readName(req.body.name) });
  res.json({ success: true, message: "Template saved", data: { template } });
});

export const deleteTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const using = usersOf(await automationsOf(req.user!.userId), id);
  if (using.length > 0) throw createError(`Still used by: ${using.join(", ")}. Change those first.`, 409);
  await AutomationTemplate.destroy({ where: { id } });
  res.json({ success: true, message: "Template deleted" });
});

const zoneOf = ({ body }: AuthRequest) => (isTimeZone(body.time_zone) ? body.time_zone : undefined);

const fillWithNewest = async (
  req: AuthRequest,
  template: { module: string; title: string; content: TemplateContent | MappingContent },
) => {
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
    if (!target) throw createError("Their data can't become this", 400);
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
  res.json({ success: true, data: { rows: await checkFile(template, req.body.text) } });
});

/** The same, and saves what has no problem. */
export const importFile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = (await AutomationTemplate.findByPk(req.params.id))!;
  const target = findTarget(template.module);
  const audience = target && RULES[target.addRule];
  if (!Array.isArray(audience) || !audience.includes(req.user!.role)) {
    throw createError("You can't add these records", 403);
  }
  res.json({ success: true, data: { rows: await bringIn(template, req.body.text) } });
});

/**
 * What someone is writing, filled with their newest record. Nothing is saved or
 * sent. With `?format=` the finished file, otherwise what the editor shows.
 */
export const previewTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = readTemplate(req.body);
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
  if (template.kind !== "email") throw createError("Only an email can be sent as a test", 409);
  if (!canSendEmail()) throw createError("Emails are not set up yet. Ask an administrator to do so.", 409);
  const { document } = await fillWithNewest(req, template.toJSON());
  const me = await findTeamMember(req.user!.userId);
  const wasSent =
    me &&
    (await sendEmail({
      to: me.email,
      subject: `Test: ${document.title}`,
      text: toPlainText(document.blocks),
      html: await toHtmlEmail(document),
    }));
  if (!wasSent) throw createError("The email could not be sent. Try again later.", 502);
  res.json({ success: true, message: `Sent to ${me.email}` });
});
