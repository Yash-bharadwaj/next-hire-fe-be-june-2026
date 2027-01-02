import { accessRouter } from "../access/accessRouter";
import { aiLimiter } from "../middleware/rateLimits";
import { body, param, query } from "express-validator";
import {
  getProfile,
  updateProfile,
  getGoals,
  updateGoals,
  createJob,
  updateJob,
  findJobWithClientNumber,
  listJobs,
  getJobStats,
  exportJobsCsv,
  getJobDetails,
  getJobSubmissions,
  getSubmissionDetails,
  updateSubmission,
  updateSubmissionStatus,
  addJobNote,
  updateJobNote,
  deleteJobNote,
  addJobAttachment,
  deleteJobAttachment,
  getJobProfitability,
  updateJobProfitability,
  listJobTeamMembers,
  addJobTeamMember,
  updateJobTeamMember,
  removeJobTeamMember,
  addSubmissionNote,
  updateSubmissionNote,
  deleteSubmissionNote,
  addSubmissionAttachment,
  assignSubmissionAiAgent,
  getRelatedJobsForSubmission,
  scheduleInterview,
  createTask,
  listTasks,
  updateTask,
  deleteTask,
  updateTaskStatus,
  sourceCandidates,
  listTeamMembers,
  getPayRatePrompt,
  updatePayRatePrompt,
  reestimateJobPayRate,
} from "../controllers/recruiterController";
import { jobTermRules, newJobRules } from "../validation/newRecords";
import { validate } from "../middleware/validation";
import { currencyValidation, phoneValidation } from "../validators/phoneValidator";
import { documentUpload } from "../middleware/upload";
import {
  buildAddNoteValidation,
  buildUpdateNoteValidation,
  buildNoteIdValidation,
  buildAttachmentValidation,
  buildAttachmentIdValidation,
} from "../validators/noteValidators";
import { SUBMISSION_STATUSES } from "../models/Submission";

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
  body("company_website").optional({ values: "null" }).isURL().withMessage("Company website must be valid URL"),
];

const updateJobValidation = [
  param("jobId").isUUID().withMessage("Valid job ID is required"),
  body("is_confidential")
    .optional({ values: "null" })
    .isBoolean({ strict: true })
    .withMessage("Confidential must be true or false"),
  body("title")
    .optional({ values: "null" })
    .isLength({ max: 200 })
    .withMessage("Job title must be less than 200 characters"),
  body("business_partner_id")
    .optional({ values: "null" })
    .isUUID()
    .withMessage("Valid client (business partner) ID is required"),
  body("client_contact_id").optional({ values: "null" }).isUUID().withMessage("Valid client contact ID is required"),
  body("primary_recruiter_id")
    .optional({ values: "null" })
    .isUUID()
    .withMessage("Valid primary recruiter ID is required"),
  body("account_manager_id").optional({ values: "null" }).isUUID().withMessage("Valid account manager ID is required"),
  body("salary_min").optional({ values: "null" }).isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  body("salary_max").optional({ values: "null" }).isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  body("bill_rate_min")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Minimum bill rate must be positive"),
  body("bill_rate_max")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Maximum bill rate must be positive"),
  body("status")
    .optional({ values: "null" })
    .isIn(["draft", "active", "paused", "closed"])
    .withMessage("Invalid status"),
  ...jobTermRules,
];

const sameClientNumberValidation = [
  query("client_job_id").trim().notEmpty().isLength({ max: 100 }).withMessage("Client Job ID is required"),
  query("except").optional().isUUID().withMessage("Valid job ID is required"),
];

const listJobsValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status").optional().isIn(["draft", "active", "paused", "closed"]).withMessage("Invalid status"),
  query("priority").optional().isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  query("job_type")
    .optional()
    .isIn(["full_time", "part_time", "contract", "temporary"])
    .withMessage("Invalid job type"),
];

const jobDetailsValidation = [param("jobId").isUUID().withMessage("Valid job ID is required")];

const getJobSubmissionsValidation = [
  param("jobId").isUUID().withMessage("Valid job ID is required"),
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status").optional().isIn(SUBMISSION_STATUSES).withMessage("Invalid status"),
  query("sort_by").optional().isIn(["submitted_at", "ai_score", "status"]).withMessage("Invalid sort field"),
  query("sort_order").optional().isIn(["ASC", "DESC"]).withMessage("Sort order must be ASC or DESC"),
];

