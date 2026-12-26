import { Response } from "express";
import { Op, Sequelize, type WhereOptions } from "sequelize";
import {
  Placement,
  Job,
  Candidate,
  Submission,
  User,
  Recruiter,
  BusinessPartner,
  BusinessPartnerContact,
  sequelize,
} from "../models";
import { findVendorId, syncAvailability } from "../services/hiringService";
import { withOnboardingStatus, withSubmissionStatus } from "../services/statusChanges";
import { AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { prepareNotesAndAttachmentsForResponse } from "../utils/notesAndAttachments";
import { editableFields } from "../access/fields";
import { type Viewer } from "../access/viewer";
import { createNoteHandlers } from "../utils/noteHandlers";
import { monthGroupExpr } from "../utils/dateGrouping";
import { buildPagination, getFacetOptions, ListFields, parseListQuery, searchAny } from "../utils/listQuery";
import { userNames } from "../utils/userNames";
import type { Conditions } from "../types/records";
import { placementScope } from "../utils/jobPermissions";
import { listFieldsFor } from "../access/payFields";
import { openWorkAsked } from "../services/team/openWork";

// Get placements with filters and pagination
const placementListFields: ListFields = {
  placement_id: { path: "placement_id", filterable: false },
  candidate: {
    path: "candidate.first_name",
    sort: ["candidate.first_name", "candidate.last_name"],
    filterable: false,
  },
  job_title: { path: "job.title" },
  company_name: { path: "job.company_name" },
  start_date: { path: "start_date", filterable: false },
  created_at: { path: "created_at", filterable: false },
  salary: { path: "salary", filterable: false },
  commission_amount: { path: "commission_amount", filterable: false },
  commission_percentage: { path: "commission_percentage", filterable: false },
  status: { path: "status" },
  placement_type: { path: "placement_type" },
  recruiter: {
    path: "recruiter_id",
    sort: ["recruiter->recruiterProfile.first_name", "recruiter->recruiterProfile.last_name"],
    labels: userNames,
  },
};

/** The placements a person may see, or null when they can't see any. */
const visiblePlacements = async (viewer: Viewer): Promise<WhereOptions | null> => {
  const { userId, role } = viewer;
  if (role === "recruiter") return placementScope(viewer);
  if (role === "vendor") return { vendor_id: userId };
  if (role !== "candidate") return null;
  const candidate = await Candidate.findOne({ where: { user_id: userId }, attributes: ["id"] });
  return candidate ? { candidate_id: candidate.id } : null;
};

export const getPlacements = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { status, placement_type, recruiter_id, search, start_date_from, start_date_to } = req.query;

  const userId = req.user?.userId;
  const userRole = req.user?.role;

  if (!userId) {
    throw createError("Authentication required", 401);
  }

  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, {
    fields: listFieldsFor(req.user!, placementListFields),
  });
  const roleScope = await visiblePlacements(req.user!);
  if (!roleScope) {
    return res.status(200).json({
      success: true,
      data: { placements: [], pagination: buildPagination(0, page, limit) },
    });
  }
  const whereConditions: Conditions = { ...roleScope };

  if (req.query.facet) {
    const options = await getFacetOptions(Placement, placementListFields, String(req.query.facet), whereConditions, [
      { model: Job, as: "job", attributes: [] },
    ]);
    return res.status(200).json({ success: true, data: { options } });
  }

  // Apply filters. Anything that could collide with the role restriction
  // above goes in its own AND entry, so it can't replace it.
  const conditions: Conditions[] = [...filterConditions, ...openWorkAsked(req, "placements")];
  if (status) {
    whereConditions.status = status;
  }

  if (placement_type) {
    whereConditions.placement_type = placement_type;
  }

  if (recruiter_id && userRole !== "candidate") {
    conditions.push({ recruiter_id });
  }

  if (start_date_from || start_date_to) {
    whereConditions.start_date = {
      ...(start_date_from ? { [Op.gte]: new Date(String(start_date_from)) } : {}),
      ...(start_date_to ? { [Op.lte]: new Date(String(start_date_to)) } : {}),
    };
  }

  // Search functionality
  if (search) {
    conditions.push(
      searchAny(search, [
        "placement_id",
        "location",
        "department",
        "notes",
        "job.title",
        "job.company_name",
        "candidate.first_name",
        "candidate.last_name",
        "candidate.user.email",
      ]),
    );
  }

  const { count, rows: placements } = await Placement.findAndCountAll({
    where: { [Op.and]: [whereConditions, ...conditions] },
    subQuery: false,
    distinct: true,
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "phone"],
        // Only to be searched.
        include: [{ model: User, as: "user", attributes: [] }],
      },
      {
        model: Submission,
        as: "submission",
        attributes: ["id", "status", "submitted_at"],
      },
      {
        model: User,
        as: "recruiter",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name"],
          },
        ],
      },
      {
        model: User,
        as: "vendor",
        attributes: ["id", "email"],
        required: false,
      },
    ],
    limit: Number(limit),
    offset,
    order,
  });

  res.status(200).json({
    success: true,
    data: {
      placements: placements.map((placement) => withoutAgencyFields(placement.toJSON(), userRole)),
      pagination: buildPagination(count, page, limit),
    },
  });
});

