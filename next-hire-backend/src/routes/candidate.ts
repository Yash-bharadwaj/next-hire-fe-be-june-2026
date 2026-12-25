import { accessRouter } from "../access/accessRouter";
import { body, param, query } from "express-validator";
import {
  getProfile,
  updateProfile,
  browseJobs,
  saveJob,
  unsaveJob,
  getJobDetails,
  applyToJob,
  getMySubmissions,
  getUpcomingInterviews,
  uploadResume,
  uploadResumeFile,
  getResumes,
  setPrimaryResume,
  deleteResume,
  getOnboardingTasks,
} from "../controllers/candidateController";
import { validate } from "../middleware/validation";
import { currencyValidation, phoneValidation } from "../validators/phoneValidator";
import { documentUpload } from "../middleware/upload";

const router = accessRouter();

// Validation rules
const updateProfileValidation = [
  body("first_name")
    .optional({ values: "null" })
    .isLength({ max: 100 })
    .withMessage("First name must be less than 100 characters"),
  body("last_name")
    .optional({ values: "null" })
    .isLength({ max: 100 })
    .withMessage("Last name must be less than 100 characters"),
  phoneValidation(),
  currencyValidation(),
  body("current_salary")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Current salary must be a positive number"),
  body("expected_salary")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Expected salary must be a positive number"),
  body("experience_years")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Experience years must be between 0 and 50"),
  body("linkedin_url").optional({ values: "null" }).isURL().withMessage("LinkedIn URL must be valid"),
  body("portfolio_url").optional({ values: "null" }).isURL().withMessage("Portfolio URL must be valid"),
  body("skills").optional({ values: "null" }).isArray().withMessage("Skills must be an array"),
  body("availability_status")
    .optional({ values: "null" })
    .isIn(["available", "not_available", "interviewing"])
    .withMessage("Invalid availability status"),
  body("preferred_job_types")
    .optional({ values: "null" })
    .isArray()
    .withMessage("Preferred job types must be an array"),
  body("preferred_locations")
    .optional({ values: "null" })
    .isArray()
    .withMessage("Preferred locations must be an array"),
];

const browseJobsValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("salary_min").optional().isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  query("salary_max").optional().isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  query("experience_min").optional().isInt({ min: 0 }).withMessage("Minimum experience must be non-negative"),
  query("experience_max").optional().isInt({ min: 0 }).withMessage("Maximum experience must be non-negative"),
];

const jobDetailsValidation = [param("jobId").isUUID().withMessage("Valid job ID is required")];

const applyToJobValidation = [
  param("jobId").isUUID().withMessage("Valid job ID is required"),
  body("cover_letter").optional().isLength({ max: 2000 }).withMessage("Cover letter must be less than 2000 characters"),
  body("expected_salary").optional().isFloat({ min: 0 }).withMessage("Expected salary must be positive"),
  body("availability_date").optional().isISO8601().withMessage("Availability date must be valid"),
];

const getSubmissionsValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status")
    .optional()
    .isIn([
      "submitted",
      "under_review",
      "shortlisted",
      "interview_scheduled",
      "interviewed",
      "offered",
      "hired",
      "rejected",
    ])
    .withMessage("Invalid status"),
];

const uploadResumeValidation = [body("resume_url").isURL().withMessage("Valid resume URL is required")];

// Routes

// Profile management
router.get("/profile", "candidate.ownProfile", getProfile);
router.put("/profile", "candidate.ownProfile", updateProfileValidation, validate, updateProfile);

// Resume upload & management
router.post("/resume", "candidate.ownProfile", uploadResumeValidation, validate, uploadResume);
router.post("/resume/upload", "candidate.ownProfile", documentUpload.single("resume"), uploadResumeFile);
router.get("/resumes", "candidate.ownProfile", getResumes);
router.patch(
  "/resumes/:id/primary",
  "candidate.ownProfile",
  [param("id").isUUID().withMessage("Valid resume ID is required")],
  validate,
  setPrimaryResume,
);
router.delete(
  "/resumes/:id",
  "candidate.ownProfile",
  [param("id").isUUID().withMessage("Valid resume ID is required")],
  validate,
  deleteResume,
);

// Job browsing and application
router.get("/jobs", "job.browseAsCandidate", browseJobsValidation, validate, browseJobs);
router.get("/jobs/:jobId", "job.browseAsCandidate", jobDetailsValidation, validate, getJobDetails);
router.put("/jobs/:jobId/saved", "job.save", jobDetailsValidation, validate, saveJob);
router.delete("/jobs/:jobId/saved", "job.save", jobDetailsValidation, validate, unsaveJob);
router.post("/jobs/:jobId/apply", "job.apply", applyToJobValidation, validate, applyToJob);

// Application tracking
router.get("/submissions", "submission.listOwn", getSubmissionsValidation, validate, getMySubmissions);

// Interview management
router.get("/interviews", "interview.listOwn", getUpcomingInterviews);

// Onboarding checklist after hire
router.get("/onboarding", "candidate.ownProfile", getOnboardingTasks);

export default router;
