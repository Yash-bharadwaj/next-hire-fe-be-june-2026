import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import type {
  Action,
  ActionKind,
  ActionRequest,
  AnyContent,
  AutomationContext,
  Condition,
  Operation,
  RecordedChanges,
  RunProblem,
  SignIn,
  StepAttempt,
  Timing,
} from "../automations/types";
import { openAddress, sealAddress } from "../automations/secrets";
import { User } from "./User";

/*
 * The tables of event automation. How they work together is described in
 * automations/engine.ts.
 *
 * Statuses are plain text here, checked in the code: adding one to a Postgres
 * enum needs a database change that can't run inside a transaction.
 */

const id = { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true };
const owner = {
  type: DataTypes.UUID,
  allowNull: false,
  references: { model: User, key: "id" },
  onDelete: "CASCADE",
};

const version = { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 };

/** Where an event came from: a change in the app, a moment that came, someone who tried an automation, or data that another system sent. */
export type EventSource = "app" | "time" | "test" | "incoming";

/** Something that happened to a record. A change in the app is saved together with its event. */
export interface AutomationEventAttributes {
  id: string;
  /** Its name for people. Given when the engine takes it up, so that saving a record never waits for it. */
  number?: number | null;
  source: EventSource;
  /** The event in the catalogue that says best what happened. Never one that somebody defined, unless it is a test. */
  event_type?: string | null;
  record_label?: string | null;
  module: string;
  /** "timed": it only became time for the record. */
  action: "created" | "updated" | "deleted" | "timed";
  record_id: string;
  /** What changed, as `{ status: { from, to } }`. Empty for a new or deleted record. */
  changes: RecordedChanges;
  /** The record's own fields right after the change. */
  snapshot: Record<string, unknown>;
  actor_id?: string | null;
  /** The automations that led to it, one after the other. None of them starts again because of it. */
  chain?: string[] | null;
  /** Only for a deletion: who could see the record, because later nobody can check. */
  visible_to?: string[] | null;
  status: "new" | "done";
  locked_until?: Date | null;
  created_at?: Date;
}

export class AutomationEvent extends Model<
  AutomationEventAttributes,
  Optional<AutomationEventAttributes, "id" | "status" | "source">
> {
  declare id: string;
  declare number: number | null;
  declare source: EventSource;
  declare event_type: string | null;
  declare record_label: string | null;
  declare module: string;
  declare action: AutomationEventAttributes["action"];
  declare record_id: string;
  declare changes: RecordedChanges;
  declare snapshot: Record<string, unknown>;
  declare actor_id: string | null;
  declare chain: string[] | null;
  declare visible_to: string[] | null;
  declare status: AutomationEventAttributes["status"];
  declare locked_until: Date | null;
  declare readonly created_at: Date;

  // Associations
  declare runs?: AutomationRun[];
}

AutomationEvent.init(
  {
    id,
    number: { type: DataTypes.INTEGER, allowNull: true },
    source: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "app" },
    event_type: { type: DataTypes.STRING(80), allowNull: true },
    record_label: { type: DataTypes.STRING, allowNull: true },
    module: { type: DataTypes.STRING(40), allowNull: false },
    action: { type: DataTypes.STRING(20), allowNull: false },
    record_id: { type: DataTypes.UUID, allowNull: false },
    changes: { type: DataTypes.JSON, allowNull: false },
    snapshot: { type: DataTypes.JSON, allowNull: false },
    actor_id: { type: DataTypes.UUID, allowNull: true },
    chain: { type: DataTypes.JSON, allowNull: true },
    visible_to: { type: DataTypes.JSON, allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "new" },
    locked_until: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "AutomationEvent",
    tableName: "automation_events",
    updatedAt: false,
    indexes: [
      { fields: ["status", "created_at"] },
      { fields: ["record_id"] },
      { unique: true, fields: ["number"] },
      { fields: ["actor_id", "created_at"] },
    ],
  },
);

/** The last number given to an event and to an output. */
export class AutomationCounter extends Model<{ name: string; value: number }> {
  declare name: "event" | "output";
  declare value: number;
}

