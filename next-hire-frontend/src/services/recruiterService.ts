import type { WithAccess } from "@/lib/access";
import type { DocumentRecord } from "@/components/DocumentsPanel";
import type { NoteRecord } from "@/components/NotesPanel";
import { AI_TIMEOUT_MS, apiClient, ApiResponse, PaginatedResponse } from "@/lib/api";
import type { Submission } from "@/services/submissionService";
import { hereAndNow } from "@/lib/here";

export type { Submission };

export interface RecruiterGoals {
  placements?: number;
  revenue?: number;
  submissions?: number;
}

// Types for recruiter profile
export interface RecruiterProfile {
  id: string;
  user_id: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  company_name?: string;
  company_website?: string;
  company_size?: string;
  industry?: string;
  location?: string;
  job_title?: string;
  bio?: string;
  created_at?: string;
  updated_at?: string;
}

export interface UpdateRecruiterProfileRequest {
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  company_name?: string | null;
  company_website?: string | null;
  job_title?: string | null;
  bio?: string | null;
}

export interface RecruiterProfileResponse {
  success: boolean;
  data: {
    user: {
      id: string;
      email: string;
      status: string;
      email_verified: boolean;
    };
    profile: RecruiterProfile;
  };
}

// Job types
export type JobType = "full_time" | "part_time" | "contract" | "temporary";
export type JobStatus = "draft" | "active" | "paused" | "closed";
export type JobPriority = "low" | "medium" | "high";

/** How a job names its salary. The amounts themselves are always for a year. */
export type SalaryPeriod = "month" | "year";

export type WorkSchedule = "day_shift" | "night_shift" | "rotating_shift" | "flexible";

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
  salary_period?: SalaryPeriod;
  bill_rate_min?: number;
  bill_rate_max?: number;
  experience_min?: number;
  experience_max?: number;
  required_skills: string[];
  preferred_skills?: string[];
  education_requirements?: string;
  work_schedule?: WorkSchedule;
  // AI-estimated market pay/bill rate range - separate from the
  // recruiter-entered salary_min/max / bill_rate_min/max above.
  ai_estimated_pay_min?: number;
  ai_estimated_pay_max?: number;
  ai_estimated_pay_currency?: string;
  ai_estimated_pay_basis?: "hourly" | "annual";
  ai_estimated_pay_rationale?: string;
  ai_estimated_pay_at?: string;
  status: JobStatus;
  priority: JobPriority;
  positions_available: number;
  max_submissions_allowed?: number;
  vendor_eligible: boolean;
  /** Only the people on it and administrators know of it. */
  is_confidential: boolean;
  remote_work_allowed: boolean;
  start_date?: string;
  end_date?: string;
  application_deadline?: string;
  /** The client's own number for it. No two jobs of a company have the same. */
  client_job_id?: string | null;
  tax_terms?: string | null;
  payment_terms?: string | null;
  expenses_paid?: boolean;
  spoken_languages?: string | null;
  documents_required?: string[];
  /** The last day to apply is over: only recruiters still see the job. */
  deadline_passed?: boolean;
  created_by: string;
  assigned_to?: string;
  business_partner_id?: string;
  client_contact_id?: string;
  primary_recruiter_id?: string;
  account_manager_id?: string;
  created_at: string;
  updated_at: string;
  // Resolved associations (present on getJobDetails responses)
  client?: { id: string; name: string; primary_email?: string; primary_phone?: string };
  clientContact?: { id: string; name: string; title?: string; email?: string; phone?: string };
  primaryRecruiter?: TeamMember;
  accountManager?: TeamMember;
  assignee?: TeamMember;
  submission_count?: number;
  notes_history?: (NoteRecord | OldNote)[];
  attachments?: (DocumentRecord | OldAttachment)[];
}

/** Notes and files saved before they had an id of their own. */
export interface OldNote {
  id?: undefined;
  note?: string;
  by?: string;
  at: string;
}

export interface OldAttachment {
  id?: undefined;
  url: string;
  name: string;
  at: string;
}

