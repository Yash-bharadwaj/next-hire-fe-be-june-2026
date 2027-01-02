import { accessRouter } from "../access/accessRouter";
import { param, query } from "express-validator";
import { validate } from "../middleware/validate";
import {
  getCandidateSubmissions,
  getVendorSubmissions,
  getAllSubmissions,
  getSubmissionStats,
  getJobSubmissions,
  getSubmissionById,
  withdrawSubmission,
} from "../controllers/submissionController";
import { getBusyTimes } from "../controllers/calendarAccountController";
import { SUBMISSION_STATUSES } from "../models/Submission";

const router = accessRouter();

// Validation rules
const submissionIdValidation = [param("id").isUUID().withMessage("Valid submission ID is required")];

const jobIdValidation = [param("jobId").isUUID().withMessage("Valid job ID is required")];

const paginationValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  // One, or several: "interview_scheduled,interviewed".
  query("status")
    .optional()
    .customSanitizer((value) => String(value).split(","))
    .custom((statuses: string[]) =>
      statuses.every((status) => (SUBMISSION_STATUSES as readonly string[]).includes(status)),
    )
    .withMessage("Invalid status filter"),
];

const getAllSubmissionsValidation = [
  ...paginationValidation,
  query("job_id").optional().isUUID().withMessage("Valid job ID is required"),
  query("search").optional().isString(),
  query("company_name").optional().isString(),
];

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

// Withdraw application (candidates and vendors)
router.delete("/:id/withdraw", "submission.withdraw", submissionIdValidation, validate, withdrawSubmission);

export default router;
