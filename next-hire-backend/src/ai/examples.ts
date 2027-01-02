import { answerFields } from "../automations/agents";
import { AiUsage, type Company } from "../models";
import { writeEmail } from "../services/candidateEmails";
import { FEATURES } from "./features";
import { compareTexts, searcherOf } from "./searchData";
import type { FeatureKey } from "./types";
import { parseJobDescription } from "./work/jobs";
import { suggestQuestions } from "./work/interviews";
import { understandJobSearch } from "./work/jobSearch";
import { estimatePay } from "./work/payRates";
import { parseResume } from "./work/resumes";
import { scoreFit } from "./work/scoring";
import { writeTemplate } from "./work/templates";

/*
 * A made-up example for each kind of work, so that someone can see what a model
 * makes of it before their team depends on it. It goes the same way as real
 * work, with the same limits, and is counted like it.
 */

const RESUME = `Meera Iyer
meera.iyer@example.com, +91 90000 00000, Pune
Frontend developer with 6 years of experience.
Brightwave Labs, Senior Frontend Developer, March 2022 to present: leads the web app in React and TypeScript.
Kavi Software, Web Developer, June 2019 to February 2022: online shops in Vue and Node.js.
B.E. Computer Science, Pune University, 2019. Certificate: AWS Cloud Practitioner.
Notice period 30 days. Expected salary 24 LPA.`;

const JOB = `Senior React Developer at Northwind Retail, Pune. Permanent, 5 to 8 years of experience.
You build our online shop in React and TypeScript. GraphQL is a plus. 22 to 28 lakhs a year. Two positions.`;

const SEARCH = "remote react developer in Pune, at least 5 years, permanent";

const RECORD = JSON.stringify({
  candidate: { first_name: "Meera", skills: ["React", "TypeScript"], experience_years: 6 },
  job: { title: "Senior React Developer", company_name: "Northwind Retail" },
});

type Line = { label: string; value: string };
const line = (label: string, value: unknown): Line => ({
  label,
  value: Array.isArray(value) ? value.join(", ") : String(value ?? "Not found"),
});

const EXAMPLES: Record<FeatureKey, { question: string; run: (userId: string) => Promise<Line[]> }> = {
  resumes: {
    question: RESUME,
    run: async (userId) => {
      const resume = await parseResume(userId, { text: RESUME });
      return [
        line("Name", resume.name),
        line("Job title", resume.current_job_title),
        line("Experience", `${resume.total_experience_years ?? "?"} years`),
        line(
          "Skills",
          resume.skills.map(({ name }) => name),
        ),
        line(
          "Jobs",
          resume.experience.map(({ title, employer }) => `${title} at ${employer}`),
        ),
        line("Expected salary", `${resume.expected_salary?.toLocaleString("en-US")} ${resume.salary_currency ?? ""}`),
      ];
    },
  },
  jobs: {
    question: JOB,
    run: async (userId) => {
      const job = await parseJobDescription(userId, { text: JOB });
      return [
        line("Title", job.title),
        line("Company", job.company_name),
        line("Location", job.location),
        line("Primary skills", job.required_skills),
        line("Secondary skills", job.preferred_skills),
        line("Salary", `${job.salary_min?.toLocaleString("en-US")} to ${job.salary_max?.toLocaleString("en-US")}`),
        line("Positions", job.positions_available),
      ];
    },
  },
  job_search: {
    question: SEARCH,
    run: async (userId) => {
      const search = await understandJobSearch(userId, SEARCH);
      return [
        line("Words", search.keywords),
        line("Location", search.location),
        line("Remote", search.remote_work_allowed ? "Yes" : "Not asked for"),
        line("Experience", `From ${search.experience_min ?? "?"} years`),
      ];
    },
  },
  search_data: {
    question: "How close is each of these to a React developer?",
    run: async (userId) => {
      const others = ["Frontend engineer who builds web apps", "Java developer for banks", "Hotel manager"];
      const alike = await compareTexts(await searcherOf(userId), "React developer", others);
      return others.map((label, index) => line(label, `${Math.round(alike[index] * 100)}%`));
    },
  },
  scoring: {
    question: `${JOB}\n\n${RESUME}`,
    run: async (userId) => {
      const { score, reasoning } = await scoreFit(userId, JOB, RESUME.split("\n").slice(2).join("\n"));
      return [line("Score", `${score}%`), line("Why", reasoning)];
    },
  },
  pay: {
    question: JOB,
    run: async (userId) => {
      const { min, max, currency, basis, rationale } = await estimatePay(userId, JOB, { currency: "INR" });
      const range = `${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")} ${currency}`;
      return [line(basis === "annual" ? "Per year" : "Per hour", range), line("Why", rationale)];
    },
  },
  emails: {
    question: "Invite Meera to a first call this week",
    run: async (userId) => {
      const wish = "Invite her to a first call this week";
      const { subject, text } = await writeEmail(userId, "Asha Rao", wish, RECORD);
      return [line("Subject", subject), line("Text", text)];
    },
  },
  interviews: {
    question: `What should we ask in this interview?\n\n${JOB}`,
    run: async (userId) => {
      const candidate = RESUME.split("\n").slice(2).join("\n");
      const questions = await suggestQuestions(userId, { job: JOB, candidate, kind: "technical", asked: [] });
      return questions.slice(0, 5).map((question, index) => line(`Question ${index + 1}`, question));
    },
  },
  templates: {
    question: "An email that invites a candidate to an interview",
    run: async (userId) => {
      const { title, parts } = await writeTemplate(userId, {
        kind: "email",
        wish: "Invite a candidate to an interview, and ask for three times that suit them",
        details: [
          { path: "candidate.first_name", label: "Candidate: First name" },
          { path: "job.title", label: "Job: Title" },
        ],
      });
      const words = parts.flatMap((part) => ("text" in part ? [part.text] : []));
      return [line("Subject", title), line("Text", words.join("\n\n"))];
    },
  },
  agents: {
    question: "Is this candidate worth a call, and what should we ask?",
    run: async (userId) => {
      const { values } = await answerFields(
        { userId, feature: "agents" },
        {
          instructions: "Say whether this candidate is worth a call, and write one good question for it.",
          answers: [
            { key: "call", label: "Worth a call", type: "choice", options: ["Yes", "Maybe", "No"] },
            { key: "question", label: "Question", type: "text" },
          ],
        },
        RECORD,
      );
      return [line("Worth a call", values.call), line("Question", values.question)];
    },
  },
};

/** Lets the chosen model do the example, and tells how it went. Throws an AiError when it can't. */
export const tryFeature = async (company: Company, userId: string, feature: FeatureKey) => {
  const { question, run } = EXAMPLES[feature];
  const started = new Date();
  const lines = await run(userId);
  // What was written down is what counts, so that is shown and not another sum.
  const usage = await AiUsage.findOne({
    where: { company_id: company.id, user_id: userId, feature, status: "done" },
    order: [["created_at", "DESC"]],
  });
  return {
    label: FEATURES[feature].label,
    question,
    lines,
    model: usage?.model ?? null,
    tokens: usage ? usage.input_tokens + usage.output_tokens : null,
    cost: usage?.cost ?? null,
    ms: Date.now() - started.getTime(),
  };
};