/** null leaves a field empty. */
export interface CreateJobRequest {
  title: string;
  description: string;
  external_description?: string;
  company_name?: string;
  business_partner_id?: string;
  client_contact_id?: string | null;
  primary_recruiter_id?: string | null;
  account_manager_id?: string | null;
  location: string;
  city?: string | null;
  state?: string | null;
  country?: string;
  job_type: JobType;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string;
  salary_period?: SalaryPeriod;
  bill_rate_min?: number | null;
  bill_rate_max?: number | null;
  experience_min?: number | null;
  experience_max?: number | null;
  required_skills?: string[];
  preferred_skills?: string[];
  education_requirements?: string | null;
  work_schedule?: WorkSchedule | null;
  status?: JobStatus;
  priority?: JobPriority;
  positions_available?: number;
  max_submissions_allowed?: number | null;
  vendor_eligible?: boolean;
  is_confidential?: boolean;
  remote_work_allowed?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  application_deadline?: string | null;
  client_job_id?: string | null;
  tax_terms?: string | null;
  payment_terms?: string | null;
  expenses_paid?: boolean;
  spoken_languages?: string | null;
  documents_required?: string[];
  assigned_to?: string | null;
}

/** The job that has a client's number already. Without `job` it is one that this person may not see. */
export interface SameClientJob {
  /** Whether this person works on the job, and so can open it. */
  may_open: boolean;
  job: Pick<
    Job,
    | "id"
    | "job_id"
    | "client_job_id"
    | "title"
    | "company_name"
    | "location"
    | "job_type"
    | "status"
    | "created_at"
    | "primaryRecruiter"
  > | null;
}

export type UpdateJobRequest = Partial<CreateJobRequest>;

// A recruiter user, for Primary Recruiter / Account Manager / Assigned To dropdowns
export interface TeamMember {
  id: string;
  email: string;
  status?: "active" | "inactive" | "suspended";
  recruiterProfile?: {
    first_name?: string;
    last_name?: string;
    phone?: string;
  };
}

export interface TeamMembersResponse {
  success: boolean;
  data: {
    members: TeamMember[];
  };
}

// A job's free-form team roster entry (beyond the 4 fixed singular roles)
export type JobTeamMemberRole = "recruiter" | "sourcer" | "account_manager" | "coordinator" | "other";

export interface JobTeamMember {
  id: string;
  job_id: string;
  user_id: string;
  role: JobTeamMemberRole;
  added_by: string;
  member?: TeamMember;
  created_at: string;
  updated_at: string;
}

export interface JobTeamMembersResponse {
  success: boolean;
  data: { teamMembers: JobTeamMember[] };
}

export interface SingleJobTeamMemberResponse {
  success: boolean;
  data: { teamMember: JobTeamMember };
  message?: string;
}

// Submission types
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
  | "offered"
  | "withdrawn";

export interface UpdateSubmissionStatusRequest {
  status: SubmissionStatus;
  notes?: string;
  /** Without it, the server refuses to end an application with an interview planned. */
  cancel_interview?: boolean;
}

// Interview types
export type InterviewType = "phone" | "video" | "in_person" | "technical";

export interface Interview {
  id: string;
  submission_id: string;
  interviewer_id?: string;
  interview_type: InterviewType;
  scheduled_at: string;
  duration_minutes?: number;
  location?: string;
  meeting_url?: string;
  notes?: string;
  feedback?: string;
  status: "scheduled" | "completed" | "cancelled" | "rescheduled";
  created_at: string;
  updated_at: string;
  submission?: Submission;
}

// Task types
export type TaskStatus = "not_started" | "in_progress" | "completed" | "not_applicable";
export type TaskPriority = "low" | "medium" | "high";

// Canonical display order for every task status dropdown/filter in the app.
export const TASK_STATUS_OPTIONS: TaskStatus[] = ["not_started", "in_progress", "completed", "not_applicable"];

export interface Task extends WithAccess {
  id: string;
  title: string;
  description?: string;
  assigned_to?: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_date?: string;
  planned_completion_date?: string;
  job_id?: string;
  submission_id?: string;
  business_partner_id?: string;
  /** Made with this interview, and due when it takes place. */
  interview_id?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  assignee?: TeamMember;
  creator?: TeamMember;
  job?: { id: string; job_id: string; title: string };
  submission?: { id: string; status: string };
  businessPartner?: { id: string; business_partner_number: string; name: string };
}

