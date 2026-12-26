import { mayUse } from "../access/permissions";
import { findViewer } from "../access/viewer";
import { Notification, Recruiter, type Company } from "../models";
import { AI_PROBLEMS } from "./problems";
import { PROVIDERS } from "./providers";
import { markTold } from "./limits";
import { todayFor } from "../services/companies";
import type { AiProblem, ProviderKey } from "./types";

/** Everyone in a company who looks after its AI. */
const managersOf = async (company: Company): Promise<string[]> => {
  const people = await Recruiter.findAll({ where: { company_id: company.id }, attributes: ["user_id"] });
  const viewers = await Promise.all(people.map(({ user_id }) => findViewer(user_id)));
  return viewers.flatMap((viewer) => (viewer && mayUse(viewer, "ai.manage") ? [viewer.userId] : []));
};

/** Under the bell of everyone who can do something about it. */
const tellManagers = async (company: Company, title: string) => {
  const managers = await managersOf(company);
  await Notification.bulkCreate(managers.map((user_id) => ({ user_id, title, module: "ai", record_id: company.id })));
};

export const tellAboutKey = (company: Company, provider: ProviderKey, problem: AiProblem) =>
  tellManagers(company, `${PROVIDERS[provider].name}: ${AI_PROBLEMS[problem].title}`);

/** The parts of a limit at which its managers hear about it, the highest first. */
const TOLD_AT = [
  { part: 1, mark: "100", title: "The AI limit of your company for this month is reached" },
  { part: 0.8, mark: "80", title: "Your company has used 80% of its AI limit for this month" },
];

/** Tells the managers once in a month at each of these points. */
export const tellAboutLimit = async (company: Company, fullness: number) => {
  const reached = TOLD_AT.find(({ part }) => fullness >= part);
  if (!reached) return;
  const mark = `${todayFor(company).slice(0, 7)}:${reached.mark}`;
  if (await markTold(company.id, mark)) await tellManagers(company, reached.title);
};