const AGENCY_FIELDS = [
  "commission_amount",
  "commission_percentage",
  "billing_rate",
  "performance_rating",
  "performance_notes",
  "notes",
] as const;

/** The amounts of all placements in one currency. */
interface MoneyRow {
  salary_currency: string | null;
  totalCommission: number | string | null;
  avgSalary: number | string | null;
  percentageSum: number | string | null;
  percentageCount: number | string;
}

/** What the agency earns and thinks is for its recruiters only. */
const withoutAgencyFields = (placement: object, role?: string) => {
  if (role === "recruiter") return placement;
  const visible: Record<string, unknown> = { ...placement };
  for (const field of AGENCY_FIELDS) delete visible[field];
  if (visible.submission) {
    const submission = { ...visible.submission } as Partial<Submission>;
    delete submission.ai_reasoning;
    delete submission.notes;
    visible.submission = submission;
  }
  return visible;
};

// Get placement by ID
export const getPlacementById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  if (!userId) {
    throw createError("Authentication required", 401);
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  const placement = await Placement.findOne({
    where: isUuid ? { id } : { placement_id: id },
    include: [
      {
        model: Job,
        as: "job",
        attributes: [
          "id",
          "job_id",
          "title",
          "description",
          "company_name",
          "location",
          "job_type",
          "salary_min",
          "salary_max",
          "salary_currency",
          "bill_rate_min",
          "bill_rate_max",
        ],
        include: [
          {
            model: BusinessPartner,
            as: "client",
            attributes: ["id", "name", "primary_email", "primary_phone"],
            required: false,
          },
          {
            model: BusinessPartnerContact,
            as: "clientContact",
            attributes: ["id", "name", "title", "email", "phone"],
            required: false,
          },
        ],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: [
          "id",
          "candidate_id",
          "first_name",
          "last_name",
          "phone",
          "location",
          "experience_years",
          "skills",
          "linkedin_url",
          "portfolio_url",
          "resume_url",
        ],
        include: [
          {
            model: User,
            as: "user",
            attributes: ["id", "email"],
          },
        ],
      },
      {
        model: Submission,
        as: "submission",
        attributes: ["id", "submission_id", "status", "submitted_at", "ai_score", "ai_reasoning", "notes", "job_id"],
      },
      {
        model: User,
        as: "recruiter",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name", "phone"],
          },
        ],
      },
      {
        model: User,
        as: "vendor",
        attributes: ["id", "email"],
        required: false,
      },
    ],
  });

  if (!placement) {
    throw createError("Placement not found", 404);
  }

  const placementData = await prepareNotesAndAttachmentsForResponse(placement);

  res.status(200).json({
    success: true,
    data: { placement: withoutAgencyFields(placementData, userRole) },
  });
});

