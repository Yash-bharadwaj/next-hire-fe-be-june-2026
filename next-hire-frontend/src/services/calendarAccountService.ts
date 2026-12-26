import type { AxiosResponse } from "axios";
import { apiClient, type ApiResponse } from "@/lib/api";

/** A time that is taken. It says when, not with what. */
export interface BusyTime {
  start: string;
  end: string;
}

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data!;

/** The person's own Google Calendar. */
export const calendarAccountService = {
  /** The page at Google where they sign in. */
  startSignIn: async () => (await read(apiClient.post<{ url: string }>("/calendar-account/sign-in"))).url,
  /** With what Google sent back. */
  finishSignIn: (code: string, state: string) =>
    read(apiClient.post<{ email: string }>("/calendar-account", { code, state })),
  disconnect: () => apiClient.delete("/calendar-account"),
  /** Null when the interviewer has no calendar here, or doesn't work on this job. */
  getBusyTimes: async (submissionId: string, from: Date, to: Date, interviewer_id?: string) =>
    (
      await read(
        apiClient.get<{ busy: BusyTime[] | null }>(`/submissions/${submissionId}/busy-times`, {
          from: from.toISOString(),
          to: to.toISOString(),
          interviewer_id: interviewer_id || undefined,
        }),
      )
    ).busy,
};
