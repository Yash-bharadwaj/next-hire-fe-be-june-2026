import { AI_TIMEOUT_MS, apiClient } from "@/lib/api";
import { hereAndNow } from "@/lib/here";

export type EmailFolder = "sent" | "failed" | "starred" | "archived";
export type EmailSource = "written" | "event" | "interview";

/** An email to a candidate, as it went out or as it failed to. */
export interface SentEmail {
  id: string;
  candidate_id: string;
  submission_id: string | null;
  job_title: string | null;
  receiver: string;
  receiver_name: string;
  subject: string;
  text: string;
  source: EmailSource;
  /** Why it didn't go out. Null when it did. */
  problem: { title: string; advice: string } | null;
  is_starred: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface EmailList {
  sent_emails: SentEmail[];
  /** How many emails each folder holds. */
  folders: Record<EmailFolder, number>;
  pagination: { currentPage: number; totalPages: number; totalItems: number };
}

/** Whom an email would reach, and the applications it can be about. */
export interface EmailReceiver {
  id: string;
  name: string;
  has_email: boolean;
  has_stopped: boolean;
  applications: { id: string; label: string }[];
}

export interface EmailDraft {
  subject: string;
  text: string;
  /** Details that the template asks for and nobody entered. */
  missing?: string[];
}

interface EmailAbout {
  candidate_id: string;
  submission_id?: string;
}

const URL = "/emails";

export const emailService = {
  list: async (filters: { folder: string; source?: string; search?: string; page: number }) =>
    (await apiClient.get<EmailList>(URL, filters)).data.data!,
  receiver: async (candidateId: string) =>
    (await apiClient.get<{ receiver: EmailReceiver }>(`${URL}/receivers/${candidateId}`)).data.data!.receiver,
  /** A template with the details of this candidate. */
  draft: async (about: EmailAbout, template_id: string) =>
    (await apiClient.post<{ draft: EmailDraft }>(`${URL}/draft`, { ...about, template_id, ...hereAndNow() })).data.data!
      .draft,
  draftWithAi: async (about: EmailAbout, wish: string) =>
    (await apiClient.post<{ draft: EmailDraft }>(`${URL}/draft-with-ai`, { ...about, wish }, AI_TIMEOUT_MS)).data.data!
      .draft,
  send: async (email: EmailAbout & Pick<EmailDraft, "subject" | "text">) => (await apiClient.post(URL, email)).data,
  update: (id: string, changes: Partial<Pick<SentEmail, "is_starred" | "is_archived">>) =>
    apiClient.put(`${URL}/${id}`, changes),
};
