import { accessRouter } from "../access/accessRouter";
import { query } from "express-validator";
import { validate } from "../middleware/validate";
import { getDashboardStats, getRecentActivity } from "../controllers/dashboardController";

const router = accessRouter();

// Validation rules
const activityValidation = [
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
];

// Get dashboard statistics (role-based)
router.get("/stats", "dashboard.view", getDashboardStats);

// Get recent activity feed
router.get("/activity", "dashboard.view", activityValidation, validate, getRecentActivity);

export default router;
