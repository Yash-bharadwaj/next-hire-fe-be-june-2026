import type { WithAccess } from "@/lib/access";
import { type ApiResponse, apiClient } from "@/lib/api";

export type PlacementStatus = "active" | "completed" | "terminated" | "on_hold";
export type PlacementType = "permanent" | "contract" | "temporary" | "temp_to_perm";
export type PayPeriod = "hour" | "month" | "year";
export type WorkArrangement = "onsite" | "remote" | "hybrid";
export type OnboardingStatus = "pending" | "in_progress" | "completed";
export type RenewalStatus = "pending" | "renewed" | "not_renewed";
export type PlacementNoteCategory = "technical" | "behavioral" | "feedback" | "general";
export type PlacementDocumentType = "PDF" | "DOC" | "DOCX" | "IMG" | "OTHER";

/** One line of what someone is paid, such as "HRA". */
export interface CompensationItem {
  name: string;
  kind: "earning" | "deduction" | "employer";
  basis: "amount" | "percent";
  /** Null until someone fills it in. */
  value: number | null;
}

export interface OnboardingDocument {
  name: string;
  required: boolean;
  status: "missing" | "received" | "approved" | "not_needed";
}

/** A kind of employment that the company works with, designed in Settings. */
export interface PlacementTypeSetup {
  name: string;
  placement_type: PlacementType;
  country: string | null;
  pay_period: PayPeriod;
  compensation: CompensationItem[];
  documents: { name: string; required: boolean }[];
}

export interface PlacementNote {
  id: string;
  title: string;
  content: string;
  category: PlacementNoteCategory;
  isPrivate: boolean;
  tags: string[];
  author: string;
  by?: string;
  at: string;
  edited_at?: string;
}

export interface PlacementDocument {
  id: string;
  url: string;
  name: string;
  document_type: PlacementDocumentType;
  size?: number;
  valid_from: string;
  valid_to?: string;
  by?: string;
  at: string;
}

export interface Placement extends WithAccess {
  id: string;
  placement_id: string;
  job_id: string;
  candidate_id: string;
  submission_id: string;
  recruiter_id: string;
  vendor_id?: string;

  start_date: string;
  end_date?: string;
  placement_type: PlacementType;

  salary: number;
  salary_currency: string;
  billing_rate?: number;
  commission_amount?: number;
  commission_percentage?: number;

  /** The kind of employment, with a copy of what belongs to it. */
  employment_type?: string | null;
  pay_period?: PayPeriod | null;
  /** Left out for whoever may not see pay. */
  compensation?: CompensationItem[];
  onboarding_documents?: OnboardingDocument[];

  status: PlacementStatus;
  termination_reason?: string;
  termination_date?: string;

  location: string;
  work_arrangement: WorkArrangement;
  reporting_manager?: string;
  department?: string;
  notes?: string;

  onboarding_status: OnboardingStatus;
  onboarding_completed_at?: string;

  performance_rating?: number;
  performance_notes?: string;

  renewal_date?: string;
  renewal_status?: RenewalStatus;

  created_by: string;
  created_at: string;
  updated_at: string;

  notes_history?: PlacementNote[];
  attachments?: PlacementDocument[];

  // Associations
  job?: WithAccess & {
    id: string;
    job_id: string;
    title: string;
    description?: string;
    company_name: string;
    location?: string;
    job_type?: string;
    salary_min?: number;
    salary_max?: number;
    salary_currency?: string;
    salary_period?: "month" | "year";
    bill_rate_min?: number;
    bill_rate_max?: number;
    client?: { id: string; name: string; primary_email?: string; primary_phone?: string };
    clientContact?: { id: string; name: string; title?: string; email?: string; phone?: string };
  };
  candidate?: {
    id: string;
    candidate_id?: string;
    first_name: string;
    last_name: string;
    phone?: string;
    location?: string;
    experience_years?: number;
    skills?: string[];
    linkedin_url?: string;
    portfolio_url?: string;
    resume_url?: string;
    user?: { id: string; email: string };
  };
  submission?: {
    id: string;
    submission_id?: string;
    status: string;
    submitted_at: string;
    ai_score?: number;
    ai_reasoning?: string;
    notes?: string;
    job_id?: string;
  };
  recruiter?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
      phone?: string;
    };
  };
  vendor?: {
    id: string;
    email: string;
  };
}

export interface CreatePlacementRequest {
  job_id: string;
  candidate_id: string;
  submission_id: string;
  start_date: string;
  end_date?: string;
  placement_type?: PlacementType;
  salary: number;
  salary_currency?: string;
  billing_rate?: number;
  commission_amount?: number;
  commission_percentage?: number;
  location: string;
  work_arrangement?: WorkArrangement;
  reporting_manager?: string;
  department?: string;
  notes?: string;
}

