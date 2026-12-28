import { DataTypes, Model, Optional, type ModelAttributes } from "sequelize";
import { sequelize } from "../config/database";
import type { AiProblem, FeatureKey, ModelKind, Price, ProviderKey } from "../ai/types";
import { Candidate } from "./Candidate";
import { Company } from "./Company";
import { Job } from "./Job";
import { User } from "./User";

/*
 * The AI of each company: its keys, which model does what, its limits, and what
 * it used. See ai/gateway.ts for how they work together.
 */

/* Functions, because Sequelize writes the name of the column into the definition that it is given. */
const id = () => ({ type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true });
const company = () => ({
  type: DataTypes.UUID,
  allowNull: false,
  references: { model: Company, key: "id" },
  onDelete: "CASCADE",
});
const person = () => ({
  type: DataTypes.UUID,
  allowNull: true,
  references: { model: User, key: "id" },
  onDelete: "SET NULL",
});
const needed = <Type>(type: Type) => ({ type, allowNull: false });
const optional = <Type>(type: Type) => ({ type, allowNull: true });

/** A company's key at one provider. The key itself never leaves the server again. */
export interface AiKeyAttributes {
  id: string;
  company_id: string;
  provider: ProviderKey;
  /** Encrypted, together with whose it is. See ai/keys.ts. */
  secret: string;
  /** Its last 4 characters. */
  hint: string;
  /** Why it didn't work the last time. Empty: it works. */
  problem?: AiProblem | null;
  problem_at?: Date | null;
  checked_at?: Date | null;
  /** When its provider was last asked for the list of models, also without an answer. */
  looked_at?: Date | null;
  used_at?: Date | null;
  added_by?: string | null;
  added_by_name?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

export class AiKey extends Model<AiKeyAttributes, Optional<AiKeyAttributes, "id">> {
  declare id: string;
  declare company_id: string;
  declare provider: ProviderKey;
  declare secret: string;
  declare hint: string;
  declare problem: AiProblem | null;
  declare problem_at: Date | null;
  declare checked_at: Date | null;
  declare looked_at: Date | null;
  declare used_at: Date | null;
  declare added_by: string | null;
  declare added_by_name: string | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

AiKey.init(
  {
    id: id(),
    company_id: company(),
    provider: needed(DataTypes.STRING(20)),
    secret: needed(DataTypes.TEXT),
    hint: needed(DataTypes.STRING(8)),
    problem: optional(DataTypes.STRING(30)),
    problem_at: optional(DataTypes.DATE),
    checked_at: optional(DataTypes.DATE),
    looked_at: optional(DataTypes.DATE),
    used_at: optional(DataTypes.DATE),
    added_by: person(),
    added_by_name: optional(DataTypes.STRING),
  },
  {
    sequelize,
    modelName: "AiKey",
    tableName: "ai_keys",
    indexes: [{ unique: true, fields: ["company_id", "provider"] }],
  },
);

/** A model that a provider offered to this company when it last looked. */
export interface AiModelAttributes {
  id: string;
  company_id: string;
  provider: ProviderKey;
  name: string;
  kind: ModelKind;
  label?: string | null;
  /** From the provider's list, or entered by a person. Empty: only the app's own list can know it. */
  price?: Price | null;
  /** The person who entered the price. Theirs counts before all others. */
  price_by?: string | null;
  /** Whether it was in the newest list. One that is gone can't be chosen any more. */
  is_offered: boolean;
  updated_at?: Date;
}

export class AiModel extends Model<AiModelAttributes, Optional<AiModelAttributes, "id">> {
  declare id: string;
  declare company_id: string;
  declare provider: ProviderKey;
  declare name: string;
  declare kind: ModelKind;
  declare label: string | null;
  declare price: Price | null;
  declare price_by: string | null;
  declare is_offered: boolean;
  declare readonly updated_at: Date;
}

AiModel.init(
  {
    id: id(),
    company_id: company(),
    provider: needed(DataTypes.STRING(20)),
    name: needed(DataTypes.STRING(120)),
    kind: needed(DataTypes.STRING(10)),
    label: optional(DataTypes.STRING(150)),
    price: optional(DataTypes.JSON),
    price_by: optional(DataTypes.STRING),
    is_offered: { ...needed(DataTypes.BOOLEAN), defaultValue: true },
  },
  {
    sequelize,
    modelName: "AiModel",
    tableName: "ai_models",
    createdAt: false,
    indexes: [{ unique: true, fields: ["company_id", "provider", "name"] }],
  },
);

/** Which model does one kind of work for a company, and how much of it. */
export interface AiChoiceAttributes {
  id: string;
  company_id: string;
  feature: FeatureKey;
  is_on: boolean;
  /** "google/gemini-3.5-flash-lite" */
  model: string;
  /** Asked when the first one can't answer. Nothing is ever asked instead without this. */
  backup?: string | null;
  /** How long one answer may be, in tokens. */
  longest_answer: number;
  /** For this work alone, in a month. Empty: only the limits of the company count. */
  month_tokens?: number | null;
  month_cost?: number | null;
  /** For AI agents: other models that whoever makes an agent may choose for it. */
  others: string[];
  updated_at?: Date;
}

export class AiChoice extends Model<AiChoiceAttributes, Optional<AiChoiceAttributes, "id" | "is_on" | "others">> {
  declare id: string;
  declare company_id: string;
  declare feature: FeatureKey;
  declare is_on: boolean;
  declare model: string;
  declare backup: string | null;
  declare longest_answer: number;
  declare month_tokens: number | null;
  declare month_cost: number | null;
  declare others: string[];
  declare readonly updated_at: Date;
}

AiChoice.init(
  {
    id: id(),
    company_id: company(),
    feature: needed(DataTypes.STRING(30)),
    is_on: { ...needed(DataTypes.BOOLEAN), defaultValue: true },
    model: needed(DataTypes.STRING(150)),
    backup: optional(DataTypes.STRING(150)),
    longest_answer: needed(DataTypes.INTEGER),
    month_tokens: optional(DataTypes.DOUBLE),
    month_cost: optional(DataTypes.DOUBLE),
    others: { ...needed(DataTypes.JSON), defaultValue: [] },
  },
  {
    sequelize,
    modelName: "AiChoice",
    tableName: "ai_choices",
    createdAt: false,
    indexes: [{ unique: true, fields: ["company_id", "feature"] }],
  },
);

/** How much AI a company uses at most. An empty limit is none. */
export interface AiLimits {
  month_tokens: number | null;
  month_cost: number | null;
  day_tokens: number | null;
  day_cost: number | null;
  /** For each person, in a day. */
  person_tokens: number | null;
  person_cost: number | null;
}

/** The limits that got close or stopped someone, each in its month ("2026-12") or on its day. See ai/limitWatch.ts. */
export type Fullness = Record<string, { period: string; state: "close" | "reached" }>;

export interface AiSettingsAttributes extends AiLimits {
  company_id: string;
  /** What does all the work with texts that has no model of its own. Empty: nobody has chosen it yet. */
  default_model?: string | null;
  default_backup?: string | null;
  fullness?: Fullness | null;
  updated_at?: Date;
}

export class AiSettings extends Model<AiSettingsAttributes, Partial<AiSettingsAttributes>> implements AiLimits {
  declare company_id: string;
  declare month_tokens: number | null;
  declare month_cost: number | null;
  declare day_tokens: number | null;
  declare day_cost: number | null;
  declare person_tokens: number | null;
  declare person_cost: number | null;
  declare default_model: string | null;
  declare default_backup: string | null;
  declare fullness: Fullness | null;
  declare readonly updated_at: Date;
}

AiSettings.init(
  {
    company_id: { ...company(), primaryKey: true },
    month_tokens: optional(DataTypes.DOUBLE),
    month_cost: optional(DataTypes.DOUBLE),
    day_tokens: optional(DataTypes.DOUBLE),
    day_cost: optional(DataTypes.DOUBLE),
    person_tokens: optional(DataTypes.DOUBLE),
    person_cost: optional(DataTypes.DOUBLE),
    default_model: optional(DataTypes.STRING(150)),
    default_backup: optional(DataTypes.STRING(150)),
    fullness: optional(DataTypes.JSON),
  },
  { sequelize, modelName: "AiSettings", tableName: "ai_settings", createdAt: false },
);

/**
 * One question to a provider. It is written before the question goes out, with
 * the most it can use, so that many at once can't pass a limit together. The
 * real numbers replace that when the answer is there. No texts and no names.
 */
export interface AiUsageAttributes {
  id: string;
  company_id: string;
  user_id?: string | null;
  feature: FeatureKey;
  /** With the provider in front, like in a choice. */
  model: string;
  /** Whether it went out with the key of whoever runs the app. */
  with_our_key: boolean;
  status: "running" | "done" | "failed";
  problem?: AiProblem | null;
  input_tokens: number;
  output_tokens: number;
  /** In dollars, by the prices of the provider. */
  cost: number;
  /** The provider gave no numbers, so these are the most it can have been. */
  is_estimate: boolean;
  ms?: number | null;
  /** The day it was for the company: "2026-12-26". */
  day: string;
  created_at?: Date;
}

export class AiUsage extends Model<AiUsageAttributes, Optional<AiUsageAttributes, "id" | "is_estimate">> {
  declare id: string;
  declare company_id: string;
  declare user_id: string | null;
  declare feature: FeatureKey;
  declare model: string;
  declare with_our_key: boolean;
  declare status: "running" | "done" | "failed";
  declare problem: AiProblem | null;
  declare input_tokens: number;
  declare output_tokens: number;
  declare cost: number;
  declare is_estimate: boolean;
  declare ms: number | null;
  declare day: string;
  declare readonly created_at: Date;
}

AiUsage.init(
  {
    id: id(),
    company_id: company(),
    user_id: person(),
    feature: needed(DataTypes.STRING(30)),
    model: needed(DataTypes.STRING(150)),
    with_our_key: { ...needed(DataTypes.BOOLEAN), defaultValue: false },
    status: { ...needed(DataTypes.STRING(10)), defaultValue: "running" },
    problem: optional(DataTypes.STRING(30)),
    input_tokens: { ...needed(DataTypes.INTEGER), defaultValue: 0 },
    output_tokens: { ...needed(DataTypes.INTEGER), defaultValue: 0 },
    cost: { ...needed(DataTypes.DOUBLE), defaultValue: 0 },
    is_estimate: { ...needed(DataTypes.BOOLEAN), defaultValue: false },
    ms: optional(DataTypes.INTEGER),
    day: needed(DataTypes.STRING(10)),
  },
  {
    sequelize,
    modelName: "AiUsage",
    tableName: "ai_usage",
    updatedAt: false,
    indexes: [{ fields: ["company_id", "day"] }],
  },
);

/** What was changed about the AI of a company, and by whom. Never a key. */
export interface AiChangeAttributes {
  id: string;
  company_id: string;
  actor_id?: string | null;
  actor_name: string;
  text: string;
  created_at?: Date;
}

export class AiChange extends Model<AiChangeAttributes, Optional<AiChangeAttributes, "id">> {
  declare id: string;
  declare company_id: string;
  declare actor_id: string | null;
  declare actor_name: string;
  declare text: string;
  declare readonly created_at: Date;
}

AiChange.init(
  {
    id: id(),
    company_id: company(),
    actor_id: person(),
    actor_name: needed(DataTypes.STRING),
    text: needed(DataTypes.STRING(500)),
  },
  {
    sequelize,
    modelName: "AiChange",
    tableName: "ai_changes",
    updatedAt: false,
    indexes: [{ fields: ["company_id", "created_at"] }],
  },
);

/**
 * What a record is about, as numbers that can be compared. Those of two models
 * can't, so a record has one for each model that some company searches with.
 */
export interface SearchVectorAttributes {
  record_id: string;
  model: string;
  embedding: number[];
  /** Of the text it was made from. Empty when that isn't known. */
  text_hash?: string | null;
  /** When the text was last compared with the record. */
  checked_at: Date;
}

export class SearchVector extends Model<SearchVectorAttributes> {
  declare record_id: string;
  declare model: string;
  declare embedding: number[];
  declare text_hash: string | null;
  declare checked_at: Date;
}
export class CandidateVector extends SearchVector {}
export class JobVector extends SearchVector {}

const vectorColumns = (
  record: typeof Candidate | typeof Job,
): ModelAttributes<SearchVector, SearchVectorAttributes> => ({
  record_id: { type: DataTypes.UUID, primaryKey: true, references: { model: record, key: "id" }, onDelete: "CASCADE" },
  model: { type: DataTypes.STRING(150), primaryKey: true },
  embedding: needed(DataTypes.JSON),
  text_hash: optional(DataTypes.STRING(64)),
  checked_at: needed(DataTypes.DATE),
});

const vectorOptions = { sequelize, timestamps: false };
CandidateVector.init(vectorColumns(Candidate), {
  ...vectorOptions,
  modelName: "CandidateVector",
  tableName: "candidate_vectors",
});
JobVector.init(vectorColumns(Job), { ...vectorOptions, modelName: "JobVector", tableName: "job_vectors" });
