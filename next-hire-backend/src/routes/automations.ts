import { param } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  createAutomation,
  createConnection,
  createEventType,
  decideOnStep,
  deleteAutomation,
  deleteConnection,
  deleteEventType,
  getAutomation,
  getCatalogue,
  getRun,
  getRunStats,
  getStepDocument,
  listAutomations,
  listConnections,
  listRuns,
  replaceSigningSecret,
  retryAutomationRun,
  testAutomation,
  updateAutomation,
  updateConnection,
} from "../controllers/automationController";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  previewTemplate,
  sendTestTemplate,
  updateTemplate,
} from "../controllers/automationTemplateController";
import { getEmailChoice, saveEmailChoice } from "../controllers/emailChoiceController";
import { validate } from "../middleware/validate";

const byId = [param("id").isUUID().withMessage("Valid id is required"), validate];
const stepId = [param("stepId").isUUID().withMessage("Valid step id is required"), validate];

export const automationRoutes = accessRouter();
automationRoutes.get("/catalogue", "automation.use", getCatalogue);
automationRoutes.get("/", "automation.use", listAutomations);
automationRoutes.post("/", "automation.use", createAutomation);
automationRoutes.get("/:id", "automation.manage", byId, getAutomation);
automationRoutes.put("/:id", "automation.manage", byId, updateAutomation);
automationRoutes.delete("/:id", "automation.manage", byId, deleteAutomation);
automationRoutes.post("/:id/test", "automation.manage", byId, testAutomation);

export const connectionRoutes = accessRouter();
connectionRoutes.get("/", "automation.use", listConnections);
connectionRoutes.post("/", "automation.use", createConnection);
connectionRoutes.put("/:id", "automation.manageConnection", byId, updateConnection);
connectionRoutes.delete("/:id", "automation.manageConnection", byId, deleteConnection);
connectionRoutes.post("/:id/signing-secret", "automation.manageConnection", byId, replaceSigningSecret);

export const runRoutes = accessRouter();
runRoutes.get("/", "automation.use", listRuns);
runRoutes.get("/stats", "automation.use", getRunStats);
runRoutes.get("/:id", "automation.manageRun", byId, getRun);
runRoutes.post("/:id/retry", "automation.manageRun", byId, retryAutomationRun);
runRoutes.post("/:id/steps/:stepId/decision", "automation.manageRun", byId, stepId, decideOnStep);
runRoutes.get("/:id/steps/:stepId/document", "automation.manageRun", byId, stepId, getStepDocument);

export const templateRoutes = accessRouter();
templateRoutes.get("/", "automation.use", listTemplates);
templateRoutes.post("/", "automation.use", createTemplate);
templateRoutes.post("/preview", "automation.use", previewTemplate);
templateRoutes.get("/:id", "automation.manageTemplate", byId, getTemplate);
templateRoutes.put("/:id", "automation.manageTemplate", byId, updateTemplate);
templateRoutes.delete("/:id", "automation.manageTemplate", byId, deleteTemplate);
templateRoutes.post("/:id/test", "automation.manageTemplate", byId, sendTestTemplate);

/** For the link in an email to a candidate, who doesn't have to sign in. */
export const emailChoiceRoutes = accessRouter();
emailChoiceRoutes.get("/:token", "candidate.stopEmails", getEmailChoice);
emailChoiceRoutes.put("/:token", "candidate.stopEmails", saveEmailChoice);

export const eventTypeRoutes = accessRouter();
eventTypeRoutes.post("/", "automation.use", createEventType);
eventTypeRoutes.delete("/:id", "automation.manageEventType", byId, deleteEventType);
