import { accessRouter } from "../access/accessRouter";
import { body, param, query } from "express-validator";
import { validate } from "../middleware/validate";
import { generalDocumentUpload } from "../middleware/upload";
import {
  buildAddNoteValidation,
  buildUpdateNoteValidation,
  buildNoteIdValidation,
  buildAttachmentValidation,
  buildAttachmentIdValidation,
} from "../validators/noteValidators";
import {
  getBusinessPartners,
  getBusinessPartnerById,
  createBusinessPartner,
  updateBusinessPartner,
  deleteBusinessPartner,
  getBusinessPartnerStats,
  getBusinessPartnerDetailStats,
  getBusinessPartnerActivity,
  getBusinessPartnerRevenueTrend,
  getBusinessPartnerJobs,
  getBusinessPartnerContacts,
  createBusinessPartnerContact,
  updateBusinessPartnerContact,
  deleteBusinessPartnerContact,
  addBusinessPartnerNote,
  updateBusinessPartnerNote,
  deleteBusinessPartnerNote,
  addBusinessPartnerAttachment,
  deleteBusinessPartnerAttachment,
} from "../controllers/businessPartnerController";
import { askAgentAbout, getAgentReports } from "../controllers/agentReportController";
import { aiLimiter } from "../middleware/rateLimits";

const router = accessRouter();

// Validation rules
const createBusinessPartnerValidation = [
  body("name").notEmpty().withMessage("Company name is required"),
  body("is_lead").optional().isBoolean().withMessage("is_lead must be a boolean"),
  body("is_client").optional().isBoolean().withMessage("is_client must be a boolean"),
  body("is_vendor").optional().isBoolean().withMessage("is_vendor must be a boolean"),
  body("primary_email").optional().isEmail().withMessage("Valid email is required"),
  body("website").optional().isURL().withMessage("Valid website URL is required"),
  body("source")
    .optional()
    .isIn(["referral", "website", "cold_call", "trade_show", "linkedin", "email_campaign", "other"])
    .withMessage("Invalid source"),
  body("status").optional().isIn(["active", "prospect", "inactive", "on_hold"]).withMessage("Invalid status"),
  body("priority").optional().isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  body("company_size")
    .optional()
    .isIn(["startup", "small", "medium", "large", "enterprise"])
    .withMessage("Invalid company size"),
  body("annual_revenue").optional().isFloat({ min: 0 }).withMessage("Annual revenue must be a positive number"),
  body("tags").optional().isArray().withMessage("Tags must be an array"),
  body("assigned_to").optional().isUUID().withMessage("Valid assigned_to user ID is required"),
];

const updateBusinessPartnerValidation = [
  param("id").isUUID().withMessage("Valid business partner ID is required"),
  body("name").optional({ values: "null" }).notEmpty().withMessage("Company name cannot be empty"),
  body("is_lead").optional({ values: "null" }).isBoolean().withMessage("is_lead must be a boolean"),
  body("is_client").optional({ values: "null" }).isBoolean().withMessage("is_client must be a boolean"),
  body("is_vendor").optional({ values: "null" }).isBoolean().withMessage("is_vendor must be a boolean"),
  body("primary_email").optional({ values: "null" }).isEmail().withMessage("Valid email is required"),
  body("website").optional({ values: "null" }).isURL().withMessage("Valid website URL is required"),
  body("source")
    .optional({ values: "null" })
    .isIn(["referral", "website", "cold_call", "trade_show", "linkedin", "email_campaign", "other"])
    .withMessage("Invalid source"),
  body("status")
    .optional({ values: "null" })
    .isIn(["active", "prospect", "inactive", "on_hold"])
    .withMessage("Invalid status"),
  body("priority").optional({ values: "null" }).isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  body("company_size")
    .optional({ values: "null" })
    .isIn(["startup", "small", "medium", "large", "enterprise"])
    .withMessage("Invalid company size"),
  body("annual_revenue")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Annual revenue must be a positive number"),
  body("tags").optional({ values: "null" }).isArray().withMessage("Tags must be an array"),
  body("assigned_to").optional({ values: "null" }).isUUID().withMessage("Valid assigned_to user ID is required"),
];

const businessPartnerIdValidation = [param("id").isUUID().withMessage("Valid business partner ID is required")];

const createContactValidation = [
  param("id").isUUID().withMessage("Valid business partner ID is required"),
  body("name").notEmpty().withMessage("Contact name is required"),
  body("title").optional({ values: "null" }).isString(),
  body("email").optional({ values: "null" }).isEmail().withMessage("Valid email is required"),
  body("phone").optional({ values: "null" }).isString(),
  body("comments").optional({ values: "null" }).isString(),
  body("is_primary").optional().isBoolean().withMessage("is_primary must be a boolean"),
];

