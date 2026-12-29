import { param } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import { isModule } from "../automations/catalogue";
import { askAgentAbout, getAgentReports } from "../controllers/agentReportController";
import { aiLimiter } from "../middleware/rateLimits";
import { validate } from "../middleware/validate";

/** What the person's own agents say on the page of a record. Whether they may see that is decided with it. */
const router = accessRouter();

const aboutRecord = [
  param("module").custom(isModule).withMessage("There is no such kind of record"),
  param("recordId").isUUID().withMessage("Valid record ID is required"),
];

router.get("/:module/:recordId", "automation.use", aboutRecord, validate, getAgentReports);
router.post(
  "/:module/:recordId/:agentId",
  "automation.use",
  aiLimiter,
  [...aboutRecord, param("agentId").isUUID().withMessage("Valid agent ID is required")],
  validate,
  askAgentAbout,
);

export default router;