export interface CreateTaskRequest {
  title: string;
  description?: string;
  assigned_to?: string;
  priority?: TaskPriority;
  due_date?: string;
  planned_completion_date?: string;
  job_id?: string;
  submission_id?: string;
  business_partner_id?: string;
}

export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  assigned_to?: string;
  priority?: TaskPriority;
  due_date?: string;
  planned_completion_date?: string;
  status?: TaskStatus;
}

// Job profitability types
export interface JobProfitability {
  id: string;
  job_id: string;
  revenue: {
    billRate: { rate: number; hours: number };
    overTime: { rate: number; hours: number };
    incentives: { amount: number };
  };
  direct_cost: {
    payRate: { rate: number; hours: number };
    otPayRate: { rate: number; hours: number };
    discount: { amount: number };
    vendorCommission: { amount: number };
  };
  overheads: {
    recruiterCommission: number;
    employeeBenefits: number;
    perDiems: number;
    employerTaxes: number;
  };
  one_time_costs: { label: string; amount: number }[];
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface SingleJobProfitabilityResponse {
  success: boolean;
  data: { profitability: JobProfitability };
  message?: string;
}

// API Response types
export type JobsResponse = PaginatedResponse<Job>;
export type SubmissionsResponse = PaginatedResponse<Submission>;
export type TasksResponse = PaginatedResponse<Task>;

export interface SingleJobResponse {
  success: boolean;
  data: {
    job: Job;
    submission_count?: number;
  };
  message?: string;
}

export interface SingleSubmissionResponse {
  success: boolean;
  data: Submission;
  message?: string;
}

export interface SingleInterviewResponse {
  success: boolean;
  data: Interview;
  message?: string;
}

export interface SingleTaskResponse {
  success: boolean;
  data: Task;
  message?: string;
}

class RecruiterService {
  /**
   * Get recruiter profile
   */
  async getProfile(): Promise<RecruiterProfileResponse> {
    const response = await apiClient.get<RecruiterProfileResponse["data"]>("/recruiter/profile");
    return response.data;
  }

  /**
   * Update recruiter profile
   */
  async updateProfile(data: UpdateRecruiterProfileRequest): Promise<ApiResponse<RecruiterProfile>> {
    const response = await apiClient.put<RecruiterProfile>("/recruiter/profile", data);
    return response.data;
  }

  async getGoals(): Promise<ApiResponse<{ goals: RecruiterGoals }>> {
    const response = await apiClient.get<{ goals: RecruiterGoals }>("/recruiter/goals");
    return response.data;
  }

  async updateGoals(goals: RecruiterGoals): Promise<ApiResponse<{ goals: RecruiterGoals }>> {
    const response = await apiClient.put<{ goals: RecruiterGoals }>("/recruiter/goals", goals);
    return response.data;
  }

  /**
   * List recruiter users, for Primary Recruiter / Account Manager / Assigned To dropdowns
   */
  async getTeamMembers(): Promise<TeamMember[]> {
    const response = await apiClient.get<TeamMembersResponse["data"]>("/recruiter/team");
    return response.data.data.members;
  }

  /**
   * Create a new job
   */
  async createJob(data: CreateJobRequest): Promise<SingleJobResponse> {
    const response = await apiClient.post<SingleJobResponse["data"]>("/recruiter/jobs", data);
    return response.data;
  }

  /**
   * Get recruiter's jobs
   */
  async getJobs(
    filters: {
      page?: number;
      limit?: number;
      status?: JobStatus;
      priority?: JobPriority;
      job_type?: JobType;
    } = {},
  ): Promise<JobsResponse> {
    const response = await apiClient.get<JobsResponse["data"]>("/recruiter/jobs", filters);
    return response.data;
  }

  /**
   * Get job details
   */
  async getJobDetails(jobId: string): Promise<SingleJobResponse> {
    const response = await apiClient.get<SingleJobResponse["data"]>(`/recruiter/jobs/${jobId}`);
    return response.data;
  }

