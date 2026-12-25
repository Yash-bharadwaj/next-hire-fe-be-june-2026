import { NextFunction, Request, Response } from "express";
import { accessRouter } from "../access/accessRouter";
import { query } from "express-validator";
import { validate } from "../middleware/validate";
import { listCities, listStates } from "../services/locationService";

const router = accessRouter();

const ONE_DAY_SECONDS = 24 * 60 * 60;

const sendNames =
  (load: (req: Request) => Promise<string[]>) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await load(req);
      // The same for everyone and rarely changes.
      res.set("Cache-Control", `public, max-age=${ONE_DAY_SECONDS}`);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };

const country = query("country").isString().trim().notEmpty().withMessage("Country is required");
const state = query("state").optional().isString().trim();

router.get(
  "/states",
  "location.view",
  country,
  validate,
  sendNames((req) => listStates(String(req.query.country))),
);
router.get(
  "/cities",
  "location.view",
  country,
  state,
  validate,
  sendNames((req) => listCities(String(req.query.country), req.query.state ? String(req.query.state) : undefined)),
);

export default router;
