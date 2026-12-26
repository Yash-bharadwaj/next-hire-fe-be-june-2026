import { accessRouter } from "../access/accessRouter";
import { body, param, query } from "express-validator";
import { validate } from "../middleware/validate";
import {
  createSubmission,
  getCandidateSubmissions,
  getVendorSubmissions,
  getAllSubmissions,
  getSubmissionStats,
  getJobSubmissions,
  getSubmissionById,
  updateSubmissionStatus,
  withdrawSubmission,
} from "../controllers/submissionController";
import { getBusyTimes } from "../controllers/calendarAccountController";

const router = accessRouter();

// Validation rules
const createSubmissionValidation = [
  body("job_id").isUUID().withMessage("Valid job ID is required"),
  body("candidate_id").optional().isUUID().withMessage("Valid candidate ID is required"),
  body("cover_letter").optional().isLength({ max: 2000 }).withMessage("Cover letter must be less than 2000 characters"),
  body("expected_salary").optional().isFloat({ min: 0 }).withMessage("Expected salary must be positive"),
  body("availability_date").optional().isISO8601().withMessage("Availability date must be a valid date"),
];

const updateStatusValidation = [
  param("id").isUUID().withMessage("Valid submission ID is required"),
  body("status")
    .isIn([
      "new_candidate",
      "initial_scanning",
      "first_round",
      "technical_round",
      "final_round",
      "hired",
      "rejected",
      "sourcing",
      "submitted",
      "under_review",
      "shortlisted",
      "interview_scheduled",
      "interviewed",
      "offered",
    ])
    .withMessage("Invalid status"),
  body("notes")
    .optional({ values: "null" })
    .isLength({ max: 2000 })
    .withMessage("Notes must be less than 2000 characters"),
];

const submissionIdValidation = [param("id").isUUID().withMessage("Valid submission ID is required")];

const jobIdValidation = [param("jobId").isUUID().withMessage("Valid job ID is required")];

const paginationValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status")
    .optional()
    .isIn([
      "new_candidate",
      "initial_scanning",
      "first_round",
      "technical_round",
      "final_round",
      "hired",
      "rejected",
      "sourcing",
      "submitted",
      "under_review",
      "shortlisted",
      "interview_scheduled",
      "interviewed",
      "offered",
    ])
    .withMessage("Invalid status filter"),
];

const getAllSubmissionsValidation = [
  ...paginationValidation,
  query("job_id").optional().isUUID().withMessage("Valid job ID is required"),
  query("search").optional().isString(),
  query("company_name").optional().isString(),
];

// Create submission (apply to job)
router.post("/", "submission.create", createSubmissionValidation, validate, createSubmission);

// Get all submissions across every job the recruiter is staffed on
router.get("/", "submission.list", getAllSubmissionsValidation, validate, getAllSubmissions);

// Totals by status for the recruiter's submissions
router.get("/stats", "submission.stats", getSubmissionStats);

// Get candidate's own submissions
router.get("/candidate/my-applications", "submission.listOwn", paginationValidation, validate, getCandidateSubmissions);

// Get vendor's submissions
router.get("/vendor/my-submissions", "submission.listSent", paginationValidation, validate, getVendorSubmissions);

// Get submissions for a specific job (recruiters)
router.get("/job/:jobId", "submission.listOfJob", jobIdValidation, paginationValidation, validate, getJobSubmissions);

// Get single submission details
router.get("/:id", "submission.view", submissionIdValidation, validate, getSubmissionById);

// When an interviewer is busy, for choosing the time of an interview
router.get(
  "/:id/busy-times",
  "interview.schedule",
  submissionIdValidation,
  query("interviewer_id").optional().isUUID().withMessage("Valid interviewer is required"),
  query(["from", "to"]).isISO8601().withMessage("Valid dates are required"),
  validate,
  getBusyTimes,
);

// Update submission status (recruiters)
router.put("/:id/status", "submission.manage", updateStatusValidation, validate, updateSubmissionStatus);

// Withdraw application (candidates)
router.delete("/:id/withdraw", "submission.withdraw", submissionIdValidation, validate, withdrawSubmission);

export default router;
