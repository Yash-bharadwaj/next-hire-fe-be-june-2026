import type { IncludeOptions as SequelizeInclude } from "sequelize";

/** Conditions built up step by step before they go into a query's `where`. */
export type Conditions = Record<string | symbol, unknown>;

/** One include of a query, also built up step by step. */
export type IncludeOptions = SequelizeInclude & Conditions;

/** A note in a record's `notes_history`. Old entries have only `note`, `by` and `at`. */
export interface StoredNote {
  id?: string;
  title?: string;
  content?: string;
  note?: string;
  category?: string;
  isPrivate?: boolean;
  tags?: string[];
  author?: string;
  by?: string;
  at?: string | Date;
  edited_at?: string;
}

/** A file in a record's `attachments`. Old entries have only `url`, `name`, `by` and `at`. */
export interface StoredAttachment {
  id?: string;
  url: string;
  name?: string;
  document_type?: string;
  size?: number;
  valid_from?: string;
  valid_to?: string;
  by?: string;
  at?: string;
}

/** One change of a submission's status. */
export interface StatusChange {
  from?: string;
  to?: string;
  status?: string;
  by?: string;
  at?: string;
  [detail: string]: unknown;
}

/** A row of a query that groups and counts: the columns grouped by, and the count. */
export type CountRow<Column extends string = never> = Record<Column, string> & { count: number | string };
