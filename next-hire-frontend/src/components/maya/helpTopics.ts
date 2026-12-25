export interface HelpTopic {
  question: string;
  answer: string;
  link: { to: string; label: string };
  /** Words in a typed question that point to this topic. */
  words: string[];
}

const TOPICS: Record<string, HelpTopic[]> = {
  recruiter: [
    {
      question: "How do I add a job?",
      answer: "Fill in the form, or let AI read a job description from a file, an email or your own words.",
      link: { to: "/dashboard/jobs/new", label: "Create Job" },
      words: ["job", "jobs", "post", "description", "opening"],
    },
    {
      question: "How do I find candidates?",
      answer: "Describe who you need in plain English, use filters, or pick a job and see who fits it best.",
      link: { to: "/dashboard/search", label: "Search Candidates" },
      words: ["candidate", "candidates", "find", "search", "match", "resume", "skills"],
    },
    {
      question: "How do I schedule an interview?",
      answer:
        "Open an application and choose Schedule Interview. From Interviews you can then email the candidate a reminder.",
      link: { to: "/dashboard/submissions", label: "Open Submissions" },
      words: ["interview", "interviews", "schedule", "meeting", "call"],
    },
    {
      question: "Where do I see results?",
      answer: "Dashboards shows revenue, response time and placements. Every list can also be exported.",
      link: { to: "/dashboard/dashboards", label: "Open Dashboards" },
      words: ["report", "reports", "analytics", "revenue", "export", "numbers", "dashboard"],
    },
  ],
  vendor: [
    {
      question: "How do I submit a candidate?",
      answer: "Add the person to your Candidate Pool first. Then choose Submit Candidate next to a role.",
      link: { to: "/dashboard/vendor/jobs", label: "Open the Job Board" },
      words: ["submit", "job", "jobs", "role", "roles", "send"],
    },
    {
      question: "How do I add candidates?",
      answer: "The Candidate Pool holds everyone you can submit. Only you and the recruiters see them.",
      link: { to: "/dashboard/vendor/candidates", label: "Open Candidate Pool" },
      words: ["candidate", "candidates", "add", "pool", "resume"],
    },
    {
      question: "What happened to my submissions?",
      answer: "Submissions shows the status of each candidate and what happens next.",
      link: { to: "/dashboard/vendor/submissions", label: "Open Submissions" },
      words: ["status", "submission", "submissions", "happened", "interview", "next"],
    },
  ],
  candidate: [
    {
      question: "How do I find a job?",
      answer: "Search the open jobs, or choose Match my skills to see those that ask for what you can do.",
      link: { to: "/dashboard/job-search", label: "Find Jobs" },
      words: ["job", "jobs", "find", "search", "apply", "saved"],
    },
    {
      question: "What is the status of my application?",
      answer: "My Applications shows where each one stands and what happens next. You can withdraw there too.",
      link: { to: "/dashboard/my-submissions", label: "Open My Applications" },
      words: ["status", "application", "applications", "withdraw", "next", "offer"],
    },
    {
      question: "When is my interview?",
      answer: "Interviews lists the date, the time and the meeting link of each one.",
      link: { to: "/dashboard/interviews", label: "Open Interviews" },
      words: ["interview", "interviews", "meeting", "call", "when"],
    },
    {
      question: "How do I update my profile?",
      answer: "Add your experience, skills and resume. Recruiters use them to find you.",
      link: { to: "/dashboard/profile", label: "Open My Profile" },
      words: ["profile", "resume", "cv", "skills", "experience", "phone", "update"],
    },
  ],
};

export const topicsFor = (role?: string): HelpTopic[] => TOPICS[role ?? ""] ?? [];

/** The topic with the most words in common with the question, if there is one. */
export const findTopic = (topics: HelpTopic[], question: string): HelpTopic | undefined => {
  const asked = new Set(question.toLowerCase().match(/[a-z]+/g));
  const scored = topics.map((topic) => ({ topic, score: topic.words.filter((word) => asked.has(word)).length }));
  return scored.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score)[0]?.topic;
};