const submissionDetailsValidation = [param("submissionId").isUUID().withMessage("Valid submission ID is required")];

const noteCategories = ["technical", "behavioral", "feedback", "general"];

const addNoteValidation = [
  body("content")
    .trim()
    .notEmpty()
    .isLength({ max: 2000 })
    .withMessage("Note content is required and must be less than 2000 characters"),
  body("title").optional().isString(),
  body("category").optional().isIn(noteCategories).withMessage("Invalid note category"),
  body("isPrivate").optional().isBoolean(),
  body("tags").optional().isArray().withMessage("Tags must be an array"),
];

const updateNoteValidation = [
  param("noteId").notEmpty().withMessage("Valid note ID is required"),
  body("content").optional({ values: "null" }).trim().notEmpty().withMessage("Note content cannot be empty"),
  body("title").optional({ values: "null" }).isString(),
  body("category").optional({ values: "null" }).isIn(noteCategories).withMessage("Invalid note category"),
  body("isPrivate").optional({ values: "null" }).isBoolean(),
  body("tags").optional({ values: "null" }).isArray().withMessage("Tags must be an array"),
];

const noteIdValidation = [param("noteId").notEmpty().withMessage("Valid note ID is required")];

const attachmentValidation = [
  body("url").optional().trim().notEmpty().withMessage("Attachment url cannot be empty"),
  body("name").optional().isLength({ max: 255 }).withMessage("Name must be less than 255 characters"),
  body("document_type").optional().isIn(["PDF", "DOC", "DOCX", "IMG", "OTHER"]).withMessage("Invalid document type"),
  body("valid_from").optional().isISO8601().withMessage("Valid 'valid from' date required"),
  body("valid_to").optional().isISO8601().withMessage("Valid 'valid to' date required"),
];

const updateSubmissionValidation = [
  param("submissionId").isUUID().withMessage("Valid submission ID is required"),
  body("expected_salary")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Expected salary must be a positive number"),
  body("availability_date").optional({ values: "null" }).isISO8601().withMessage("Valid date is required"),
  body("cover_letter")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 20000 })
    .withMessage("The cover letter must be less than 20000 characters"),
];

const updateSubmissionStatusValidation = [
  param("submissionId").isUUID().withMessage("Valid submission ID is required"),
  body("status").isIn(SUBMISSION_STATUSES).withMessage("Valid status is required"),
  body("notes")
    .optional({ values: "null" })
    .isLength({ max: 2000 })
    .withMessage("Notes must be less than 2000 characters"),
];

const scheduleInterviewValidation = [
  param("submissionId").isUUID().withMessage("Valid submission ID is required"),
  body("interviewer_id").optional().isUUID().withMessage("Valid interviewer ID is required"),
  body("interview_type")
    .isIn(["phone", "video", "in_person", "technical"])
    .withMessage("Valid interview type is required"),
  body("scheduled_at").isISO8601().withMessage("Valid scheduled date is required"),
  body("duration_minutes")
    .optional()
    .isInt({ min: 15, max: 480 })
    .withMessage("Duration must be between 15 and 480 minutes"),
];

const createTaskValidation = [
  body("title")
    .notEmpty()
    .isLength({ max: 200 })
    .withMessage("Task title is required and must be less than 200 characters"),
  body("assigned_to").optional().isUUID().withMessage("Valid assigned user ID is required"),
  body("priority").optional().isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  body("due_date").optional().isISO8601().withMessage("Valid due date is required"),
  body("planned_completion_date").optional().isISO8601().withMessage("Valid planned completion date is required"),
  body("job_id").optional().isUUID().withMessage("Valid job ID is required"),
  body("submission_id").optional().isUUID().withMessage("Valid submission ID is required"),
  body("business_partner_id").optional().isUUID().withMessage("Valid business partner ID is required"),
];

const listTasksValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status")
    .optional()
    .isIn(["not_started", "in_progress", "completed", "not_applicable"])
    .withMessage("Invalid status"),
  query("priority").optional().isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  query("job_id").optional().isUUID().withMessage("Valid job ID is required"),
  query("submission_id").optional().isUUID().withMessage("Valid submission ID is required"),
  query("business_partner_id").optional().isUUID().withMessage("Valid business partner ID is required"),
];

