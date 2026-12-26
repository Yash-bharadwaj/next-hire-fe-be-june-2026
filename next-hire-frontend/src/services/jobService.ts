import type { WithAccess } from "@/lib/access";
import { AI_TIMEOUT_MS, type ApiResponse, apiClient, PaginatedResponse } from "@/lib/api";

export type JobType = "full_time" | "part_time" | "contract" | "temporary";
export type JobStatus = "draft" | "active" | "paused" | "closed";
export type JobPriority = "low" | "medium" | "high";

export interface Job extends WithAccess {
  id: string;
  job_id: string;
  title: string;
  description: string;
  external_description?: string;
  company_name: string;
  location: string;
  city?: string;
  state?: string;
  country?: string;
  job_type: JobType;
  salary_min?: number;
  salary_max?: number;
  salary_currency: string;
  bill_rate_min?: number;
  bill_rate_max?: number;
  experience_min?: number;
  experience_max?: number;
  required_skills: string[];
  preferred_skills?: string[];
  education_requirements?: string;
  status: JobStatus;
  priority: JobPriority;
  positions_available: number;
  max_submissions_allowed?: number;
  submission_count?: number;
  /** What the signed-in candidate did with this job. */
  is_saved?: boolean;
  has_applied?: boolean;
  vendor_eligible: boolean;
  is_confidential: boolean;
  remote_work_allowed: boolean;
  start_date?: string;
  end_date?: string;
  application_deadline?: string;
  /** The last day to apply is over: only recruiters still see the job. */
  deadline_passed?: boolean;
  created_by: string;
  assigned_to?: string;
  created_at: string;
  updated_at: string;
  creator?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
      company_name: string;
    };
  };
  assignee?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
      company_name: string;
    };
  };
}

export interface JobSearchFilters {
  page?: number;
  limit?: number;
  search?: string;
  location?: string;
  job_type?: JobType;
  status?: JobStatus;
  priority?: JobPriority;
  vendor_eligible?: boolean;
  salary_min?: number;
  salary_max?: number;
  experience_min?: number;
  experience_max?: number;
  remote_work_allowed?: boolean;
  skills?: string;
  sort_by?: "created_at" | "salary" | "application_deadline";
  sort_order?: "ASC" | "DESC";
}

export interface CandidateJobFilters extends JobSearchFilters {
  /** Only the jobs the candidate saved. */
  saved?: boolean;
  /** Only jobs that ask for one of the candidate's skills. */
  for_me?: boolean;
}

export interface CreateJobRequest {
  title: string;
  description: string;
  external_description?: string;
  company_name: string;
  location: string;
  city?: string;
  state?: string;
  country?: string;
  job_type: JobType;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
  bill_rate_min?: number;
  bill_rate_max?: number;
  experience_min?: number;
  experience_max?: number;
  required_skills?: string[];
  preferred_skills?: string[];
  education_requirements?: string;
  status?: JobStatus;
  priority?: JobPriority;
  positions_available?: number;
  max_submissions_allowed?: number;
  vendor_eligible?: boolean;
  remote_work_allowed?: boolean;
  start_date?: string;
  end_date?: string;
  application_deadline?: string;
  assigned_to?: string;
}

export type UpdateJobRequest = Partial<CreateJobRequest>;

export type JobsResponse = PaginatedResponse<Job, "jobs">;

/** `needs_skills`: the candidate asked for matching jobs but has no skills on their profile. */
export type BrowseJobsResponse = JobsResponse & { data: { needs_skills?: boolean } };

export interface AiJobSearchExtracted {
  keywords: string[];
  location?: string;
  job_type?: JobType;
  remote_work_allowed?: boolean;
  experience_min?: number;
  salary_min?: number;
  ai_unavailable?: boolean;
}

export interface AiJobSearchResponse {
  success: boolean;
  data: JobsResponse["data"] & { extracted: AiJobSearchExtracted };
}

export interface SingleJobResponse {
  success: boolean;
  data: {
    job: Job;
  };
  message?: string;
}

export interface ParsedJobDescriptionData {
  title?: string;
  company_name?: string;
  location?: string;
  city?: string;
  state?: string;
  country?: string;
  job_type?: JobType;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
  experience_min_years?: number;
  experience_max_years?: number;
  required_skills: string[];
  preferred_skills: string[];
  education_requirements?: string;
  description: string;
  positions_available?: number;
}

