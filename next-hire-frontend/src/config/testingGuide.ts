import { KeyRound, Mail, PanelsTopLeft, type LucideIcon } from "lucide-react";

/*
 * What the pages under /testing show: how to try out the app, in pictures. The
 * arrows with the numbers are part of the pictures, and `points` says what each
 * number means.
 */

export interface Picture {
  /** Name of the file in assets/testing. */
  image: string;
  title: string;
  /** How to get to this screen, when the picture before doesn't lead there. */
  lead?: string;
  points: string[];
}

/** Something to try, and what the app should do then. */
export interface Case {
  attempt: string;
  answer: string;
}

export interface Step {
  id: string;
  title: string;
  /** Who is signed in. */
  person: "Administrator" | "Recruiter" | "Candidate" | "Vendor";
  hint?: string;
  /** A text to copy into the app. */
  sample?: { title: string; text: string };
  pictures: Picture[];
  /** What the tester should see at the end. */
  result: string;
  cases?: Case[];
}

export interface Guide {
  path: string;
  /** In the switch between the guides. */
  name: string;
  title: string;
  intro: string;
  needs: { icon: LucideIcon; title: string; text: string }[];
  parts: { title?: string; steps: Step[] }[];
  wrongWays?: Case[];
}

/** From the first sign-in to a hire, starting with nothing but the administrator. */
const STEPS: Step[] = [
  {
    id: "sign-in",
    title: "Sign In",
    person: "Administrator",
    pictures: [
      {
        image: "sign-in",
        title: "The sign-in page",
        points: ["The admin email you were given", "The admin password", "Sign In"],
      },
    ],
    result: "Home opens. If you are the first to test, every number is 0.",
  },
  {
    id: "add-recruiter",
    title: "Add a Recruiter",
    person: "Administrator",
    pictures: [
      { image: "users", title: "The users", points: ["Settings, then All Settings", "Users", "Add User"] },
      {
        image: "add-user",
        title: "Adding a user",
        points: ["First name", "Email. Make one up, such as yourname@example.com", "Recruiter", "Send Invitation"],
      },
      {
        image: "invitation",
        title: "The invitation link",
        points: ["Copy the link. It works even when no email goes out"],
      },
    ],
    result: "The recruiter is in the list as Invited.",
  },
  {
    id: "join",
    title: "Join as the Recruiter",
    person: "Recruiter",
    hint: "Open the link in a private window. That way the administrator stays signed in too.",
    pictures: [{ image: "join", title: "Joining the team", points: ["Choose a password", "Type it again", "Join"] }],
    result: "Home opens with the recruiter's name at the top right.",
  },
  {
    id: "client",
    title: "Add a Client",
    person: "Recruiter",
    pictures: [
      {
        image: "client-menu",
        title: "The business partners",
        points: ["Business Partners", "Add Business Partner", "Manual Entry"],
      },
      {
        image: "client",
        title: "Adding a client",
        points: ["Company name", "Tick Client, or the job can't use it", "Add Business Partner"],
      },
    ],
    result: "The client is in the list, and the Clients card counts it.",
  },
  {
    id: "job",
    title: "Create a Job",
    person: "Recruiter",
    pictures: [
      {
        image: "job-basics",
        title: "Creating a job: Basic Info",
        lead: "In the side menu, press Create Job.",
        points: [
          "Job title",
          "The client you added",
          "Job type",
          "Location. Currency and tax terms follow its country",
          "Which one it is, if several countries have a place with this name. Then press Next",
        ],
      },
      {
        image: "job-description",
        title: "Creating a job: Details",
        points: ["For your team only. It has to be filled in", "What candidates read. Then press Next"],
      },
      {
        image: "job-skills",
        title: "Creating a job: Requirements",
        points: [
          "What the job can't be done without, up to 5 skills. Choose from the list, or type your own",
          "Skills that are good to have. A skill can be in one list only",
          "Next",
        ],
      },
      { image: "job-create", title: "Creating a job: Terms", points: ["Create Job"] },
    ],
    result: "The job is in the list, and it is Active.",
    cases: [
      { attempt: "Choose Full-time, and look at the pay", answer: "It is per month. For a contract it is per hour" },
      {
        attempt: "Change the location from Hyderabad to Austin, TX",
        answer: "The currency is USD, and Tax Terms offers W2, 1099 and Corp to Corp",
      },
      { attempt: "Choose a sixth primary skill", answer: "It can't be chosen, and says what to do instead" },
      {
        attempt: "Type the Client Job ID of another job, and press Next",
        answer: "A window shows the job that has this number, and lets you open it",
      },
      {
        attempt: "In Jobs, press Actions, then AI Pay Rate, and choose a job",
        answer: "The usual pay for this job, and why",
      },
    ],
  },
  {
    id: "apply",
    title: "Apply as a Candidate",
    person: "Candidate",
    hint: "Take the test address you got, and put a + and a word of your own before the @, such as +candidate1. All codes arrive in that one inbox.",
    pictures: [
      {
        image: "candidate-start",
        title: "The sign-in page",
        lead: "Sign out first, or use another browser.",
        points: ["Candidate"],
      },
      {
        image: "candidate-details",
        title: "Signing up as a candidate",
        points: ["Name", "The test address, with your own word after the +", "Agree to the terms", "Create Account"],
      },
      { image: "code", title: "The code", points: ["The 6 digits from the email", "Verify Email"] },
      { image: "find-jobs", title: "The open jobs", points: ["Find Jobs", "Apply"] },
      { image: "apply", title: "The application", points: ["Submit Application"] },
    ],
    result: "The job is under My Applications. In Find Jobs, the button now says Applied.",
  },
  {
    id: "add-candidate",
    title: "No Code? Add the Candidate Yourself",
    person: "Recruiter",
    hint: "Do this instead of the step before, or to get more candidates.",
    pictures: [
      {
        image: "add-candidate-menu",
        title: "The candidates",
        points: ["Candidates", "Add Candidate", "Manual Entry"],
      },
      {
        image: "add-candidate",
        title: "Adding a candidate",
        points: ["Name", "Email. Make one up, at example.com", "Save Candidate"],
      },
      {
        image: "create-submission",
        title: "Putting the candidate forward",
        lead: "Open Submissions and press Create Submission.",
        points: ["The job", "The candidate. Type the name to find them", "Create Submission"],
      },
    ],
    result: "The candidate is under the job in Submissions.",
    cases: [
      {
        attempt: "Press Add Candidate, then From a Resume, with a resume that has no email address",
        answer: "A draft with everything that was read. Add the address at once or later",
      },
      {
        attempt: "Do the same with a .doc file, a scan, or a photo of a resume (JPG or PNG)",
        answer: "The same details as from a PDF. The file is under Documents",
      },
      { attempt: "In Candidates, press Show Drafts", answer: "Only the candidates without an email address" },
    ],
  },
  {
    id: "review",
    title: "Review the Application",
    person: "Recruiter",
    pictures: [
      { image: "submissions", title: "The submissions", points: ["Submissions", "Press the candidate's name"] },
      { image: "application", title: "The application", points: ["Update Status"] },
      {
        image: "stages",
        title: "Choosing a status",
        points: ["Shortlisted. Then press Update Status below"],
      },
    ],
    result: "The application says Shortlisted. The candidate sees it too.",
  },
  {
    id: "interview",
    title: "Hold an Interview",
    person: "Recruiter",
    pictures: [
      {
        image: "interview",
        title: "Scheduling an interview",
        lead: "On the application, press Schedule Interview.",
        points: ["Date", "Time", "Who holds it", "Schedule Interview"],
      },
      {
        image: "interview-open",
        title: "The interview",
        points: ["Interviews. Open the one you planned", "Edit Interview"],
      },
      {
        image: "interview-done",
        title: "After the interview",
        points: ["Completed", "Rating", "Save Changes"],
      },
    ],
    result: "The application moves to Interviewed by itself.",
  },
  {
    id: "hire",
    title: "Make an Offer and Hire",
    person: "Recruiter",
    pictures: [
      {
        image: "offer",
        title: "Making the offer",
        lead: "Open the application in Submissions and press Update Status.",
        points: ["Offered. Then press Update Status below"],
      },
      { image: "placement", title: "The placement", points: ["Placements", "The pencil"] },
      {
        image: "commission",
        title: "Salary and commission",
        points: ["Salary: 1800000", "Currency: INR", "Commission: 10. The amount works itself out. Save Changes"],
      },
      {
        image: "hired",
        title: "After the hire",
        lead: "Set the application to Hired, the same way as Offered. Then open Placements again.",
        points: ["It is Active now", "The commission counts"],
      },
    ],
    result: "10% of ₹18,00,000 is ₹1,80,000.",
  },
  {
    id: "numbers",
    title: "Check the Numbers",
    person: "Recruiter",
    pictures: [
      {
        image: "reports",
        title: "The reports",
        points: [
          "Reports",
          "The days, a client, a recruiter or a job type",
          "Export: CSV, PDF, Excel or Google Sheets",
          "The same commission as in Placements",
          "Your placement",
        ],
      },
      {
        image: "candidate-hired",
        title: "What the candidate sees",
        lead: "If you have a candidate who can sign in, look there too.",
        points: ["My Placements"],
      },
    ],
    result: "Placements, Reports and Dashboards all show the same numbers.",
    cases: [
      {
        attempt: "In Reports, choose Custom Dates with a day before you started",
        answer: "Other days at the top and in the charts, and the same totals",
      },
      {
        attempt: "Choose the client, then Export as PDF",
        answer: "The numbers of the open tab, with the days and the client under the title",
      },
      {
        attempt: "Look for a filter with only one choice",
        answer: "Not there. It comes with the second client or recruiter",
      },
    ],
  },
  {
    id: "vendor",
    title: "Try It as a Vendor",
    person: "Vendor",
    hint: "On the sign-in page, press Vendor. Use the test address again, with another word, such as +vendor1.",
    pictures: [
      {
        image: "vendor",
        title: "The job board of a vendor",
        points: ["Add a candidate here first", "Job Board", "Submit Candidate"],
      },
    ],
    result: "The recruiter finds the vendor's candidate in Submissions.",
  },
];

/** Things that shouldn't work. */
const WRONG_WAYS: Case[] = [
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
    attempt: "Add a second recruiter and sign in as them",
    answer: "They don't see the jobs and submissions of the first one",
  },
  {
    attempt: "Edit the job and turn on Confidential",
    answer: "New candidates and vendors no longer find it",
  },
];

export const HIRE_GUIDE: Guide = {
  path: "/testing",
  name: "One Hire",
  title: "How to Test the App",
  intro: "From an empty app to the first hire, in about 30 minutes. Follow the red numbers.",
  needs: [
    { icon: KeyRound, title: "The Admin Login", text: "You got it together with this page" },
    { icon: PanelsTopLeft, title: "Two Browser Windows", text: "A normal and a private one, one person in each" },
    { icon: Mail, title: "The Test Email Address", text: "You got it together with this page" },
  ],
  parts: [{ steps: STEPS }],
  wrongWays: WRONG_WAYS,
};

/** What a report of a problem needs, so that somebody else can see the same. */
export const REPORT = [
  "The page, or its address",
  "Who you were signed in as",
  "What you did, and what you expected",
  "A screenshot of the whole window",
];