export interface UpdatePlacementRequest {
  start_date?: string;
  end_date?: string | null;
  placement_type?: PlacementType;
  salary?: number;
  salary_currency?: string;
  billing_rate?: number | null;
  commission_amount?: number | null;
  commission_percentage?: number | null;
  status?: PlacementStatus;
  location?: string | null;
  work_arrangement?: WorkArrangement;
  reporting_manager?: string | null;
  department?: string | null;
  notes?: string | null;
  onboarding_status?: OnboardingStatus;
  performance_rating?: number | null;
  performance_notes?: string | null;
  renewal_date?: string | null;
  renewal_status?: RenewalStatus | null;
}

export interface SinglePlacementResponse {
  success: boolean;
  data: {
    placement: Placement;
  };
  message?: string;
}

export interface PlacementStatsResponse {
  success: boolean;
  data: {
    totalPlacements: number;
    activePlacements: number;
    completedPlacements: number;
    terminatedPlacements: number;
    statusStats: Array<{
      status: string;
      count: number;
    }>;
    typeStats: Array<{
      placement_type: string;
      count: number;
    }>;
    monthlyStats: Array<{
      month: string;
      count: number;
    }>;
    // Money totals are only sent to recruiters. Currency is null when the
    // placements don't all share one.
    currency?: string | null;
    totalCommission?: number;
    /** Null when commissions came in several currencies. */
    commissionCurrency?: string | null;
    avgSalary?: number;
    avgCommissionPercentage?: number;
  };
}

class PlacementService {
  private baseUrl = "/placements";

  async getPlacementTypes(): Promise<PlacementTypeSetup[]> {
    const response = await apiClient.get<{ placement_types: PlacementTypeSetup[] }>("/company/placement-types");
    return response.data.data.placement_types;
  }

  async savePlacementTypes(placement_types: PlacementTypeSetup[]): Promise<PlacementTypeSetup[]> {
    const response = await apiClient.put<{ placement_types: PlacementTypeSetup[] }>("/company/placement-types", {
      placement_types,
    });
    return response.data.data.placement_types;
  }

  async getPlacementById(id: string): Promise<SinglePlacementResponse> {
    const response = await apiClient.get<SinglePlacementResponse["data"]>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async createPlacement(data: CreatePlacementRequest): Promise<SinglePlacementResponse> {
    const response = await apiClient.post<SinglePlacementResponse["data"]>(this.baseUrl, data);
    return response.data;
  }

  async updatePlacement(id: string, data: UpdatePlacementRequest): Promise<SinglePlacementResponse> {
    const response = await apiClient.put<SinglePlacementResponse["data"]>(`${this.baseUrl}/${id}`, data);
    return response.data;
  }

  async deletePlacement(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async getPlacementStats(): Promise<PlacementStatsResponse> {
    const response = await apiClient.get<PlacementStatsResponse["data"]>(`${this.baseUrl}/stats`);
    return response.data;
  }

  async addPlacementNote(
    id: string,
    data: { title?: string; content: string; category?: PlacementNoteCategory; isPrivate?: boolean; tags?: string[] },
  ): Promise<{ success: boolean; data: { notes_history: PlacementNote[] } }> {
    const response = await apiClient.post<{ notes_history: PlacementNote[] }>(`${this.baseUrl}/${id}/notes`, data);
    return response.data;
  }

  async updatePlacementNote(
    id: string,
    noteId: string,
    data: { title?: string; content?: string; category?: PlacementNoteCategory; isPrivate?: boolean; tags?: string[] },
  ): Promise<{ success: boolean; data: { notes_history: PlacementNote[] } }> {
    const response = await apiClient.put<{ notes_history: PlacementNote[] }>(
      `${this.baseUrl}/${id}/notes/${noteId}`,
      data,
    );
    return response.data;
  }

  async deletePlacementNote(
    id: string,
    noteId: string,
  ): Promise<{ success: boolean; data: { notes_history: PlacementNote[] } }> {
    const response = await apiClient.delete<{ notes_history: PlacementNote[] }>(
      `${this.baseUrl}/${id}/notes/${noteId}`,
    );
    return response.data;
  }

  async addPlacementAttachment(
    id: string,
    data: {
      file?: File;
      url?: string;
      name?: string;
      document_type?: PlacementDocumentType;
      valid_from?: string;
      valid_to?: string;
    },
  ): Promise<{ success: boolean; data: { attachments: PlacementDocument[] } }> {
    const formData = new FormData();
    if (data.file) formData.append("file", data.file);
    if (data.url) formData.append("url", data.url);
    if (data.name) formData.append("name", data.name);
    if (data.document_type) formData.append("document_type", data.document_type);
    if (data.valid_from) formData.append("valid_from", data.valid_from);
    if (data.valid_to) formData.append("valid_to", data.valid_to);
    const response = await apiClient.upload<{ attachments: PlacementDocument[] }>(
      `${this.baseUrl}/${id}/attachments`,
      formData,
    );
    return response.data as { success: boolean; data: { attachments: PlacementDocument[] } };
  }
}

export const placementService = new PlacementService();
