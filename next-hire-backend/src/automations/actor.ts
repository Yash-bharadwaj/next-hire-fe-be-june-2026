import { AsyncLocalStorage } from "node:async_hooks";
import type { EventSource } from "../models/Automation";

interface Actor {
  userId: string;
  /** What did it for them, when they didn't do it in the app themselves. */
  source?: EventSource;
  /** The automations that led to this, one after the other. Empty when a person did it. */
  chain?: string[];
}

const current = new AsyncLocalStorage<Actor>();

/** Runs a request so that the changes it makes are recorded as this person's. */
export const actAs = <Result>(actor: Actor, work: () => Result): Result => current.run(actor, work);

export const currentActor = () => current.getStore();
