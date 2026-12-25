import { AsyncLocalStorage } from "node:async_hooks";

const current = new AsyncLocalStorage<{ userId: string }>();

/** Runs a request so that the changes it makes are recorded as this person's. */
export const actAs = <Result>(userId: string, work: () => Result): Result => current.run({ userId }, work);

export const currentActor = () => current.getStore()?.userId;
