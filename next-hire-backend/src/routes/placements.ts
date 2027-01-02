import { accessRouter } from "../access/accessRouter";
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
  getPlacements,
  getPlacementById,
  createPlacement,
  updatePlacement,
  deletePlacement,
  getPlacementStats,
  terminatePlacement,
  updateOnboardingStatus,
  addPlacementNote,
  updatePlacementNote,
  deletePlacementNote,
  addPlacementAttachment,
} from "../controllers/placementController";

const router = accessRouter();

// Validation rules
const paginationValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status").optional().isIn(["active", "completed", "terminated", "on_hold"]).withMessage("Invalid status"),
  query("placement_type")
    .optional()
    .isIn(["permanent", "contract", "temporary", "temp_to_perm"])
    .withMessage("Invalid placement type"),
  query("start_date_from").optional().isISO8601().withMessage("Invalid date format for start_date_from"),
  query("start_date_to").optional().isISO8601().withMessage("Invalid date format for start_date_to"),
  query("sort_order").optional().isIn(["ASC", "DESC"]).withMessage("Sort order must be ASC or DESC"),
];

const createPlacementValidation = [
  body("job_id").isUUID().withMessage("Valid job ID is required"),
  body("candidate_id").isUUID().withMessage("Valid candidate ID is required"),
  body("submission_id").isUUID().withMessage("Valid submission ID is required"),
  body("start_date").isISO8601().withMessage("Valid start date is required"),
  body("end_date").optional().isISO8601().withMessage("Valid end date required if provided"),
  body("placement_type")
    .optional()
    .isIn(["permanent", "contract", "temporary", "temp_to_perm"])
    .withMessage("Invalid placement type"),
  body("salary").isNumeric().withMessage("Valid salary amount is required"),
  body("salary_currency").optional().isLength({ min: 3, max: 3 }).withMessage("Currency must be 3 characters"),
  body("billing_rate").optional().isNumeric().withMessage("Billing rate must be numeric"),
  body("commission_amount").optional().isNumeric().withMessage("Commission amount must be numeric"),
  body("commission_percentage").optional().isNumeric().withMessage("Commission percentage must be numeric"),
  body("location").notEmpty().withMessage("Location is required"),
  body("work_arrangement").optional().isIn(["onsite", "remote", "hybrid"]).withMessage("Invalid work arrangement"),
];

const updatePlacementValidation = [
  param("id").isUUID().withMessage("Valid placement ID is required"),
  body("start_date").optional({ values: "null" }).isISO8601().withMessage("Valid start date required if provided"),
  body("end_date").optional({ values: "null" }).isISO8601().withMessage("Valid end date required if provided"),
  body("placement_type")
    .optional({ values: "null" })
    .isIn(["permanent", "contract", "temporary", "temp_to_perm"])
    .withMessage("Invalid placement type"),
  body("salary").optional({ values: "null" }).isNumeric().withMessage("Salary must be numeric"),
  body("salary_currency")
    .optional({ values: "null" })
    .isLength({ min: 3, max: 3 })
    .withMessage("Currency must be 3 characters"),
  body("billing_rate").optional({ values: "null" }).isNumeric().withMessage("Billing rate must be numeric"),
  body("commission_amount").optional({ values: "null" }).isNumeric().withMessage("Commission amount must be numeric"),
  body("commission_percentage")
    .optional({ values: "null" })
    .isNumeric()
    .withMessage("Commission percentage must be numeric"),
  body("status")
    .optional({ values: "null" })
    .isIn(["active", "completed", "terminated", "on_hold"])
    .withMessage("Invalid status"),
  body("work_arrangement")
    .optional({ values: "null" })
    .isIn(["onsite", "remote", "hybrid"])
    .withMessage("Invalid work arrangement"),
  body("onboarding_status")
    .optional({ values: "null" })
    .isIn(["pending", "in_progress", "completed"])
    .withMessage("Invalid onboarding status"),
  body("performance_rating")
    .optional({ values: "null" })
    .isInt({ min: 1, max: 5 })
    .withMessage("Performance rating must be between 1 and 5"),
  body("employment_type")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 120 })
    .withMessage("Choose the employment type from the list"),
  body("renewal_status")
    .optional({ values: "null" })
    .isIn(["pending", "renewed", "not_renewed"])
    .withMessage("Invalid renewal status"),
];

const placementIdValidation = [param("id").isUUID().withMessage("Valid placement ID is required")];

// Accepts either the internal UUID or the human-readable placement_id (e.g. PL-2026-001),
// since detail-page URLs use the human-readable ID.
const getPlacementValidation = [
  param("id")
    .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|PL-\d{4}-\d+)$/i)
    .withMessage("Valid placement ID is required"),
];

const terminatePlacementValidation = [
  param("id").isUUID().withMessage("Valid placement ID is required"),
  body("termination_reason").notEmpty().withMessage("Termination reason is required"),
  body("termination_date").optional().isISO8601().withMessage("Valid termination date required if provided"),
];

const onboardingStatusValidation = [
  param("id").isUUID().withMessage("Valid placement ID is required"),
  body("onboarding_status").isIn(["pending", "in_progress", "completed"]).withMessage("Invalid onboarding status"),
];

const addNoteValidation = buildAddNoteValidation("placement");
const updateNoteValidation = buildUpdateNoteValidation("placement");
const noteIdValidation = buildNoteIdValidation("placement");
const attachmentValidation = buildAttachmentValidation("placement");

// Get placements with filters and pagination
router.get("/", "placement.list", paginationValidation, validate, getPlacements);

// Get placement statistics
router.get("/stats", "placement.list", getPlacementStats);

// Get placement by ID
router.get("/:id", "placement.view", getPlacementValidation, validate, getPlacementById);

// Create placement (recruiters only)
router.post("/", "placement.create", createPlacementValidation, validate, createPlacement);

// Update placement (recruiters only)
router.put("/:id", "placement.manage", updatePlacementValidation, validate, updatePlacement);

// Delete placement (recruiters only)
router.delete("/:id", "placement.manage", placementIdValidation, validate, deletePlacement);

// Terminate placement (recruiters only)
router.patch("/:id/terminate", "placement.manage", terminatePlacementValidation, validate, terminatePlacement);

// Update onboarding status (recruiters only)
router.patch("/:id/onboarding", "placement.manage", onboardingStatusValidation, validate, updateOnboardingStatus);

// Notes
router.post("/:id/notes", "placement.manage", addNoteValidation, validate, addPlacementNote);
router.put("/:id/notes/:noteId", "placement.manage", updateNoteValidation, validate, updatePlacementNote);
router.delete("/:id/notes/:noteId", "placement.manage", noteIdValidation, validate, deletePlacementNote);

// Documents (uploaded file or pasted URL)
router.post(
  "/:id/attachments",
  "placement.manage",
  documentUpload.single("file"),
  attachmentValidation,
  validate,
  addPlacementAttachment,
);

export default router;
