import { accessRouter } from "../access/accessRouter";
import { body, param } from "express-validator";
import { validate } from "../middleware/validate";
import {
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  deleteTicket,
  listAssignableUsers,
} from "../controllers/ticketController";

const router = accessRouter();

const CATEGORIES = ["Technical", "Bug", "Feature Request", "Performance", "Integration", "Other"];

const createTicketValidation = [
  body("title").trim().notEmpty().withMessage("Title is required").isLength({ max: 200 }),
  body("description").trim().notEmpty().withMessage("Description is required"),
  body("category")
    .isIn(CATEGORIES)
    .withMessage(`Category must be one of: ${CATEGORIES.join(", ")}`),
  body("priority").optional().isIn(["low", "medium", "high"]),
  body("assignee_id").optional().isUUID(),
];

const updateTicketValidation = [
  param("ticketId").isUUID(),
  body("title").optional({ values: "null" }).trim().notEmpty().isLength({ max: 200 }),
  body("description").optional({ values: "null" }).trim().notEmpty(),
  body("category").optional({ values: "null" }).isIn(CATEGORIES),
  body("priority").optional({ values: "null" }).isIn(["low", "medium", "high"]),
  body("status").optional({ values: "null" }).isIn(["open", "in-progress", "resolved", "closed"]),
  body("assignee_id").optional({ nullable: true }).isUUID(),
];

router.get("/", "ticket.list", listTickets);
router.get("/assignees", "ticket.assign", listAssignableUsers);
router.post("/", "ticket.create", createTicketValidation, validate, createTicket);
router.get("/:ticketId", "ticket.view", [param("ticketId").isUUID()], validate, getTicket);
router.put("/:ticketId", "ticket.manage", updateTicketValidation, validate, updateTicket);
router.delete("/:ticketId", "ticket.delete", [param("ticketId").isUUID()], validate, deleteTicket);

export default router;
