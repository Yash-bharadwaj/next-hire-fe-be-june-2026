import type { Step } from "./types";

/** Jobs as another system might send them. "kind" is the one field that the app can't link by itself. */
const SAMPLE_JOBS = [
  {
    ref: "EXT-101",
    role: "Warehouse Lead",
    about: "Runs the night shift.",
    employer: "Sunrise Foods",
    city: "Chennai",
    kind: "Full-time",
    pay_from: 700000,
    pay_to: 950000,
    pay_currency: "INR",
  },
  {
    ref: "EXT-102",
    role: "Delivery Driver",
    about: "Drives the morning tour.",
    employer: "Sunrise Foods",
    city: "Pune",
    kind: "Contract",
    pay_from: 300000,
    pay_to: 400000,
    pay_currency: "INR",
  },
];

const SAMPLE_REQUEST = `curl -X POST https://api.example.com/v1/people \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -H 'Content-Type: application/json' \\
  -d '{"first_name":"Nina","email":"nina@example.com"}'`;

export const PEOPLE: Step[] = [
  {
    id: "departments",
    title: "Create Departments",
    person: "Administrator",
    pictures: [
      {
        image: "set-departments",
        title: "The departments",
        lead: "Press the wheel at the top right, then All Settings.",
        points: ["Org Hierarchy", "Departments", "Create Department"],
      },
      {
        image: "set-department",
        title: "Creating a department",
        points: ["Name", "The department above it, if there is one", "Create Department"],
      },
    ],
    result: "The department is in the list, with the one above it under Part Of.",
    cases: [
      { attempt: "Create a second one with the same name", answer: "“There is already one named …”" },
      { attempt: "Delete a department with people in it", answer: "It first asks where its people go" },
    ],
  },
  {
    id: "users",
    title: "Add and Manage Users",
    person: "Administrator",
    hint: "Make up the addresses, such as tara@example.com. Copy the invitation link of each person to sign in as them.",
    pictures: [
      {
        image: "set-user",
        title: "Adding one person",
        lead: "Open Users and press Add User.",
        points: ["Role: what they may do", "Department", "Reports To: their manager", "Send Invitation"],
      },
      {
        image: "set-import",
        title: "Adding many people from a file",
        lead: "In Users, press Import.",
        points: ["Example File. Fill in your people", "Choose your file", "Add People"],
      },
      {
        image: "set-users",
        title: "Changing people",
        points: [
          "Users",
          "Select several, and change their role, department or manager at once",
          "Edit User",
          "Deactivate",
        ],
      },
      {
        image: "set-deactivate",
        title: "When somebody leaves",
        points: ["Who goes on with their work", "Deactivate"],
      },
    ],
    result: "Everyone is in the list with their role, department, manager and level.",
    cases: [
      {
        attempt: "Add a Team Lead who reports to you, and a Recruiter who reports to the Team Lead",
        answer: "Their levels are L1 and L2",
      },
      {
        attempt: "Put a wrong email address in one line of the file",
        answer: "It names the line, and adds nobody until the file is right",
      },
      {
        attempt: "Press New Invitation for somebody who is still Invited, and open their old link",
        answer: "“This Link Doesn't Work”",
      },
      {
        attempt: "Deactivate a recruiter, and give their work to a colleague",
        answer: "They are signed out and can't sign in. Their open jobs belong to the colleague",
      },
      { attempt: "Activate them again", answer: "They can sign in again" },
    ],
  },
  {
    id: "hierarchy",
    title: "Change Who Reports to Whom",
    person: "Administrator",
    pictures: [
      {
        image: "set-chart",
        title: "The chart",
        lead: "Whoever reports to nobody and leads nobody is under Not Placed Yet. The others are in the chart.",
        points: ["Take somebody with the mouse", "Drop them on their manager"],
      },
      { image: "set-move", title: "It asks first", points: ["Move"] },
    ],
    result: "They stand below their manager, and their level has changed.",
    cases: [
      {
        attempt: "Drag somebody onto another person under Not Placed Yet",
        answer: "It asks first. Then both are in the chart, one below the other",
      },
      { attempt: "Click somebody under Not Placed Yet", answer: "Choose their manager there, without dragging" },
      {
        attempt: "Edit a Team Lead, and open Reports To",
        answer: "The people in their own team aren't offered",
      },
      { attempt: "Choose a name in Find Someone", answer: "The chart goes to that person, with everyone above them" },
      { attempt: "Choose a department at the top", answer: "Only its people stand out" },
      {
        attempt: "Sign in as the Team Lead, and open Jobs",
        answer: "Their own jobs and those of the people below them. Nobody else's",
      },
    ],
  },
  {
    id: "roles",
    title: "Create a Role",
    person: "Administrator",
    hint: "The example is a Junior Recruiter, who does the same as a Recruiter but never sees pay.",
    pictures: [
      {
        image: "set-roles",
        title: "The roles",
        points: ["Roles", "Create Role starts with nothing", "Copy starts with what this role has"],
      },
      { image: "set-role", title: "The role", points: ["Name", "Whose work they see"] },
      {
        image: "set-role-pay",
        title: "What they may do",
        lead: "Scroll down in the same window.",
        points: ["Turn off View Rates and Margins", "View Reports goes off with it", "Create Role"],
      },
    ],
    result: "The role is in the list. Give it to somebody with Edit User.",
    cases: [
      {
        attempt: "Give it to a recruiter, sign in as them, and open a candidate",
        answer: "No expected salary, and no Reports in the menu",
      },
      { attempt: "Delete a role that somebody has", answer: "It first asks which role they get instead" },
      {
        attempt: "Press Make Default on another role, and set it back afterwards",
        answer: "The label Default moves. Whoever you import without a role gets this one",
      },
    ],
  },
  {
    id: "permissions",
    title: "Check Who May Do What",
    person: "Administrator",
    pictures: [
      {
        image: "set-permissions",
        title: "Who may do what",
        points: ["Permissions", "The menu of a role, to change it", "A line: this role may not do it"],
      },
      {
        image: "set-interviewer",
        title: "The same, seen by an interviewer",
        lead: "Sign in as somebody with the role Interviewer.",
        points: ["Only what the role allows is in the menu"],
      },
    ],
    result: "The menu of each person matches the table.",
    cases: [
      {
        attempt: "As the interviewer, open app.thenexthire.ai/dashboard/jobs",
        answer: "“You don't have access to this page”",
      },
      { attempt: "As the interviewer, open Interviews", answer: "Only the interviews that they hold" },
      {
        attempt: "Turn on a permission for the role, and reload the page of the interviewer",
        answer: "The new entry is in their menu",
      },
    ],
  },
  {
    id: "placement-types",
    title: "Set Up Pay and Documents",
    person: "Administrator",
    hint: "Each kind of employment has its own pay and its own documents, such as Full Time - India or Contract (1099) - USA.",
    pictures: [
      {
        image: "set-placement-types",
        title: "Placement Types",
        points: ["Placement Types", "Choose one, or create your own", "What the pay is made of"],
      },
    ],
    result: "A new placement starts with this pay, and Onboarding asks for these documents.",
    cases: [
      {
        attempt: "Add a component, such as Joining Bonus, and save. Then make an offer",
        answer: "The new placement has it under Compensation",
      },
      { attempt: "Open a placement from before", answer: "It stays as it was. It has its own copy" },
      {
        attempt: "Scroll down to Onboarding Documents, and take a document off",
        answer: "New placements no longer ask for it",
      },
    ],
  },
  {
    id: "companies",
    title: "Add Another Company",
    person: "Administrator",
    hint: "Sign up in a private window, so that you stay signed in as the administrator.",
    pictures: [
      {
        image: "set-new-company",
        title: "Signing up a company",
        lead: "On the sign-in page, press Company.",
        points: ["The steps", "Name, industry, size and country have to be filled in", "Continue"],
      },
      {
        image: "set-new-contact",
        title: "Who looks after it",
        points: ["First name", "The test address, with +company1 before the @", "Create Account"],
      },
      {
        image: "set-new-team",
        title: "After the code: inviting the team",
        points: ["Name, email and role of a colleague", "Send Invitations", "Or go on without"],
      },
      {
        image: "set-companies",
        title: "The companies",
        lead: "Back in the window of the administrator.",
        points: ["Companies", "A new company has no AI", "Edit"],
      },
      { image: "set-company", title: "Letting them use our AI", points: ["Allow Our AI Key", "Save"] },
    ],
    result: "The new company starts empty, and its founder is the administrator.",
    cases: [
      {
        attempt: "Sign up with an address that can't exist, such as name@nothing-here-12345.com",
        answer: "It stays on the form and asks for a valid email address",
      },
      {
        attempt: "As the new company, open Candidates, Jobs and Users",
        answer: "Nothing of another company is there, only the people you invited",
      },
      {
        attempt: "Add a candidate as the new company, and look for them as the administrator",
        answer: "They aren't there. Each company sees its own",
      },
      {
        attempt: "Apply as a candidate to a job of the new company",
        answer: "Now that company sees the candidate too, and can read the profile but not change it",
      },
      {
        attempt: "As the new company, open Settings, then Company Profile",
        answer: "All that was entered is there, and can be changed",
      },
      {
        attempt: "As the new company, open AI Models before you allow our key",
        answer: "It asks for a key of their own",
      },
      { attempt: "Allow our key with 5 under Cost per Month", answer: "“Our key, up to $5”" },
    ],
  },
];