AutomationCounter.init(
  {
    name: { type: DataTypes.STRING(20), primaryKey: true },
    value: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { sequelize, modelName: "AutomationCounter", tableName: "automation_counters", timestamps: false },
);

/** An event someone defined themselves: a field that changes, optionally from or to one value. */
export interface AutomationEventTypeAttributes {
  id: string;
  created_by: string;
  name: string;
  module: string;
  field: string;
  from_value?: string | null;
  to_value?: string | null;
  created_at?: Date;
}

export class AutomationEventType extends Model<
  AutomationEventTypeAttributes,
  Optional<AutomationEventTypeAttributes, "id">
> {
  declare id: string;
  declare created_by: string;
  declare name: string;
  declare module: string;
  declare field: string;
  declare from_value: string | null;
  declare to_value: string | null;
  declare readonly created_at: Date;
}

AutomationEventType.init(
  {
    id,
    created_by: owner,
    name: { type: DataTypes.STRING(120), allowNull: false },
    module: { type: DataTypes.STRING(40), allowNull: false },
    field: { type: DataTypes.STRING(80), allowNull: false },
    from_value: { type: DataTypes.STRING(500), allowNull: true },
    to_value: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    modelName: "AutomationEventType",
    tableName: "automation_event_types",
    updatedAt: false,
    indexes: [{ fields: ["created_by"] }, { fields: ["module"] }],
  },
);

/** Where webhooks go: an address with its secrets. Several automations can use one. */
export interface AutomationConnectionAttributes {
  id: string;
  created_by: string;
  /** The key of what it connects to. See integrations.ts. */
  integration: string;
  name: string;
  /** Stored encrypted, because it is often all that someone needs to send there. Read and set as plain text. */
  url: string;
  /** Encrypted, like `secret`. Neither is ever sent to the app again. */
  signing_secret: string;
  /** How the system knows us. Empty: it doesn't ask. */
  sign_in?: SignIn | null;
  /** The key or password that belongs to it. */
  secret?: string | null;
  /** What can be done there. Empty for a ready-made integration, which has them in integrations.ts. */
  operations?: Operation[] | null;
  /** How often it went wrong since it last worked, and since when. See connectionHealth.ts. */
  failures: number;
  failing_since?: Date | null;
  /** While this is set nothing is sent, and what should be waits. */
  paused_at?: Date | null;
  paused_by?: RunProblem | null;
  last_test?: Omit<StepAttempt, "answer"> | null;
  created_at?: Date;
  updated_at?: Date;
}

export class AutomationConnection extends Model<
  AutomationConnectionAttributes,
  Optional<AutomationConnectionAttributes, "id" | "integration" | "failures">
> {
  declare id: string;
  declare created_by: string;
  declare integration: string;
  declare name: string;
  declare url: string;
  declare signing_secret: string;
  declare sign_in: SignIn | null;
  declare secret: string | null;
  declare operations: Operation[] | null;
  declare failures: number;
  declare failing_since: Date | null;
  declare paused_at: Date | null;
  declare paused_by: RunProblem | null;
  declare last_test: Omit<StepAttempt, "answer"> | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;

  /** Leaves out the secrets, whichever route sends this. */
  public toJSON() {
    const { signing_secret: _signing, secret, ...rest } = this.get({ plain: true });
    return { ...rest, has_secret: !!secret };
  }
}

AutomationConnection.init(
  {
    id,
    created_by: owner,
    integration: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "webhook" },
    name: { type: DataTypes.STRING(120), allowNull: false },
    url: {
      type: DataTypes.TEXT,
      allowNull: false,
      get() {
        const stored = this.getDataValue("url");
        // Left out of what was loaded.
        return stored && openAddress(stored);
      },
      set(address: string) {
        this.setDataValue("url", sealAddress(address));
      },
    },
    signing_secret: { type: DataTypes.TEXT, allowNull: false },
    sign_in: { type: DataTypes.JSON, allowNull: true },
    // The name of the column is from when a key in a header was the only way to sign in.
    secret: { type: DataTypes.TEXT, allowNull: true, field: "auth_header_value" },
    operations: { type: DataTypes.JSON, allowNull: true },
    failures: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    failing_since: { type: DataTypes.DATE, allowNull: true },
    paused_at: { type: DataTypes.DATE, allowNull: true },
    paused_by: { type: DataTypes.JSON, allowNull: true },
    last_test: { type: DataTypes.JSON, allowNull: true },
  },
  {
    sequelize,
    modelName: "AutomationConnection",
    tableName: "automation_connections",
    indexes: [{ fields: ["created_by"] }],
  },
);