  /**
   * Update job
   */
  async updateJob(jobId: string, data: UpdateJobRequest): Promise<SingleJobResponse> {
    const response = await apiClient.put<SingleJobResponse["data"]>(`/recruiter/jobs/${jobId}`, data);
    return response.data;
  }

  /**
   * Get submissions for a job
   */
  async getJobSubmissions(
    jobId: string,
    filters: {
      page?: number;
      limit?: number;
      status?: SubmissionStatus;
      sort_by?: "submitted_at" | "ai_score" | "status";
      sort_order?: "ASC" | "DESC";
    } = {},
  ): Promise<SubmissionsResponse> {
    const response = await apiClient.get<SubmissionsResponse["data"]>(`/recruiter/jobs/${jobId}/submissions`, filters);
    return response.data;
  }

  /** What was sent in with a submission. Its status has a call of its own. */
  async updateSubmission(submissionId: string, data: Record<string, unknown>): Promise<ApiResponse> {
    const response = await apiClient.put<ApiResponse["data"]>(`/recruiter/submissions/${submissionId}`, data);
    return response.data;
  }

  /**
   * Update submission status
   */
  async updateSubmissionStatus(
    submissionId: string,
    data: UpdateSubmissionStatusRequest,
  ): Promise<SingleSubmissionResponse> {
    const response = await apiClient.put<SingleSubmissionResponse["data"]>(
      `/recruiter/submissions/${submissionId}/status`,
      { ...data, ...hereAndNow() },
    );
    return response.data;
  }

  /**
   * Add note to submission
   */
  async addSubmissionNote(
    submissionId: string,
    data: { title?: string; content: string; category?: string; isPrivate?: boolean; tags?: string[] },
  ): Promise<ApiResponse> {
    const response = await apiClient.post<ApiResponse["data"]>(`/recruiter/submissions/${submissionId}/notes`, data);
    return response.data;
  }

  /**
   * Edit an existing submission note
   */
  async updateSubmissionNote(
    submissionId: string,
    noteId: string,
    data: { title?: string; content?: string; category?: string; isPrivate?: boolean; tags?: string[] },
  ): Promise<ApiResponse> {
    const response = await apiClient.put<ApiResponse["data"]>(
      `/recruiter/submissions/${submissionId}/notes/${noteId}`,
      data,
    );
    return response.data;
  }

  /**
   * Delete a note from a submission
   */
  async deleteSubmissionNote(submissionId: string, noteId: string): Promise<ApiResponse> {
    const response = await apiClient.delete<ApiResponse["data"]>(
      `/recruiter/submissions/${submissionId}/notes/${noteId}`,
    );
    return response.data;
  }

  /**
   * Add a document to a submission - either an uploaded file or a pasted URL
   */
  async addSubmissionAttachment(
    submissionId: string,
    data: { file?: File; url?: string; name?: string; document_type?: string; valid_from?: string; valid_to?: string },
  ): Promise<ApiResponse> {
    const formData = new FormData();
    if (data.file) formData.append("file", data.file);
    if (data.url) formData.append("url", data.url);
    if (data.name) formData.append("name", data.name);
    if (data.document_type) formData.append("document_type", data.document_type);
    if (data.valid_from) formData.append("valid_from", data.valid_from);
    if (data.valid_to) formData.append("valid_to", data.valid_to);
    const response = await apiClient.upload<ApiResponse>(
      `/recruiter/submissions/${submissionId}/attachments`,
      formData,
    );
    return response.data as unknown as ApiResponse;
  }

  /**
   * Have the AI agent (re-)score this candidate against the job, persisting
   * a real ai_score + ai_reasoning (never a fabricated number).
   */
  async assignSubmissionAiAgent(
    submissionId: string,
  ): Promise<ApiResponse<{ ai_score: number; ai_reasoning: string }>> {
    const response = await apiClient.post<{ ai_score: number; ai_reasoning: string }>(
      `/recruiter/submissions/${submissionId}/ai-score`,
      {},
      AI_TIMEOUT_MS,
    );
    return response.data;
  }

