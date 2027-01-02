import { matchPath } from "react-router-dom";
import type { RuleName } from "@/lib/access";

/**
 * What a person has to be allowed to do to open each page. The pages, the menu
 * and the search all follow this list, and a page that isn't on it stays closed.
 */
const PAGES: Record<string, RuleName> = {
  "/dashboard": "account.own",
  "/dashboard/account": "account.own",
  "/dashboard/profile": "account.own",
  "/dashboard/my-relationships": "account.own",
  "/dashboard/tickets": "ticket.list",
  "/dashboard/tickets/:id": "ticket.list",
  "/docs": "account.own",
  // Leads on to the page of a record, which checks who may see it.
  "/dashboard/open/:module/:id": "account.own",

  "/dashboard/jobs": "job.list",
  "/dashboard/jobs/new": "job.create",
  "/dashboard/jobs/:id/edit": "job.manage",
  // Everyone may follow a link to a job. JobPage picks the version they see.
  "/dashboard/jobs/:id": "account.own",
  "/dashboard/search-jobs": "job.search",
  "/dashboard/candidates": "candidate.view",
  "/dashboard/candidates/:id": "candidate.view",
  "/dashboard/search": "candidate.view",
  "/dashboard/advanced-search": "candidate.view",
  "/dashboard/business-partners": "client.list",
  "/dashboard/business-partners/:id": "client.view",
  "/dashboard/calendar": "task.list",
  "/dashboard/dashboards": "job.list",
  "/dashboard/reports": "report.view",
  "/dashboard/emails": "email.list",

  // The team. Each tab of the settings has its own rule.
  "/dashboard/settings": "team.view",
  "/dashboard/settings?tab=users": "team.manage",
  "/dashboard/settings?tab=roles": "role.manage",
  "/dashboard/settings?tab=permissions": "role.manage",
  "/dashboard/settings?tab=application-usage": "team.manage",
  "/dashboard/settings?tab=integrations": "automation.use",
  "/dashboard/settings?tab=ai-models": "ai.view",
  "/dashboard/settings?tab=company": "company.editOwn",
  "/dashboard/settings?tab=placement-types": "company.editOwn",
  "/dashboard/settings?tab=companies": "company.manage",
  "/dashboard/settings?tab=ai-workbench": "automation.use",
  "/dashboard/settings?tab=event-binding": "automation.use",
  "/dashboard/settings?tab=event-manager": "automation.use",
  "/dashboard/settings?tab=mapping-builder": "automation.use",
  "/dashboard/org-hierarchy": "team.view",
  "/dashboard/users/:id": "team.view",
  "/dashboard/connect/google": "team.view",
  "/dashboard/communication-manager": "automation.use",

  // A sample page, for the agency until it is built.
  "/dashboard/sourcing-pipeline": "recruiter.viewTeam",

  "/dashboard/submissions": "submission.stats",
  "/dashboard/submissions/:id": "submission.stats",
  "/dashboard/my-submissions": "submission.stats",
  "/dashboard/my-jobs": "submission.stats",
  "/dashboard/interviews": "interview.list",
  "/dashboard/interviews/:id": "interview.list",
  "/dashboard/placements": "placement.list",
  "/dashboard/placements/:id": "placement.list",
  "/dashboard/my-placements": "placement.list",
  "/dashboard/onboarding": "candidate.ownProfile",

  "/dashboard/job-search": "job.browse",
  "/dashboard/job-marketplace": "job.browse",
  "/job/:id/apply": "job.apply",
  "/dashboard/vendor/jobs": "job.browseAsVendor",
  "/dashboard/vendor/candidates": "candidate.manageOwnPool",
  "/dashboard/vendor/submissions": "submission.listSent",
};

/** The rule for this address, with or without "?tab=…". */
export const pageRule = (url: string): RuleName | undefined => {
  const [address, query] = url.split("?");
  const pathname = address.replace(/(.)\/+$/, "$1");
  const tab = new URLSearchParams(query).get("tab");
  const ofTab = tab ? PAGES[`${pathname}?tab=${tab}`] : undefined;
  if (ofTab) return ofTab;
  // "/jobs/new" is a page of its own, not the job called "new".
  const page =
    Object.keys(PAGES).find((path) => path === pathname) ??
    Object.keys(PAGES).find((path) => matchPath(path, pathname));
  return page === undefined ? undefined : PAGES[page];
};
