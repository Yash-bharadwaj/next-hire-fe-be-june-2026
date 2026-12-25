import {
  Automation,
  AutomationConnection,
  AutomationEvent,
  AutomationEventType,
  AutomationRun,
  AutomationStep,
} from "../models";
import type { Migration } from ".";

/** The tables of event automation. Nothing that was there before changes. */
export const automations: Migration = {
  id: "0008-automations",
  up: async () => {
    // Each after the ones it refers to.
    for (const model of [
      AutomationEvent,
      AutomationEventType,
      AutomationConnection,
      Automation,
      AutomationRun,
      AutomationStep,
    ]) {
      await model.sync();
    }
  },
};
