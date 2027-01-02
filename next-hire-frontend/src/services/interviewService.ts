import type { WithAccess } from "@/lib/access";
import { hereAndNow } from "@/lib/here";
import { downloadBlob } from "@/utils/csv";
import { AI_TIMEOUT_MS, type ApiResponse, apiClient, PaginatedResponse } from "@/lib/api";

export type InterviewStatus = "scheduled" | "in_progress" | "completed" | "cancelled" | "no_show";
export type InterviewType = "phone" | "video" | "in_person" | "technical" | "behavioral";
export type NoteCategory = "technical" | "behavioral" | "feedback" | "general";
export type DocumentType = "PDF" | "DOC" | "DOCX" | "IMG" | "OTHER";

export interface InterviewNote {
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

export interface InterviewDocument {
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

export interface InterviewQuestion {
  question: string;
  answer?: string | null;
  rating?: number | null;
}

export interface Interview extends WithAccess {
  id: string;
  /** The number people use, such as "INT-0002". */
  interview_id: string;
  submission_id: string;
  interview_type: InterviewType;
  scheduled_at: string;
  duration_minutes: number;
  location?: string;
  meeting_link?: string;
  /** The team member who holds it, or who looks after it when a guest does. */
  interviewer_id?: string;
  /** Someone outside the team who holds it. */
  interviewer_email?: string | null;
  interviewer_name?: string | null;
  questions?: InterviewQuestion[];
  summary?: string | null;
  notes?: string;
  status: InterviewStatus;
  feedback?: string;
  rating?: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  attachments?: InterviewDocument[];
  notes_history?: InterviewNote[];
  submission?: {
    id: string;
    status: string;
    ai_score?: number;
    /** Why the AI gave that score. */
    ai_reasoning?: string;
    expected_salary?: number;
    salary_currency?: string;
    cover_letter?: string;
    job?: {
      id: string;
      job_id: string;
      title: string;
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
      first_name: string;
      last_name: string;
      phone?: string;
      location?: string;
      experience_years?: number;
      skills?: string[];
      linkedin_url?: string;
      portfolio_url?: string;
      resume_url?: string;
      current_salary?: number;
      expected_salary?: number;
      salary_currency?: string;
      user?: { id: string; email: string };
    };
  };
  interviewer?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
    };
  };
  creator?: {
    id: string;
    email: string;
    recruiterProfile?: {
      first_name: string;
      last_name: string;
    };
  };
}

export interface InterviewFilters {
  page?: number;
  limit?: number;
  status?: InterviewStatus;
  interview_type?: InterviewType;
  date_from?: string;
  date_to?: string;
  search?: string;
  submission_id?: string;
}

export interface CreateInterviewRequest {
  submission_id: string;
  interview_type?: InterviewType;
  scheduled_at: string;
  duration_minutes?: number;
  location?: string;
  meeting_link?: string;
  interviewer_id?: string;
  interviewer_email?: string;
  interviewer_name?: string;
  notes?: string;
  /** Moves the interview that is already planned. Without it the server refuses. */
  replace?: true;
}

export interface UpdateInterviewRequest {
  interview_type?: InterviewType;
  scheduled_at?: string;
  duration_minutes?: number;
  location?: string | null;
  meeting_link?: string | null;
  interviewer_id?: string | null;
  notes?: string | null;
  status?: InterviewStatus;
  feedback?: string | null;
  rating?: number | null;
  interviewer_email?: string | null;
  interviewer_name?: string | null;
  questions?: InterviewQuestion[];
  summary?: string | null;
}

export type InterviewsResponse = PaginatedResponse<Interview, "interviews">;

export interface SingleInterviewResponse {
  success: boolean;
  data: {
    interview: Interview;
  };
  message?: string;
}

export interface InterviewStatsResponse {
  success: boolean;
  data: {
    totalInterviews: number;
    upcomingInterviews: number;
    /** How many different jobs those interviews are for. */
    jobCount: number;
    byStatus: Partial<Record<InterviewStatus, number>>;
  };
}

class InterviewService {
  private baseUrl = "/interviews";

  async getInterviews(filters: InterviewFilters = {}): Promise<InterviewsResponse> {
    const response = await apiClient.get<InterviewsResponse["data"]>(this.baseUrl, filters);
    return response.data;
  }

  async createInterview(data: CreateInterviewRequest): Promise<SingleInterviewResponse> {
    const response = await apiClient.post<SingleInterviewResponse["data"]>(this.baseUrl, { ...data, ...hereAndNow() });
    return response.data;
  }

