import { accessRouter } from "../access/accessRouter";
import { aiLimiter } from "../middleware/rateLimits";
import { body, param, query } from "express-validator";
import { validate } from "../middleware/validate";
import { documentUpload } from "../middleware/upload";
import {
  getJobs,
  getJobById,
  deleteJob,
  parseJobDescriptionAndCreateJob,
  parseJobTextAndCreateJob,
  aiSearchJobs,
} from "../controllers/jobController";

const router = accessRouter();

// Validation rules
const searchJobsValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("salary_min").optional().isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  query("salary_max").optional().isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  query("experience_min").optional().isInt({ min: 0 }).withMessage("Minimum experience must be non-negative"),
  query("experience_max").optional().isInt({ min: 0 }).withMessage("Maximum experience must be non-negative"),
  query("job_type")
    .optional()
    .isIn(["full_time", "part_time", "contract", "temporary"])
    .withMessage("Invalid job type"),
];

const jobIdValidation = [param("id").isUUID().withMessage("Valid job ID is required")];

// Public routes (no authentication required)
router.get("/", "job.browse", searchJobsValidation, validate, getJobs);
router.get("/:id/public", "job.viewPublicPage", jobIdValidation, validate, getJobById);

// AI-powered job search (recruiter-only) - extracts filters from free text,
// then searches the exact same way as the manual filters above.
router.post(
  "/ai-search",
  "job.search",
  aiLimiter,
  [body("query").notEmpty().withMessage("A search query is required")],
  validate,
  aiSearchJobs,
);

// Upload + AI-parse a job description and create a draft job (recruiter-only)
router.post(
  "/parse",
  "job.create",
  aiLimiter,
  documentUpload.single("job_description"),
  parseJobDescriptionAndCreateJob,
);

// AI-parse free-text (pasted email, or a recruiter's own description) and
// create a draft job - backs the "AI Assistant" / "From Email" create-job options.
router.post(
  "/parse-text",
  "job.create",
  aiLimiter,
  [body("text").notEmpty().withMessage("Job description text is required")],
  validate,
  parseJobTextAndCreateJob,
);

// Protected routes (authentication required)
router.get("/:id", "job.view", jobIdValidation, validate, getJobById);
router.delete("/:id", "job.delete", jobIdValidation, validate, deleteJob);

export default router;
