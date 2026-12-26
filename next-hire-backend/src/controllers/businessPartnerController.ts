import { Response } from "express";
import { Op, Sequelize } from "sequelize";
import { BusinessPartner } from "../models/BusinessPartner";
import { BusinessPartnerContact } from "../models/BusinessPartnerContact";
import { User, Recruiter, Job, Placement } from "../models";
import { logger } from "../utils/logger";
import { AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { prepareNotesAndAttachmentsForResponse } from "../utils/notesAndAttachments";
import { editableFields } from "../access/fields";
import { coveredBy, knownTo } from "../access/viewer";
import { createNoteHandlers } from "../utils/noteHandlers";
import { monthGroupExpr } from "../utils/dateGrouping";
import { buildPagination, getFacetOptions, ListFields, parseListQuery, searchAny } from "../utils/listQuery";
import type { Conditions } from "../types/records";
import { openWorkAsked } from "../services/team/openWork";

// Helper function to include common associations
const includeAssociations = [
  {
    model: User,
    as: "creator",
    attributes: ["id", "email"],
    include: [
      {
        model: Recruiter,
        as: "recruiterProfile",
        attributes: ["first_name", "last_name"],
        required: false,
      },
    ],
  },
  {
    model: User,
    as: "assignee",
    attributes: ["id", "email"],
    include: [
      {
        model: Recruiter,
        as: "recruiterProfile",
        attributes: ["first_name", "last_name"],
        required: false,
      },
    ],
    required: false,
  },
];

const partnerListFields: ListFields = {
  business_partner_number: { path: "business_partner_number", filterable: false },
  name: { path: "name", filterable: false },
  status: { path: "status" },
  priority: { path: "priority" },
  source: { path: "source" },
  industry: { path: "industry" },
  city: { path: "city", sort: ["city", "state"] },
  primary_email: { path: "primary_email", filterable: false },
  website: { path: "website", filterable: false },
  created_at: { path: "created_at", filterable: false },
  last_activity_at: { path: "last_activity_at", filterable: false },
};

/**
 * Every client's id, name and country, whoever owns it, so that any recruiter can staff
 * a job for it. Nothing else is given, searched or filtered by: the rest is for
 * the recruiters who look after the client.
 */
const listClientNames = async (query: AuthenticatedRequest["query"]) => {
  const { page, limit, offset } = parseListQuery(
    { page: query.page, limit: query.limit },
    { fields: { name: partnerListFields.name } },
  );
  const { count, rows: businessPartners } = await BusinessPartner.findAndCountAll({
    attributes: ["id", "name", "country"],
    where: { [Op.and]: [{ is_client: true }, ...(query.search ? [searchAny(query.search, ["name"])] : [])] },
    order: [
      ["name", "ASC"],
      ["id", "ASC"],
    ],
    limit,
    offset,
  });
  return { businessPartners, pagination: buildPagination(count, page, limit) };
};

export const getBusinessPartners = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { search, status, partner_type, source, priority, assigned_to, scope } = req.query;

  const userId = req.user?.userId;
  const userRole = req.user?.role;

  if (!userId) {
    throw createError("Authentication required", 401);
  }

  if (scope === "all") {
    return res.status(200).json({ success: true, data: await listClientNames(req.query) });
  }

  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, {
    fields: partnerListFields,
  });
  const whereConditions: Conditions = {};

  if (userRole === "recruiter") {
    // Recruiters can see partners they created or are assigned to
    Object.assign(whereConditions, coveredBy(req.user!, "created_by", "assigned_to"));
  }

  if (req.query.facet) {
    const options = await getFacetOptions(BusinessPartner, partnerListFields, String(req.query.facet), whereConditions);
    return res.status(200).json({ success: true, data: { options } });
  }

  // Apply filters. Search is an extra AND entry: adding it to the ownership
  // Op.or above would show other recruiters' partners.
  const conditions: Conditions[] = [...filterConditions, ...openWorkAsked(req, "clients")];
  if (status) {
    whereConditions.status = status;
  }

  if (partner_type) {
    switch (partner_type) {
      case "lead":
        whereConditions.is_lead = true;
        break;
      case "client":
        whereConditions.is_client = true;
        break;
      case "vendor":
        whereConditions.is_vendor = true;
        break;
    }
  }

  if (source) {
    whereConditions.source = source;
  }

  if (priority) {
    whereConditions.priority = priority;
  }

  if (assigned_to) {
    whereConditions.assigned_to = assigned_to;
  }

  // Search functionality
  if (search) {
    conditions.push(searchAny(search, ["name", "business_partner_number", "primary_email", "domain", "city", "state"]));
  }

  const { count, rows: businessPartners } = await BusinessPartner.findAndCountAll({
    where: { [Op.and]: [whereConditions, ...conditions] },
    include: includeAssociations,
    distinct: true,
    limit: Number(limit),
    offset,
    order,
  });

  res.status(200).json({
    success: true,
    data: {
      businessPartners,
      pagination: buildPagination(count, page, limit),
    },
  });
});

