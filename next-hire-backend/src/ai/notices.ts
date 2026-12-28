import { mayUse } from "../access/permissions";
import { findViewer } from "../access/viewer";
import { acrossCompanies } from "../config/company";
import { Notification, Recruiter, type Company } from "../models";
import { AI_PROBLEMS } from "./problems";
import { PROVIDERS } from "./providers";
import type { AiProblem, ProviderKey } from "./types";

/** Everyone in a company who looks after its AI. */
const managersOf = async (company: Company): Promise<string[]> => {
  // It can be another company's than that of whoever caused the news.
  const people = await acrossCompanies(() =>
    Recruiter.findAll({ where: { company_id: company.id }, attributes: ["user_id"] }),
  );
  const viewers = await Promise.all(people.map(({ user_id }) => findViewer(user_id)));
  return viewers.flatMap((viewer) => (viewer && mayUse(viewer, "ai.manage") ? [viewer.userId] : []));
};

/** Under the bell of everyone who can do something about it. */
export const tellManagers = async (company: Company, title: string) => {
  const managers = await managersOf(company);
  await Notification.bulkCreate(managers.map((user_id) => ({ user_id, title, module: "ai", record_id: company.id })));
};

export const tellAboutKey = (company: Company, provider: ProviderKey, problem: AiProblem) =>
  tellManagers(company, `${PROVIDERS[provider].name}: ${AI_PROBLEMS[problem].title}`);
