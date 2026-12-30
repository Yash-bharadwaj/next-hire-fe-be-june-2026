import type { AutomationTemplateAttributes } from "../models/Automation";
import type { AgentTrigger, TemplateContent } from "./types";

type Starter = Pick<AutomationTemplateAttributes, "kind" | "name" | "module" | "title" | "content"> & {
  /** When someone would use it. */
  purpose: string;
  /** What starts it by itself, when that is another event than the usual one. See USUAL_STARTS in agentTriggers.ts. */
  start?: Pick<AgentTrigger, "event_type" | "timing">;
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

const JOB_AND_CAREER = ["job.description", "candidate.career"];
/** For those that look for what a candidate can do. Many upload a resume and fill in nothing else. */
const JOB_AND_RESUME = [...JOB_AND_CAREER, "candidate.resume"];

/** Templates to start from. Each is a copy once someone saves it. */
export const STARTERS: Starter[] = [
  {
    kind: "agent",
    name: "Client News",
    purpose: "Find the latest news about a client, for What's New on its page",
    module: "client",
    title: "",
    content: {
      area: "clients",
      type: "data-processor",
      permission: "clients.manage",
      description: "Searches the web for news about a client, and shows it under What's New.",
      instructions:
        "Collect the news about {{client.name}} ({{client.website}}) from the past 3 months. Take what matters to a recruiter: growth, hiring, layoffs, funding, new offices and changes in management. Leave out advertisements. Put the latest news first.",
      search_web: true,
      shown_in: "whats_new",
      answers: [
        {
          key: "news",
          label: "News",
          type: "table",
          columns: ["Date", "Headline", "Summary", "Link"],
          hint: "Up to 8 rows. The date like 5 Dec 2026, the summary in one line, the link to the article",
        },
      ],
    },
  },
  {
    kind: "agent",
    name: "Job Description Generator",
    purpose: "Write a complete job description from the details of a job",
    module: "job",
    title: "",
    content: {
      area: "jobs",
      type: "content-generator",
      permission: "jobs.view",
      description: "Generates a comprehensive job description based on the requirements of the role.",
      instructions:
        "Write a job description that makes suitable people want to apply. Say what the job is about, what the person will do and what they need to bring. Use the details of the job, and what is already written about it. Don't promise anything that isn't there. Avoid words that leave groups out.",
      readings: ["job.description"],
      answers: [
        { key: "headline", label: "Headline", type: "text", hint: "One line, up to 12 words" },
        {
          key: "job_description",
          label: "Job Description",
          type: "text",
          hint: "150 to 300 words, in short paragraphs",
        },
      ],
    },
  },
  {
    kind: "agent",
    name: "Candidate Matcher",
    purpose: "Compare a candidate with the job, and say what to ask",
    module: "submission",
    title: "",
    content: {
      area: "candidates",
      type: "analyzer",
      permission: "candidates.view",
      description: "Compares a candidate with the job they applied for: how well they fit, why, and what to ask.",
      instructions:
        "Compare the candidate with the job. Look at the primary skills first, then at the years of experience and what they did. Give examples from their experience. Say clearly what is missing or not known.",
      readings: JOB_AND_RESUME,
      answers: [
        { key: "fit", label: "Fit", type: "choice", options: ["Strong", "Possible", "Weak"] },
        {
          key: "score",
          label: "Score",
          type: "number",
          hint: "0 to 100. Below 70 when a primary skill is missing",
        },
        { key: "reasons", label: "Reasons", type: "text", hint: "Three short sentences" },
        { key: "missing", label: "Missing Information", type: "text", hint: "Empty when nothing is" },
        { key: "questions", label: "Questions to Ask", type: "text", hint: "Three questions, each on its own line" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Interview Scheduler",
    purpose: "Suggest the right interview, and write the invitation",
    module: "submission",
    title: "",
    start: { event_type: "submission.shortlisted" },
    content: {
      area: "interviews",
      type: "scheduler",
      permission: "interviews.schedule",
      description:
        "Suggests what kind of interview to hold and for how long, and writes the invitation that asks for suitable times.",
      instructions:
        "Suggest the next interview for this candidate and this job: which kind, how long, and what it should find out. Then write a short and friendly invitation that asks the candidate for three times that suit them. Name no date or time yourself. Leave out the greeting and the closing.",
      readings: JOB_AND_CAREER,
      answers: [
        { key: "interview_kind", label: "Interview Type", type: "choice", options: ["Phone", "Video", "In person"] },
        { key: "minutes", label: "Length in Minutes", type: "number", hint: "15 to 90" },
        { key: "goal", label: "Goal", type: "text", hint: "Two sentences" },
        { key: "invitation", label: "Invitation", type: "text", hint: "Two to four sentences" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Email Responder",
    purpose: "Write a personal message about where an application stands",
    module: "submission",
    title: "",
    start: { event_type: "submission.status_changed" },
    content: {
      area: "communications",
      type: "communicator",
      permission: "submissions.manage",
      description: "Writes a personal message to a candidate about where their application stands.",
      instructions:
        "Write a short and friendly message to the candidate about the status of their application, in two to four sentences, the way a recruiter would say it to them. Never name the status itself or speak of a status that changed: say what it means, such as that you liked the conversation, or that you would like to offer them the job. Mention the job by name. Promise nothing else, and don't name a reason if there is none in the record. Leave out the greeting and the closing.",
      readings: [],
      answers: [{ key: "message", label: "Message", type: "text" }],
    },
  },
  {
    kind: "agent",
    name: "Resume Parser",
    purpose: "Turn a candidate's resume into a short profile",
    module: "candidate",
    title: "",
    content: {
      area: "candidates",
      type: "data-processor",
      permission: "candidates.view",
      description: "Extracts what matters from a candidate's resume, experience and education, and puts it in order.",
      instructions:
        "Read the candidate's resume, experience and education, and put what matters in order for a recruiter who has one minute. Use only what is there. Mention gaps or missing details without judging them.",
      readings: ["candidate.career", "candidate.resume"],
      answers: [
        { key: "current_role", label: "Current Role", type: "text", hint: "Title and company, on one line" },
        { key: "years", label: "Years of Experience", type: "number" },
        { key: "top_skills", label: "Top Skills", type: "text", hint: "Up to eight, with commas between them" },
        { key: "highest_education", label: "Highest Education", type: "text", hint: "One line" },
        { key: "profile", label: "Profile", type: "text", hint: "Three to five sentences" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Skill Extractor",
    purpose: "Set the skills that a job asks for beside those of the candidate",
    module: "submission",
    title: "",
    content: {
      area: "candidates",
      type: "data-processor",
      permission: "candidates.view",
      description: "Identifies and sorts the skills in a job description and in the profile of the candidate.",
      instructions:
        "Find every skill that the job asks for, and every skill that the candidate shows in their experience. Name each skill the usual way, such as JavaScript, so that the two lists can be compared.",
      readings: JOB_AND_RESUME,
      answers: [
        { key: "asked_skills", label: "Skills the Job Asks For", type: "text", hint: "With commas between them" },
        { key: "own_skills", label: "Skills of the Candidate", type: "text", hint: "With commas between them" },
        { key: "missing_skills", label: "Missing Skills", type: "text", hint: "With commas. Empty when none is" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Sentiment Analyzer",
    purpose: "Notice how someone feels who writes a ticket",
    module: "ticket",
    title: "",
    content: {
      area: "communications",
      type: "analyzer",
      permission: "tickets.manage",
      description: "Reads a ticket, and says how the person feels and how soon they need an answer.",
      instructions:
        "Read the ticket and say how the person who wrote it feels, and how soon they need an answer. Go by what they write, not by what others might feel.",
      readings: ["ticket.description"],
      answers: [
        { key: "sentiment", label: "Sentiment", type: "choice", options: ["Positive", "Neutral", "Negative"] },
        { key: "is_urgent", label: "Urgent", type: "yes_no" },
        { key: "in_short", label: "Summary", type: "text", hint: "What they need, in one or two sentences" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Report Generator",
    purpose: "Introduce a candidate to a client in a short report, without contact details",
    module: "submission",
    title: "",
    start: { event_type: "submission.shortlisted" },
    content: {
      area: "reports",
      type: "content-generator",
      permission: "submissions.manage",
      description: "Writes a short report about a candidate for the client who has the job.",
      instructions:
        "Introduce the candidate to the client who has this job. Be factual and positive, without exaggeration. Leave out contact details, salary and anything private, and say nothing about interviews or how far the application is.",
      readings: JOB_AND_CAREER,
      answers: [
        { key: "headline", label: "Headline", type: "text", hint: "One line, up to 12 words" },
        { key: "introduction", label: "Introduction", type: "text", hint: "Four to six sentences" },
        { key: "strengths", label: "Strengths", type: "text", hint: "Three, each on its own line" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Job Text Checker",
    purpose: "Find what is missing or puts people off, before candidates do",
    module: "job",
    title: "",
    content: {
      area: "jobs",
      type: "analyzer",
      permission: "jobs.edit",
      description: "Reads a job as a candidate would, and says what is missing or could be worded better.",
      instructions:
        "Read this job as a candidate would. Say what they would still want to know, and which words could put people off or leave groups out. Suggest a better wording.",
      readings: ["job.description"],
      answers: [
        { key: "is_ready", label: "Ready to Publish", type: "yes_no" },
        {
          key: "not_told",
          label: "Missing Information",
          type: "text",
          hint: "Up to five points, each on its own line",
        },
        { key: "better_wording", label: "Better Wording", type: "text" },
      ],
    },
  },
  {
    kind: "agent",
    name: "Interview Question Writer",
    purpose: "Prepare an interview with questions that fit the candidate and the job",
    module: "interview",
    title: "",
    content: {
      area: "interviews",
      type: "content-generator",
      permission: "interviews.schedule",
      description: "Prepares an interview: the questions to ask, and what to look at in the candidate's experience.",
      instructions:
        "Help the interviewer to prepare. Suggest questions that show whether the candidate has the skills for the job, based on what they did before. Ask nothing about private life.",
      readings: JOB_AND_RESUME,
      answers: [
        { key: "interview_questions", label: "Questions", type: "text", hint: "Five to seven, each on its own line" },
        { key: "look_at", label: "Points to Check", type: "text", hint: "Gaps or claims to check, in two sentences" },
      ],
    },
  },
  {
    kind: "email",
    name: "Application Received",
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
    name: "Interview Invitation",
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
    name: "Online Interview with Link",
    purpose: "Send the link of an online interview, also as a QR code",
    module: "interview",
    title: "Join your interview for {{job.title}}",
    content: {
      blocks: [
        hello,
        text("Your interview for {{job.title}} is on {{interview.scheduled_at}}. Join it here:"),
        text("{{interview.meeting_link}}"),
        { type: "code", text: "{{interview.meeting_link}}", label: "Scan to join from your phone" },
        goodbye,
      ],
    },
  },
  {
    kind: "email",
    name: "Interview Moved",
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
    name: "Placement Confirmed",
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
    name: "Offer Letter",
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
    name: "Placement Confirmation",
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
    name: "Candidates for a Job",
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
    name: "New Employee for Payroll",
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
    name: "Job from a Website",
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
          { path: "baseSalary.value.value", type: "number" },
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
        // A job has either a range or one amount, never both.
        { name: "salary_min", text: "{{baseSalary.value.minValue}}{{baseSalary.value.value}}" },
        { name: "salary_max", text: "{{baseSalary.value.maxValue}}{{baseSalary.value.value}}" },
        { name: "salary_period", text: "{{baseSalary.value.unitText}}" },
        { name: "salary_currency", text: "{{baseSalary.currency}}" },
        { name: "application_deadline", text: "{{validThrough}}" },
      ],
    },
  },
];