export const getBusinessPartnerById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    throw createError("Authentication required", 401);
  }

  const businessPartner = await BusinessPartner.findByPk(id, {
    include: includeAssociations,
  });

  if (!businessPartner) {
    throw createError("Business partner not found", 404);
  }

  const businessPartnerData = await prepareNotesAndAttachmentsForResponse(businessPartner);

  res.status(200).json({
    success: true,
    data: { businessPartner: businessPartnerData },
  });
});

export const createBusinessPartner = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const {
    name,
    is_lead = false,
    is_client = false,
    is_vendor = false,
    address1,
    address2,
    city,
    state,
    country = "United States",
    postal_code,
    geocode,
    tax_id,
    primary_email,
    primary_phone,
    website,
    domain,
    industry,
    company_size,
    annual_revenue,
    source = "other",
    status = "prospect",
    priority = "medium",
    logo_url,
    notes,
    tags = [],
    assigned_to,
  } = req.body;

  // Validate required fields
  if (!name) {
    throw createError("Company name is required", 400);
  }

  const businessPartner = await BusinessPartner.create({
    name,
    is_lead,
    is_client,
    is_vendor,
    address1,
    address2,
    city,
    state,
    country,
    postal_code,
    geocode,
    tax_id,
    primary_email,
    primary_phone,
    website,
    domain,
    industry,
    company_size,
    annual_revenue,
    source,
    status,
    priority,
    logo_url,
    notes,
    tags: JSON.stringify(tags),
    created_by: userId!,
    assigned_to: assigned_to || userId,
    last_activity_at: new Date(),
  });

  // Fetch the created business partner with associations
  const createdBusinessPartner = await BusinessPartner.findByPk(businessPartner.id, {
    include: includeAssociations,
  });

  logger.info(`Business partner created: ${businessPartner.id} by user ${userId}`);
  res.status(201).json({
    success: true,
    message: "Business partner created successfully",
    data: { businessPartner: createdBusinessPartner },
  });
});

export const updateBusinessPartner = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  const businessPartner = await BusinessPartner.findByPk(id);

  if (!businessPartner) {
    throw createError("Business partner not found", 404);
  }

  const updateData: Record<string, unknown> = editableFields("client", req.body);

  // Handle tags array
  if (updateData.tags && Array.isArray(updateData.tags)) {
    updateData.tags = JSON.stringify(updateData.tags);
  }

  // Update last activity
  updateData.last_activity_at = new Date();

  await businessPartner.update(updateData);

  // Fetch updated business partner with associations
  const updatedBusinessPartner = await BusinessPartner.findByPk(id, {
    include: includeAssociations,
  });

  logger.info(`Business partner updated: ${businessPartner.id} by user ${userId}`);
  res.status(200).json({
    success: true,
    message: "Business partner updated successfully",
    data: { businessPartner: updatedBusinessPartner },
  });
});

export const deleteBusinessPartner = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  const businessPartner = await BusinessPartner.findByPk(id);

  if (!businessPartner) {
    throw createError("Business partner not found", 404);
  }

  await businessPartner.destroy();

  logger.info(`Business partner deleted: ${businessPartner.id} by user ${userId}`);
  res.status(200).json({
    success: true,
    message: "Business partner deleted successfully",
  });
});

