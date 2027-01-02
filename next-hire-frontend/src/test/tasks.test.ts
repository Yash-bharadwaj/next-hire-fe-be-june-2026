import { describe, expect, it } from "vitest";
import { formatDue, isOverdue, taskContext } from "@/lib/tasks";
import type { Task } from "@/services/recruiterService";

const taskOf = (more: Partial<Task>) => ({ id: "1", title: "A", status: "not_started", ...more }) as Task;
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("when a task is due", () => {
  it("is a day, and for an interview the time as well", () => {
    expect(formatDue(taskOf({ due_date: "2030-06-12T00:00:00.000Z" }))).toBe("Jun 12, 2030");
    expect(formatDue(taskOf({ due_date: "2030-06-12T10:30:00.000Z", interview_id: "i" }))).toMatch(
      /^Jun 1\d, 2030, \d\d:\d\d [AP]M$/,
    );
  });

  it("is over after the day, and for an interview after the moment", () => {
    expect(isOverdue(taskOf({ due_date: inHours(-1), interview_id: "i" }))).toBe(true);
    expect(isOverdue(taskOf({ due_date: inHours(1), interview_id: "i" }))).toBe(false);
    expect(isOverdue(taskOf({ due_date: inHours(-72) }))).toBe(true);
    expect(isOverdue(taskOf({ due_date: inHours(-72), status: "completed" }))).toBe(false);
    expect(isOverdue(taskOf({}))).toBe(false);
  });

  it("opens the interview it was made for", () => {
    expect(taskContext(taskOf({ interview_id: "i", submission_id: "s" })).path).toBe("/dashboard/interviews/i");
  });
});
