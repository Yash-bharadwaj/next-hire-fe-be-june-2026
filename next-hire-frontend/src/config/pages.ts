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
  "/dashboard/business-partners/:id": "client.manage",
  "/dashboard/calendar": "task.list",
  "/dashboard/dashboards": "job.list",
  "/dashboard/reports": "report.view",
  "/dashboard/emails": "email.list",

  // Sample pages, for the agency until they are built.
  "/dashboard/users/:id": "recruiter.viewTeam",
  "/dashboard/sourcing-pipeline": "recruiter.viewTeam",
  "/dashboard/settings": "recruiter.viewTeam",
  "/dashboard/connect/google": "recruiter.viewTeam",
  "/dashboard/org-hierarchy": "recruiter.viewTeam",
  "/dashboard/communication-manager": "recruiter.viewTeam",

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
  const pathname = url.split("?")[0].replace(/(.)\/+$/, "$1");
  // "/jobs/new" is a page of its own, not the job called "new".
  const page =
    Object.keys(PAGES).find((path) => path === pathname) ??
    Object.keys(PAGES).find((path) => matchPath(path, pathname));
  return page === undefined ? undefined : PAGES[page];
};