export const getBusinessPartnerStats = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const whereConditions: Conditions = coveredBy(req.user!, "created_by", "assigned_to");

  const [
    totalPartners,
    leads,
    clients,
    vendors,
    activePartners,
    prospectPartners,
    inactivePartners,
    sourceStats,
    priorityStats,
  ] = await Promise.all([
    BusinessPartner.count({ where: whereConditions }),
    BusinessPartner.count({ where: { ...whereConditions, is_lead: true } }),
    BusinessPartner.count({ where: { ...whereConditions, is_client: true } }),
    BusinessPartner.count({ where: { ...whereConditions, is_vendor: true } }),
    BusinessPartner.count({ where: { ...whereConditions, status: "active" } }),
    BusinessPartner.count({ where: { ...whereConditions, status: "prospect" } }),
    BusinessPartner.count({ where: { ...whereConditions, status: "inactive" } }),
    BusinessPartner.findAll({
      where: whereConditions,
      attributes: ["source", [Sequelize.fn("COUNT", "*"), "count"]],
      group: ["source"],
      raw: true,
    }),
    BusinessPartner.findAll({
      where: whereConditions,
      attributes: ["priority", [Sequelize.fn("COUNT", "*"), "count"]],
      group: ["priority"],
      raw: true,
    }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalPartners,
      leads,
      clients,
      vendors,
      activePartners,
      prospectPartners,
      inactivePartners,
      sourceStats,
      priorityStats,
    },
  });
});

// List contacts for a business partner (client). Any recruiter can view -
// contacts are looked up while staffing a job for any client, not just ones
// the current recruiter personally owns.
export const getBusinessPartnerContacts = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const businessPartner = await BusinessPartner.findByPk(id);
  if (!businessPartner) {
    throw createError("Business partner not found", 404);
  }

  const contacts = await BusinessPartnerContact.findAll({
    where: { business_partner_id: id },
    order: [
      ["is_primary", "DESC"],
      ["name", "ASC"],
    ],
  });

  res.status(200).json({
    success: true,
    data: { contacts },
  });
});

// Add a contact to a business partner (client). Used for the quick "+ Add
// contact" affordance on the Job form's Client Contact dropdown.
export const createBusinessPartnerContact = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  const businessPartner = await BusinessPartner.findByPk(id);
  if (!businessPartner) {
    throw createError("Business partner not found", 404);
  }

  const { name, title, email, phone, comments, is_primary = false } = req.body;

  if (!name) {
    throw createError("Contact name is required", 400);
  }

  const contact = await BusinessPartnerContact.create({
    business_partner_id: id,
    name,
    title,
    email,
    phone,
    comments,
    is_primary,
    created_by: userId!,
  });

  logger.info(`Business partner contact created: ${contact.id} for partner ${id} by user ${userId}`);
  res.status(201).json({
    success: true,
    message: "Contact added successfully",
    data: { contact },
  });
});

// Edit a contact
export const updateBusinessPartnerContact = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id, contactId } = req.params;

  const contact = await BusinessPartnerContact.findOne({ where: { id: contactId, business_partner_id: id } });
  if (!contact) {
    throw createError("Contact not found", 404);
  }

  const { name, title, email, phone, comments, is_primary } = req.body;
  await contact.update({
    name: name !== undefined ? name : contact.name,
    title: title !== undefined ? title : contact.title,
    email: email !== undefined ? email : contact.email,
    phone: phone !== undefined ? phone : contact.phone,
    comments: comments !== undefined ? comments : contact.comments,
    is_primary: is_primary !== undefined ? is_primary : contact.is_primary,
  });

  res.status(200).json({
    success: true,
    message: "Contact updated successfully",
    data: { contact },
  });
});

// Delete a contact
export const deleteBusinessPartnerContact = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id, contactId } = req.params;

  const contact = await BusinessPartnerContact.findOne({ where: { id: contactId, business_partner_id: id } });
  if (!contact) {
    throw createError("Contact not found", 404);
  }

  await contact.destroy();

  res.status(200).json({ success: true, message: "Contact deleted successfully" });
});

/** The jobs of a client, without confidential ones that others work on. */
const theirJobs = (req: AuthenticatedRequest, clientId: string) => ({
  business_partner_id: clientId,
  ...knownTo(req.user!, "id"),
});

// Recent job postings raised by this client - the real equivalent of the
// reference UI's fabricated "What's New" news feed.
export const getBusinessPartnerJobs = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const jobs = await Job.findAll({
    where: theirJobs(req, id),
    attributes: ["id", "job_id", "title", "status", "job_type", "location", "created_at"],
    order: [["created_at", "DESC"]],
    limit: 20,
  });

  res.status(200).json({ success: true, data: { jobs } });
});

