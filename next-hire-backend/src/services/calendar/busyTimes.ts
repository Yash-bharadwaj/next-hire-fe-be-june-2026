import { Op } from "sequelize";
import { Interview } from "../../models";
import { busyTimesOf } from "./accounts";

/** When someone is busy: with other interviews in the app, and with what their Google Calendar holds. */

interface Span {
  start: Date;
  end: Date;
}

/** The longest that an interview can be. */
const LONGEST = 8 * 3_600_000;

const spanOf = ({ scheduled_at, duration_minutes }: Interview): Span => {
  const start = new Date(scheduled_at);
  return { start, end: new Date(start.getTime() + duration_minutes * 60_000) };
};

const isSame = (a: Span, b: Span) => +a.start === +b.start && +a.end === +b.end;

/** What overlaps becomes one, because an interview can be in both places. */
const join = (spans: Span[]) =>
  spans
    .sort((a, b) => +a.start - +b.start)
    .reduce<Span[]>((joined, { start, end }) => {
      const last = joined.at(-1);
      if (!last || start >= last.end) return [...joined, { start, end }];
      if (end > last.end) last.end = end;
      return joined;
    }, []);

/**
 * `submissionId`: the interview of this one is being planned, so it is no
 * reason to be busy. `mayAskGoogle`: also what isn't in the app counts.
 */
export const findBusyTimes = async (
  userId: string,
  from: Date,
  to: Date,
  submissionId: string,
  mayAskGoogle: boolean,
): Promise<Span[]> => {
  const [interviews, google] = await Promise.all([
    Interview.findAll({
      where: {
        interviewer_id: userId,
        status: "scheduled",
        scheduled_at: { [Op.gt]: new Date(from.getTime() - LONGEST), [Op.lt]: to },
      },
      attributes: ["submission_id", "scheduled_at", "duration_minutes"],
    }),
    mayAskGoogle ? busyTimesOf(userId, from, to) : undefined,
  ]);
  const moving = interviews.filter((one) => one.submission_id === submissionId).map(spanOf);
  const others = interviews.filter((one) => one.submission_id !== submissionId).map(spanOf);
  const outside = (google ?? []).map(({ start, end }) => ({ start: new Date(start), end: new Date(end) }));
  return join([
    ...others.filter(({ end }) => end > from),
    ...outside.filter((span) => !moving.some((one) => isSame(one, span))),
  ]);
};
