import type { WithAccess } from "@/lib/access";
import { AI_TIMEOUT_MS, type ApiResponse, apiClient, PaginatedResponse } from "@/lib/api";
import type { CandidateResume } from "@/services/candidateService";
import type { Interview } from "@/services/interviewService";
import type { Submission } from "@/services/submissionService";

export interface CandidateProfile extends WithAccess {
  id: string;
  candidate_id?: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  location?: string;
  current_salary?: number;
  expected_salary?: number;
  salary_currency?: string;
  experience_years?: number;
  bio?: string;
  rating?: number | null;
  resume_url?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  availability_status: "available" | "not_available" | "interviewing";
  created_at: string;
  updated_at: string;
  user?: {
    id: string;
    email: string;
    status: string;
    created_at: string;
    last_login_at?: string;
  };
  experiences?: Array<{
    id: string;
    job_title: string;
    company_name: string;
    location?: string;
    start_date: string;
    end_date?: string;
    is_current: boolean;
    description?: string;
  }>;
  education?: Array<{
    id: string;
    degree: string;
    institution_name: string;
    field_of_study?: string;
    grade?: string;
    start_date?: string;
    end_date?: string;
    is_current: boolean;
  }>;
  candidateSkills?: Array<{
    id: string;
    skill_name: string;
    category: "technical" | "soft" | "language" | "certification" | "other";
    proficiency_level: "beginner" | "intermediate" | "advanced" | "expert";
    years_of_experience?: number;
    is_primary: boolean;
  }>;
  skills?: string[];
  matchScore?: number;
  matchReasoning?: string;
  resumes?: CandidateResume[];
  submissions_count?: number;
}

export interface ParsedResumeData {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  current_employer?: string;
  current_job_title?: string;
  total_experience_years?: number;
  skills: Array<{ name: string; category: "technical" | "soft" | "language" | "certification" | "other" }>;
  education: Array<{
    degree?: string;
    institution?: string;
    field?: string;
    start_date?: string;
    end_date?: string;
    is_current?: boolean;
    grade?: string;
  }>;
  experience: Array<{
    employer?: string;
    title?: string;
    location?: string;
    start_date?: string;
    end_date?: string;
    is_current?: boolean;
    description?: string;
    responsibilities?: string[];
    technologies?: string[];
  }>;
  certifications: string[];
  summary?: string;
}

export interface ParseResumeResponse {
  success: boolean;
  message: string;
  data: {
    candidate: CandidateProfile;
    resume_url: string;
    parsed: ParsedResumeData;
  };
}

export interface MatchCandidatesResponse {
  success: boolean;
  message?: string;
  data: {
    job?: { id: string; job_id: string; title: string };
    candidates: CandidateProfile[];
    skipped_count: number;
  };
}

export interface CreateCandidateRequest {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  location?: string;
  experience_years?: number;
  expected_salary?: number;
  salary_currency?: string;
  availability_status?: "available" | "not_available" | "interviewing";
}

export interface CandidateSearchFilters {
  page?: number;
  limit?: number;
  search?: string;
  location?: string;
  skills?: string;
  experience_min?: number;
  experience_max?: number;
  salary_min?: number;
  salary_max?: number;
  availability_status?: "available" | "not_available" | "interviewing";
  // "placed" = has at least one real Placement record; "active" = everyone
  // else still in the talent pool (no separate archived/inactive flag exists
  // on Candidate, so this is the only real, non-overlapping complement).
  placement_status?: "placed" | "active";
  education_level?: string;
  sort_by?: "name" | "experience" | "salary" | "created_at";
  sort_order?: "ASC" | "DESC";
}

export type CandidateSearchResponse = PaginatedResponse<CandidateProfile, "candidates">;

/** One of a candidate's interviews, as shown on their page. */
export type CandidateInterview = Pick<
  Interview,
  "id" | "submission_id" | "interview_type" | "scheduled_at" | "status" | "feedback"
>;

/** One of a candidate's submissions, as shown on their page. */
export type CandidateSubmission = Pick<
  Submission,
  "id" | "status" | "notes" | "notes_history" | "submitted_at" | "updated_at" | "job"
>;

export interface CandidateDetailsResponse {
  success: boolean;
  data: {
    candidate: CandidateProfile;
    submissions: CandidateSubmission[];
    interviews: CandidateInterview[];
    /** How many more submissions there are, on jobs of other recruiters. */
    other_submissions: number;
  };
}