export const EVENTS: Step[] = [
  {
    id: "create-event",
    title: "Create an Event",
    person: "Administrator",
    hint: "The example: when a candidate is shortlisted for a job in Hyderabad, create a task to call them.",
    pictures: [
      {
        image: "set-events",
        title: "Event Binding",
        lead: "In Settings, open Extensibility.",
        points: ["Event Binding", "Create Event", "Or start with a suggestion"],
      },
      {
        image: "set-event-when",
        title: "When and If",
        points: [
          "About: Submission",
          "What Happens: Submission Shortlisted",
          "Add Condition: Job: Location is Hyderabad. This part can stay empty",
        ],
      },
      {
        image: "set-event-then",
        title: "Then",
        lead: "Press Create a Task.",
        points: [
          "What the task says",
          "Insert a detail: Candidate: First Name",
          "In how many days it is due",
          "Save and Turn On",
        ],
      },
      {
        image: "set-event-task",
        title: "It works by itself",
        lead: "Now shortlist a candidate for a job in Hyderabad.",
        points: ["Task Planner", "The task that the event made"],
      },
      {
        image: "set-event-list",
        title: "Your events",
        points: ["On or off", "What it did", "Edit"],
      },
    ],
    result: "The task is there, with the name of the candidate.",
    cases: [
      {
        attempt: "Save and Turn On, and look at the Task Planner at once",
        answer: "No task yet. It is made when somebody is shortlisted, not when you save the event",
      },
      {
        attempt: "Use the suggestion “Good candidates drop out while they wait”",
        answer: "The task comes after a submission has kept the same status for 3 days",
      },
      {
        attempt: "Shortlist somebody for a job in another city",
        answer: "No task. In Event Manager it says Conditions Not Met",
      },
      { attempt: "Turn the event off, and shortlist somebody in Hyderabad", answer: "No task" },
      {
        attempt: "Let something else happen too, such as an email",
        answer: "Each event does one thing. Create a second one with the same trigger",
      },
      {
        attempt: "Press Save and Run Now in any event",
        answer: "It runs once with your newest record. Emails, tasks and notices go only to you",
      },
    ],
  },
  {
    id: "event-ideas",
    title: "Try More Events",
    person: "Administrator",
    hint: "An event can also ask before it does something. Use a candidate with the test address: emails only arrive there.",
    pictures: [
      {
        image: "set-event-ask",
        title: "An email that waits for you",
        lead: "Create an event for Submission Rejected, with Send an Email to the candidate.",
        points: ["One of your email templates for submissions", "Ask me before it is done"],
      },
      {
        image: "set-waiting",
        title: "Where it waits",
        lead: "Reject a candidate, then open Event Manager.",
        points: ["Outputs", "Waits for Your Yes", "Open it by its number"],
      },
      { image: "set-approve", title: "Your decision", points: ["Approve: it goes out", "Reject: it never goes out"] },
    ],
    result: "The candidate gets the email after you approve it, not before.",
    cases: [
      {
        attempt:
          "Submission Received → Send an Email to the candidate. Then apply as a candidate with the test address",
        answer: "The email is in the test inbox",
      },
      {
        attempt: "Candidate Hired → Change a Record: Job: Status becomes Closed. Then hire somebody",
        answer: "The job is closed",
      },
      {
        attempt: "Submission Status Changed → Notify a Person, with Wait First set to 1 minute",
        answer: "It is in the Job Queue first, and under the bell a minute later",
      },
      {
        attempt: "Offer Made → Create a Document. Make the template first, in “Create a Template”",
        answer: "The letter is under Outputs, ready to print or download",
      },
      {
        attempt: "Use the suggestion “Applications pile up unread”. Then add a candidate to a job",
        answer: "An AI answer about the candidate under Outputs",
      },
      {
        attempt: "Use “A job goes cold and nobody notices”, and press Save and Run Now",
        answer: "The notice comes at once, without waiting 7 days",
      },
    ],
  },
  {
    id: "event-manager",
    title: "See What Your Events Did",
    person: "Administrator",
    pictures: [
      {
        image: "set-activity",
        title: "Everything that happened",
        points: ["Event Manager", "The event ran", "The event had nothing to do"],
      },
      {
        image: "set-simulator",
        title: "Trying it without doing it",
        points: ["Simulator", "What would happen", "What your events would do, and why"],
      },
      {
        image: "set-connection",
        title: "An address that doesn't exist",
        lead: "To see an error, go to the bottom of Event Binding and press Add Connection.",
        points: ["Name", "A made-up address", "Add Connection"],
      },
      {
        image: "set-failed",
        title: "What an error looks like",
        lead: "Create an event for Offer Made with Send a Webhook to Payroll. Make an offer, then open Outputs.",
        points: ["It tries again by itself", "Retry Now doesn't wait"],
      },
    ],
    result: "Every event is in the list, with what it did or why it didn't.",
    cases: [
      { attempt: "Open a line in Activity by its number", answer: "What changed, who did it, and what came out" },
      { attempt: "Open Job Queue while it tries again", answer: "The next try, with its time" },
      { attempt: "Press Create Ticket on the error", answer: "A ticket that is filled in already" },
      {
        attempt: "In Triggers, add one for Job and Priority. Use it in an event, and change a priority",
        answer: "The event runs",
      },
    ],
  },
  {
    id: "mapping-in",
    title: "Bring In Jobs",
    person: "Administrator",
    hint: "A mapping says which field of another system goes into which field here. These are two jobs to try it with.",
    sample: { title: "Two jobs from another system", text: JSON.stringify(SAMPLE_JOBS, null, 2) },
    pictures: [
      {
        image: "set-mapping-start",
        title: "Mapping Builder",
        points: ["Mapping Builder", "Create Mapping, once you have some", "Empty Incoming Mapping"],
      },
      { image: "set-mapping-data", title: "The data", points: ["Name", "Paste the two jobs", "Read Data"] },
      {
        image: "set-mapping-link",
        title: "The links",
        lead: "Most fields are linked already. One is still needed.",
        points: ["Press kind", "Then press the field beside Job Type"],
      },
      { image: "set-mapping-save", title: "Saving", points: ["Save and Import 2 Records"] },
      { image: "set-mapping-check", title: "The check", points: ["Two new jobs", "Import 2 Jobs"] },
      {
        image: "set-mapping-again",
        title: "The same file, changed",
        lead: "In Mapping Builder, press the import button of your mapping. This file has a new salary and a job without a title.",
        points: ["Only this will be changed", "Nothing to do", "What is wrong"],
      },
    ],
    result: "Both jobs are in Jobs, as drafts.",
    cases: [
      { attempt: "Import the same text again", answer: "“Here already” for both. Nothing is there twice" },
      { attempt: "Change pay_to of the first job, and import", answer: "Only the salary of that job changes" },
      { attempt: 'Empty a role, so that it says ""', answer: "“Title is needed”. The other job still comes in" },
      { attempt: "Make pay_from higher than pay_to", answer: "“The maximum salary is below the minimum”" },
      { attempt: "Delete the last bracket", answer: "“This isn't valid JSON”" },
      { attempt: "Save without a link for Job Type", answer: "It says which link is missing" },
    ],
  },
  {
    id: "mapping-out",
    title: "Send Data to Another System",
    person: "Administrator",
    pictures: [
      {
        image: "set-mapping-out",
        title: "What another system gets",
        lead: "Press Create Mapping, then New Employee for Payroll. Save it.",
        points: ["Our field for their first_name", "Choose another one here"],
      },
    ],
    result: "The mapping is in the list as Outgoing.",
    cases: [
      {
        attempt: "Placement Created → Send a Webhook, with this mapping under What to Send. Then make an offer",
        answer: "The output shows the data with the names of the other system, under Result",
      },
    ],
  },
];

