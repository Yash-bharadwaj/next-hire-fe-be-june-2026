import type { Submission, Task, Placement } from "../models";
import { CLOSED_SUBMISSION_STATUSES, ENDED_SUBMISSION_STATUSES } from "../models/Submission";
import type { RuleName } from "../access/rules";
import type { Model } from "sequelize";
import type { Transaction } from "sequelize";
import { moveSubmission } from "../services/hiring/applications";
import { withOnboardingStatus, withTaskStatus } from "../services/statusChanges";
import { findField, type ModuleKey } from "./catalogue";

/** A field that an automation may change, by the same rules as a person who does it on a page. */
interface Changeable {
  /** "submission.status" */
  field: string;
  /** What the owner of the automation must be allowed to do with the record. */
  rule: RuleName;
  /** Only these values. Left out: all of the field. */
  options?: string[];
  /** Values that nobody can take back. The editor turns on "Ask me before it is done" for them. */
  final?: string[];
  /** Whether a record with this value can still be changed. */
  isOpen?: (current: string) => boolean;
  /** What is saved along with the new value. */
  valuesOf?: (value: string) => object;
  /** For a change with consequences beyond the record, which belong to one service. */
  save?: (record: Model, value: string, userId: string, transaction: Transaction) => Promise<unknown>;
}

/** An offer and a hire start a placement, and an interview needs a time, so a person does those. */
export const CHANGEABLE: Changeable[] = [
  {
    field: "submission.status",
    rule: "submission.manage",
    options: [
      "initial_scanning",
      "first_round",
      "technical_round",
      "interviewed",
      "final_round",
      ...ENDED_SUBMISSION_STATUSES,
    ],
    final: [...ENDED_SUBMISSION_STATUSES],
    isOpen: (current) => !CLOSED_SUBMISSION_STATUSES.includes(current),
    save: (record, value, userId, transaction) =>
      moveSubmission((record as Submission).id, value as Submission["status"], { userId }, transaction),
  },
  { field: "job.status", rule: "job.manage" },
  { field: "job.priority", rule: "job.manage" },
  { field: "candidate.availability_status", rule: "candidate.edit" },
  {
    field: "placement.onboarding_status",
    rule: "placement.manage",
    valuesOf: (value) => withOnboardingStatus(value as Placement["onboarding_status"]),
  },
  { field: "client.status", rule: "client.manage" },
  { field: "client.priority", rule: "client.manage" },
  {
    field: "task.status",
    rule: "task.manage",
    valuesOf: (value) => withTaskStatus(value as Task["status"]),
  },
  { field: "task.priority", rule: "task.manage" },
  { field: "ticket.status", rule: "ticket.manage" },
  { field: "ticket.priority", rule: "ticket.manage" },
];

/** The value can be one of these. */
export const optionsOf = ({ field, options }: Changeable): readonly string[] =>
  options ?? findField(field.split(".")[0] as ModuleKey, field)?.options ?? [];

export const findChangeable = (path: string) => CHANGEABLE.find(({ field }) => field === path);
