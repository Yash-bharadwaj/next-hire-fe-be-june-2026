import { accessRouter } from "../access/accessRouter";
import { aiLimiter } from "../middleware/rateLimits";
import { body, param, query } from "express-validator";
import { validate } from "../middleware/validate";
import { documentUpload } from "../middleware/upload";
import {
  buildAddNoteValidation,
  buildUpdateNoteValidation,
  buildNoteIdValidation,
  buildAttachmentValidation,
} from "../validators/noteValidators";
import {
  getInterviews,
  getInterviewById,
  getInterviewCalendar,
  createInterview,
  updateInterview,
  deleteInterview,
  getInterviewStats,
  addInterviewNote,
  updateInterviewNote,
  deleteInterviewNote,
  addInterviewAttachment,
  sendInterviewReminder,
  assignInterviewAiAgent,
  suggestInterviewQuestions,
  suggestInterviewSummary,
} from "../controllers/interviewController";

const router = accessRouter();

// Validation rules
const paginationValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status")
    .optional()
    .isIn(["scheduled", "in_progress", "completed", "cancelled", "no_show"])
    .withMessage("Invalid status"),
  query("interview_type")
    .optional()
    .isIn(["phone", "video", "in_person", "technical", "behavioral"])
    .withMessage("Invalid interview type"),
  query("date_from").optional().isISO8601().withMessage("Invalid date format for date_from"),
  query("date_to").optional().isISO8601().withMessage("Invalid date format for date_to"),
  query("submission_id").optional().isUUID().withMessage("Valid submission ID is required"),
];

const addNoteValidation = buildAddNoteValidation("interview");
const updateNoteValidation = buildUpdateNoteValidation("interview");
const noteIdValidation = buildNoteIdValidation("interview");
const attachmentValidation = buildAttachmentValidation("interview");

/** An interviewer outside the team. */
const guestRules = [
  body("interviewer_email")
    .optional({ values: "falsy" })
    .isEmail()
    .withMessage("Enter a valid email address for the interviewer"),
  body("interviewer_name").optional({ values: "null" }).isString().withMessage("The name must be a text"),
];

const createInterviewValidation = [
  body("submission_id").isUUID().withMessage("Valid submission ID is required"),
  body("interview_type")
    .optional()
    .isIn(["phone", "video", "in_person", "technical", "behavioral"])
    .withMessage("Invalid interview type"),
  body("scheduled_at").isISO8601().withMessage("Valid scheduled date/time is required"),
  body("duration_minutes")
    .optional()
    .isInt({ min: 15, max: 480 })
    .withMessage("Duration must be between 15 and 480 minutes"),
  body("interviewer_id").optional().isUUID().withMessage("Valid interviewer ID required"),
  ...guestRules,
  body("location").optional().isString().withMessage("Location must be a string"),
  body("meeting_link").optional({ values: "falsy" }).isURL().withMessage("Meeting link must be a valid URL"),
];

const updateInterviewValidation = [
  param("id").isUUID().withMessage("Valid interview ID is required"),
  body("interview_type")
    .optional({ values: "null" })
    .isIn(["phone", "video", "in_person", "technical", "behavioral"])
    .withMessage("Invalid interview type"),
  body("scheduled_at").optional({ values: "null" }).isISO8601().withMessage("Valid scheduled date/time required"),
  body("duration_minutes")
    .optional({ values: "null" })
    .isInt({ min: 15, max: 480 })
    .withMessage("Duration must be between 15 and 480 minutes"),
  body("status")
    .optional({ values: "null" })
    .isIn(["scheduled", "in_progress", "completed", "cancelled", "no_show"])
    .withMessage("Invalid status"),
  body("rating").optional({ values: "null" }).isInt({ min: 1, max: 5 }).withMessage("Rating must be between 1 and 5"),
  body("location").optional({ values: "null" }).isString().withMessage("Location must be a string"),
  body("meeting_link").optional({ values: "falsy" }).isURL().withMessage("Meeting link must be a valid URL"),
  body("interviewer_id").optional({ values: "null" }).isUUID().withMessage("Valid interviewer ID is required"),
  body("notes").optional({ values: "null" }).isString().withMessage("Notes must be a string"),
  ...guestRules,
  body("questions").optional({ values: "null" }).isArray({ max: 100 }).withMessage("100 questions at most"),
  body("questions.*.question").optional().isString().isLength({ max: 1000 }).withMessage("A question is too long"),
  body("questions.*.answer")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 10_000 })
    .withMessage("An answer is too long"),
  body("summary")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 20_000 })
    .withMessage("The summary is too long"),
  body("feedback").optional({ values: "null" }).isString().withMessage("Feedback must be a string"),
];

const interviewIdValidation = [param("id").isUUID().withMessage("Valid interview ID is required")];

// Get interviews with filters
router.get("/", "interview.list", paginationValidation, validate, getInterviews);

// Get interview statistics
router.get("/stats", "interview.list", getInterviewStats);

// Get single interview
router.get("/:id", "interview.view", getInterviewById);

// The interview as a file for a calendar
router.get("/:id/calendar", "interview.view", interviewIdValidation, validate, getInterviewCalendar);

// Create interview (recruiters only)
router.post("/", "interview.schedule", createInterviewValidation, validate, createInterview);

// Update interview
router.put("/:id", "interview.edit", updateInterviewValidation, validate, updateInterview);

// Delete interview (recruiters only)
router.delete("/:id", "interview.manage", interviewIdValidation, validate, deleteInterview);

// Send a reminder email to the candidate (recruiters only)
router.post("/:id/send-reminder", "interview.manage", interviewIdValidation, validate, sendInterviewReminder);

// Have the AI agent (re-)score this candidate against the job (recruiters only)
router.post("/:id/ai-score", "interview.manage", aiLimiter, interviewIdValidation, validate, assignInterviewAiAgent);

// Suggestions for the page, which a person saves (the team member who holds it, or works on the job)
router.post(
  "/:id/suggest-questions",
  "interview.manage",
  aiLimiter,
  interviewIdValidation,
  validate,
  suggestInterviewQuestions,
);
router.post(
  "/:id/suggest-summary",
  "interview.manage",
  aiLimiter,
  interviewIdValidation,
  validate,
  suggestInterviewSummary,
);

// Notes
router.post("/:id/notes", "interview.comment", addNoteValidation, validate, addInterviewNote);
router.put("/:id/notes/:noteId", "interview.comment", updateNoteValidation, validate, updateInterviewNote);
router.delete("/:id/notes/:noteId", "interview.comment", noteIdValidation, validate, deleteInterviewNote);

// Documents (uploaded file or pasted URL)
router.post(
  "/:id/attachments",
  "interview.comment",
  documentUpload.single("file"),
  attachmentValidation,
  validate,
  addInterviewAttachment,
);

export default router;