export const TEMPLATE_KINDS = ["email", "document", "mapping", "import", "agent"] as const;

/** Written once and used for a record each time: an email, a document, the names a receiver expects, or an AI agent. */
export interface AutomationTemplateAttributes {
  id: string;
  created_by: string;
  kind: (typeof TEMPLATE_KINDS)[number];
  name: string;
  /** What the record is about whose details fill it, such as "interview". */
  module: string;
  /** The subject of an email or the title of a document. Empty for a mapping. */
  title: string;
  content: AnyContent;
  /** One that is off can't be chosen any more. */
  is_active: boolean;
  version: number;
  created_at?: Date;
  updated_at?: Date;
}

export class AutomationTemplate extends Model<
  AutomationTemplateAttributes,
  Optional<AutomationTemplateAttributes, "id" | "is_active" | "version">
> {
  declare id: string;
  declare created_by: string;
  declare kind: AutomationTemplateAttributes["kind"];
  declare name: string;
  declare module: string;
  declare title: string;
  declare content: AnyContent;
  declare is_active: boolean;
  declare version: number;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

AutomationTemplate.init(
  {
    id,
    created_by: owner,
    kind: { type: DataTypes.STRING(20), allowNull: false },
    name: { type: DataTypes.STRING(120), allowNull: false },
    module: { type: DataTypes.STRING(40), allowNull: false },
    title: { type: DataTypes.STRING(250), allowNull: false, defaultValue: "" },
    content: { type: DataTypes.JSON, allowNull: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    version,
  },
  {
    sequelize,
    modelName: "AutomationTemplate",
    tableName: "automation_templates",
    indexes: [{ fields: ["created_by"] }],
  },
);

/** Remembers which record of ours came from which one of theirs, so that a later file changes it instead of adding it again. */
interface ImportedRecordAttributes {
  id: string;
  template_id: string;
  /** What tells their records apart, in small letters. */
  their_key: string;
  record_id: string;
  /** What the last file said, to tell what somebody changed here since. Empty for the ones from before this was kept. */
  brought_in?: Record<string, unknown> | null;
}

export class ImportedRecord extends Model<ImportedRecordAttributes, Optional<ImportedRecordAttributes, "id">> {
  declare id: string;
  declare template_id: string;
  declare their_key: string;
  declare record_id: string;
  declare brought_in: Record<string, unknown> | null;
}

ImportedRecord.init(
  {
    id,
    template_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: AutomationTemplate, key: "id" },
      onDelete: "CASCADE",
    },
    their_key: { type: DataTypes.STRING(250), allowNull: false },
    record_id: { type: DataTypes.UUID, allowNull: false },
    brought_in: { type: DataTypes.JSON, allowNull: true },
  },
  {
    sequelize,
    modelName: "ImportedRecord",
    tableName: "imported_records",
    indexes: [{ unique: true, fields: ["template_id", "their_key"] }],
  },
);

/** What is asked of a connected system again and again, to take in what it answers. */
export interface FetchPlan {
  connection_id: string;
  operation: string;
  values: Record<string, string>;
  /** Minutes from one time to the next. */
  every: number;
}

/** How the newest one went. */
export interface FetchResult {
  at: string;
  /** When the newest one that worked began. The next one can ask for what is newer. */
  worked_at?: string;
  problem?: RunProblem;
  added: number;
  updated: number;
  unchanged: number;
}

