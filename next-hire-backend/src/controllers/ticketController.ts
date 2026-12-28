import { Response } from "express";
import { Op } from "sequelize";
import { RULES } from "../access/rules";
import { Ticket, User, Candidate, Recruiter, Vendor } from "../models";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import type { Conditions } from "../types/records";

// Sequelize mutates include objects in place, so a fresh array must be
// built per usage - sharing one array reference across the reporter and
// assignee includes corrupts alias generation for the second one.
const profileIncludes = () => [
  { model: Candidate, as: "candidateProfile", attributes: ["first_name", "last_name"] },
  { model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"] },
  { model: Vendor, as: "vendorProfile", attributes: ["company_name"] },
];

// Resolve a single display name for a User across whichever role profile it has
const resolveName = (user?: User | null): string => {
  if (!user) return "Unknown";
  const candidate = user.candidateProfile;
  const recruiter = user.recruiterProfile;
  const vendor = user.vendorProfile;
  if (recruiter?.first_name) return `${recruiter.first_name} ${recruiter.last_name || ""}`.trim();
  if (candidate?.first_name) return `${candidate.first_name} ${candidate.last_name || ""}`.trim();
  if (vendor?.company_name) return vendor.company_name;
  return user.email ?? "Unknown";
};

const serializeTicket = (ticket: Ticket) => {
  const json = ticket.toJSON() as Ticket;
  return {
    ...json,
    reporter_name: resolveName(json.reporter),
    assignee_name: json.assignee ? resolveName(json.assignee) : null,
  };
};

/** The tickets someone may see. Goes with the "ticket.manage" rule. */
const ticketScope = ({ userId, role }: NonNullable<AuthRequest["user"]>): Conditions => {
  if (role === "admin") return {};
  if (role !== "recruiter") return { reporter_id: userId };
  return { [Op.or]: [{ reporter_id: userId }, { assignee_id: userId }, { assignee_id: null }] };
};

export const listTickets = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tickets = await Ticket.findAll({
    where: ticketScope(req.user!),
    include: [
      { model: User, as: "reporter", attributes: ["id", "email"], include: profileIncludes() },
      { model: User, as: "assignee", attributes: ["id", "email"], include: profileIncludes() },
    ],
    order: [["created_at", "DESC"]],
  });

  res.json({ success: true, data: { tickets: tickets.map(serializeTicket) } });
});

const CATEGORIES = ["Technical", "Bug", "Feature Request", "Performance", "Integration", "Other"];

export const createTicket = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const { title, description, category, priority, assignee_id } = req.body;

  if (!CATEGORIES.includes(category)) {
    throw createError(`Category must be one of: ${CATEGORIES.join(", ")}`, 400);
  }

  const mayAssign = (RULES["ticket.assign"] as readonly string[]).includes(req.user!.role);
  const ticket = await Ticket.create({
    title,
    description,
    category,
    priority: priority || "medium",
    reporter_id: userId!,
    assignee_id: mayAssign ? assignee_id : undefined,
  });

  const created = await Ticket.findByPk(ticket.id, {
    include: [
      { model: User, as: "reporter", attributes: ["id", "email"], include: profileIncludes() },
      { model: User, as: "assignee", attributes: ["id", "email"], include: profileIncludes() },
    ],
  });

  res
    .status(201)
    .json({ success: true, message: "Ticket created successfully", data: { ticket: serializeTicket(created!) } });
});

// Update status, priority, category, assignee, title, description
export const updateTicket = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { ticketId } = req.params;
  const { title, description, category, priority, status, assignee_id } = req.body;

  const ticket = await Ticket.findByPk(ticketId);
  if (!ticket) {
    throw createError("Ticket not found", 404);
  }

  if (category !== undefined && !CATEGORIES.includes(category)) {
    throw createError(`Category must be one of: ${CATEGORIES.join(", ")}`, 400);
  }

  await ticket.update({
    title: title !== undefined ? title : ticket.title,
    description: description !== undefined ? description : ticket.description,
    category: category !== undefined ? category : ticket.category,
    priority: priority !== undefined ? priority : ticket.priority,
    status: status !== undefined ? status : ticket.status,
    assignee_id: assignee_id !== undefined ? assignee_id : ticket.assignee_id,
  });

  const updated = await Ticket.findByPk(ticket.id, {
    include: [
      { model: User, as: "reporter", attributes: ["id", "email"], include: profileIncludes() },
      { model: User, as: "assignee", attributes: ["id", "email"], include: profileIncludes() },
    ],
  });

  res.json({ success: true, message: "Ticket updated successfully", data: { ticket: serializeTicket(updated!) } });
});

export const deleteTicket = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { ticketId } = req.params;

  const ticket = await Ticket.findByPk(ticketId);
  if (!ticket) {
    throw createError("Ticket not found", 404);
  }

  await ticket.destroy();

  res.json({ success: true, message: "Ticket deleted successfully" });
});

// Recruiters available to assign tickets to
export const listAssignableUsers = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const recruiters = await User.findAll({
    where: { role: "recruiter", status: "active" },
    attributes: ["id", "email"],
    // Accounts are of the whole app. Only with a profile of their company they are colleagues.
    include: [{ model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"], required: true }],
    order: [["email", "ASC"]],
  });

  const assignees = recruiters.map((user) => {
    return { id: user.id, name: resolveName(user) };
  });

  res.json({ success: true, data: { assignees } });
});
