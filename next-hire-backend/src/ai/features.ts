import type { FeatureKey, ModelKind } from "./types";

interface Feature {
  label: string;
  description: string;
  kind: ModelKind;
  /** How long an answer may be until someone changes it, in tokens. */
  longest: number;
  /** What one piece of work takes, on average, to tell beforehand what a model would cost. */
  typical: { input: number; output: number; unit: string };
}

/**
 * Everything in the app that asks an AI. Each has its own model and its own
 * limits. Another one is an entry here and a file in ai/work.
 */
export const FEATURES: Record<FeatureKey, Feature> = {
  resumes: {
    label: "Read Resumes",
    description: "Fills in a new candidate from a resume",
    kind: "text",
    longest: 8192,
    typical: { input: 3000, output: 1500, unit: "resumes" },
  },
  jobs: {
    label: "Read Job Descriptions",
    description: "Fills in a new job from a file, an email or a text",
    kind: "text",
    longest: 4096,
    typical: { input: 2000, output: 800, unit: "job descriptions" },
  },
  job_search: {
    label: "Understand Job Searches",
    description: "Turns a search in plain words into filters",
    kind: "text",
    longest: 1024,
    typical: { input: 400, output: 100, unit: "searches" },
  },
  search_data: {
    label: "Find Matching Candidates",
    description: "Compares what candidates and jobs are about",
    kind: "search",
    longest: 0,
    typical: { input: 300, output: 0, unit: "candidates" },
  },
  scoring: {
    label: "Score Candidates",
    description: "Says how well a candidate fits a job, and why",
    kind: "text",
    longest: 2048,
    typical: { input: 1500, output: 120, unit: "scores" },
  },
  pay: {
    label: "Estimate Pay Rates",
    description: "Suggests a usual range of pay for a new job",
    kind: "text",
    longest: 1024,
    typical: { input: 700, output: 150, unit: "jobs" },
  },
  emails: {
    label: "Write Emails",
    description: "Writes the first version of an email to a candidate",
    kind: "text",
    longest: 4096,
    typical: { input: 1200, output: 350, unit: "emails" },
  },
  interviews: {
    label: "Prepare Interviews",
    description: "Suggests questions for an interview, and sums up how it went",
    kind: "text",
    longest: 4096,
    typical: { input: 1500, output: 450, unit: "interviews" },
  },
  templates: {
    label: "Write Templates",
    description: "Writes the first version of an email or a document in the Communication Manager",
    kind: "text",
    longest: 8192,
    typical: { input: 900, output: 1200, unit: "templates" },
  },
  agents: {
    label: "AI Agents",
    description: "Answers for the agents that work in events",
    kind: "text",
    longest: 8192,
    typical: { input: 1800, output: 500, unit: "answers" },
  },
};

export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export const isFeature = (value: unknown): value is FeatureKey => FEATURE_KEYS.some((key) => key === value);

/** No answer in the app needs to be longer, and every model can give one of this length. */
export const LONGEST_ANSWER = 16_384;
export const SHORTEST_ANSWER = 256;

/** What a model that thinks first gets on top for that, so that its answer isn't cut off. */
export const ROOM_TO_THINK = 4096;