  /**
   * Other active jobs that might suit this candidate, ranked by real
   * required/preferred skill overlap.
   */
  async getRelatedJobsForSubmission(
    submissionId: string,
  ): Promise<ApiResponse<{ jobs: { job: Job; matchScore: number }[] }>> {
    const response = await apiClient.get<{ jobs: { job: Job; matchScore: number }[] }>(
      `/recruiter/submissions/${submissionId}/related-jobs`,
    );
    return response.data;
  }

  /**
   * Add note to job
   */
  async addJobNote(
    jobId: string,
    data: { title?: string; content: string; category?: string; isPrivate?: boolean; tags?: string[] },
  ): Promise<ApiResponse> {
    const response = await apiClient.post<ApiResponse["data"]>(`/recruiter/jobs/${jobId}/notes`, data);
    return response.data;
  }

  /**
   * Edit an existing job note
   */
  async updateJobNote(
    jobId: string,
    noteId: string,
    data: { title?: string; content?: string; category?: string; isPrivate?: boolean; tags?: string[] },
  ): Promise<ApiResponse> {
    const response = await apiClient.put<ApiResponse["data"]>(`/recruiter/jobs/${jobId}/notes/${noteId}`, data);
    return response.data;
  }

  /**
   * Delete a note from a job
   */
  async deleteJobNote(jobId: string, noteId: string): Promise<ApiResponse> {
    const response = await apiClient.delete<ApiResponse["data"]>(`/recruiter/jobs/${jobId}/notes/${noteId}`);
    return response.data;
  }

  /**
   * Add an attachment to a job (file upload or URL-based)
   */
  async addJobAttachment(
    jobId: string,
    data: { file?: File; url?: string; name?: string; document_type?: string; valid_from?: string; valid_to?: string },
  ): Promise<ApiResponse> {
    const formData = new FormData();
    if (data.file) formData.append("file", data.file);
    if (data.url) formData.append("url", data.url);
    if (data.name) formData.append("name", data.name);
    if (data.document_type) formData.append("document_type", data.document_type);
    if (data.valid_from) formData.append("valid_from", data.valid_from);
    if (data.valid_to) formData.append("valid_to", data.valid_to);
    const response = await apiClient.upload<ApiResponse["data"]>(`/recruiter/jobs/${jobId}/attachments`, formData);
    return response.data;
  }

  /**
   * Delete an attachment from a job
   */
  async deleteJobAttachment(jobId: string, attachmentId: string): Promise<ApiResponse> {
    const response = await apiClient.delete<ApiResponse["data"]>(
      `/recruiter/jobs/${jobId}/attachments/${attachmentId}`,
    );
    return response.data;
  }

  /**
   * Source candidates into a job's sourcing funnel
   */
  async sourceCandidates(
    jobId: string,
    candidateIds: string[],
    aiScores?: Record<string, number>,
  ): Promise<ApiResponse<{ added: unknown[]; skipped: string[] }>> {
    const response = await apiClient.post<{ added: unknown[]; skipped: string[] }>(
      `/recruiter/jobs/${jobId}/source-candidates`,
      {
        candidate_ids: candidateIds,
        ai_scores: aiScores,
      },
    );
    return response.data;
  }

  /**
   * Create task
   */
  async createTask(data: CreateTaskRequest): Promise<SingleTaskResponse> {
    const response = await apiClient.post<SingleTaskResponse["data"]>("/recruiter/tasks", data);
    return response.data;
  }

  /**
   * Get tasks
   */
  async getTasks(
    filters: {
      page?: number;
      limit?: number;
      status?: TaskStatus;
      priority?: TaskPriority;
      job_id?: string;
      submission_id?: string;
      business_partner_id?: string;
      open_work_of?: string;
      assigned_to_me?: boolean;
      /** Those still to be done. */
      open?: boolean;
    } = {},
  ): Promise<TasksResponse> {
    const response = await apiClient.get<TasksResponse["data"]>("/recruiter/tasks", filters);
    return response.data;
  }

  /**
   * Update a task's fields (title, description, assignee, priority, due date, status)
   */
  async updateTask(taskId: string, data: UpdateTaskRequest): Promise<SingleTaskResponse> {
    const response = await apiClient.put<SingleTaskResponse["data"]>(`/recruiter/tasks/${taskId}`, data);
    return response.data;
  }

