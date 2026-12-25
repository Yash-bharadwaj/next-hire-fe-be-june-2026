import { accessRouter } from "../access/accessRouter";
import { aiLimiter } from "../middleware/rateLimits";
import { query, param, body } from "express-validator";
import { validate } from "../middleware/validate";
import { documentUpload } from "../middleware/upload";
import {
  searchCandidates,
  getCandidateDetails,
  getCandidateStats,
  updateCandidateByRecruiter,
  createCandidate,
  deleteCandidate,
  parseResumeAndCreateCandidate,
  matchCandidatesForJob,
  matchCandidatesByText,
  addCandidateResume,
  deleteCandidateResume,
} from "../controllers/candidateSearchController";

const router = accessRouter();

// Validation rules
const searchValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("experience_min").optional().isInt({ min: 0 }).withMessage("Minimum experience must be non-negative"),
  query("experience_max").optional().isInt({ min: 0 }).withMessage("Maximum experience must be non-negative"),
  query("salary_min").optional().isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  query("salary_max").optional().isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  query("sort_order").optional().isIn(["ASC", "DESC"]).withMessage("Sort order must be ASC or DESC"),
];

const candidateIdValidation = [param("id").isUUID().withMessage("Valid candidate ID is required")];

const createCandidateValidation = [
  body("first_name")
    .trim()
    .notEmpty()
    .withMessage("First name is required")
    .isLength({ max: 100 })
    .withMessage("First name must be less than 100 characters"),
  body("last_name")
    .trim()
    .notEmpty()
    .withMessage("Last name is required")
    .isLength({ max: 100 })
    .withMessage("Last name must be less than 100 characters"),
  body("email").isEmail().withMessage("Valid email is required"),
  body("phone").optional({ values: "falsy" }).isString(),
  body("location").optional({ values: "falsy" }).isString(),
  body("experience_years")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Experience years must be between 0 and 50"),
  body("expected_salary")
    .optional({ values: "falsy" })
    .isFloat({ min: 0 })
    .withMessage("Expected salary must be positive"),
  body("availability_status")
    .optional({ values: "falsy" })
    .isIn(["available", "not_available", "interviewing"])
    .withMessage("Invalid availability status"),
];

// Search candidates (recruiters only)
router.get("/search", "candidate.view", searchValidation, validate, searchCandidates);

// Get candidate statistics (recruiters only)
router.get("/stats", "candidate.view", getCandidateStats);

// Upload + AI-parse a resume and create a candidate from it (recruiters only)
router.post(
  "/parse-resume",
  "candidate.add",
  aiLimiter,
  documentUpload.single("resume"),
  parseResumeAndCreateCandidate,
);

// Rank candidates by similarity to a job's requirements (recruiters only)
router.get(
  "/match/:jobId",
  "job.manage",
  aiLimiter,
  [param("jobId").isUUID().withMessage("Valid job ID is required")],
  validate,
  matchCandidatesForJob,
);

// Rank candidates by similarity to free-form text (AI search box, recruiters only)
router.post(
  "/match-text",
  "candidate.view",
  aiLimiter,
  [body("text").trim().notEmpty().withMessage("Search text is required")],
  validate,
  matchCandidatesByText,
);

// Create a new candidate profile (recruiters only)
router.post("/", "candidate.add", createCandidateValidation, validate, createCandidate);

// Get candidate details (recruiters only)
router.get("/:id", "candidate.view", candidateIdValidation, validate, getCandidateDetails);

// Update candidate profile (recruiters only)
router.put("/:id", "candidate.edit", candidateIdValidation, validate, updateCandidateByRecruiter);

// Delete candidate profile (recruiters only)
router.delete("/:id", "candidate.delete", candidateIdValidation, validate, deleteCandidate);

// Upload a resume on the candidate's behalf (recruiters only)
router.post(
  "/:id/resumes",
  "candidate.edit",
  documentUpload.single("resume"),
  candidateIdValidation,
  validate,
  addCandidateResume,
);

// Delete one of a candidate's resumes (recruiters only)
router.delete(
  "/:id/resumes/:resumeId",
  "candidate.edit",
  [...candidateIdValidation, param("resumeId").isUUID().withMessage("Valid resume ID is required")],
  validate,
  deleteCandidateResume,
);

export default router;
