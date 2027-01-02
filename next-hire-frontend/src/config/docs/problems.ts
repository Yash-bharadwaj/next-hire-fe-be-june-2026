import type { Step } from "./types";

export const PROBLEMS: Step[] = [
  {
    id: "wrong-ways",
    title: "Try to Break It",
    hint: "What the app should do when something is wrong.",
    cases: [
      { attempt: "Create a job with a Max Salary below the Min Salary", answer: "It says so, and doesn't go on" },
      { attempt: "Add a candidate with the phone number “call me”", answer: "It asks for a valid phone number" },
      { attempt: "Add a candidate with a phone number but no country code", answer: "It asks for the country code" },
      { attempt: "Add two candidates with the same email address", answer: "The second one is refused" },
      { attempt: "Open the invitation link a second time", answer: "“This Link Doesn't Work”" },
      {
        attempt: "Reject somebody who has an interview planned",
        answer: "It asks first, and then cancels the interview",
      },
      {
        attempt: "Apply as a candidate, then withdraw in My Applications",
        answer: "The recruiter sees Withdrawn, not Rejected, and a planned interview is cancelled",
      },
      {
        attempt: "Add a second recruiter and sign in as them",
        answer: "They don't see the jobs and submissions of the first one",
      },
      {
        attempt: "Edit the job and turn on Confidential",
        answer: "New candidates and vendors no longer find it",
      },
    ],
  },
  {
    id: "report",
    title: "Report a Problem",
    hint: "Send these four things to whoever gave you this page.",
    list: [
      "The page, or its address",
      "Who you were signed in as",
      "What you did, and what you expected",
      "A screenshot of the whole window",
    ],
  },
];
