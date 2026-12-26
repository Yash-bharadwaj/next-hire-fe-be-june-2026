import type { AxiosResponse } from "axios";
import { apiClient, type ApiResponse } from "@/lib/api";

/** A time that is taken. It says when, not with what. */
export interface BusyTime {
  start: string;
  end: string;
}

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data!;

/** The person's own calendar: Google Calendar, or any that reads their private link. */
export const calendarAccountService = {
  /** The page at Google where they sign in. */
  startSignIn: async () => (await read(apiClient.post<{ url: string }>("/calendar-account/sign-in"))).url,
  /** With what Google sent back. */
  finishSignIn: (code: string, state: string) =>
    read(apiClient.post<{ email: string }>("/calendar-account", { code, state })),
  disconnect: () => apiClient.delete("/calendar-account"),
  /** The address with their interviews, for any calendar. Null before there is one. */
  getLink: async () => (await read(apiClient.get<{ url: string | null }>("/calendar-account/link"))).url,
  /** A new address. The one before stops working. */
  replaceLink: async () => (await read(apiClient.post<{ url: string }>("/calendar-account/link"))).url,
  removeLink: () => apiClient.delete("/calendar-account/link"),
  /** Without the interview of this submission, which is the one being planned. */
  getBusyTimes: async (submissionId: string, from: Date, to: Date, interviewer_id?: string) =>
    (
      await read(
        apiClient.get<{ busy: BusyTime[] }>(`/submissions/${submissionId}/busy-times`, {
          from: from.toISOString(),
          to: to.toISOString(),
          interviewer_id: interviewer_id || undefined,
        }),
      )
    ).busy,
};
