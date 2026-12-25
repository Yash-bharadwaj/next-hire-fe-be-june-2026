import { timingSafeEqual } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Request, Response } from "express";
import { wakeEngine } from "../automations/engine";
import { fetchNow, saveFetch } from "../automations/fetching";
import {
  addressAt,
  describeIncoming,
  findFirst,
  incomingOf,
  receive,
  receiveFirst,
  receiveTest,
  replaceKey,
  switchAddress,
  takeOverFirst,
  waitForFirst,
} from "../automations/incoming";
import { explain } from "../automations/problems";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { AutomationTemplate } from "../models";

/** What others reach without signing in: data of another system, and the clock. */

const importOf = async ({ params }: AuthRequest) => {
  const template = (await AutomationTemplate.findByPk(params.id))!;
  if (template.kind !== "import") throw createError("Only an incoming mapping can receive data", 409);
  return template;
};

/** Where others reach this server with their data. */
const baseOf = (req: AuthRequest) => {
  const api = req.baseUrl.slice(0, req.baseUrl.lastIndexOf("/"));
  return `${req.protocol}://${req.get("host")}${api}/incoming`;
};

const show = (req: AuthRequest) => describeIncoming(req.params.id, baseOf(req));

export const getIncoming = asyncHandler(async (req: AuthRequest, res: Response) => {
  await importOf(req);
  res.json({ success: true, data: await show(req) });
});

export const saveAddress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = await importOf(req);
  await (req.body.from_first === true ? takeOverFirst(template) : switchAddress(template, req.body.is_active === true));
  res.json({ success: true, message: "Address saved", data: await show(req) });
});

export const replaceAddressKey = asyncHandler(async (req: AuthRequest, res: Response) => {
  await replaceKey(await importOf(req));
  res.json({ success: true, message: "New address created", data: await show(req) });
});

/** What to ask a connected system for, how often, and whether that is on. */
export const savePlan = asyncHandler(async (req: AuthRequest, res: Response) => {
  await saveFetch(await importOf(req), req.body);
  void wakeEngine();
  res.json({ success: true, message: "Saved", data: await show(req) });
});

export const fetchOnce = asyncHandler(async (req: AuthRequest, res: Response) => {
  const template = await importOf(req);
  const result = await fetchNow(await incomingOf(template), template);
  res.json({ success: true, data: { result: { ...result, problem: explain(result.problem) ?? null } } });
});

/** An address for the first message of a system that has no mapping yet. */
export const openFirst = asyncHandler(async (req: AuthRequest, res: Response) => {
  const first = await waitForFirst(req.user!.userId);
  res.status(201).json({ success: true, data: { url: addressAt(baseOf(req), first), text: null } });
});

export const getFirst = asyncHandler(async (req: AuthRequest, res: Response) => {
  const first = await findFirst(req.user!.userId);
  res.json({
    success: true,
    data: first ? { url: addressAt(baseOf(req), first), text: first.text } : { url: null, text: null },
  });
});

/** Tells the other system what became of each record, and with 422 that none could be used. */
export const receiveData = asyncHandler(async (req: Request, res: Response) => {
  if (await receiveFirst(req.params.key, req.body)) {
    return res.json({
      success: true,
      message: "This arrived as an example. Now link its fields in the Mapping Builder.",
    });
  }
  if (req.get("webhook-test") === "true") {
    await receiveTest(req.params.key);
    return res.json({ success: true, message: "Connection verified. No records were added." });
  }
  const { added, updated, unchanged, problems } = await receive(req.params.key, req.body, req.get("webhook-id"));
  const isUsed = added + updated + unchanged > 0;
  res.status(isUsed ? 200 : 422).json({
    success: isUsed,
    message: isUsed ? "Received" : "No record could be used",
    data: { added, updated, unchanged, problems },
  });
});

const LONGEST_ROUND = 50_000;

const isKey = (given: string, key: string) =>
  given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));

/**
 * AWS calls this every minute. The server only gets computing time while it
 * answers a request, so the answer comes when all that was due is done.
 */
export const tick = asyncHandler(async (req: Request, res: Response) => {
  const key = process.env.AUTOMATION_CLOCK_KEY;
  if (!key || !isKey(req.get("x-clock-key") ?? "", key)) throw createError("Not found", 404);
  await Promise.race([wakeEngine(), sleep(LONGEST_ROUND, undefined, { ref: false })]);
  res.json({ success: true });
});