export interface ParseJobDescriptionResponse {
  success: boolean;
  message: string;
  data: {
    job: Job;
    parsed: ParsedJobDescriptionData;
  };
}

class JobService {
  private baseUrl = "/jobs";

  // Public job search (no auth required)
  async searchJobs(filters: JobSearchFilters = {}): Promise<JobsResponse> {
    const response = await apiClient.get<JobsResponse["data"]>(this.baseUrl, filters);
    // Backend already returns pagination in the correct shape here
    return response.data;
  }

  /** The same search for a signed-in candidate, who also sees what they saved and applied to. */
  async browseJobs(filters: CandidateJobFilters = {}): Promise<BrowseJobsResponse> {
    const response = await apiClient.get<BrowseJobsResponse["data"]>("/candidate/jobs", filters);
    return response.data;
  }

  async setJobSaved(id: string, saved: boolean): Promise<void> {
    const address = `/candidate/jobs/${id}/saved`;
    await (saved ? apiClient.put(address, {}) : apiClient.delete(address));
  }

  // AI-powered job search - extracts filters from free text, then runs the
  // exact same query manual search (searchJobs) does.
  async aiSearchJobs(query: string): Promise<AiJobSearchResponse> {
    const response = await apiClient.post<AiJobSearchResponse["data"]>(
      `${this.baseUrl}/ai-search`,
      { query },
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as AiJobSearchResponse;
  }

  // Get job by ID (public)
  async getJobById(id: string, isPublic: boolean = true): Promise<SingleJobResponse> {
    const endpoint = isPublic ? `${this.baseUrl}/${id}/public` : `${this.baseUrl}/${id}`;
    const response = await apiClient.get<SingleJobResponse["data"]>(endpoint);
    return response.data;
  }

  // Recruiter-specific methods
  async createJob(data: CreateJobRequest): Promise<SingleJobResponse> {
    const response = await apiClient.post<SingleJobResponse["data"]>(this.baseUrl, data);
    return response.data;
  }

  async updateJob(id: string, data: UpdateJobRequest): Promise<SingleJobResponse> {
    const response = await apiClient.put<SingleJobResponse["data"]>(`${this.baseUrl}/${id}`, data);
    return response.data;
  }

  async deleteJob(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}`);
    return response.data;
  }

  // Upload + AI-parse a job description file and create a draft job from it
  async parseJobDescription(file: File): Promise<ParseJobDescriptionResponse> {
    const formData = new FormData();
    formData.append("job_description", file);
    const response = await apiClient.upload<ParseJobDescriptionResponse["data"]>(
      `${this.baseUrl}/parse`,
      formData,
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as ParseJobDescriptionResponse;
  }

  // AI-parse free text (a pasted email, or a recruiter's own description of
  // the role) and create a draft job from it - backs the "AI Assistant" and
  // "From Email" create-job options.
  async parseJobText(text: string): Promise<ParseJobDescriptionResponse> {
    const response = await apiClient.post<ParseJobDescriptionResponse["data"]>(
      `${this.baseUrl}/parse-text`,
      { text },
      AI_TIMEOUT_MS,
    );
    return response.data as unknown as ParseJobDescriptionResponse;
  }

  async getRecruiterJobs(filters: JobSearchFilters = {}): Promise<JobsResponse> {
    const response = await apiClient.get<JobsResponse["data"]>("/recruiter/jobs", filters);
    return response.data;
  }

  // KPI cards for the Jobs list page - real aggregates over the recruiter's
  // whole scoped job set, independent of whatever filter the list is
  // currently showing.
  async getJobStats(): Promise<{
    success: boolean;
    data: {
      myJobs: number;
      activeJobs: number;
      onHoldJobs: number;
      highPriorityJobs: number;
      quietJobs: number;
      totalSubmissions: number;
    };
  }> {
    const response = await apiClient.get<{
      myJobs: number;
      activeJobs: number;
      onHoldJobs: number;
      highPriorityJobs: number;
      quietJobs: number;
      totalSubmissions: number;
    }>("/recruiter/jobs/stats");
    return response.data;
  }
}

export const jobService = new JobService();
