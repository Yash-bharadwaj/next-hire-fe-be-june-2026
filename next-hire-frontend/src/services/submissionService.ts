import type { WithAccess } from "@/lib/access";
import { type ApiResponse, apiClient, PaginatedResponse } from "@/lib/api";
import { Job } from "./jobService";

export type SubmissionStatus =
  | "new_candidate"
  | "initial_scanning"
  | "first_round"
  | "technical_round"
  | "final_round"
  | "hired"
  | "rejected"
  | "sourcing"
  | "submitted"
  | "under_review"
  | "shortlisted"
  | "interview_scheduled"
  | "interviewed"
  | "offered";

export type NoteCategory = "technical" | "behavioral" | "feedback" | "general";
export type DocumentType = "PDF" | "DOC" | "DOCX" | "IMG" | "OTHER";

export interface SubmissionNote {
  id: string;
  title: string;
  content: string;
  category: NoteCategory;
  isPrivate: boolean;
  tags: string[];
  author: string;
  by?: string;
  at: string;
  edited_at?: string;
}

export interface SubmissionDocument {
  id: string;
  url: string;
  name: string;
  document_type: DocumentType;
  size?: number;
  valid_from: string;
  valid_to?: string;
  by?: string;
  at: string;
}

export interface SubmissionStatusChange {
  from: SubmissionStatus;
  to: SubmissionStatus;
  by?: string;
  at: string;
  notes?: string;
}

export interface Submission extends WithAccess {
  id: string;
  submission_id?: string;
  job_id: string;
  candidate_id: string;
  submitted_by: string;
  status: SubmissionStatus;
  ai_score?: number;
  ai_reasoning?: string;
  notes?: string;
  cover_letter?: string;
  resume_url?: string;
  expected_salary?: number;
  salary_currency?: string;
  availability_date?: string;
  submitted_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
  created_at: string;
  updated_at: string;
  attachments?: SubmissionDocument[];
  notes_history?: SubmissionNote[];
  status_history?: SubmissionStatusChange[];
  // Populated for candidates/vendors: latest interview summary (if any)
  latestInterview?: {
    id: string;
    scheduled_at: string;
    meeting_link?: string;
    interview_type?: string;
    duration_minutes?: number;
  };
  /** All its interviews, the earliest first. Only on its own page. */
  interviews?: {
    id: string;
    interview_type?: string;
    scheduled_at: string;
    duration_minutes?: number;
    status: string;
    location?: string | null;
    meeting_link?: string | null;
    created_at: string;
  }[];
  job?: Partial<Job> & {
    client?: {
      id: string;
      name: string;
      industry?: string;
      company_size?: string;
      status?: string;
      notes?: string;
      primary_email?: string;
      primary_phone?: string;
    };
    clientContact?: { id: string; name: string; title?: string; email?: string; phone?: string };
  };
  candidate?: {
    id: string;
    candidate_id?: string;
    first_name: string;
    last_name: string;
    phone?: string;
    location?: string;
    current_salary?: number;
    expected_salary?: number;
    salary_currency?: string;
    experience_years?: number;
    skills?: string[];
    resume_url?: string;
    linkedin_url?: string;
    portfolio_url?: string;
    bio?: string;
    candidateSkills?: {
      id: string;
      skill_name: string;
      category: "technical" | "soft" | "language" | "certification" | "other";
      proficiency_level: "beginner" | "intermediate" | "advanced" | "expert";
      years_of_experience?: number;
    }[];
    user?: {
      id: string;
      email: string;
    };
  };
  submitter?: {
    id: string;
    email: string;
    role: string;
    vendorProfile?: {
      company_name: string;
      contact_person_name?: string;
    };
    recruiterProfile?: {
      first_name: string;
      last_name: string;
    };
  };
  reviewer?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
    };
  };
}

export interface CreateSubmissionRequest {
  job_id: string;
  candidate_id: string;
  cover_letter?: string;
  resume_url?: string;
  expected_salary?: number;
  salary_currency?: string;
  availability_date?: string;
}