export const TOOLS: Step[] = [
  {
    id: "templates",
    title: "Create a Letter Template",
    person: "Administrator",
    pictures: [
      {
        image: "set-templates",
        title: "Communication Manager",
        points: ["Communication Manager", "Create Template, once you have some", "Offer Letter"],
      },
      {
        image: "set-template",
        title: "Writing it",
        points: ["Insert a detail, such as the job title", "The preview uses a real candidate", "Save"],
      },
      {
        image: "set-own-document",
        title: "Or your own letter",
        lead: "Create an empty document, and press Use HTML or Word File. The design and the pages stay as they are.",
        points: ["Words that change each time, such as a name", "The detail that takes their place", "Replace"],
      },
      {
        image: "set-document",
        title: "The finished letter",
        lead: "Create an event for Offer Made with Create a Document. Make an offer, then open Outputs.",
        points: ["Result", "PDF. Print and HTML are beside it"],
      },
    ],
    result: "The letter has the name of the candidate and of the job.",
    cases: [
      { attempt: "Change the text, and save", answer: "The next letter has the new text. The old one stays as it was" },
      {
        attempt: "Create an email from “Interview Invitation”, and press Save and Email Me",
        answer: "It goes only to you",
      },
      { attempt: "Choose the template in an event with Send an Email", answer: "The email looks like the preview" },
      {
        attempt: "Press Write with AI, and say what you need. An older letter can be the reference",
        answer: "A first version, with the details in the right places",
      },
      {
        attempt: "Press Table, and choose the number of columns",
        answer: "A table, such as Basic, HRA and the other parts of an offer",
      },
    ],
  },
  {
    id: "integrations",
    title: "Connect Another System",
    person: "Administrator",
    hint: "Slack, Teams, HubSpot, Twilio and Zapier need an account there. Any other system can be tried with this example.",
    sample: { title: "An example request", text: SAMPLE_REQUEST },
    pictures: [
      {
        image: "set-integrations",
        title: "Integrations",
        points: ["Integrations", "Create Integration, for any system with an API", "Connect, for a known one"],
      },
      { image: "set-integration", title: "From an example", points: ["Paste the request", "Read Data"] },
      {
        image: "set-integration-read",
        title: "What it filled in",
        points: ["The address, the way to sign in and the fields", "Run tries it"],
      },
    ],
    result: "The address, Access Token and both fields are filled in.",
    cases: [
      {
        attempt: "Type any word as the Token, press Run, and Run again in the window",
        answer: "“The receiver could not be reached”, because the address is made up. It shows what was sent",
      },
      {
        attempt: "Connect Calendar Link, and add the address to your Google Calendar",
        answer: "Your interviews are in that calendar. It can take a few hours",
      },
      {
        attempt: "Connect Slack, and use it in an event",
        answer: "The message is in the channel that you chose",
      },
    ],
  },
  {
    id: "agents",
    title: "Let an AI Agent Work",
    person: "Administrator",
    pictures: [
      {
        image: "set-agents",
        title: "AI Workbench",
        points: ["AI Workbench", "On or off"],
      },
      {
        image: "set-agent-start",
        title: "When the agent runs",
        lead: "Turn on Candidate Matcher.",
        points: [
          "What starts it. You can also choose Only When I Press Run",
          "A notification for each answer",
          "Turn On. From now on, it works by itself",
        ],
      },
      {
        image: "set-agent-self",
        title: "The agent works by itself",
        lead: "Add a candidate to a job, and open the submission. Nobody has to press Run.",
        points: ["The answer. It takes a few seconds", "Run Again, such as after a change of the job"],
      },
      {
        image: "set-agent-job",
        title: "The agent on a job",
        lead: "Turn on Job Description Generator with Only When I Press Run, and open a job. It is in the Overview.",
        points: ["Run. The answer takes a few seconds, and stays here", "What candidates and vendors read"],
      },
      {
        image: "set-agent-answer",
        title: "The agent in an event",
        lead: "For conditions, or for more to happen after the answer: in Event Binding, use the suggestion “Applications pile up unread”. Then add a candidate to a job, and open Outputs.",
        points: ["Result"],
      },
    ],
    result: "A text for the job, and for the candidate a score with reasons, what is missing, and questions to ask.",
    cases: [
      {
        attempt: "On the job, press Actions, then Assign to AI Agent",
        answer: "Your agents for jobs. Each runs from there too",
      },
      {
        attempt: "Turn on Resume Parser, and upload a resume for a candidate",
        answer: "It reads the resume. Its answer is in the Overview of the candidate",
      },
      {
        attempt: "Turn Candidate Matcher off, and add another candidate to a job",
        answer: "No answer. Once it is on again, it goes on with the next one",
      },
      {
        attempt: "Open Candidate Matcher in Event Binding, and press Activity",
        answer: "Each time it ran, and how it went",
      },
      {
        attempt: "Add two agents for jobs, and choose Notes for one under Show the Answer In",
        answer: "Each answers in its own section of the job",
      },
      {
        attempt: "Tick “Also open the answer in a popup”, and run the agent from Actions",
        answer: "The answer opens where you are, and stays on the page too",
      },
      { attempt: "Open the same job as a colleague", answer: "No agents. Everyone has their own" },
      { attempt: "Turn off Job Description Generator, and open the job again", answer: "It is gone from the page" },
      { attempt: "Turn the agent off while an event uses it", answer: "It says which event that is, and stays on" },
      { attempt: "Open View on the agent after a few answers", answer: "How many, how fast, and what they cost" },
    ],
  },
  {
    id: "news-agent",
    title: "Get News About Your Clients",
    person: "Administrator",
    hint: "Searching the web needs an AI key with billing turned on. Take a well-known company as the client, or there is no news.",
    pictures: [
      {
        image: "set-agent-new",
        title: "An agent that searches the web",
        lead: "In AI Workbench, press Add AI Agent. Its Context/Module is Business Partners.",
        points: [
          "Insert a detail: Business Partner: Name",
          "Show the Answer In: What's New",
          "Search the web first",
          "Answer: Table. Then the columns, such as Date, Headline, Summary and Link",
        ],
      },
      {
        image: "set-whats-new",
        title: "The news of a client",
        lead: "Open the client in Business Partners.",
        points: ["What's New. The agent starts by itself", "Refresh asks again"],
      },
    ],
    result: "A table with the latest news. Each link opens the page that it is from.",
    cases: [
      { attempt: "Open What's New again an hour later", answer: "The same news. It asks again after a day" },
      { attempt: "Turn on Client News instead of creating an agent", answer: "The same table, ready to use" },
      { attempt: "Open What's New of a company that you made up", answer: "Nothing found, instead of invented news" },
      { attempt: "Turn the agent off", answer: "Its news is gone from What's New" },
    ],
  },
  {
    id: "ai-models",
    title: "Choose AI Models and Limits",
    person: "Administrator",
    pictures: [
      {
        image: "set-default-models",
        title: "The default models",
        lead: "This opens by itself after you add an API key. Later, open AI Models and press Default Models.",
        points: [
          "Does all the work with texts",
          "Asked when the first one can't answer",
          "Another model for one use",
          "Save",
        ],
      },
      {
        image: "set-models",
        title: "A model for each use",
        points: ["AI Models", "Edit: another model, or off", "Try It: a made-up example"],
      },
      {
        image: "set-limits",
        title: "Limits",
        lead: "Scroll down, and press Edit beside the limits.",
        points: ["For the company", "For each person", "Save"],
      },
      { image: "set-usage", title: "What was used", points: ["Usage"] },
    ],
    result: "Try It shows an answer, how long it took and what it cost.",
    cases: [
      {
        attempt: "Set 1 token per day for each person, and press Try It. Remove the limit afterwards",
        answer: "No answer. It says that the limit is reached, and who can raise it",
      },
      {
        attempt: "Turn off Write Emails, and draft an email with AI in Email Center",
        answer: "It says that this is off",
      },
      {
        attempt: "Choose another model for Score Candidates in Default Models",
        answer: "The label Exception is beside it. All other uses keep the default",
      },
      { attempt: "Open History", answer: "Who changed what, and when" },
    ],
  },
];