  async getInterview(id: string): Promise<SingleInterviewResponse> {
    const response = await apiClient.get<SingleInterviewResponse["data"]>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async updateInterview(id: string, data: UpdateInterviewRequest): Promise<SingleInterviewResponse> {
    const response = await apiClient.put<SingleInterviewResponse["data"]>(`${this.baseUrl}/${id}`, {
      ...data,
      ...hereAndNow(),
    });
    return response.data;
  }

  async deleteInterview(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}`, hereAndNow());
    return response.data;
  }

  async sendReminder(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.post(`${this.baseUrl}/${id}/send-reminder`, hereAndNow());
    return response.data;
  }

  /** The interview as a file that every calendar opens. */
  async addToCalendar({ id, interview_id }: Pick<Interview, "id" | "interview_id">) {
    downloadBlob(`${interview_id || "Interview"}.ics`, await apiClient.file({ url: `${this.baseUrl}/${id}/calendar` }));
  }

  async addInterviewNote(
    id: string,
    data: { title?: string; content: string; category?: NoteCategory; isPrivate?: boolean; tags?: string[] },
  ): Promise<{ success: boolean; data: { notes_history: InterviewNote[] } }> {
    const response = await apiClient.post<{ notes_history: InterviewNote[] }>(`${this.baseUrl}/${id}/notes`, data);
    return response.data;
  }

  async updateInterviewNote(
    id: string,
    noteId: string,
    data: { title?: string; content?: string; category?: NoteCategory; isPrivate?: boolean; tags?: string[] },
  ): Promise<{ success: boolean; data: { notes_history: InterviewNote[] } }> {
    const response = await apiClient.put<{ notes_history: InterviewNote[] }>(
      `${this.baseUrl}/${id}/notes/${noteId}`,
      data,
    );
    return response.data;
  }

  async deleteInterviewNote(
    id: string,
    noteId: string,
  ): Promise<{ success: boolean; data: { notes_history: InterviewNote[] } }> {
    const response = await apiClient.delete<{ notes_history: InterviewNote[] }>(
      `${this.baseUrl}/${id}/notes/${noteId}`,
    );
    return response.data;
  }

  async addInterviewAttachment(
    id: string,
    data: {
      file?: File;
      url?: string;
      name?: string;
      document_type?: DocumentType;
      valid_from?: string;
      valid_to?: string;
    },
  ): Promise<{ success: boolean; data: { attachments: InterviewDocument[] } }> {
    const formData = new FormData();
    if (data.file) formData.append("file", data.file);
    if (data.url) formData.append("url", data.url);
    if (data.name) formData.append("name", data.name);
    if (data.document_type) formData.append("document_type", data.document_type);
    if (data.valid_from) formData.append("valid_from", data.valid_from);
    if (data.valid_to) formData.append("valid_to", data.valid_to);
    const response = await apiClient.upload<{ attachments: InterviewDocument[] }>(
      `${this.baseUrl}/${id}/attachments`,
      formData,
    );
    return response.data as { success: boolean; data: { attachments: InterviewDocument[] } };
  }

  async assignAiAgent(
    id: string,
  ): Promise<{ success: boolean; message?: string; data: { ai_score: number; reasoning: string } }> {
    const response = await apiClient.post<{ ai_score: number; reasoning: string }>(
      `${this.baseUrl}/${id}/ai-score`,
      {},
      AI_TIMEOUT_MS,
    );
    return response.data;
  }

  /** Questions that the AI would ask. Nothing is saved. */
  async suggestQuestions(id: string): Promise<string[]> {
    const response = await apiClient.post<{ questions: string[] }>(
      `${this.baseUrl}/${id}/suggest-questions`,
      {},
      AI_TIMEOUT_MS,
    );
    return response.data.data.questions;
  }

  /** What the AI makes of the answers, the feedback and the notes. Nothing is saved. */
  async suggestSummary(id: string): Promise<string> {
    const response = await apiClient.post<{ summary: string }>(
      `${this.baseUrl}/${id}/suggest-summary`,
      {},
      AI_TIMEOUT_MS,
    );
    return response.data.data.summary;
  }

  async getInterviewStats(): Promise<InterviewStatsResponse> {
    const response = await apiClient.get<InterviewStatsResponse["data"]>(`${this.baseUrl}/stats`);
    return response.data;
  }
}

export const interviewService = new InterviewService();
