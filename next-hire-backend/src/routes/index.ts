import type { AccessRouter } from "../access/accessRouter";
import aiRoutes, { companyRoutes, ownCompanyRoutes } from "./ai";
import authRoutes from "./auth";
import candidateRoutes from "./candidate";
import recruiterRoutes from "./recruiter";
import vendorRoutes from "./vendor";
import jobRoutes from "./jobs";
import submissionRoutes from "./submissions";
import experienceRoutes from "./experience";
import skillsRoutes from "./skills";
import candidateSearchRoutes from "./candidateSearch";
import interviewRoutes from "./interviews";
import placementRoutes from "./placements";
import agentReportRoutes from "./agentReports";
import businessPartnerRoutes from "./businessPartners";
import dashboardRoutes from "./dashboard";
import fileRoutes from "./files";
import calendarAccountRoutes, { calendarFeedRoutes } from "./calendarAccount";
import calendarEventRoutes from "./calendarEvents";
import ticketRoutes from "./tickets";
import locationRoutes from "./locations";
import emailRoutes from "./emails";
import { departmentRoutes, roleRoutes, teamRoutes } from "./team";
import {
  automationRoutes,
  clockRoutes,
  connectionRoutes,
  emailChoiceRoutes,
  eventRoutes,
  eventTypeRoutes,
  incomingRoutes,
  integrationRoutes,
  outputRoutes,
  runRoutes,
  simulatorRoutes,
  templateRoutes,
} from "./automations";

/** The whole API. Only routers that name a rule for every route fit in here. */
export const API: Record<string, AccessRouter> = {
  "/auth": authRoutes,
  "/ai": aiRoutes,
  "/companies": companyRoutes,
  "/company": ownCompanyRoutes,
  "/candidate": candidateRoutes,
  "/recruiter": recruiterRoutes,
  "/vendor": vendorRoutes,
  "/jobs": jobRoutes,
  "/submissions": submissionRoutes,
  "/experience": experienceRoutes,
  "/skills": skillsRoutes,
  "/candidate-search": candidateSearchRoutes,
  "/interviews": interviewRoutes,
  "/placements": placementRoutes,
  "/agent-reports": agentReportRoutes,
  "/business-partners": businessPartnerRoutes,
  "/dashboard": dashboardRoutes,
  "/files": fileRoutes,
  "/calendar-account": calendarAccountRoutes,
  "/calendar-feed": calendarFeedRoutes,
  "/calendar-events": calendarEventRoutes,
  "/departments": departmentRoutes,
  "/roles": roleRoutes,
  "/team": teamRoutes,
  "/tickets": ticketRoutes,
  "/locations": locationRoutes,
  "/emails": emailRoutes,
  "/automations": automationRoutes,
  "/automation-clock": clockRoutes,
  "/automation-connections": connectionRoutes,
  "/automation-event-types": eventTypeRoutes,
  "/automation-events": eventRoutes,
  "/automation-outputs": outputRoutes,
  "/automation-runs": runRoutes,
  "/automation-simulator": simulatorRoutes,
  "/automation-templates": templateRoutes,
  "/email-choice": emailChoiceRoutes,
  "/incoming": incomingRoutes,
  "/integrations": integrationRoutes,
};
