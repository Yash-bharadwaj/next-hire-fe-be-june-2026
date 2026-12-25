import { body, param, query } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  draftEmail,
  draftEmailWithAi,
  EMAIL_FOLDERS,
  getReceiver,
  listEmails,
  sendWrittenEmail,
  updateEmail,
} from "../controllers/emailController";
import { aiLimiter } from "../middleware/rateLimits";
import { validate } from "../middleware/validate";
import { EMAIL_SOURCES } from "../models/SentEmail";

const router = accessRouter();

const aboutValidation = [
  body("candidate_id").isUUID().withMessage("Choose who the email is for"),
  body("submission_id").optional({ values: "falsy" }).isUUID().withMessage("Unknown job"),
];

const textValidation = [
  body("subject")
    .isString()
    .customSanitizer((value) => String(value).replace(/\s+/g, " ").trim())
    .notEmpty()
    .withMessage("The subject can't be empty")
    .isLength({ max: 200 })
    .withMessage("The subject is longer than 200 characters"),
  body("text")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("The message can't be empty")
    .isLength({ max: 10_000 })
    .withMessage("The message is longer than 10,000 characters"),
];

router.get(
  "/",
  "email.list",
  [
    query("folder").optional().isIn(EMAIL_FOLDERS).withMessage("Unknown folder"),
    query("source").optional({ values: "falsy" }).isIn(EMAIL_SOURCES).withMessage("Unknown kind of email"),
  ],
  validate,
  listEmails,
);
router.get("/receivers/:candidateId", "email.send", [param("candidateId").isUUID()], validate, getReceiver);
router.post(
  "/draft",
  "email.send",
  [...aboutValidation, body("template_id").isUUID().withMessage("Choose a template")],
  validate,
  draftEmail,
);
router.post(
  "/draft-with-ai",
  "email.send",
  aiLimiter,
  [
    ...aboutValidation,
    body("wish").isString().trim().notEmpty().withMessage("Say what the email is about").isLength({ max: 1000 }),
  ],
  validate,
  draftEmailWithAi,
);
router.post("/", "email.send", [...aboutValidation, ...textValidation], validate, sendWrittenEmail);
router.put(
  "/:emailId",
  "email.manage",
  [
    param("emailId").isUUID(),
    body("is_starred").optional().isBoolean({ strict: true }),
    body("is_archived").optional().isBoolean({ strict: true }),
  ],
  validate,
  updateEmail,
);

export default router;