// Real per-partner metrics, derived from this partner's actual jobs/placements/contacts
// rather than the hardcoded demo numbers the reference UI used.
export const getBusinessPartnerDetailStats = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const [activeJobs, totalJobs, totalContacts, placements] = await Promise.all([
    Job.count({ where: { ...theirJobs(req, id), status: "active" } }),
    Job.count({ where: theirJobs(req, id) }),
    BusinessPartnerContact.count({ where: { business_partner_id: id } }),
    Placement.findAll({
      include: [{ model: Job, as: "job", where: theirJobs(req, id), attributes: [] }],
      attributes: ["id", "salary", "commission_amount", "salary_currency"],
    }),
  ]);

  const totalPlacements = placements.length;
  const revenueGenerated = placements.reduce(
    (sum, p) => sum + (Number(p.commission_amount) || Number(p.salary) || 0),
    0,
  );
  // A sum only means something if every placement is in the same currency -
  // adding INR and USD amounts together would produce a meaningless total.
  const currencies = new Set(placements.map((p) => p.salary_currency || "USD"));
  const revenueCurrency = currencies.size > 1 ? null : ([...currencies][0] ?? "USD");

  res.status(200).json({
    success: true,
    data: { activeJobs, totalJobs, totalPlacements, totalContacts, revenueGenerated, revenueCurrency },
  });
});

// A real activity feed for this partner, merged from jobs created, placements
// made, and contacts added - replacing the reference UI's hardcoded timeline.
export const getBusinessPartnerActivity = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const [jobs, placements, contacts] = await Promise.all([
    Job.findAll({
      where: theirJobs(req, id),
      attributes: ["id", "job_id", "title", "created_at"],
      order: [["created_at", "DESC"]],
      limit: 10,
    }),
    Placement.findAll({
      include: [{ model: Job, as: "job", where: theirJobs(req, id), attributes: ["title"] }],
      attributes: ["id", "placement_id", "created_at"],
      order: [["created_at", "DESC"]],
      limit: 10,
    }),
    BusinessPartnerContact.findAll({
      where: { business_partner_id: id },
      attributes: ["id", "name", "created_at"],
      order: [["created_at", "DESC"]],
      limit: 10,
    }),
  ]);

  const activity = [
    ...jobs.map((j) => ({
      id: `job-${j.id}`,
      type: "job" as const,
      description: `New job posted: ${j.title}`,
      at: j.created_at,
    })),
    ...placements.map((p) => ({
      id: `placement-${p.id}`,
      type: "placement" as const,
      description: `New placement made for ${p.job?.title || "a role"}`,
      at: p.created_at,
    })),
    ...contacts.map((c) => ({
      id: `contact-${c.id}`,
      type: "contact" as const,
      description: `New contact added: ${c.name}`,
      at: c.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 15);

  res.status(200).json({ success: true, data: { activity } });
});

// Real monthly placement/revenue trend for this partner's jobs (last 6 months),
// replacing the reference UI's hardcoded chart data.
export const getBusinessPartnerRevenueTrend = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const monthExpr = monthGroupExpr("Placement.created_at");

  const placements = await Placement.findAll({
    include: [{ model: Job, as: "job", where: theirJobs(req, id), attributes: [] }],
    attributes: [
      [monthExpr, "month"],
      [Sequelize.literal("COUNT(*)"), "placements"],
      [Sequelize.literal('SUM(COALESCE("commission_amount", "salary", 0))'), "revenue"],
    ],
    where: { created_at: { [Op.gte]: sixMonthsAgo } },
    group: [monthExpr],
    order: [[monthExpr, "ASC"]],
    raw: true,
  });

  const trend = (
    placements as unknown as { month: string; placements: number | string; revenue: number | string }[]
  ).map((row) => ({
    month: row.month,
    placements: Number(row.placements) || 0,
    revenue: Number(row.revenue) || 0,
  }));

  res.status(200).json({ success: true, data: { trend } });
});

// Add a note to a business partner
// Note/attachment CRUD for business partners - the creator or assigned
// account manager may manage these; add operations also bump
// last_activity_at, which edits/deletes don't.
const businessPartnerNoteHandlers = createNoteHandlers<BusinessPartner>({
  entityLabel: "business partner",
  findRecord: (id) => BusinessPartner.findByPk(id),
  extraFieldsOnWrite: () => ({ last_activity_at: new Date() }),
});

export const addBusinessPartnerNote = businessPartnerNoteHandlers.addNote;
export const updateBusinessPartnerNote = businessPartnerNoteHandlers.updateNote;
export const deleteBusinessPartnerNote = businessPartnerNoteHandlers.deleteNote;
export const addBusinessPartnerAttachment = businessPartnerNoteHandlers.addAttachment;
export const deleteBusinessPartnerAttachment = businessPartnerNoteHandlers.deleteAttachment;
