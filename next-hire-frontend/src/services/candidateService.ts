import { apiClient } from "@/lib/api";
import type { Placement } from "@/services/placementService";
import type { Task } from "@/services/recruiterService";

// Types for candidate profile
export interface CandidateProfile {
  id: string;
  candidate_id?: string;
  user_id: string;
  first_name?: string;
  last_name?: string;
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
  availability_status: "available" | "not_available" | "interviewing";
  preferred_job_types?: string[];
  preferred_locations?: string[];
  bio?: string;
  created_at?: string;
  updated_at?: string;
}

export interface UpdateProfileRequest {
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  location?: string | null;
  current_salary?: number | null;
  expected_salary?: number | null;
  salary_currency?: string;
  experience_years?: number | null;
  linkedin_url?: string | null;
  portfolio_url?: string | null;
  skills?: string[];
  availability_status?: "available" | "not_available" | "interviewing";
  preferred_job_types?: string[];
  preferred_locations?: string[];
  bio?: string | null;
}

export interface ProfileResponse {
  success: boolean;
  data: {
    user: {
      id: string;
      email: string;
      status: string;
      email_verified: boolean;
    };
    profile: CandidateProfile;
  };
}

export interface UpdateProfileResponse {
  success: boolean;
  message?: string;
  data: CandidateProfile;
}

export interface CandidateResume {
  id: string;
  candidate_id: string;
  file_url: string;
  file_name: string;
  is_primary: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface UploadResumeResponse {
  success: boolean;
  message: string;
  data: {
    resume_url: string;
    resumes?: CandidateResume[];
  };
}

export interface ResumesResponse {
  success: boolean;
  data: {
    resumes: CandidateResume[];
  };
}

export interface OnboardingResponse {
  success: boolean;
  data: {
    placements: Placement[];
    tasks: Task[];
  };
}

class CandidateService {
  /**
   * Get candidate profile
   */
  async getProfile(): Promise<ProfileResponse> {
    const response = await apiClient.get<ProfileResponse["data"]>("/candidate/profile");
    return response.data;
  }

  /**
   * Update candidate profile
   */
  async updateProfile(data: UpdateProfileRequest): Promise<UpdateProfileResponse> {
    const response = await apiClient.put<UpdateProfileResponse["data"]>("/candidate/profile", data);
    return response.data;
  }

  /**
   * Upload resume file (PDF/DOC/DOCX)
   */
  async uploadResumeFile(file: File): Promise<UploadResumeResponse> {
    const formData = new FormData();
    formData.append("resume", file);

    const response = await apiClient.upload<UploadResumeResponse["data"]>("/candidate/resume/upload", formData);
    return response.data as UploadResumeResponse;
  }

  /**
   * Get all resumes for the logged-in candidate
   */
  async getResumes(): Promise<ResumesResponse> {
    const response = await apiClient.get<ResumesResponse["data"]>("/candidate/resumes");
    return response.data as ResumesResponse;
  }

  /**
   * Mark a resume as the candidate's primary resume
   */
  async setPrimaryResume(resumeId: string): Promise<ResumesResponse> {
    const response = await apiClient.patch<ResumesResponse["data"]>(`/candidate/resumes/${resumeId}/primary`);
    return response.data as ResumesResponse;
  }

  /**
   * Delete a resume
   */
  async deleteResume(resumeId: string): Promise<ResumesResponse> {
    const response = await apiClient.delete<ResumesResponse["data"]>(`/candidate/resumes/${resumeId}`);
    return response.data as ResumesResponse;
  }

  /**
   * Fetch onboarding tasks and placements after hire
   */
  async getOnboarding(): Promise<OnboardingResponse> {
    const response = await apiClient.get<OnboardingResponse["data"]>("/candidate/onboarding");
    return response.data;
  }
}

// Export singleton instance
export const candidateService = new CandidateService();
export default candidateService;
