import { body } from "express-validator";
import { SALARY_PERIODS } from "../services/jobTerms";
import { currencyValidation, phoneValidation } from "../validators/phoneValidator";

const isGiven = (value: unknown) => value !== undefined && value !== null && value !== "";

const assertInOrder = (least: unknown, most: unknown, what: string) => {
  if (isGiven(least) && isGiven(most) && Number(least) > Number(most)) {
    throw new Error(`The maximum ${what} is below the minimum`);
  }
  return true;
};

/** What a job is agreed on, for a new one and for an edit. */
export const jobTermRules = [
  body("salary_period").optional({ values: "null" }).isIn(SALARY_PERIODS).withMessage("Pay is per month or per year"),
  body("client_job_id")
    .optional({ values: "null" })
    .isString()
    .trim()
    .isLength({ max: 100 })
    .withMessage("Client Job ID can have up to 100 characters"),
  ...["tax_terms", "payment_terms"].map((name) =>
    body(name).optional({ values: "null" }).isString().isLength({ max: 100 }).withMessage("Use at most 100 characters"),
  ),
  body("spoken_languages")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 255 })
    .withMessage("Spoken languages can have up to 255 characters"),
  body("documents_required").optional({ values: "null" }).isArray({ max: 30 }).withMessage("Choose up to 30 documents"),
  body("documents_required.*")
    .isString()
    .isLength({ max: 100 })
    .withMessage("Each document can have up to 100 characters"),
  body("expenses_paid")
    .optional({ values: "null" })
    .isBoolean({ strict: true })
    .withMessage("Expenses paid is yes or no"),
];

/** What a new record needs, however it arrives: from a form, or from a file of another system. */
export const newJobRules = [
  body("title")
    .notEmpty()
    .isLength({ max: 200 })
    .withMessage("Job title is required and must be less than 200 characters"),
  body("description").notEmpty().withMessage("Job description is required"),
  body("company_name").optional({ values: "null" }).isString(),
  body("business_partner_id")
    .optional({ values: "null" })
    .isUUID()
    .withMessage("Valid client (business partner) ID is required"),
  body().custom((value) => {
    if (!value.company_name?.trim() && !value.business_partner_id) {
      throw new Error("A client is required");
    }
    return true;
  }),
  body("client_contact_id").optional({ values: "null" }).isUUID().withMessage("Valid client contact ID is required"),
  body("primary_recruiter_id")
    .optional({ values: "null" })
    .isUUID()
    .withMessage("Valid primary recruiter ID is required"),
  body("account_manager_id").optional({ values: "null" }).isUUID().withMessage("Valid account manager ID is required"),
  body("location").notEmpty().withMessage("Location is required"),
  body("job_type").isIn(["full_time", "part_time", "contract", "temporary"]).withMessage("Valid job type is required"),
  body("salary_min").optional({ values: "null" }).isFloat({ min: 0 }).withMessage("Minimum salary must be positive"),
  body("salary_max").optional({ values: "null" }).isFloat({ min: 0 }).withMessage("Maximum salary must be positive"),
  body("salary_max").custom((most, { req }) => assertInOrder(req.body.salary_min, most, "salary")),
  body("experience_max").custom((most, { req }) => assertInOrder(req.body.experience_min, most, "experience")),
  body("bill_rate_min")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Minimum bill rate must be positive"),
  body("bill_rate_max")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .withMessage("Maximum bill rate must be positive"),
  body("experience_min")
    .optional({ values: "null" })
    .isInt({ min: 0 })
    .withMessage("Minimum experience must be non-negative"),
  body("experience_max")
    .optional({ values: "null" })
    .isInt({ min: 0 })
    .withMessage("Maximum experience must be non-negative"),
  body("required_skills").optional({ values: "null" }).isArray().withMessage("Primary skills must be a list"),
  body("preferred_skills").optional({ values: "null" }).isArray().withMessage("Secondary skills must be a list"),
  body("work_schedule")
    .optional({ values: "null" })
    .isIn(["day_shift", "night_shift", "rotating_shift", "flexible"])
    .withMessage("Invalid work schedule"),
  body("priority").optional({ values: "null" }).isIn(["low", "medium", "high"]).withMessage("Invalid priority"),
  body("positions_available")
    .optional({ values: "null" })
    .isInt({ min: 1 })
    .withMessage("Positions available must be at least 1"),
  body("vendor_eligible").optional({ values: "null" }).isBoolean().withMessage("Vendor eligible must be boolean"),
  body("is_confidential")
    .optional({ values: "null" })
    .isBoolean({ strict: true })
    .withMessage("Confidential must be true or false"),
  body("remote_work_allowed")
    .optional({ values: "null" })
    .isBoolean()
    .withMessage("Remote work allowed must be boolean"),
  ...jobTermRules,
];

export const newCandidateRules = [
  body("first_name")
    .trim()
    .notEmpty()
    .withMessage("First name is required")
    .isLength({ max: 100 })
    .withMessage("First name must be less than 100 characters"),
  // Many people have one name only.
  body("last_name")
    .optional({ values: "falsy" })
    .trim()
    .isLength({ max: 100 })
    .withMessage("Last name must be less than 100 characters"),
  body("email").isEmail().withMessage("Valid email is required"),
  phoneValidation(),
  body("location").optional({ values: "falsy" }).isString(),
  body("experience_years")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Experience years must be between 0 and 50"),
  body("expected_salary")
    .optional({ values: "falsy" })
    .isFloat({ min: 0 })
    .withMessage("Expected salary must be positive"),
  currencyValidation(),
  body("availability_status")
    .optional({ values: "falsy" })
    .isIn(["available", "not_available", "interviewing"])
    .withMessage("Invalid availability status"),
];
