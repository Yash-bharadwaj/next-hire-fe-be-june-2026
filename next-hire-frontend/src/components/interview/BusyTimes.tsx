import { CalendarClock } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatTime, toMoment } from "@/lib/format";
import { calendarAccountService, type BusyTime } from "@/services/calendarAccountService";

interface BusyTimesProps {
  submissionId: string;
  /** Empty: the person who schedules. */
  interviewerId: string;
  date: string;
  time: string;
  minutes: number;
  /** The interview that is being changed, which is in the calendar itself. */
  except?: BusyTime;
}

const at = (moment: string) => new Date(moment).getTime();

/** What is taken on the chosen day, and whether the chosen time is. Nothing for someone without a calendar here. */
export const BusyTimes = ({ submissionId, interviewerId, date, time, minutes, except }: BusyTimesProps) => {
  const from = toMoment(date, "00:00");
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const { data } = useApiQuery({
    key: ["busy-times", submissionId, interviewerId, date],
    load: async () => ({
      busy: await calendarAccountService.getBusyTimes(submissionId, from, to, interviewerId),
    }),
    enabled: !!submissionId && !!date,
    failureMessage: "Couldn't load the busy times",
    refreshOnReturn: true,
  });
  if (!data?.busy) return null;

  const busy = data.busy.filter(
    ({ start, end }) => !except || at(start) !== at(except.start) || at(end) !== at(except.end),
  );
  const start = time ? toMoment(date, time).getTime() : undefined;
  const taken =
    start !== undefined && busy.find((one) => at(one.start) < start + minutes * 60_000 && at(one.end) > start);
  const who = interviewerId ? "The interviewer is" : "You are";
  const list = busy.map((one) => `${formatTime(one.start)} – ${formatTime(one.end)}`).join(", ");
  if (taken) {
    return (
      <Banner tone="warning" title={`${who} busy at this time`}>
        <p>Taken on this day: {list}. You can still schedule it.</p>
      </Banner>
    );
  }
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground" role="status">
      <CalendarClock className="mt-px size-3.5 shrink-0" aria-hidden />
      {list ? `${who} busy on this day: ${list}.` : `${who} free all day, according to Google Calendar.`}
    </p>
  );
};
