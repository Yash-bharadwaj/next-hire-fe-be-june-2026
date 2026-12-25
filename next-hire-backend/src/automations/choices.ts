import type { AutomationAttributes, AutomationTemplateAttributes, EventSource } from "../models/Automation";
import type { ModuleKey } from "./catalogue";
import { CHANGES } from "./mappings/changes";
import type { Action, AgentAnswer, Block, Paper, TaskAction, Timing } from "./types";

type Choices<Key extends string> = { key: Key; label: string; description?: string }[];

/**
 * What the menus of the editors offer besides events and fields. The app shows
 * exactly these, so a new kind is added here and in the code that does it.
 */
export const CHOICES = {
  matches: [
    { key: "all", label: "All of these are true" },
    { key: "any", label: "At least one of these is true" },
  ] satisfies Choices<AutomationAttributes["match"]>,
  /** `minutes`: about how long a person takes to do it by hand, for the work that automations save. */
  actions: [
    { key: "email", label: "Send an email", minutes: 5 },
    { key: "task", label: "Create a task", minutes: 2 },
    { key: "notice", label: "Notify a person", minutes: 1 },
    { key: "change", label: "Change a record", minutes: 1 },
    { key: "document", label: "Make a document", minutes: 10 },
    { key: "webhook", label: "Send a webhook", minutes: 5 },
    { key: "call", label: "Use an integration", minutes: 3 },
    { key: "agent", label: "Start an AI agent", minutes: 10 },
  ] satisfies (Choices<Action["kind"]>[number] & { minutes: number })[],
  /** What an action makes, for the lists of outputs. */
  formats: [
    { key: "email", label: "Email" },
    { key: "task", label: "Task" },
    { key: "notice", label: "Message" },
    { key: "change", label: "Change" },
    { key: "document", label: "PDF" },
    { key: "webhook", label: "JSON" },
    { key: "call", label: "Integration" },
    { key: "agent", label: "AI answer" },
  ] satisfies Choices<Action["kind"]>,
  sources: [
    { key: "app", label: "In the app" },
    { key: "time", label: "Time" },
    { key: "incoming", label: "Another system" },
    { key: "test", label: "Manual" },
  ] satisfies Choices<EventSource>,
  units: [
    { key: "minutes", label: "minutes" },
    { key: "hours", label: "hours" },
    { key: "days", label: "days" },
  ] satisfies Choices<Timing["unit"]>,
  priorities: [
    { key: "low", label: "Low" },
    { key: "medium", label: "Medium" },
    { key: "high", label: "High" },
  ] satisfies Choices<TaskAction["priority"]>,
  templates: [
    { key: "email", label: "Email", description: "A subject and a text, sent by an event binding" },
    { key: "document", label: "Document", description: "A page to print, download or attach to an email" },
    {
      key: "import",
      label: "Incoming mapping",
      description: "Source: the JSON of another organisation or website. Target: your jobs or candidates",
    },
    {
      key: "mapping",
      label: "Outgoing mapping",
      description: "Source: your jobs, candidates and more. Target: the fields that another system expects",
    },
    {
      key: "agent",
      label: "AI agent",
      description: "Reads the details of a record, and answers what you ask. It sends and changes nothing itself",
    },
  ] satisfies Choices<AutomationTemplateAttributes["kind"]>,
  /** What an agent can answer with. */
  answers: [
    { key: "text", label: "Text" },
    { key: "number", label: "Number" },
    { key: "yes_no", label: "Yes or no" },
    { key: "choice", label: "One of these" },
  ] satisfies Choices<AgentAnswer["type"]>,
  /**
   * The parts of the business that agents help with, and the record that a new
   * agent for it reads. Messages and reports are about a submission: that one
   * brings the candidate and the job along.
   */
  agent_areas: [
    { key: "jobs", label: "Jobs", module: "job" },
    { key: "candidates", label: "Candidates", module: "candidate" },
    { key: "submissions", label: "Submissions", module: "submission" },
    { key: "interviews", label: "Interviews", module: "interview" },
    { key: "communications", label: "Communications", module: "submission" },
    { key: "reports", label: "Reports", module: "submission" },
    { key: "placements", label: "Placements", module: "placement" },
    { key: "clients", label: "Business Partners", module: "client" },
    { key: "tasks", label: "Tasks", module: "task" },
    { key: "tickets", label: "Tickets", module: "ticket" },
  ] satisfies (Choices<string>[number] & { module: ModuleKey })[],
  /** What sort of work an agent does. */
  agent_types: [
    { key: "data-processor", label: "Data Processor" },
    { key: "content-generator", label: "Content Generator" },
    { key: "analyzer", label: "Analyzer" },
    { key: "scheduler", label: "Scheduler" },
    { key: "communicator", label: "Communicator" },
  ] satisfies Choices<string>,
  changes: CHANGES,
  /** How often new records are fetched. The key is in minutes. */
  fetch_every: [
    { key: "15", label: "Every 15 minutes" },
    { key: "60", label: "Every hour" },
    { key: "360", label: "Every 6 hours" },
    { key: "1440", label: "Once a day" },
  ] satisfies Choices<string>,
  blocks: [
    { key: "text", label: "Text" },
    { key: "heading", label: "Heading" },
    { key: "details", label: "Details" },
    { key: "list", label: "List" },
    { key: "code", label: "QR code" },
    { key: "line", label: "Line" },
  ] satisfies Choices<Block["type"]>,
  paper_sizes: [
    { key: "A4", label: "A4" },
    { key: "Letter", label: "US Letter" },
  ] satisfies Choices<Paper["size"]>,
  paper_directions: [
    { key: "portrait", label: "Upright" },
    { key: "landscape", label: "Sideways" },
  ] satisfies Choices<Paper["direction"]>,
};

/** The labels of a menu by their key, for the filter of a column. */
export const labelsOf = (choices: Choices<string>) => new Map(choices.map(({ key, label }) => [key, label]));
