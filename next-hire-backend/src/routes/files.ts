import { accessRouter } from "../access/accessRouter";
import { query } from "express-validator";
import { validate } from "../middleware/validate";
import { resolveFile, previewFileText } from "../controllers/fileController";

const router = accessRouter();

router.get(
  "/resolve",
  "file.open",
  [query("key").notEmpty().withMessage("A file key is required")],
  validate,
  resolveFile,
);

router.get(
  "/preview-text",
  "file.open",
  [query("key").notEmpty().withMessage("A file key is required")],
  validate,
  previewFileText,
);

export default router;