  /**
   * Delete a task
   */
  async deleteTask(taskId: string): Promise<ApiResponse> {
    const response = await apiClient.delete<ApiResponse["data"]>(`/recruiter/tasks/${taskId}`);
    return response.data;
  }

  /**
   * Get a job's team roster (free-form, beyond the 4 fixed singular roles)
   */
  async getJobTeamMembers(jobId: string): Promise<JobTeamMembersResponse> {
    const response = await apiClient.get<JobTeamMembersResponse["data"]>(`/recruiter/jobs/${jobId}/team-members`);
    return response.data;
  }

  /**
   * Add a person to a job's team roster
   */
  async addJobTeamMember(
    jobId: string,
    data: { user_id: string; role?: JobTeamMemberRole },
  ): Promise<SingleJobTeamMemberResponse> {
    const response = await apiClient.post<SingleJobTeamMemberResponse["data"]>(
      `/recruiter/jobs/${jobId}/team-members`,
      data,
    );
    return response.data;
  }

  /**
   * Change an existing job team member's role
   */
  async updateJobTeamMember(
    teamMemberId: string,
    data: { role: JobTeamMemberRole },
  ): Promise<SingleJobTeamMemberResponse> {
    const response = await apiClient.put<SingleJobTeamMemberResponse["data"]>(
      `/recruiter/team-members/${teamMemberId}`,
      data,
    );
    return response.data;
  }

  /**
   * Remove a person from a job's team roster
   */
  async removeJobTeamMember(teamMemberId: string): Promise<ApiResponse> {
    const response = await apiClient.delete<ApiResponse["data"]>(`/recruiter/team-members/${teamMemberId}`);
    return response.data;
  }

  /**
   * Get a job's profitability breakdown
   */
  async getJobProfitability(jobId: string): Promise<SingleJobProfitabilityResponse> {
    const response = await apiClient.get<SingleJobProfitabilityResponse["data"]>(
      `/recruiter/jobs/${jobId}/profitability`,
    );
    return response.data;
  }

  /**
   * Update a job's profitability breakdown
   */
  async updateJobProfitability(
    jobId: string,
    data: Partial<Pick<JobProfitability, "revenue" | "direct_cost" | "overheads" | "one_time_costs">>,
  ): Promise<SingleJobProfitabilityResponse> {
    const response = await apiClient.put<SingleJobProfitabilityResponse["data"]>(
      `/recruiter/jobs/${jobId}/profitability`,
      data,
    );
    return response.data;
  }

  /**
   * Get the admin-editable AI pay-rate-estimation prompt template
   */
  async getPayRatePrompt(): Promise<{ success: boolean; data: { prompt: string; default: string } }> {
    const response = await apiClient.get<{ prompt: string; default: string }>("/recruiter/settings/pay-rate-prompt");
    return response.data;
  }

  /**
   * Update the AI pay-rate-estimation prompt template
   */
  async updatePayRatePrompt(prompt: string): Promise<{ success: boolean; data: { prompt: string } }> {
    const response = await apiClient.put<{ prompt: string }>("/recruiter/settings/pay-rate-prompt", { prompt });
    return response.data;
  }

  /**
   * Re-run the AI pay rate estimate for an existing job
   */
  /** The job that has this number of a client already, if there is one. */
  async findJobWithClientNumber(client_job_id: string, except?: string): Promise<SameClientJob | null> {
    const response = await apiClient.get<SameClientJob & { is_taken: boolean }>("/recruiter/jobs/with-client-number", {
      client_job_id,
      except,
    });
    const found = response.data.data;
    return found?.is_taken ? found : null;
  }

  async reestimateJobPayRate(jobId: string): Promise<{ success: boolean; data: Partial<Job> }> {
    const response = await apiClient.post<Partial<Job>>(
      `/recruiter/jobs/${jobId}/estimate-pay-rate`,
      {},
      AI_TIMEOUT_MS,
    );
    return response.data;
  }
}

// Export singleton instance
export const recruiterService = new RecruiterService();
export default recruiterService;