const updateTaskStatusValidation = [
  param("taskId").isUUID().withMessage("Valid task ID is required"),
  body("status")
    .isIn(["not_started", "in_progress", "completed", "not_applicable"])
    .withMessage("Valid status is required"),
];

const updateTaskValidation = [
  param("taskId").isUUID().withMessage("Valid task ID is required"),
  body("title")
    .optional({ values: "null" })
    .isLength({ min: 1, max: 200 })
    .withMessage("Task title must be less than 200 characters"),
  body("assigned_to").optional({ values: "null" }).isUUID().withMessage("Valid assigned user ID is required"),
  body("priority").optional({ values: "null" }).isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  body("status")
    .optional({ values: "null" })
    .isIn(["not_started", "in_progress", "completed", "not_applicable"])
    .withMessage("Invalid status"),
  body("due_date").optional({ values: "null" }).isISO8601().withMessage("Valid due date is required"),
  body("planned_completion_date")
    .optional({ values: "null" })
    .isISO8601()
    .withMessage("Valid planned completion date is required"),
];

const deleteTaskValidation = [param("taskId").isUUID().withMessage("Valid task ID is required")];

// Routes

// Profile management
router.get("/profile", "recruiter.ownProfile", getProfile);
router.put("/profile", "recruiter.ownProfile", updateProfileValidation, validate, updateProfile);

// Monthly goals (Dashboard "Set Goals" quick action)
router.get("/goals", "recruiter.ownProfile", getGoals);
router.put(
  "/goals",
  "recruiter.ownProfile",
  [
    body("placements").optional().isFloat({ min: 0 }),
    body("revenue").optional().isFloat({ min: 0 }),
    body("submissions").optional().isFloat({ min: 0 }),
  ],
  validate,
  updateGoals,
);

// Team members (for Primary Recruiter / Account Manager / Assigned To dropdowns)
router.get("/team", "recruiter.viewTeam", listTeamMembers);

// AI pay rate estimation prompt (admin/recruiter-editable)
router.get("/settings/pay-rate-prompt", "settings.payRatePrompt", getPayRatePrompt);
router.put(
  "/settings/pay-rate-prompt",
  "settings.payRatePrompt",
  [body("prompt").trim().notEmpty().withMessage("Prompt text is required")],
  validate,
  updatePayRatePrompt,
);

// Job management
router.post("/jobs", "job.create", newJobRules, validate, createJob);
router.get("/jobs", "job.list", listJobsValidation, validate, listJobs);
router.get("/jobs/export", "job.list", listJobsValidation, validate, exportJobsCsv);
router.get("/jobs/stats", "job.list", getJobStats);
router.get("/jobs/with-client-number", "job.list", sameClientNumberValidation, validate, findJobWithClientNumber);
router.get("/jobs/:jobId", "job.openAsStaff", jobDetailsValidation, validate, getJobDetails);
router.put("/jobs/:jobId", "job.manage", updateJobValidation, validate, updateJob);
router.post("/jobs/:jobId/notes", "job.manage", buildAddNoteValidation("job", "jobId"), validate, addJobNote);
router.put(
  "/jobs/:jobId/notes/:noteId",
  "job.manage",
  buildUpdateNoteValidation("job", "jobId"),
  validate,
  updateJobNote,
);
router.delete(
  "/jobs/:jobId/notes/:noteId",
  "job.manage",
  buildNoteIdValidation("job", "jobId"),
  validate,
  deleteJobNote,
);
router.post(
  "/jobs/:jobId/attachments",
  "job.manage",
  documentUpload.single("file"),
  buildAttachmentValidation("job", "jobId"),
  validate,
  addJobAttachment,
);
router.delete(
  "/jobs/:jobId/attachments/:attachmentId",
  "job.manage",
  buildAttachmentIdValidation("job", "jobId"),
  validate,
  deleteJobAttachment,
);
router.get("/jobs/:jobId/profitability", "job.viewFigures", jobDetailsValidation, validate, getJobProfitability);
router.put("/jobs/:jobId/profitability", "job.manage", jobDetailsValidation, validate, updateJobProfitability);
router.post(
  "/jobs/:jobId/estimate-pay-rate",
  "job.manage",
  aiLimiter,
  jobDetailsValidation,
  validate,
  reestimateJobPayRate,
);

