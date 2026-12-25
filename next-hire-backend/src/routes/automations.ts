import { param } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  createAutomation,
  createConnection,
  createEventType,
  deleteAutomation,
  deleteConnection,
  deleteEventType,
  getAutomation,
  getCatalogue,
  getRun,
  getRunStats,
  listAutomations,
  listConnections,
  listRuns,
  replaceSigningSecret,
  retryAutomationRun,
  testAutomation,
  updateAutomation,
  updateConnection,
} from "../controllers/automationController";
import { validate } from "../middleware/validate";

const byId = [param("id").isUUID().withMessage("Valid id is required"), validate];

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

export const eventTypeRoutes = accessRouter();
eventTypeRoutes.post("/", "automation.use", createEventType);
eventTypeRoutes.delete("/:id", "automation.manageEventType", byId, deleteEventType);
