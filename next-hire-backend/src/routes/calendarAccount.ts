import { body } from "express-validator";
import { accessRouter } from "../access/accessRouter";
import {
  createLink,
  deleteLink,
  disconnect,
  finishConnecting,
  getFeed,
  getLink,
  startConnecting,
} from "../controllers/calendarAccountController";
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

// The private address that calendars read. Creating one again closes the one before.
router.get("/link", "calendarAccount.own", getLink);
router.post("/link", "calendarAccount.own", testLimiter, createLink);
router.delete("/link", "calendarAccount.own", deleteLink);

export default router;

/** Read by calendars, which can't sign in. The address itself holds the proof. */
export const calendarFeedRoutes = accessRouter();
calendarFeedRoutes.get("/:file", "calendar.read", getFeed);
