import { body, param, query } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import { isFeature } from "../ai/features";
import { isProvider } from "../ai/providers";
import {
  deleteKey,
  getAi,
  getChanges,
  getUsage,
  loadModels,
  putChoice,
  putDefaults,
  putKey,
  putLimits,
  putPrice,
  tryOne,
} from "../controllers/aiController";
import {
  addToCompany,
  getCompanies,
  getOwn,
  putCompany,
  putOwn,
  getPlacementTypes,
  putPlacementTypes,
} from "../controllers/companyController";
import { companyDetailRules, companyNameRule } from "../validation/companyDetails";
import { aiLimiter, passwordLimiter, testLimiter } from "../middleware/rateLimits";
import { validate } from "../middleware/validate";

const provider = param("provider").custom(isProvider).withMessage("Choose a provider from the list");
const feature = param("feature").custom(isFeature).withMessage("Choose what the AI is for");
const MODEL = /^[a-z]+\/[\w./:@~-]{1,120}$/i;
const isModel = (value: unknown) => typeof value === "string" && MODEL.test(value);
const CHOOSE_MODEL = "Choose a model from the list";
const model = (field: string) => body(field).custom(isModel).withMessage(CHOOSE_MODEL);
const password = body("password").isString().notEmpty().withMessage("Enter your password");

const isZone = (value: unknown) => {
  new Intl.DateTimeFormat("en", { timeZone: String(value) });
  return typeof value === "string";
};
const zone = () => body("time_zone").custom(isZone).withMessage("Choose a time zone from the list");

/** More than anyone needs, and few enough to be counted exactly. */
const MOST_TOKENS = 1_000_000_000_000;
const MOST_DOLLARS = 1_000_000;
const tokens = (field: string) =>
  body(field)
    .optional({ values: "null" })
    .isInt({ min: 0, max: MOST_TOKENS })
    .withMessage("Enter a whole number of tokens, or nothing for no limit")
    .toInt();
const money = (field: string) =>
  body(field)
    .optional({ values: "null" })
    .isFloat({ min: 0, max: MOST_DOLLARS })
    .withMessage("Enter an amount in dollars, or nothing for no limit")
    .toFloat();
const price = (field: string) =>
  body(field).isFloat({ min: 0, max: 1000 }).withMessage("Enter the price of a million tokens in dollars").toFloat();
const yesOrNo = (field: string) => body(field).isBoolean({ strict: true }).withMessage("Choose yes or no");

const ai = accessRouter();
ai.get("/", "ai.view", getAi);
ai.get(
  "/usage",
  "ai.manage",
  query("month")
    .optional()
    .matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    .withMessage("Choose a month"),
  validate,
  getUsage,
);
ai.get("/changes", "ai.manage", getChanges);
ai.put(
  "/keys/:provider",
  "ai.manage",
  passwordLimiter,
  provider,
  body("key").isString().notEmpty().withMessage("Paste the API key"),
  password,
  zone().optional(),
  validate,
  putKey,
);
ai.delete("/keys/:provider", "ai.manage", passwordLimiter, provider, password, validate, deleteKey);
ai.post("/keys/:provider/models", "ai.manage", testLimiter, provider, validate, loadModels);
ai.put("/prices", "ai.manage", model("model"), price("input"), price("output"), validate, putPrice);
ai.put(
  "/features/:feature",
  "ai.manage",
  feature,
  yesOrNo("is_on"),
  model("model"),
  model("backup").optional({ values: "null" }),
  body("longest_answer").isInt({ min: 0 }).withMessage("Enter how many tokens an answer can have").toInt(),
  tokens("month_tokens"),
  money("month_cost"),
  body("others").optional().isArray({ max: 30 }).withMessage("Choose models from the list"),
  model("others.*"),
  validate,
  putChoice,
);
ai.put(
  "/defaults",
  "ai.manage",
  model("model"),
  body(["backup", "search_model"]).optional({ values: "null" }).custom(isModel).withMessage(CHOOSE_MODEL),
  body("exceptions").optional().isObject().withMessage("Choose the exceptions from the list"),
  body("exceptions.*").custom(isModel).withMessage(CHOOSE_MODEL),
  validate,
  putDefaults,
);
ai.post("/features/:feature/try", "ai.manage", aiLimiter, feature, validate, tryOne);
ai.put(
  "/limits",
  "ai.manage",
  tokens("month_tokens"),
  money("month_cost"),
  tokens("day_tokens"),
  money("day_cost"),
  tokens("person_tokens"),
  money("person_cost"),
  zone(),
  validate,
  putLimits,
);
export default ai;

/** Their own company, for whoever looks after it. */
export const ownCompanyRoutes = accessRouter();
ownCompanyRoutes.get("/", "company.editOwn", getOwn);
ownCompanyRoutes.put("/", "company.editOwn", companyNameRule(), companyDetailRules(), validate, putOwn);

// What the pay of a placement is made of and which documents it needs, by kind of employment.
ownCompanyRoutes.get("/placement-types", "recruiter.viewTeam", getPlacementTypes);
ownCompanyRoutes.put("/placement-types", "company.editOwn", putPlacementTypes);

const knownId = param("id").isUUID().withMessage("This company no longer exists");

export const companyRoutes = accessRouter();
companyRoutes.get("/", "company.manage", getCompanies);
companyRoutes.put(
  "/:id",
  "company.manage",
  knownId,
  companyNameRule(),
  body("owner_id").optional({ values: "null" }).isUUID().withMessage("Choose the owner from the list"),
  yesOrNo("may_use_our_key"),
  money("our_key_limit"),
  validate,
  putCompany,
);
companyRoutes.post(
  "/:id/people",
  "company.manage",
  knownId,
  body("user_id").isUUID().withMessage("Choose someone from the list"),
  validate,
  addToCompany,
);
