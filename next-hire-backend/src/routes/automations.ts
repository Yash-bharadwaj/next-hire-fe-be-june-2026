import { param } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  copyOneAutomation,
  createAutomation,
  createConnection,
  createEventType,
  deleteAutomation,
  deleteConnection,
  deleteEventType,
  getAutomation,
  getCatalogue,
  listAutomations,
  listConnections,
  listSharedAutomations,
  listVersions,
  pauseConnection,
  replaceSigningSecret,
  resumeOneConnection,
  testAutomation,
  updateAutomation,
  updateConnection,
} from "../controllers/automationController";
import {
  fetchOnce,
  getFirst,
  getIncoming,
  openFirst,
  receiveData,
  replaceAddressKey,
  saveAddress,
  savePlan,
  tick,
} from "../controllers/automationIncomingController";
import { getEvent, listEvents, listSampleRecords, simulateEvent } from "../controllers/automationEventController";
import {
  cancelOutput,
  decideOnOutput,
  getOutput,
  getOutputDocument,
  getOutputStats,
  listOutputs,
  retryOutput,
  runOutputNow,
} from "../controllers/automationOutputController";
import { getRun, retryAutomationRun } from "../controllers/automationRunController";
import {
  addLogo,
  checkImport,
  createTemplate,
  deleteTemplate,
  getSample,
  getTemplate,
  importFile,
  listLogos,
  listTemplates,
  previewTemplate,
  readPageFile,
  readTheirFile,
  suggestTemplate,
  saveHourlyCost,
  sendTestTemplate,
  updateTemplate,
} from "../controllers/automationTemplateController";
import { getEmailChoice, saveEmailChoice } from "../controllers/emailChoiceController";
import {
  getExample,
  getIntegrations,
  suggestValues,
  testOneConnection,
  testOneService,
} from "../controllers/integrationController";
import { aiLimiter, testLimiter } from "../middleware/rateLimits";
import { validate } from "../middleware/validate";

const byId = [param("id").isUUID().withMessage("Valid id is required"), validate];

export const automationRoutes = accessRouter();
automationRoutes.get("/catalogue", "automation.use", getCatalogue);
automationRoutes.get("/", "automation.use", listAutomations);
automationRoutes.post("/", "automation.use", createAutomation);
automationRoutes.get("/shared", "automation.use", listSharedAutomations);
automationRoutes.get("/:id", "automation.manage", byId, getAutomation);
automationRoutes.put("/:id", "automation.manage", byId, updateAutomation);
automationRoutes.delete("/:id", "automation.manage", byId, deleteAutomation);
automationRoutes.get("/:id/versions", "automation.manage", byId, listVersions);
automationRoutes.post("/:id/copy", "automation.copy", byId, copyOneAutomation);
automationRoutes.post("/:id/test", "automation.manage", byId, testAutomation);

export const connectionRoutes = accessRouter();
connectionRoutes.get("/", "automation.use", listConnections);
connectionRoutes.post("/", "automation.use", createConnection);
connectionRoutes.put("/:id", "automation.manageConnection", byId, updateConnection);
connectionRoutes.delete("/:id", "automation.manageConnection", byId, deleteConnection);
connectionRoutes.post("/:id/signing-secret", "automation.manageConnection", byId, replaceSigningSecret);
connectionRoutes.post("/:id/pause", "automation.manageConnection", byId, pauseConnection);
connectionRoutes.post("/:id/resume", "automation.manageConnection", byId, resumeOneConnection);

connectionRoutes.post("/:id/suggest", "automation.manageConnection", byId, suggestValues);
connectionRoutes.post("/:id/example", "automation.manageConnection", byId, testLimiter, getExample);
connectionRoutes.post("/:id/test", "automation.manageConnection", byId, testLimiter, testOneConnection);

/** What the app can be connected to, and how that is doing. */
export const integrationRoutes = accessRouter();
integrationRoutes.get("/", "automation.use", getIntegrations);
integrationRoutes.post("/:key/test", "automation.use", testLimiter, testOneService);

export const eventRoutes = accessRouter();
eventRoutes.get("/", "automation.use", listEvents);
eventRoutes.get("/:id", "automationEvent.view", byId, getEvent);

