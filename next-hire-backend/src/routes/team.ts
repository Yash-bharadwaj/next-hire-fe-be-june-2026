import { body, param } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  activatePerson,
  addDepartment,
  addPerson,
  addRole,
  changeDepartment,
  changePeople,
  changePerson,
  changeRole,
  deactivatePerson,
  getDepartments,
  getPerson,
  getRoles,
  getTeam,
  importTeam,
  removeDepartment,
  removeInvitation,
  removeRole,
  sendNewInvitation,
} from "../controllers/teamController";
import { validate } from "../middleware/validate";
import { isPhoneNumber } from "../validators/phoneValidator";

const MAX_IMPORT = 500;

const knownId = param("id").isUUID();
/** The id of something else, or null to empty the field. */
const link = (field: string) => body(field).optional({ values: "null" }).isUUID().withMessage("Choose from the list");
const text = (field: string, label: string, max: number) =>
  body(field)
    .optional({ values: "null" })
    .isString()
    .trim()
    .isLength({ max })
    .withMessage(`${label} can have up to ${max} characters`);
const needed = (field: string, label: string, max: number) =>
  body(field)
    .isString()
    .trim()
    .notEmpty()
    .withMessage(`${label} is required`)
    .isLength({ max })
    .withMessage(`${label} can have up to ${max} characters`);
/** The same way as when signing in, or the address wouldn't be found there. */
const address = (field: string) => body(field).isEmail().withMessage("Enter a valid email address").normalizeEmail();
const phone = () =>
  body("phone")
    .customSanitizer((value) => (value === "" ? null : value))
    .optional({ values: "null" })
    .custom(isPhoneNumber)
    .withMessage("Enter a valid phone number");

const where = [link("department_id"), link("manager_id")];
const details = [text("last_name", "Last name", 60), text("job_title", "Job title", 100), ...where];

const team = accessRouter();
team.get("/", "team.view", getTeam);
team.post(
  "/",
  "team.manage",
  [
    needed("first_name", "First name", 60),
    address("email"),
    phone(),
    body("role_id").isUUID().withMessage("Choose a role"),
    ...details,
  ],
  validate,
  addPerson,
);
team.put(
  "/",
  "team.manage",
  [
    body("ids").isArray({ min: 1, max: 500 }).withMessage("Select at least one user"),
    body("ids.*").isUUID(),
    body("role_id").optional().isUUID().withMessage("Choose a role"),
    ...where,
  ],
  validate,
  changePeople,
);
team.post(
  "/import",
  "team.manage",
  [
    body("rows").isArray({ min: 1, max: MAX_IMPORT }).withMessage(`A file can hold up to ${MAX_IMPORT} people`),
    // What is wrong with a line is told per line, by importPeople.
    body("rows.*.email").normalizeEmail(),
    body("rows.*.manager_email")
      .if((value: unknown) => !!value)
      .normalizeEmail(),
    body("is_trial").optional().isBoolean(),
  ],
  validate,
  importTeam,
);
team.get("/:id", "team.view", [knownId], validate, getPerson);
team.put(
  "/:id",
  "team.manage",
  [
    knownId,
    needed("first_name", "First name", 60).optional(),
    phone(),
    body("role_id").optional().isUUID().withMessage("Choose a role"),
    body("updated_at").optional().isISO8601(),
    ...details,
  ],
  validate,
  changePerson,
);
team.post("/:id/invitation", "team.manage", [knownId, address("email").optional()], validate, sendNewInvitation);
team.delete("/:id/invitation", "team.manage", [knownId], validate, removeInvitation);
team.post(
  "/:id/deactivate",
  "team.manage",
  [knownId, link("reports_to"), link("work_to"), body("with_placements").optional().isBoolean()],
  validate,
  deactivatePerson,
);
team.post("/:id/activate", "team.manage", [knownId], validate, activatePerson);

const departments = accessRouter();
const department = [needed("name", "Name", 80), link("parent_id"), link("head_id")];
departments.get("/", "team.view", getDepartments);
departments.post("/", "department.manage", department, validate, addDepartment);
departments.put("/:id", "department.manage", [knownId, ...department], validate, changeDepartment);
departments.delete("/:id", "department.manage", [knownId, link("move_to")], validate, removeDepartment);

const roles = accessRouter();
const role = [
  needed("name", "Name", 60),
  text("description", "Description", 200),
  body("permissions").isArray({ max: 100 }).withMessage("Choose at least one permission"),
  body("permissions.*").isString(),
  body("reach").isIn(["own", "team", "all"]).withMessage("Choose whose work this role sees"),
  body("is_default").optional().isBoolean(),
];
roles.get("/", "team.view", getRoles);
roles.post("/", "role.manage", role, validate, addRole);
roles.put("/:id", "role.manage", [knownId, ...role, body("updated_at").optional().isISO8601()], validate, changeRole);
roles.delete("/:id", "role.manage", [knownId, link("move_to")], validate, removeRole);

export { departments as departmentRoutes, roles as roleRoutes, team as teamRoutes };
