import { accessRouter } from "../access/accessRouter";
import { body } from "express-validator";
import { validate } from "../middleware/validate";
import { getSkills, createSkill, updateSkill, deleteSkill, bulkUpdateSkills } from "../controllers/skillsController";

const router = accessRouter();

// Validation rules
const createSkillValidation = [
  body("skill_name")
    .notEmpty()
    .withMessage("Skill name is required")
    .isLength({ min: 1, max: 50 })
    .withMessage("Skill name is required and can have up to 50 characters"),
  body("category")
    .optional()
    .isIn(["technical", "soft", "language", "certification", "other"])
    .withMessage("Category must be one of: technical, soft, language, certification, other"),
  body("proficiency_level")
    .optional()
    .isIn(["beginner", "intermediate", "advanced", "expert"])
    .withMessage("Proficiency level must be one of: beginner, intermediate, advanced, expert"),
  body("years_of_experience")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Years of experience must be between 0 and 50"),
  body("is_primary").optional().isBoolean().withMessage("is_primary must be a boolean"),
];

const updateSkillValidation = [
  body("skill_name")
    .optional({ values: "null" })
    .isLength({ min: 1, max: 50 })
    .withMessage("Skill name is required and can have up to 50 characters"),
  body("category")
    .optional({ values: "null" })
    .isIn(["technical", "soft", "language", "certification", "other"])
    .withMessage("Category must be one of: technical, soft, language, certification, other"),
  body("proficiency_level")
    .optional({ values: "null" })
    .isIn(["beginner", "intermediate", "advanced", "expert"])
    .withMessage("Proficiency level must be one of: beginner, intermediate, advanced, expert"),
  body("years_of_experience")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 50 })
    .withMessage("Years of experience must be between 0 and 50"),
  body("is_primary").optional({ values: "null" }).isBoolean().withMessage("is_primary must be a boolean"),
];

const bulkUpdateSkillsValidation = [
  body("skills").isArray().withMessage("Skills must be an array"),
  body("skills.*.skill_name")
    .notEmpty()
    .withMessage("Each skill must have a name")
    .isLength({ min: 1, max: 50 })
    .withMessage("Skill name is required and can have up to 50 characters"),
  body("skills.*.category")
    .optional()
    .isIn(["technical", "soft", "language", "certification", "other"])
    .withMessage("Category must be one of: technical, soft, language, certification, other"),
  body("skills.*.proficiency_level")
    .optional()
    .isIn(["beginner", "intermediate", "advanced", "expert"])
    .withMessage("Proficiency level must be one of: beginner, intermediate, advanced, expert"),
  body("skills.*.years_of_experience")
    .optional()
    .isInt({ min: 0, max: 50 })
    .withMessage("Years of experience must be between 0 and 50"),
  body("skills.*.is_primary").optional().isBoolean().withMessage("is_primary must be a boolean"),
];

// Routes
router.get("/", "candidate.ownProfile", getSkills);
router.post("/", "candidate.ownProfile", createSkillValidation, validate, createSkill);
router.put("/:id", "candidate.ownSkill", updateSkillValidation, validate, updateSkill);
router.delete("/:id", "candidate.ownSkill", deleteSkill);
router.post("/bulk", "candidate.ownProfile", bulkUpdateSkillsValidation, validate, bulkUpdateSkills);

export default router;