const updateContactValidation = [
  param("id").isUUID().withMessage("Valid business partner ID is required"),
  param("contactId").isUUID().withMessage("Valid contact ID is required"),
  body("name").optional({ values: "null" }).notEmpty().withMessage("Contact name cannot be empty"),
  body("title").optional({ values: "null" }).isString(),
  body("email").optional({ values: "null" }).isEmail().withMessage("Valid email is required"),
  body("phone").optional({ values: "null" }).isString(),
  body("comments").optional({ values: "null" }).isString(),
  body("is_primary").optional({ values: "null" }).isBoolean().withMessage("is_primary must be a boolean"),
];

const contactIdValidation = [
  param("id").isUUID().withMessage("Valid business partner ID is required"),
  param("contactId").isUUID().withMessage("Valid contact ID is required"),
];

const addNoteValidation = buildAddNoteValidation("business partner");
const updateNoteValidation = buildUpdateNoteValidation("business partner");
const noteIdValidation = buildNoteIdValidation("business partner");
const attachmentValidation = buildAttachmentValidation("business partner");

const paginationValidation = [
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status").optional().isIn(["active", "prospect", "inactive", "on_hold"]).withMessage("Invalid status"),
  query("partner_type").optional().isIn(["lead", "client", "vendor"]).withMessage("Invalid partner type"),
  query("source")
    .optional()
    .isIn(["referral", "website", "cold_call", "trade_show", "linkedin", "email_campaign", "other"])
    .withMessage("Invalid source"),
  query("priority").optional().isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  query("assigned_to").optional().isUUID().withMessage("Valid assigned_to user ID is required"),
  query("scope").optional().isIn(["all", "mine"]).withMessage("Invalid scope"),
  query("search").optional().isString().withMessage("Search must be a string"),
  query("sort_order").optional().isIn(["ASC", "DESC"]).withMessage("Sort order must be ASC or DESC"),
];

// Get business partner statistics
router.get("/stats", "client.list", getBusinessPartnerStats);

// Get all business partners with filters
router.get("/", "client.list", paginationValidation, validate, getBusinessPartners);

// Get a single business partner by ID
router.get("/:id", "client.view", businessPartnerIdValidation, validate, getBusinessPartnerById);

// Create a new business partner
router.post("/", "client.create", createBusinessPartnerValidation, validate, createBusinessPartner);

// Update a business partner
router.put("/:id", "client.manage", updateBusinessPartnerValidation, validate, updateBusinessPartner);

// Delete a business partner
router.delete("/:id", "client.delete", businessPartnerIdValidation, validate, deleteBusinessPartner);

// List contacts for a business partner (client)
router.get("/:id/contacts", "client.contacts", businessPartnerIdValidation, validate, getBusinessPartnerContacts);

// Add a contact to a business partner
router.post("/:id/contacts", "client.addContact", createContactValidation, validate, createBusinessPartnerContact);

// Edit/delete a contact
router.put(
  "/:id/contacts/:contactId",
  "client.manage",
  updateContactValidation,
  validate,
  updateBusinessPartnerContact,
);
router.delete("/:id/contacts/:contactId", "client.manage", contactIdValidation, validate, deleteBusinessPartnerContact);

// Real per-partner metrics, activity feed, and revenue trend
router.get("/:id/detail-stats", "client.view", businessPartnerIdValidation, validate, getBusinessPartnerDetailStats);
router.get("/:id/activity", "client.view", businessPartnerIdValidation, validate, getBusinessPartnerActivity);
router.get("/:id/revenue-trend", "client.view", businessPartnerIdValidation, validate, getBusinessPartnerRevenueTrend);
router.get("/:id/jobs", "client.view", businessPartnerIdValidation, validate, getBusinessPartnerJobs);

// What the person's own agents found out about it, for "What's New"
router.get("/:id/reports", "client.view", businessPartnerIdValidation, validate, getAgentReports);
router.post(
  "/:id/reports/:agentId",
  "client.manage",
  aiLimiter,
  [...businessPartnerIdValidation, param("agentId").isUUID().withMessage("Valid agent ID is required")],
  validate,
  askAgentAbout,
);

// Notes
router.post("/:id/notes", "client.manage", addNoteValidation, validate, addBusinessPartnerNote);
router.put("/:id/notes/:noteId", "client.manage", updateNoteValidation, validate, updateBusinessPartnerNote);
router.delete("/:id/notes/:noteId", "client.manage", noteIdValidation, validate, deleteBusinessPartnerNote);

// Documents (uploaded file or pasted URL)
router.post(
  "/:id/attachments",
  "client.manage",
  generalDocumentUpload.single("file"),
  attachmentValidation,
  validate,
  addBusinessPartnerAttachment,
);
router.delete(
  "/:id/attachments/:attachmentId",
  "client.manage",
  buildAttachmentIdValidation("business partner"),
  validate,
  deleteBusinessPartnerAttachment,
);

export default router;
