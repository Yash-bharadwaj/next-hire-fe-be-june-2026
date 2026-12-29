import { accessRouter } from "../access/accessRouter";
import { query } from "express-validator";
import { validate } from "../middleware/validate";
import { daysFrom, REPORT_PERIODS } from "../services/reportService";
import { getDashboardStats, getRecentActivity, getReport } from "../controllers/dashboardController";

const router = accessRouter();

// Validation rules
const activityValidation = [
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
];

const CUSTOM = "custom";
const LONGEST_REPORT = 5 * 366;
const isCustom = query("period").equals(CUSTOM);
const reportValidation = [
  query("period")
    .optional()
    .isIn([...REPORT_PERIODS, CUSTOM])
    .withMessage("Unknown period"),
  query(["from", "to"])
    .if(isCustom)
    .isDate({ format: "YYYY-MM-DD", strictMode: true })
    .withMessage("Choose the first and the last day")
    .bail(),
  query("to")
    .if(isCustom)
    .custom((to, { req }) => daysFrom(String(req.query?.from), to) >= 1)
    .withMessage("The last day can't be before the first")
    .custom((to, { req }) => daysFrom(String(req.query?.from), to) <= LONGEST_REPORT)
    .withMessage("Choose up to five years"),
];

// Get dashboard statistics (role-based)
router.get("/stats", "dashboard.view", getDashboardStats);

// Get recent activity feed
router.get("/activity", "dashboard.view", activityValidation, validate, getRecentActivity);

// The numbers of a period, for the Reports page
router.get("/report", "report.view", reportValidation, validate, getReport);

export default router;
