import { body } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import { disconnect, finishConnecting, startConnecting } from "../controllers/calendarAccountController";
import { testLimiter } from "../middleware/rateLimits";
import { validate } from "../middleware/validate";

const router = accessRouter();

const comeBack = [
  body(["code", "state"]).isString().isLength({ min: 1, max: 2000 }).withMessage("Connect Google Calendar again"),
  validate,
];

// Says where to sign in at Google. Google sends the person back with a code, which ends it.
router.post("/sign-in", "calendarAccount.own", testLimiter, startConnecting);
router.post("/", "calendarAccount.own", testLimiter, comeBack, finishConnecting);
router.delete("/", "calendarAccount.own", disconnect);

export default router;
