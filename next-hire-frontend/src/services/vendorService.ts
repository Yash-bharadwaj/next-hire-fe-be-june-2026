import { apiClient, ApiResponse, PaginatedResponse } from "@/lib/api";

// Types for vendor profile
export interface VendorProfile {
  id: string;
  user_id: string;
  company_name?: string;
  company_website?: string;
  contact_person_name?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  specializations?: string[];
  years_in_business?: number;
  bio?: string;
  status?: "pending" | "approved" | "suspended";
  created_at?: string;
  updated_at?: string;
}

export interface UpdateVendorProfileRequest {
  company_name?: string;
  company_website?: string | null;
  contact_person_name?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  specializations?: string[];
  years_in_business?: number | null;
  bio?: string | null;
}

export interface VendorProfileResponse {
  success: boolean;
  data: {
    user: {
      id: string;
      email: string;
      status: string;
      email_verified: boolean;
    };
    profile: VendorProfile;
  };
}

// Job types (reused from recruiter service)
export type JobType = "full_time" | "part_time" | "contract" | "temporary";
export type JobStatus = "draft" | "active" | "paused" | "closed";
export type JobPriority = "low" | "medium" | "high";

export interface Job {
  id: string;
  title: string;
  description: string;
  external_description?: string;
  company_name: string;
  location: string;
  job_type: JobType;
  salary_min?: number;
  salary_max?: number;
  salary_currency: string;
  salary_period?: "month" | "year";
  experience_min?: number;
  experience_max?: number;
  required_skills: string[];
  preferred_skills?: string[];
  education_requirements?: string;
  status: JobStatus;
  priority: JobPriority;
  positions_available: number;
  max_submissions_allowed?: number;
  vendor_eligible: boolean;
  remote_work_allowed: boolean;
  start_date?: string;
  end_date?: string;
  application_deadline?: string;
  created_by: string;
  assigned_to?: string;
  created_at: string;
  updated_at: string;
  total_submissions?: number;
  vendor_submissions?: number;
}

// Candidate types
export interface Candidate {
  id: string;
  user_id?: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  location?: string;
  current_salary?: number;
  expected_salary?: number;
  salary_currency?: string;
  experience_years?: number;
  resume_url?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  skills?: string[];
  bio?: string;
  availability_status: "available" | "not_available" | "interviewing";
  created_by: string;
  created_at: string;
  updated_at: string;
  user?: {
    id: string;
    email: string;
    status?: string;
  };
}

export interface CreateCandidateRequest {
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  location?: string;
  current_salary?: number;
  expected_salary?: number;
  salary_currency?: string;
  experience_years?: number;
  resume_url?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  skills?: string[];
  bio?: string;
}

export interface UpdateCandidateRequest {
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  location?: string | null;
  current_salary?: number | null;
  expected_salary?: number | null;
  salary_currency?: string;
  experience_years?: number | null;
  resume_url?: string | null;
  linkedin_url?: string | null;
  portfolio_url?: string | null;
  skills?: string[];
  bio?: string | null;
  availability_status?: "available" | "not_available" | "interviewing";
}

// Submission types
export type SubmissionStatus =
  | "submitted"
  | "under_review"
  | "shortlisted"
  | "interview_scheduled"
  | "interviewed"
  | "offered"
  | "hired"
  | "rejected"
  | "withdrawn";

export interface Submission {
  id: string;
  job_id: string;
  candidate_id: string;
  vendor_id: string;
  cover_letter?: string;
  expected_salary?: number;
  salary_currency?: string;
  availability_date?: string;
  notes?: string;
  status: SubmissionStatus;
  ai_score?: number;
  submitted_at: string;
  updated_at: string;
  job?: Job;
  candidate?: Candidate;
}

export interface SubmitCandidateRequest {
  candidate_id: string;
  cover_letter?: string;
  expected_salary?: number;
  salary_currency?: string;
  availability_date?: string;
  notes?: string;
}

// API Response types
export type JobsResponse = PaginatedResponse<Job>;
export type CandidatesResponse = PaginatedResponse<Candidate>;
export type SubmissionsResponse = PaginatedResponse<Submission>;

export interface SingleJobResponse {
  success: boolean;
  data: Job;
  message?: string;
}

export interface SingleCandidateResponse {
  success: boolean;
  data: Candidate;
  message?: string;
}

export interface SingleSubmissionResponse {
  success: boolean;
  data: Submission;
  message?: string;
}

class VendorService {
  /**
   * Get vendor profile
   */
  async getProfile(): Promise<VendorProfileResponse> {
    const response = await apiClient.get<VendorProfileResponse["data"]>("/vendor/profile");
    return response.data;
  }

  /**
   * Update vendor profile
   */
  async updateProfile(data: UpdateVendorProfileRequest): Promise<ApiResponse<VendorProfile>> {
    const response = await apiClient.put<VendorProfile>("/vendor/profile", data);
    return response.data;
  }

  /**
   * Get vendor-eligible jobs
   */
  async getJobs(
    filters: {
      page?: number;
      limit?: number;
      salary_min?: number;
      salary_max?: number;
      experience_min?: number;
      experience_max?: number;
      location?: string;
      skills?: string;
      search?: string;
      job_type?: JobType;
      remote_work_allowed?: boolean;
    } = {},
  ): Promise<JobsResponse> {
    const response = await apiClient.get<JobsResponse["data"]>("/vendor/jobs", filters);
    return response.data;
  }

  /**
   * Submit candidate to job
   */
  async submitCandidate(jobId: string, data: SubmitCandidateRequest): Promise<SingleSubmissionResponse> {
    const response = await apiClient.post<SingleSubmissionResponse["data"]>(`/vendor/jobs/${jobId}/submit`, data);
    return response.data;
  }

  /**
   * Create candidate
   */
  async createCandidate(data: CreateCandidateRequest): Promise<SingleCandidateResponse> {
    const response = await apiClient.post<SingleCandidateResponse["data"]>("/vendor/candidates", data);
    return response.data;
  }

  /**
   * Get vendor's candidates
   */
  async getCandidates(
    filters: {
      page?: number;
      limit?: number;
      experience_min?: number;
      experience_max?: number;
      availability_status?: "available" | "not_available" | "interviewing";
      skills?: string;
      search?: string;
    } = {},
  ): Promise<CandidatesResponse> {
    const response = await apiClient.get<CandidatesResponse["data"]>("/vendor/candidates", filters);
    return response.data;
  }

  /**
   * Update a candidate in the vendor's pool
   */
  async updateCandidate(candidateId: string, data: UpdateCandidateRequest): Promise<SingleCandidateResponse> {
    const response = await apiClient.put<SingleCandidateResponse["data"]>(`/vendor/candidates/${candidateId}`, data);
    return response.data;
  }

  /**
   * Remove a candidate from the vendor's pool
   */
  async deleteCandidate(candidateId: string): Promise<ApiResponse<null>> {
    const response = await apiClient.delete<null>(`/vendor/candidates/${candidateId}`);
    return response.data;
  }
}

// Export singleton instance
export const vendorService = new VendorService();
export default vendorService;