/** Tries an event without sending or saving anything. */
export const simulatorRoutes = accessRouter();
simulatorRoutes.get("/records", "automation.use", listSampleRecords);
simulatorRoutes.post("/", "automation.use", simulateEvent);

/** One event going through one automation. */
export const runRoutes = accessRouter();
runRoutes.get("/:id", "automation.manageRun", byId, getRun);
runRoutes.post("/:id/retry", "automation.manageRun", byId, retryAutomationRun);

/** What the actions of automations made or will make. */
export const outputRoutes = accessRouter();
outputRoutes.get("/", "automation.use", listOutputs);
outputRoutes.get("/stats", "automation.use", getOutputStats);
outputRoutes.get("/:id", "automation.manageOutput", byId, getOutput);
outputRoutes.get("/:id/document", "automation.manageOutput", byId, getOutputDocument);
outputRoutes.post("/:id/retry", "automation.manageOutput", byId, retryOutput);
outputRoutes.post("/:id/run-now", "automation.manageOutput", byId, runOutputNow);
outputRoutes.post("/:id/cancel", "automation.manageOutput", byId, cancelOutput);
outputRoutes.post("/:id/decision", "automation.manageOutput", byId, decideOnOutput);

export const templateRoutes = accessRouter();
templateRoutes.get("/", "automation.use", listTemplates);
templateRoutes.post("/", "automation.use", createTemplate);
templateRoutes.post("/preview", "automation.use", previewTemplate);
templateRoutes.post("/sample", "automation.use", getSample);
templateRoutes.post("/read-file", "automation.use", readTheirFile);
templateRoutes.post("/read-page", "automation.use", readPageFile);
templateRoutes.post("/suggest", "automation.use", aiLimiter, suggestTemplate);
templateRoutes.put("/hourly-cost", "automation.use", saveHourlyCost);
templateRoutes.get("/logos", "automation.use", listLogos);
templateRoutes.post("/logos", "automation.use", addLogo);
templateRoutes.get("/first-message", "automation.use", getFirst);
templateRoutes.post("/first-message", "automation.use", openFirst);
templateRoutes.get("/:id", "automation.manageTemplate", byId, getTemplate);
templateRoutes.put("/:id", "automation.manageTemplate", byId, updateTemplate);
templateRoutes.delete("/:id", "automation.manageTemplate", byId, deleteTemplate);
templateRoutes.get("/:id/versions", "automation.manageTemplate", byId, listVersions);
templateRoutes.post("/:id/test", "automation.manageTemplate", byId, sendTestTemplate);
templateRoutes.post("/:id/import-check", "automation.manageTemplate", byId, checkImport);
templateRoutes.post("/:id/import", "automation.manageTemplate", byId, importFile);
templateRoutes.get("/:id/incoming", "automation.manageTemplate", byId, getIncoming);
templateRoutes.put("/:id/incoming", "automation.manageTemplate", byId, saveAddress);
templateRoutes.post("/:id/incoming/key", "automation.manageTemplate", byId, replaceAddressKey);
templateRoutes.put("/:id/fetch", "automation.manageTemplate", byId, savePlan);
templateRoutes.post("/:id/fetch", "automation.manageTemplate", byId, testLimiter, fetchOnce);

/** Where other systems send their data to. The address itself holds the proof. */
export const incomingRoutes = accessRouter();
incomingRoutes.post("/:key", "automation.sendData", receiveData);

/** Called every minute by AWS, with a key. */
export const clockRoutes = accessRouter();
clockRoutes.post("/", "automation.tick", tick);

/** For the link in an email to a candidate, who doesn't have to sign in. */
export const emailChoiceRoutes = accessRouter();
emailChoiceRoutes.get("/:token", "candidate.stopEmails", getEmailChoice);
emailChoiceRoutes.put("/:token", "candidate.stopEmails", saveEmailChoice);

export const eventTypeRoutes = accessRouter();
eventTypeRoutes.post("/", "automation.use", createEventType);
eventTypeRoutes.delete("/:id", "automation.manageEventType", byId, deleteEventType);