// Create placement
export const createPlacement = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const {
    job_id,
    candidate_id,
    submission_id,
    start_date,
    end_date,
    placement_type = "permanent",
    salary,
    salary_currency = "USD",
    billing_rate,
    commission_amount,
    commission_percentage,
    location,
    work_arrangement = "onsite",
    reporting_manager,
    department,
    notes,
  } = req.body;

  const userId = req.user?.userId;

  // Validate required fields
  if (!job_id || !candidate_id || !submission_id || !start_date || !salary || !location) {
    throw createError("Missing required fields", 400);
  }

  // Verify the submission exists and belongs to the job and candidate
  const submission = await Submission.findOne({
    where: {
      id: submission_id,
      job_id,
      candidate_id,
    },
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "created_by", "assigned_to", "primary_recruiter_id", "account_manager_id"],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found or invalid", 404);
  }

  const vendor_id = await findVendorId(submission);

  const placement = await sequelize.transaction(async (transaction) => {
    const created = await Placement.create(
      {
        job_id,
        candidate_id,
        submission_id,
        recruiter_id: userId!,
        vendor_id,
        start_date: new Date(start_date),
        end_date: end_date ? new Date(end_date) : undefined,
        placement_type,
        salary: Number(salary),
        salary_currency,
        billing_rate: billing_rate ? Number(billing_rate) : undefined,
        commission_amount: commission_amount ? Number(commission_amount) : undefined,
        commission_percentage: commission_percentage ? Number(commission_percentage) : undefined,
        location,
        work_arrangement,
        reporting_manager,
        department,
        notes,
        status: "active",
        onboarding_status: "pending",
        created_by: userId!,
      },
      { transaction },
    );
    await submission.update(withSubmissionStatus(submission, "hired", userId!), { transaction });
    await syncAvailability(candidate_id, transaction);
    return created;
  });

  // Fetch the created placement with associations
  const createdPlacement = await Placement.findByPk(placement.id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name"],
      },
      {
        model: Submission,
        as: "submission",
        attributes: ["id", "status"],
      },
    ],
  });

  res.status(201).json({
    success: true,
    message: "Placement created successfully",
    data: { placement: createdPlacement },
  });
});

// Update placement
export const updatePlacement = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const placement = await Placement.findByPk(id);

  if (!placement) {
    throw createError("Placement not found", 404);
  }

  const updateData: Record<string, unknown> = editableFields("placement", req.body);

  for (const field of ["start_date", "end_date", "termination_date", "onboarding_completed_at", "renewal_date"]) {
    if (updateData[field]) updateData[field] = new Date(String(updateData[field]));
  }

  const hadStatus = placement.status;
  await sequelize.transaction(async (transaction) => {
    await placement.update(updateData, { transaction });
    if (placement.status !== hadStatus) await syncAvailability(placement.candidate_id, transaction);
  });

  // Fetch updated placement with associations
  const updatedPlacement = await Placement.findByPk(id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name"],
      },
    ],
  });

  res.status(200).json({
    success: true,
    message: "Placement updated successfully",
    data: { placement: updatedPlacement },
  });
});

// Delete placement
export const deletePlacement = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const placement = await Placement.findByPk(id);

  if (!placement) {
    throw createError("Placement not found", 404);
  }

  await sequelize.transaction(async (transaction) => {
    await placement.destroy({ transaction });
    if (placement.status === "active") await syncAvailability(placement.candidate_id, transaction);
  });

  res.status(200).json({
    success: true,
    message: "Placement deleted successfully",
  });
});

