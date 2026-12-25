import type { AutomationAttributes, AutomationTemplateAttributes, EventSource } from "../models/Automation";
import { CHANGES } from "./mappings/changes";
import type { Action, Block, Paper, TaskAction, Timing } from "./types";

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
  actions: [
    { key: "email", label: "Send an email" },
    { key: "task", label: "Create a task" },
    { key: "notice", label: "Notify a person" },
    { key: "document", label: "Make a document" },
    { key: "webhook", label: "Send a webhook" },
  ] satisfies Choices<Action["kind"]>,
  /** What an action makes, for the lists of outputs. */
  formats: [
    { key: "email", label: "Email" },
    { key: "task", label: "Task" },
    { key: "notice", label: "Message" },
    { key: "document", label: "PDF" },
    { key: "webhook", label: "JSON" },
  ] satisfies Choices<Action["kind"]>,
  sources: [
    { key: "app", label: "In the app" },
    { key: "time", label: "Time" },
    { key: "test", label: "Test" },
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
    { key: "email", label: "Email", description: "A subject and a text, sent by an automation" },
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
  ] satisfies Choices<AutomationTemplateAttributes["kind"]>,
  changes: CHANGES,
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

/** Events that many people start with, offered to someone without automations. */
export const FIRST_IDEAS = [
  "interview.time",
  "submission.waiting",
  "submission.created",
  "submission.hired",
  "job.quiet",
];

/** The labels of a menu by their key, for the filter of a column. */
export const labelsOf = (choices: Choices<string>) => new Map(choices.map(({ key, label }) => [key, label]));