/** How another system's data gets into an incoming mapping: sent to an address of ours, or fetched by us. */
export interface IncomingAddressAttributes {
  id: string;
  template_id: string;
  created_by: string;
  /** The secret end of the address: encrypted to show it to its owner, and hashed to find it. */
  key: string;
  key_hash: string;
  /** Whether others can send to the address. */
  is_active: boolean;
  fetch?: FetchPlan | null;
  /** Empty when nothing is fetched by itself. */
  next_fetch_at?: Date | null;
  last_fetch?: FetchResult | null;
}

export class IncomingAddress extends Model<IncomingAddressAttributes, Optional<IncomingAddressAttributes, "id">> {
  declare id: string;
  declare template_id: string;
  declare created_by: string;
  declare key: string;
  declare key_hash: string;
  declare is_active: boolean;
  declare fetch: FetchPlan | null;
  declare next_fetch_at: Date | null;
  declare last_fetch: FetchResult | null;

  // Associations
  declare template?: AutomationTemplate;
}

IncomingAddress.init(
  {
    id,
    template_id: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
      references: { model: AutomationTemplate, key: "id" },
      onDelete: "CASCADE",
    },
    created_by: owner,
    key: { type: DataTypes.TEXT, allowNull: false },
    key_hash: { type: DataTypes.STRING(64), allowNull: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    fetch: { type: DataTypes.JSON, allowNull: true },
    next_fetch_at: { type: DataTypes.DATE, allowNull: true },
    last_fetch: { type: DataTypes.JSON, allowNull: true },
  },
  {
    sequelize,
    modelName: "IncomingAddress",
    tableName: "incoming_addresses",
    indexes: [{ unique: true, fields: ["key_hash"] }],
  },
);

/**
 * An address without a mapping yet. Its first message is kept, so that the
 * person can link its fields. The mapping made of it takes the address over.
 */
export interface FirstMessageAttributes {
  id: string;
  /** Everyone has one at a time. */
  created_by: string;
  key: string;
  key_hash: string;
  /** The message as it came, in JSON. Empty until then. */
  text?: string | null;
  created_at?: Date;
}

export class FirstMessage extends Model<FirstMessageAttributes, Optional<FirstMessageAttributes, "id">> {
  declare id: string;
  declare created_by: string;
  declare key: string;
  declare key_hash: string;
  declare text: string | null;
  declare readonly created_at: Date;
}

FirstMessage.init(
  {
    id,
    created_by: { ...owner, unique: true },
    key: { type: DataTypes.TEXT, allowNull: false },
    key_hash: { type: DataTypes.STRING(64), allowNull: false },
    text: { type: DataTypes.TEXT, allowNull: true },
  },
  {
    sequelize,
    modelName: "FirstMessage",
    tableName: "first_messages",
    indexes: [{ unique: true, fields: ["key_hash"] }],
  },
);

/** One message that arrived at such an address, and what became of it. */
export interface IncomingMessageAttributes {
  id: string;
  address_id: string;
  /** The sender's own number for it. The same one again is not taken in twice. */
  sender_id?: string | null;
  added: number;
  updated: number;
  unchanged: number;
  problems: { record: number; label: string; text: string }[];
  /** Empty while it is taken in, and when the server stopped in the middle of it. */
  finished_at?: Date | null;
  created_at?: Date;
}

export class IncomingMessage extends Model<IncomingMessageAttributes, Optional<IncomingMessageAttributes, "id">> {
  declare id: string;
  declare address_id: string;
  declare sender_id: string | null;
  declare added: number;
  declare updated: number;
  declare unchanged: number;
  declare problems: IncomingMessageAttributes["problems"];
  declare finished_at: Date | null;
  declare readonly created_at: Date;
}

IncomingMessage.init(
  {
    id,
    address_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: IncomingAddress, key: "id" },
      onDelete: "CASCADE",
    },
    sender_id: { type: DataTypes.STRING(200), allowNull: true },
    added: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    updated: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    unchanged: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    problems: { type: DataTypes.JSON, allowNull: false },
    finished_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "IncomingMessage",
    tableName: "incoming_messages",
    updatedAt: false,
    indexes: [{ fields: ["address_id", "created_at"] }, { unique: true, fields: ["address_id", "sender_id"] }],
  },
);