// Job team roster (free-form, beyond the 4 fixed singular roles on Job)
router.get("/jobs/:jobId/team-members", "job.openAsStaff", jobDetailsValidation, validate, listJobTeamMembers);
router.post(
  "/jobs/:jobId/team-members",
  "job.manage",
  [
    ...jobDetailsValidation,
    body("user_id").isUUID().withMessage("Valid user ID is required"),
    body("role")
      .optional()
      .isIn(["recruiter", "sourcer", "account_manager", "coordinator", "other"])
      .withMessage("Invalid role"),
  ],
  validate,
  addJobTeamMember,
);
router.put(
  "/team-members/:teamMemberId",
  "job.manageTeamMember",
  [
    param("teamMemberId").isUUID().withMessage("Valid team member ID is required"),
    body("role").isIn(["recruiter", "sourcer", "account_manager", "coordinator", "other"]).withMessage("Invalid role"),
  ],
  validate,
  updateJobTeamMember,
);
router.delete(
  "/team-members/:teamMemberId",
  "job.manageTeamMember",
  [param("teamMemberId").isUUID().withMessage("Valid team member ID is required")],
  validate,
  removeJobTeamMember,
);

// Source candidates into a job's sourcing funnel
router.post(
  "/jobs/:jobId/source-candidates",
  "job.manage",
  jobDetailsValidation,
  [
    body("candidate_ids").isArray({ min: 1 }).withMessage("candidate_ids must be a non-empty array"),
    body("ai_scores").optional().isObject().withMessage("ai_scores must be an object"),
  ],
  validate,
  sourceCandidates,
);

// Submission management
router.get(
  "/jobs/:jobId/submissions",
  "submission.listOfJob",
  getJobSubmissionsValidation,
  validate,
  getJobSubmissions,
);
router.get(
  "/submissions/:submissionId",
  "submission.openAsStaff",
  submissionDetailsValidation,
  validate,
  getSubmissionDetails,
);
router.put("/submissions/:submissionId", "submission.manage", updateSubmissionValidation, validate, updateSubmission);
router.put(
  "/submissions/:submissionId/status",
  "submission.manage",
  updateSubmissionStatusValidation,
  validate,
  updateSubmissionStatus,
);
router.post(
  "/submissions/:submissionId/notes",
  "submission.manage",
  submissionDetailsValidation,
  addNoteValidation,
  validate,
  addSubmissionNote,
);
router.put(
  "/submissions/:submissionId/notes/:noteId",
  "submission.manage",
  submissionDetailsValidation,
  updateNoteValidation,
  validate,
  updateSubmissionNote,
);
router.delete(
  "/submissions/:submissionId/notes/:noteId",
  "submission.manage",
  submissionDetailsValidation,
  noteIdValidation,
  validate,
  deleteSubmissionNote,
);
router.post(
  "/submissions/:submissionId/attachments",
  "submission.manage",
  submissionDetailsValidation,
  documentUpload.single("file"),
  attachmentValidation,
  validate,
  addSubmissionAttachment,
);
router.post(
  "/submissions/:submissionId/ai-score",
  "submission.manage",
  aiLimiter,
  submissionDetailsValidation,
  validate,
  assignSubmissionAiAgent,
);
router.get(
  "/submissions/:submissionId/related-jobs",
  "submission.openAsStaff",
  submissionDetailsValidation,
  validate,
  getRelatedJobsForSubmission,
);

// Interview management
router.post(
  "/submissions/:submissionId/interviews",
  "interview.schedule",
  scheduleInterviewValidation,
  validate,
  scheduleInterview,
);

// Task management
router.post("/tasks", "task.create", createTaskValidation, validate, createTask);
router.get("/tasks", "task.list", listTasksValidation, validate, listTasks);
router.put("/tasks/:taskId/status", "task.manage", updateTaskStatusValidation, validate, updateTaskStatus);
router.put("/tasks/:taskId", "task.manage", updateTaskValidation, validate, updateTask);
router.delete("/tasks/:taskId", "task.manage", deleteTaskValidation, validate, deleteTask);

export default router;
