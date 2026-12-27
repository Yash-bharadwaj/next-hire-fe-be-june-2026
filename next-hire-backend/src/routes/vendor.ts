import { accessRouter } from "../access/accessRouter";
import { body, param, query } from "express-validator";
import {
  getProfile,
  updateProfile,
  getVendorJobs,
  getJobDetails,
  submitCandidate,
  getMySubmissions,
  getSubmissionStatus,
  createCandidate,
  getMyCandidates,
  updateCandidate,
  deleteCandidate,
} from "../controllers/vendorController";
import { validate } from "../middleware/validation";
import { accountEmailValidation } from "../validators/emailValidator";
import { currencyValidation, phoneValidation } from "../validators/phoneValidator";

const router = accessRouter();

// Validation rules
const updateProfileValidation = [
  body("company_website").optional({ values: "null" }).isURL().withMessage("Company website must be valid URL"),
  body("contact_person_name")
    .optional({ values: "null" })
    .isLength({ max: 100 })
    .withMessage("Contact person name must be less than 100 characters"),
  phoneValidation(),
  currencyValidation(),
  body("specializations").optional({ values: "null" }).isArray().withMessage("Specializations must be an array"),
  body("years_in_business")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 100 })
    .withMessage("Years in business must be between 0 and 100"),
];

const getVendorJobsValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("salary_min").optional().isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  query("salary_max").optional().isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  query("experience_min").optional().isInt({ min: 0 }).withMessage("Minimum experience must be non-negative"),
  query("experience_max").optional().isInt({ min: 0 }).withMessage("Maximum experience must be non-negative"),
];

const jobDetailsValidation = [param("jobId").isUUID().withMessage("Valid job ID is required")];

const submitCandidateValidation = [
  param("jobId").isUUID().withMessage("Valid job ID is required"),
  body("candidate_id").isUUID().withMessage("Valid candidate ID is required"),
  body("cover_letter").optional().isLength({ max: 2000 }).withMessage("Cover letter must be less than 2000 characters"),
  body("expected_salary").optional().isFloat({ min: 0 }).withMessage("Expected salary must be positive"),
  body("availability_date").optional().isISO8601().withMessage("Availability date must be valid"),
  body("notes").optional().isLength({ max: 1000 }).withMessage("Notes must be less than 1000 characters"),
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
  query("job_id").optional().isUUID().withMessage("Valid job ID is required"),
];

const submissionStatusValidation = [param("submissionId").isUUID().withMessage("Valid submission ID is required")];

const createCandidateValidation = [
  accountEmailValidation(),
  body("first_name")
    .notEmpty()
    .isLength({ max: 100 })
    .withMessage("First name is required and must be less than 100 characters"),
  body("last_name")
    .optional({ values: "falsy" })
    .isLength({ max: 100 })
    .withMessage("Last name must be less than 100 characters"),
  phoneValidation(),
  currencyValidation(),
  body("current_salary").optional().isFloat({ min: 0 }).withMessage("Current salary must be positive"),
  body("expected_salary").optional().isFloat({ min: 0 }).withMessage("Expected salary must be positive"),
  body("experience_years")
    .optional()
    .isInt({ min: 0, max: 50 })
    .withMessage("Experience years must be between 0 and 50"),
  body("resume_url").optional().isURL().withMessage("Resume URL must be valid"),
  body("linkedin_url").optional().isURL().withMessage("LinkedIn URL must be valid"),
  body("portfolio_url").optional().isURL().withMessage("Portfolio URL must be valid"),
  body("skills").optional().isArray().withMessage("Skills must be an array"),
];

const getCandidatesValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("experience_min").optional().isInt({ min: 0 }).withMessage("Minimum experience must be non-negative"),
  query("experience_max").optional().isInt({ min: 0 }).withMessage("Maximum experience must be non-negative"),
  query("availability_status")
    .optional()
    .isIn(["available", "not_available", "interviewing"])
    .withMessage("Invalid availability status"),
];

const candidateIdValidation = [param("candidateId").isUUID().withMessage("Valid candidate ID is required")];

const updateCandidateValidation = [
  ...candidateIdValidation,
  body("first_name")
    .optional({ values: "null" })
    .notEmpty()
    .isLength({ max: 100 })
    .withMessage("First name must be less than 100 characters"),
  body("last_name")
    .optional({ values: "falsy" })
    .isLength({ max: 100 })
    .withMessage("Last name must be less than 100 characters"),
  phoneValidation(),
  currencyValidation(),
  body("current_salary")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Current salary must be positive"),
  body("expected_salary")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Expected salary must be positive"),
  body("experience_years")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Experience years must be between 0 and 50"),
  body("resume_url").optional({ values: "null" }).isURL().withMessage("Resume URL must be valid"),
  body("linkedin_url").optional({ values: "null" }).isURL().withMessage("LinkedIn URL must be valid"),
  body("portfolio_url").optional({ values: "null" }).isURL().withMessage("Portfolio URL must be valid"),
  body("skills").optional({ values: "null" }).isArray().withMessage("Skills must be an array"),
  body("availability_status")
    .optional({ values: "null" })
    .isIn(["available", "not_available", "interviewing"])
    .withMessage("Invalid availability status"),
];

// Routes

// Profile management
router.get("/profile", "vendor.ownProfile", getProfile);
router.put("/profile", "vendor.ownProfile", updateProfileValidation, validate, updateProfile);

// Job browsing and submission
router.get("/jobs", "job.browseAsVendor", getVendorJobsValidation, validate, getVendorJobs);
router.get("/jobs/:jobId", "job.browseAsVendor", jobDetailsValidation, validate, getJobDetails);
router.post("/jobs/:jobId/submit", "job.submitCandidate", submitCandidateValidation, validate, submitCandidate);

// Submission tracking
router.get("/submissions", "submission.listSent", getSubmissionsValidation, validate, getMySubmissions);
router.get("/submissions/:submissionId", "submission.view", submissionStatusValidation, validate, getSubmissionStatus);

// Candidate management
router.post("/candidates", "candidate.manageOwnPool", createCandidateValidation, validate, createCandidate);
router.get("/candidates", "candidate.manageOwnPool", getCandidatesValidation, validate, getMyCandidates);
router.put("/candidates/:candidateId", "candidate.managePooled", updateCandidateValidation, validate, updateCandidate);
router.delete("/candidates/:candidateId", "candidate.managePooled", candidateIdValidation, validate, deleteCandidate);

export default router;
