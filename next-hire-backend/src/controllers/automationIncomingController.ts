import { timingSafeEqual } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Request, Response } from "express";
import { wakeEngine } from "../automations/engine";
import { describeAddress, receive, receiveTest, replaceKey, switchAddress } from "../automations/incoming";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { AutomationTemplate } from "../models";

/** What others reach without signing in: data of another system, and the clock. */

const importOf = async ({ params }: AuthRequest) => {
  const template = (await AutomationTemplate.findByPk(params.id))!;
  if (template.kind !== "import") throw createError("Only an incoming mapping can receive data", 409);
  return template;
};

const showAddress = async (req: AuthRequest) => {
  const api = req.baseUrl.slice(0, req.baseUrl.lastIndexOf("/"));
  return describeAddress(req.params.id, `${req.protocol}://${req.get("host")}${api}/incoming`);
};

export const getAddress = asyncHandler(async (req: AuthRequest, res: Response) => {
  await importOf(req);
  res.json({ success: true, data: { address: await showAddress(req) } });
});

export const saveAddress = asyncHandler(async (req: AuthRequest, res: Response) => {
  await switchAddress(await importOf(req), req.body.is_active === true);
  res.json({ success: true, message: "Address saved", data: { address: await showAddress(req) } });
});

export const replaceAddressKey = asyncHandler(async (req: AuthRequest, res: Response) => {
  await replaceKey(await importOf(req));
  res.json({ success: true, message: "New address made", data: { address: await showAddress(req) } });
});

/** Tells the other system what became of each record, and with 422 that none could be used. */
export const receiveData = asyncHandler(async (req: Request, res: Response) => {
  if (req.get("webhook-test") === "true") {
    await receiveTest(req.params.key);
    return res.json({ success: true, message: "The test arrived. Nothing was added." });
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