export interface UpdateSubmissionStatusRequest {
  status: SubmissionStatus;
  notes?: string;
}

export interface SubmissionFilters {
  page?: number;
  limit?: number;
  status?: SubmissionStatus;
  job_id?: string;
  search?: string;
}

export interface SubmissionsResponse extends PaginatedResponse<Submission, "submissions"> {
  data: PaginatedResponse<Submission, "submissions">["data"] & { job?: Partial<Job> };
}

export interface SingleSubmissionResponse {
  success: boolean;
  data: {
    submission: Submission;
  };
  message?: string;
}

export interface SubmissionStats {
  total: number;
  /** How many different jobs those submissions are for. */
  jobCount: number;
  byStatus: Partial<Record<SubmissionStatus | "withdrawn", number>>;
  companies: string[];
}

class SubmissionService {
  private baseUrl = "/submissions";

  // Apply to job (for candidates)
  async applyToJob(
    jobId: string,
    data: {
      cover_letter?: string;
      expected_salary?: number;
      salary_currency?: string;
      availability_date?: string;
    },
  ): Promise<SingleSubmissionResponse> {
    try {
      const response = await apiClient.post<SingleSubmissionResponse["data"]>(`/candidate/jobs/${jobId}/apply`, data);
      return response.data;
    } catch (error) {
      console.error("Application API error:", error);
      throw error;
    }
  }

  // Create submission (general)
  async createSubmission(data: CreateSubmissionRequest): Promise<SingleSubmissionResponse> {
    const response = await apiClient.post<SingleSubmissionResponse["data"]>(this.baseUrl, data);
    return response.data;
  }

  /** The submissions on the recruiter's own jobs. */
  async getSubmissions(filters: SubmissionFilters = {}): Promise<SubmissionsResponse> {
    const response = await apiClient.get<SubmissionsResponse["data"]>(this.baseUrl, filters);
    return response.data;
  }

  // Get candidate's applications
  async getCandidateSubmissions(filters: SubmissionFilters = {}): Promise<SubmissionsResponse> {
    const response = await apiClient.get<SubmissionsResponse["data"]>(
      "/submissions/candidate/my-applications",
      filters,
    );
    return response.data;
  }

  // Get vendor's submissions
  async getVendorSubmissions(filters: SubmissionFilters = {}): Promise<SubmissionsResponse> {
    const response = await apiClient.get<SubmissionsResponse["data"]>(`${this.baseUrl}/vendor/my-submissions`, filters);
    return response.data;
  }

  // Totals for the summary cards, counted over everything the person can see.
  async getSubmissionStats(companyName?: string): Promise<SubmissionStats> {
    const response = await apiClient.get<SubmissionStats>(`${this.baseUrl}/stats`, {
      company_name: companyName,
    });
    return response.data.data!;
  }

  // Get submissions for a job (recruiters)
  async getJobSubmissions(jobId: string, filters: SubmissionFilters = {}): Promise<SubmissionsResponse> {
    const response = await apiClient.get<SubmissionsResponse["data"]>(`${this.baseUrl}/job/${jobId}`, filters);
    return response.data;
  }

  // Get single submission
  async getSubmissionById(id: string): Promise<SingleSubmissionResponse> {
    const response = await apiClient.get<SingleSubmissionResponse["data"]>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  // Update submission status (recruiters)
  async updateSubmissionStatus(id: string, data: UpdateSubmissionStatusRequest): Promise<SingleSubmissionResponse> {
    const response = await apiClient.put<SingleSubmissionResponse["data"]>(`${this.baseUrl}/${id}/status`, data);
    return response.data;
  }

  // Withdraw application (candidates)
  async withdrawSubmission(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}/withdraw`);
    return response.data;
  }

  canWithdraw(status: SubmissionStatus): boolean {
    return !["hired", "rejected"].includes(status);
  }
}

export const submissionService = new SubmissionService();
