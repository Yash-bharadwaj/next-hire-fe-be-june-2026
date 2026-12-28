import { AsyncLocalStorage } from "node:async_hooks";

/** Whose records something may reach. */
export interface CompanyScope {
  id: string;
  /** The company that runs the app. What belongs to no company is for them. */
  is_host: boolean;
}

const chosen = new AsyncLocalStorage<CompanyScope | null>();

/**
 * Runs this, and all that follows from it, for one company: every query then
 * finds only what is theirs (see models/ownership.ts), and what is made
 * belongs to them. Requests of the team and the work of events run like this.
 */
export const inCompany = <Result>(company: CompanyScope | null | undefined, work: () => Result): Result =>
  chosen.run(company ? { id: company.id, is_host: company.is_host } : null, work);

/**
 * For what is about the app as a whole, such as the next free number. Also how
 * candidates, vendors and visitors work: their own rules say what they reach.
 */
export const acrossCompanies = <Result>(work: () => Result): Result => chosen.run(null, work);

/** Null for work that isn't done for one company. */
export const currentCompany = (): CompanyScope | null => chosen.getStore() ?? null;
