import type { AutomationTemplateAttributes } from "../models/Automation";
import type { TemplateContent } from "./types";

type Starter = Pick<AutomationTemplateAttributes, "kind" | "name" | "module" | "title" | "content"> & {
  /** When someone would use it. */
  purpose: string;
};

const text = (value: string) => ({ type: "text" as const, text: value });
const heading = (value: string) => ({ type: "heading" as const, text: value });
const row = (label: string, value: string) => ({ label, text: value });
const hello = text("Hello {{candidate.first_name}},");
const goodbye = text("Kind regards,\n{{job.recruiter}}");
const letter = (content: TemplateContent): TemplateContent => ({
  ...content,
  paper: { size: "A4", direction: "portrait" },
});

/** Templates to start from. Each is a copy once someone saves it. */
export const STARTERS: Starter[] = [
  {
    kind: "email",
    name: "Application received",
    purpose: "Thank a candidate for applying",
    module: "submission",
    title: "We received your application for {{job.title}}",
    content: {
      blocks: [
        hello,
        text(
          "Thank you for applying for {{job.title}} at {{job.company_name}}. We are reading your application and will write to you when there is news.",
        ),
        text("If you have a question in the meantime, answer this email."),
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Interview invitation",
    purpose: "Tell a candidate when and where the interview is",
    module: "interview",
    title: "Your interview for {{job.title}}",
    content: {
      blocks: [
        hello,
        text("We would like to meet you for {{job.title}} at {{job.company_name}}."),
        {
          type: "details",
          rows: [
            row("When", "{{interview.scheduled_at}}"),
            row("Length", "{{interview.duration_minutes}} minutes"),
            row("Kind", "{{interview.interview_type}}"),
          ],
        },
        text("Does this time not suit you? Answer this email and we will find another."),
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Online interview with link",
    purpose: "Send the link of an online interview, also as a QR code",
    module: "interview",
    title: "Join your interview for {{job.title}}",
    content: {
      blocks: [
        hello,
        text("Your interview for {{job.title}} is on {{interview.scheduled_at}}. Join it here:"),
        text("{{interview.meeting_link}}"),
        { type: "code", text: "{{interview.meeting_link}}", label: "Scan this to join from your phone" },
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Interview moved",
    purpose: "Tell a candidate about the new time",
    module: "interview",
    title: "New time for your interview for {{job.title}}",
    content: {
      blocks: [
        hello,
        text("Your interview for {{job.title}} has a new time: {{interview.scheduled_at}}."),
        text("We are sorry for the change. Does the new time not suit you? Answer this email."),
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Rejection",
    purpose: "Close an application kindly",
    module: "submission",
    title: "Your application for {{job.title}}",
    content: {
      blocks: [
        hello,
        text(
          "Thank you for the time you took to apply for {{job.title}} at {{job.company_name}}. We have decided to go on with other candidates.",
        ),
        text("We would like to keep in touch, and will write to you when a job fits you better."),
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Placement confirmed",
    purpose: "Welcome a candidate before the first day",
    module: "placement",
    title: "Your start as {{job.title}} at {{job.company_name}}",
    content: {
      blocks: [
        hello,
        text("Congratulations! Everything is arranged for your new job."),
        {
          type: "details",
          rows: [
            row("Job", "{{job.title}}"),
            row("Company", "{{job.company_name}}"),
            row("First day", "{{placement.start_date}}"),
          ],
        },
        text("If you have a question before you start, answer this email."),
        goodbye,
      ],
    },
  },
  {
    kind: "document",
    name: "Offer letter",
    purpose: "A letter to check, print or attach to an email. Add the pay you agreed",
    module: "submission",
    title: "Offer for {{job.title}}",
    content: letter({
      header: "{{job.company_name}}\n{{job.location}}",
      blocks: [
        text("Dear {{candidate.first_name}} {{candidate.last_name}},"),
        text("We are pleased to offer you the position of {{job.title}} at {{job.company_name}}."),
        {
          type: "details",
          rows: [
            row("Position", "{{job.title}}"),
            row("Kind of employment", "{{job.job_type}}"),
            row("Place of work", "{{job.location}}"),
            row("Application", "{{submission.submission_id}}"),
          ],
        },
        text("Please sign below and send this letter back to accept the offer."),
        heading("Signed by the candidate"),
        text("Name: {{candidate.first_name}} {{candidate.last_name}}"),
        text("Date and signature:"),
        { type: "line" },
      ],
    }),
  },
  {
    kind: "document",
    name: "Placement confirmation",
    purpose: "The agreed terms on paper",
    module: "placement",
    title: "Placement of {{candidate.first_name}} {{candidate.last_name}}",
    content: letter({
      header: "{{job.company_name}}",
      blocks: [
        text("This confirms the placement of {{candidate.first_name}} {{candidate.last_name}} as {{job.title}}."),
        {
          type: "details",
          rows: [
            row("Placement", "{{placement.placement_id}}"),
            row("Kind", "{{placement.placement_type}}"),
            row("First day", "{{placement.start_date}}"),
            row("Salary", "{{placement.salary}} {{placement.salary_currency}}"),
          ],
        },
        goodbye,
      ],
    }),
  },
  {
    kind: "document",
    name: "Candidates for a job",
    purpose: "A list for the client of everyone who applied",
    module: "job",
    title: "Candidates for {{job.title}}",
    content: letter({
      header: "{{job.company_name}}",
      blocks: [
        {
          type: "details",
          rows: [
            row("Job", "{{job.title}} ({{job.job_id}})"),
            row("Location", "{{job.location}}"),
            row("Open positions", "{{job.positions_available}}"),
          ],
        },
        heading("Asked for"),
        { type: "list", list: "job.required_skills" },
        heading("Candidates"),
        { type: "list", list: "job.submissions" },
      ],
    }),
  },
  {
    kind: "mapping",
    name: "New employee for payroll",
    purpose: "The field names many payroll systems expect. Change them to those of yours",
    module: "placement",
    title: "",
    content: {
      fields: [
        { name: "employee.first_name", text: "{{candidate.first_name}}" },
        { name: "employee.last_name", text: "{{candidate.last_name}}" },
        { name: "employee.email", text: "{{candidate.email}}" },
        { name: "job_title", text: "{{job.title}}" },
        { name: "start_date", text: "{{placement.start_date}}" },
        { name: "reference", text: "{{placement.placement_id}}" },
      ],
    },
  },
  {
    kind: "import",
    name: "Job from a website",
    purpose: "The format in which most job websites describe a job (schema.org JobPosting)",
    module: "job",
    title: "",
    content: {
      key: "identifier.value",
      theirs: {
        list: "",
        fields: [
          { path: "title", type: "text", example: "Java Developer" },
          { path: "description", type: "text", example: "<p>Build our services.</p>" },
          { path: "identifier.value", type: "text", example: "R-1041" },
          { path: "hiringOrganization.name", type: "text", example: "Example Ltd" },
          { path: "jobLocation.address.addressLocality", type: "text", example: "Pune" },
          { path: "jobLocation.address.addressRegion", type: "text", example: "Maharashtra" },
          { path: "jobLocation.address.addressCountry", type: "text", example: "IN" },
          { path: "jobLocationType", type: "text", example: "TELECOMMUTE" },
          {
            path: "employmentType",
            type: "text",
            example: "FULL_TIME",
            options: ["FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "VOLUNTEER", "PER_DIEM", "OTHER"],
          },
          { path: "baseSalary.currency", type: "text", example: "INR" },
          { path: "baseSalary.value.minValue", type: "number", example: 2400000 },
          { path: "baseSalary.value.maxValue", type: "number", example: 3200000 },
          { path: "baseSalary.value.unitText", type: "text", example: "YEAR" },
          { path: "datePosted", type: "date", example: "2026-12-01" },
          { path: "validThrough", type: "date", example: "2027-01-31" },
        ],
      },
      fields: [
        { name: "title", text: "{{title}}" },
        { name: "description", text: "{{description}}", change: "plain" },
        { name: "company_name", text: "{{hiringOrganization.name}}" },
        {
          name: "location",
          text: "{{jobLocation.address.addressLocality}}, {{jobLocation.address.addressCountry}}",
          // Most jobs without a place are done from home. The list says so before the file comes in.
          otherwise: "Remote",
        },
        { name: "job_type", text: "{{employmentType}}" },
        { name: "city", text: "{{jobLocation.address.addressLocality}}" },
        { name: "state", text: "{{jobLocation.address.addressRegion}}" },
        { name: "country", text: "{{jobLocation.address.addressCountry}}" },
        { name: "remote_work_allowed", text: "{{jobLocationType}}", values: [{ from: "TELECOMMUTE", to: "Yes" }] },
        { name: "salary_min", text: "{{baseSalary.value.minValue}}" },
        { name: "salary_max", text: "{{baseSalary.value.maxValue}}" },
        { name: "salary_period", text: "{{baseSalary.value.unitText}}" },
        { name: "salary_currency", text: "{{baseSalary.currency}}" },
        { name: "application_deadline", text: "{{validThrough}}" },
      ],
    },
  },
];
