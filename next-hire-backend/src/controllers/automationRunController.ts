import { Response } from "express";
import { findEvent } from "../automations/catalogue";
import { retrySteps } from "../automations/engine";
import { describeOutput } from "../automations/lists";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Automation, AutomationEvent, AutomationRun, AutomationStep } from "../models";

/** A run with its whole path: what happened, which conditions were met, and every attempt to send. */
export const loadRun = async (id: string) => {
  const run = await AutomationRun.findByPk(id, {
    include: [
      { model: Automation, as: "automation", attributes: ["id", "name", "match"] },
      { model: AutomationEvent, as: "event", attributes: ["id", "number", "created_at", "action"] },
      { model: AutomationStep, as: "steps" },
    ],
    order: [[{ model: AutomationStep, as: "steps" }, "position", "ASC"]],
  });
  if (!run) throw createError("Run not found", 404);
  return {
    ...run.toJSON(),
    event_label: (await findEvent(run.event_type))?.label ?? "Deleted event",
    steps: (run.steps ?? []).map(describeOutput),
  };
};

export const getRun = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { run: await loadRun(req.params.id) } });
});

export const retryAutomationRun = asyncHandler(async (req: AuthRequest, res: Response) => {
  const run = (await AutomationRun.findByPk(req.params.id, {
    include: [
      { model: Automation, as: "automation" },
      { model: AutomationStep, as: "steps" },
    ],
  }))!;
  if (run.is_test) throw createError("This was a manual run. Start it again from the event binding.", 409);
  if (!run.automation!.is_active) throw createError("Turn the event binding on first", 409);
  if (!(await retrySteps(run.steps ?? [], run.automation!))) throw createError("There is nothing to send again", 409);
  res.json({ success: true, message: "Sending again", data: { run: await loadRun(run.id) } });
});