/** "When this happens, if these conditions are met, then do these actions." */
export interface AutomationAttributes {
  id: string;
  created_by: string;
  name: string;
  event_type: string;
  /** Only for an event that is about time. */
  timing?: Timing | null;
  /** Whether every condition has to be met, or one of them. */
  match: "all" | "any";
  conditions: Condition[];
  actions: Action[];
  /** Where the owner is, such as "Asia/Kolkata", for the dates and times in texts. */
  time_zone?: string | null;
  /**
   * The agent that it lets start by itself. It is changed there, and rests while
   * the agent is off. See automations/agentTriggers.ts.
   */
  agent_id?: string | null;
  is_active: boolean;
  /** Events from before this moment don't start it. */
  active_since?: Date | null;
  version: number;
  /** Colleagues can take a copy. See automations/sharing.ts. */
  is_shared: boolean;
  /** The colleague's automation that this is a copy of, and which version of it. */
  copied_from?: string | null;
  copied_version?: number | null;
  created_at?: Date;
  updated_at?: Date;
}

export class Automation extends Model<
  AutomationAttributes,
  Optional<AutomationAttributes, "id" | "version" | "is_shared">
> {
  declare id: string;
  declare created_by: string;
  declare name: string;
  declare event_type: string;
  declare timing: Timing | null;
  declare match: AutomationAttributes["match"];
  declare conditions: Condition[];
  declare actions: Action[];
  declare time_zone: string | null;
  declare agent_id: string | null;
  declare is_active: boolean;
  declare active_since: Date | null;
  declare version: number;
  declare is_shared: boolean;
  declare copied_from: string | null;
  declare copied_version: number | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;

  // Associations
  declare agent?: AutomationTemplate | null;
}

Automation.init(
  {
    id,
    created_by: owner,
    name: { type: DataTypes.STRING(120), allowNull: false },
    event_type: { type: DataTypes.STRING(80), allowNull: false },
    timing: { type: DataTypes.JSON, allowNull: true },
    match: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "all" },
    conditions: { type: DataTypes.JSON, allowNull: false },
    actions: { type: DataTypes.JSON, allowNull: false },
    time_zone: { type: DataTypes.STRING(64), allowNull: true },
    agent_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AutomationTemplate, key: "id" },
      onDelete: "CASCADE",
    },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    active_since: { type: DataTypes.DATE, allowNull: true },
    version,
    is_shared: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    copied_from: { type: DataTypes.UUID, allowNull: true },
    copied_version: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    sequelize,
    modelName: "Automation",
    tableName: "automations",
    indexes: [
      { fields: ["created_by"] },
      { fields: ["event_type", "is_active"] },
      { unique: true, fields: ["agent_id"] },
    ],
  },
);

/** One change of an automation or template: who made it, when, and how it was afterwards. */
export interface VersionAttributes {
  id: string;
  item_kind: "automation" | "template";
  item_id: string;
  number: number;
  what: "created" | "changed" | "turned_on" | "turned_off";
  /** Which parts changed, such as "conditions". */
  parts: string[];
  content: Record<string, unknown>;
  /** Empty when nobody knows, or when the account is gone. */
  changed_by?: string | null;
  created_at?: Date;
}

export class AutomationVersion extends Model<VersionAttributes, Optional<VersionAttributes, "id">> {
  declare id: string;
  declare item_kind: VersionAttributes["item_kind"];
  declare item_id: string;
  declare number: number;
  declare what: VersionAttributes["what"];
  declare parts: string[];
  declare content: Record<string, unknown>;
  declare changed_by: string | null;
  declare readonly created_at: Date;
}

const maybeOwner = { ...owner, allowNull: true, onDelete: "SET NULL" };

AutomationVersion.init(
  {
    id,
    item_kind: { type: DataTypes.STRING(20), allowNull: false },
    item_id: { type: DataTypes.UUID, allowNull: false },
    number: { type: DataTypes.INTEGER, allowNull: false },
    what: { type: DataTypes.STRING(20), allowNull: false },
    parts: { type: DataTypes.JSON, allowNull: false },
    content: { type: DataTypes.JSON, allowNull: false },
    changed_by: maybeOwner,
  },
  {
    sequelize,
    modelName: "AutomationVersion",
    tableName: "automation_versions",
    updatedAt: false,
    indexes: [{ fields: ["item_id", "created_at"] }],
  },
);

