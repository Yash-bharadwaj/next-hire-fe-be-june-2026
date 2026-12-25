import { apiClient } from "@/lib/api";

interface EmailChoice {
  gets_emails: boolean;
}

/** Whether a candidate gets automatic emails. The link from the email is their proof. */
export const emailChoiceService = {
  get: async (token: string) =>
    (await apiClient.get<EmailChoice>(`/email-choice/${encodeURIComponent(token)}`)).data.data,
  save: async (token: string, gets_emails: boolean) =>
    (await apiClient.put<EmailChoice>(`/email-choice/${encodeURIComponent(token)}`, { gets_emails })).data.data,
};