// Get placement statistics
export const getPlacementStats = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  const whereConditions = userId ? await visiblePlacements(req.user!) : null;
  if (!whereConditions) {
    throw createError("You don't have any placements to view", 403);
  }

  const dateFormatFn = monthGroupExpr("created_at");

  const [
    totalPlacements,
    activePlacements,
    completedPlacements,
    terminatedPlacements,
    statusStats,
    typeStats,
    monthlyStats,
    moneyRows,
  ] = await Promise.all([
    Placement.count({ where: whereConditions }),
    Placement.count({ where: { ...whereConditions, status: "active" } }),
    Placement.count({ where: { ...whereConditions, status: "completed" } }),
    Placement.count({ where: { ...whereConditions, status: "terminated" } }),
    Placement.findAll({
      where: whereConditions,
      attributes: ["status", [Sequelize.literal("COUNT(*)"), "count"]],
      group: ["status"],
      raw: true,
    }),
    Placement.findAll({
      where: whereConditions,
      attributes: ["placement_type", [Sequelize.literal("COUNT(*)"), "count"]],
      group: ["placement_type"],
      raw: true,
    }),
    Placement.findAll({
      where: {
        ...whereConditions,
        created_at: {
          [Op.gte]: new Date(new Date().getFullYear(), 0, 1), // This year
        },
      },
      attributes: [
        [dateFormatFn, "month"],
        [Sequelize.literal("COUNT(*)"), "count"],
      ],
      group: [dateFormatFn],
      raw: true,
    }),
    Placement.findAll({
      where: whereConditions,
      attributes: [
        "salary_currency",
        [Sequelize.literal("SUM(commission_amount)"), "totalCommission"],
        [Sequelize.literal("AVG(CASE WHEN salary > 0 THEN salary END)"), "avgSalary"],
        [
          Sequelize.literal("SUM(CASE WHEN commission_percentage > 0 THEN commission_percentage ELSE 0 END)"),
          "percentageSum",
        ],
        [Sequelize.literal("COUNT(CASE WHEN commission_percentage > 0 THEN 1 END)"), "percentageCount"],
      ],
      group: ["salary_currency"],
      raw: true,
    }),
  ]);

  // Amounts in different currencies can't be added up, so they're only
  // reported when every placement shares one. Percentages always can.
  const money = moneyRows as unknown as MoneyRow[];
  const shared = money.length === 1 ? money[0] : null;
  const percentageCount = money.reduce((sum, row) => sum + Number(row.percentageCount), 0);
  const percentageSum = money.reduce((sum, row) => sum + Number(row.percentageSum), 0);

  res.status(200).json({
    success: true,
    data: {
      totalPlacements,
      activePlacements,
      completedPlacements,
      terminatedPlacements,
      statusStats,
      typeStats,
      monthlyStats,
      // What the agency earns stays between its recruiters.
      ...(userRole === "recruiter" && {
        currency: shared ? shared.salary_currency || "USD" : null,
        totalCommission: shared ? Number(shared.totalCommission) || 0 : 0,
        avgSalary: shared ? Number(shared.avgSalary) || 0 : 0,
        avgCommissionPercentage: percentageCount ? percentageSum / percentageCount : 0,
      }),
    },
  });
});

// Terminate placement
export const terminatePlacement = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { termination_reason, termination_date } = req.body;

  const placement = await Placement.findByPk(id);

  if (!placement) {
    throw createError("Placement not found", 404);
  }

  await placement.update({
    status: "terminated",
    termination_reason,
    termination_date: termination_date ? new Date(termination_date) : new Date(),
  });

  res.status(200).json({
    success: true,
    message: "Placement terminated successfully",
    data: { placement },
  });
});

// Update onboarding status
export const updateOnboardingStatus = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { onboarding_status } = req.body;

  const placement = await Placement.findByPk(id);

  if (!placement) {
    throw createError("Placement not found", 404);
  }

  await placement.update(withOnboardingStatus(onboarding_status));

  res.status(200).json({
    success: true,
    message: "Onboarding status updated successfully",
    data: { placement },
  });
});

const placementNoteHandlers = createNoteHandlers<Placement>({
  entityLabel: "placement",
  findRecord: (id) => Placement.findByPk(id),
});

export const addPlacementNote = placementNoteHandlers.addNote;
export const updatePlacementNote = placementNoteHandlers.updateNote;
export const deletePlacementNote = placementNoteHandlers.deleteNote;
export const addPlacementAttachment = placementNoteHandlers.addAttachment;