/** A logo for templates. It never changes, and stays when its owner leaves, because copies can use it. */
export interface PictureAttributes {
  id: string;
  created_by?: string | null;
  /** A JPEG in base64. */
  data: string;
  hash: string;
  width: number;
  height: number;
  created_at?: Date;
}

export class AutomationPicture extends Model<PictureAttributes, Optional<PictureAttributes, "id">> {
  declare id: string;
  declare created_by: string | null;
  declare data: string;
  declare hash: string;
  declare width: number;
  declare height: number;
  declare readonly created_at: Date;
}

AutomationPicture.init(
  {
    id,
    created_by: maybeOwner,
    data: { type: DataTypes.TEXT, allowNull: false },
    hash: { type: DataTypes.STRING(64), allowNull: false },
    width: { type: DataTypes.INTEGER, allowNull: false },
    height: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "AutomationPicture",
    tableName: "automation_pictures",
    updatedAt: false,
    indexes: [{ unique: true, fields: ["created_by", "hash"] }],
  },
);

export const RUN_STATUSES = ["waiting", "retrying", "to_approve", "done", "failed", "skipped", "not_met"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** One event going through one automation. */
export interface AutomationRunAttributes {
  id: string;
  automation_id: string;
  /** Empty only for runs from before every start had an event. */
  event_id?: string | null;
  event_type: string;
  record_id: string;
  record_label: string;
  is_test: boolean;
  status: RunStatus;
  /** The data the conditions looked at and the actions send from. */
  context: AutomationContext;
  /** Each condition with what it found, to show why a run stopped. */
  checks: { condition: Condition; actual: unknown; met: boolean }[];
  finished_at?: Date | null;
  created_at?: Date;
}

export class AutomationRun extends Model<AutomationRunAttributes, Optional<AutomationRunAttributes, "id">> {
  declare id: string;
  declare automation_id: string;
  declare event_id: string | null;
  declare event_type: string;
  declare record_id: string;
  declare record_label: string;
  declare is_test: boolean;
  declare status: RunStatus;
  declare context: AutomationContext;
  declare checks: AutomationRunAttributes["checks"];
  declare finished_at: Date | null;
  declare readonly created_at: Date;

  // Associations
  declare automation?: Automation;
  declare event?: AutomationEvent | null;
  declare steps?: AutomationStep[];
}

AutomationRun.init(
  {
    id,
    automation_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Automation, key: "id" },
      onDelete: "CASCADE",
    },
    event_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AutomationEvent, key: "id" },
      onDelete: "CASCADE",
    },
    event_type: { type: DataTypes.STRING(80), allowNull: false },
    record_id: { type: DataTypes.UUID, allowNull: false },
    record_label: { type: DataTypes.STRING, allowNull: false },
    is_test: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    status: { type: DataTypes.STRING(20), allowNull: false },
    context: { type: DataTypes.JSON, allowNull: false },
    checks: { type: DataTypes.JSON, allowNull: false },
    finished_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "AutomationRun",
    tableName: "automation_runs",
    updatedAt: false,
    indexes: [
      // The same event can't start an automation twice.
      { unique: true, fields: ["automation_id", "event_id"] },
      { fields: ["automation_id", "created_at"] },
      { fields: ["record_id"] },
      { fields: ["event_id"] },
    ],
  },
);

/** "to_approve": waits for a person. "skipped": not done on purpose. */
export type StepStatus = "waiting" | "retrying" | "to_approve" | "done" | "failed" | "skipped";

