import { accessRouter } from "../access/accessRouter";
import { query } from "express-validator";
import { validate } from "../middleware/validate";
import { REPORT_PERIODS } from "../services/reportService";
import { getDashboardStats, getRecentActivity, getReport } from "../controllers/dashboardController";

const router = accessRouter();

// Validation rules
const activityValidation = [
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
];

// Get dashboard statistics (role-based)
router.get("/stats", "dashboard.view", getDashboardStats);

// Get recent activity feed
router.get("/activity", "dashboard.view", activityValidation, validate, getRecentActivity);

// The numbers of a period, for the Reports page
router.get(
  "/report",
  "report.view",
  [query("period").optional().isIn(REPORT_PERIODS).withMessage("Unknown period")],
  validate,
  getReport,
);

export default router;