export interface CandidateStatsResponse {
  success: boolean;
  data: {
    totalCandidates: number;
    recentCandidates: number;
    availabilityStats: Array<{
      availability_status: string;
      count: number;
    }>;
    experienceStats: Array<{
      experience_level: string;
      count: number;
    }>;
    topSkills: Array<{
      skill_name: string;
      count: number;
    }>;
    activeCount: number;
    availableCount: number;
    interviewingCount: number;
    placedCount: number;
    totalSubmissions: number;
    avgRating: number | null;
  };
}

class CandidateSearchService {
  private baseUrl = "/candidate-search";

  async searchCandidates(filters: CandidateSearchFilters = {}): Promise<CandidateSearchResponse> {
    const response = await apiClient.get<CandidateSearchResponse["data"]>(`${this.baseUrl}/search`, filters);
    return response.data;
  }

  async getCandidateDetails(id: string): Promise<CandidateDetailsResponse> {
    const response = await apiClient.get<CandidateDetailsResponse["data"]>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  // Upload a resume on the candidate's behalf (recruiter-only)
  async addResume(
    candidateId: string,
    file: File,
  ): Promise<{ success: boolean; data: { resumes: CandidateResume[] } }> {
    const formData = new FormData();
    formData.append("resume", file);
    const response = await apiClient.upload<{ resumes: CandidateResume[] }>(
      `${this.baseUrl}/${candidateId}/resumes`,
      formData,
    );
    return response.data as { success: boolean; data: { resumes: CandidateResume[] } };
  }

  // Delete one of a candidate's resumes (recruiter-only)
  async deleteResume(
    candidateId: string,
    resumeId: string,
  ): Promise<{ success: boolean; data: { resumes: CandidateResume[] } }> {
    const response = await apiClient.delete<{ resumes: CandidateResume[] }>(
      `${this.baseUrl}/${candidateId}/resumes/${resumeId}`,
    );
    return response.data;
  }

  async getCandidateStats(): Promise<CandidateStatsResponse> {
    const response = await apiClient.get<CandidateStatsResponse["data"]>(`${this.baseUrl}/stats`);
    return response.data;
  }

  async createCandidate(
    data: CreateCandidateRequest,
  ): Promise<{ success: boolean; message?: string; data: { candidate: CandidateProfile } }> {
    const response = await apiClient.post<{ candidate: CandidateProfile }>(`${this.baseUrl}`, data);
    return response.data;
  }

  async deleteCandidate(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}`);
    return response.data;
  }

  // Upload + AI-parse a resume file and create a candidate record from it
  async parseResume(file: File): Promise<ParseResumeResponse> {
    const formData = new FormData();
    formData.append("resume", file);
    const response = await apiClient.upload<ParseResumeResponse["data"]>(
      `${this.baseUrl}/parse-resume`,
      formData,
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as ParseResumeResponse;
  }

  // Rank candidates by semantic similarity to a job's requirements
  async matchCandidatesForJob(jobId: string): Promise<MatchCandidatesResponse> {
    const response = await apiClient.get<MatchCandidatesResponse["data"]>(
      `${this.baseUrl}/match/${jobId}`,
      undefined,
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as MatchCandidatesResponse;
  }

  // Rank candidates by semantic similarity to free-form text (AI search box)
  async matchCandidatesByText(text: string): Promise<MatchCandidatesResponse> {
    const response = await apiClient.post<MatchCandidatesResponse["data"]>(
      `${this.baseUrl}/match-text`,
      { text },
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as MatchCandidatesResponse;
  }

  async updateCandidate(
    id: string,
    /** null empties a field. */
    data: Record<string, unknown>,
  ): Promise<{ success: boolean; data: { candidate: CandidateProfile } }> {
    const response = await apiClient.put<{ candidate: CandidateProfile }>(`${this.baseUrl}/${id}`, data);
    return response.data;
  }

  // Shorten long free text (e.g. an AI-generated bio used as a title
  // fallback) to a single line.
  truncateText(text: string, maxLength = 60): string {
    const singleLine = text.replace(/\s+/g, " ").trim();
    if (singleLine.length <= maxLength) return singleLine;
    return `${singleLine.slice(0, maxLength).trimEnd()}…`;
  }
}

export const candidateSearchService = new CandidateSearchService();