/** One action of a run, with every attempt to do it. People see it as an output. */
export interface AutomationStepAttributes {
  id: string;
  /** Its name for people. */
  number?: number | null;
  run_id: string;
  position: number;
  kind: ActionKind;
  action: Action;
  /** The names of the person or connection it goes to and of its template, as they were at the time. */
  receiver?: string | null;
  template?: string | null;
  status: StepStatus;
  /** What was sent or made. A webhook sends exactly this again on every attempt. */
  request?: ActionRequest | null;
  attempts: StepAttempt[];
  /** Attempts since the start, or since someone pressed Retry. Decides how long to wait. */
  tries: number;
  problem?: RunProblem | null;
  /** Empty while it waits for a person, or for the answer to an action before it. */
  next_attempt_at?: Date | null;
  /** When a person said yes to what is in `request`. */
  approved_at?: Date | null;
  locked_until?: Date | null;
  finished_at?: Date | null;
  created_at?: Date;
}

export class AutomationStep extends Model<
  AutomationStepAttributes,
  Optional<AutomationStepAttributes, "id" | "tries">
> {
  declare id: string;
  declare number: number | null;
  declare run_id: string;
  declare position: number;
  declare kind: ActionKind;
  declare action: Action;
  declare receiver: string | null;
  declare template: string | null;
  declare status: StepStatus;
  declare request: ActionRequest | null;
  declare attempts: StepAttempt[];
  declare tries: number;
  declare problem: RunProblem | null;
  declare next_attempt_at: Date | null;
  declare approved_at: Date | null;
  declare locked_until: Date | null;
  declare finished_at: Date | null;
  declare readonly created_at: Date;

  // Associations
  declare run?: AutomationRun;
}

AutomationStep.init(
  {
    id,
    number: { type: DataTypes.INTEGER, allowNull: true },
    run_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: AutomationRun, key: "id" },
      onDelete: "CASCADE",
    },
    position: { type: DataTypes.INTEGER, allowNull: false },
    kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "webhook" },
    action: { type: DataTypes.JSON, allowNull: false },
    receiver: { type: DataTypes.STRING, allowNull: true },
    template: { type: DataTypes.STRING, allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false },
    request: { type: DataTypes.JSON, allowNull: true },
    attempts: { type: DataTypes.JSON, allowNull: false },
    tries: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    problem: { type: DataTypes.JSON, allowNull: true },
    next_attempt_at: { type: DataTypes.DATE, allowNull: true },
    approved_at: { type: DataTypes.DATE, allowNull: true },
    locked_until: { type: DataTypes.DATE, allowNull: true },
    finished_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "AutomationStep",
    tableName: "automation_steps",
    updatedAt: false,
    indexes: [{ fields: ["run_id"] }, { fields: ["status", "next_attempt_at"] }, { unique: true, fields: ["number"] }],
  },
);

/**
 * Remembers that an automation has handled a moment, such as one day before one
 * interview, so that it does so once. An interview that moves is a new moment.
 */
export interface AutomationTimerAttributes {
  id: string;
  automation_id: string;
  event_type: string;
  record_id: string;
  /** The date the timing counts from. */
  moment: Date;
  /** While the owner may not see the record: when to look again. */
  look_again_at?: Date | null;
  /** From here on the moment can't come up any more, so this can be removed. */
  expires_at: Date;
}

export class AutomationTimer extends Model<AutomationTimerAttributes, Optional<AutomationTimerAttributes, "id">> {
  declare id: string;
  declare automation_id: string;
  declare event_type: string;
  declare record_id: string;
  declare moment: Date;
  declare look_again_at: Date | null;
  declare expires_at: Date;
}

AutomationTimer.init(
  {
    id,
    automation_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Automation, key: "id" },
      onDelete: "CASCADE",
    },
    event_type: { type: DataTypes.STRING(80), allowNull: false },
    record_id: { type: DataTypes.UUID, allowNull: false },
    moment: { type: DataTypes.DATE, allowNull: false },
    look_again_at: { type: DataTypes.DATE, allowNull: true },
    expires_at: { type: DataTypes.DATE, allowNull: false },
  },
  {
    sequelize,
    modelName: "AutomationTimer",
    tableName: "automation_timers",
    timestamps: false,
    indexes: [
      { unique: true, fields: ["automation_id", "event_type", "record_id", "moment"] },
      { fields: ["expires_at"] },
    ],
  },
);
