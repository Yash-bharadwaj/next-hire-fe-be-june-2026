import { type ApiResponse, apiClient } from "@/lib/api";

export type SkillCategory = "technical" | "soft" | "language" | "certification" | "other";
export type ProficiencyLevel = "beginner" | "intermediate" | "advanced" | "expert";

export interface CandidateSkill {
  id: string;
  candidate_id: string;
  skill_name: string;
  category: SkillCategory;
  proficiency_level: ProficiencyLevel;
  years_of_experience?: number;
  is_primary: boolean;
  endorsements?: number;
  created_at: string;
  updated_at: string;
}

export interface CreateSkillRequest {
  skill_name: string;
  category?: SkillCategory;
  proficiency_level?: ProficiencyLevel;
  years_of_experience?: number | null;
  is_primary?: boolean;
}

export type UpdateSkillRequest = Partial<CreateSkillRequest>;

export interface SkillsResponse {
  success: boolean;
  data: {
    skills: CandidateSkill[];
    skillsByCategory: Record<SkillCategory, CandidateSkill[]>;
  };
}

export interface SingleSkillResponse {
  success: boolean;
  data: {
    skill: CandidateSkill;
  };
  message?: string;
}

class SkillsService {
  private baseUrl = "/skills";

  async getSkills(): Promise<SkillsResponse> {
    const response = await apiClient.get<SkillsResponse["data"]>(this.baseUrl);
    return response.data;
  }

  async createSkill(data: CreateSkillRequest): Promise<SingleSkillResponse> {
    const response = await apiClient.post<SingleSkillResponse["data"]>(this.baseUrl, data);
    return response.data;
  }

  async updateSkill(id: string, data: UpdateSkillRequest): Promise<SingleSkillResponse> {
    const response = await apiClient.put<SingleSkillResponse["data"]>(`${this.baseUrl}/${id}`, data);
    return response.data;
  }

  async deleteSkill(id: string): Promise<ApiResponse<unknown>> {
    const response = await apiClient.delete(`${this.baseUrl}/${id}`);
    return response.data;
  }
}

export const skillsService = new SkillsService();
