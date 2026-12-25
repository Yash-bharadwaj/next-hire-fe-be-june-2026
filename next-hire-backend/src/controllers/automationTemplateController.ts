import { Response } from "express";
import { createFiller, isTimeZone } from "../automations/texts";
import { labelOf, type ModuleKey } from "../automations/catalogue";
import { sendDocument } from "../automations/documents/send";
import { toHtmlDocument, toHtmlEmail } from "../automations/documents/html";
import { toPlainText } from "../automations/documents/text";
import { findTeamMember } from "../automations/people";
import { sampleSource } from "../automations/sample";
import { STARTERS } from "../automations/starters";
import { fillMapping, fillTemplate } from "../automations/templates";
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

/**
 * What someone is writing, filled with their newest record. Nothing is saved or
 * sent. With `?format=` the finished file, otherwise what the editor shows.
 */
export const previewTemplate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = readTemplate(req.body);
  if (template.kind === "mapping") {
    const { module, context, timeZone } = await sampleSource(req.user!.userId, template.module, zoneOf(req));
    const { data, places } = fillMapping(template.content as MappingContent, createFiller(module, context, timeZone));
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
