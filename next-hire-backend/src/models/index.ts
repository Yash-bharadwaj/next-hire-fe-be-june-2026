// models/index.ts
import { sequelize } from "../config/database";

import { keepFieldsFitting } from "./fieldRules";
import {
  belongsToCompany,
  byCandidate,
  byAgent,
  byClient,
  byCompany,
  byInterviewedJob,
  byJob,
  byPeople,
  byReporter,
  keepToCompany,
} from "./ownership";
import { User } from "./User";
import { Candidate } from "./Candidate";
import { Recruiter } from "./Recruiter";
import { Vendor } from "./Vendor";
import { Job } from "./Job";
import { Submission } from "./Submission";
import { Interview } from "./Interview";
import { Placement } from "./Placement";
import { Task } from "./Task";
import { JobTeamMember } from "./JobTeamMember";
import { SavedJob } from "./SavedJob";
import { SentEmail } from "./SentEmail";
import { Experience } from "./Experience";
import { Education } from "./Education";
import { CandidateSkill } from "./CandidateSkill";
import { CandidateResume } from "./CandidateResume";
import { BusinessPartner } from "./BusinessPartner";
import { BusinessPartnerContact } from "./BusinessPartnerContact";
import { JobProfitability } from "./JobProfitability";
import { AiChange, AiChoice, AiKey, AiModel, AiSettings, AiUsage, CandidateVector, JobVector } from "./Ai";
import { AgentReport } from "./AgentReport";
import { AppSetting } from "./AppSetting";
import { CalendarAccount } from "./CalendarAccount";
import { CalendarEntry } from "./CalendarEntry";
import { CalendarLink } from "./CalendarLink";
import { CalendarEvent } from "./CalendarEvent";
import { Company } from "./Company";
import { Department } from "./Department";
import { TeamChange } from "./TeamChange";
import { TeamRole } from "./TeamRole";
import { Ticket } from "./Ticket";
import {
  Automation,
  AutomationConnection,
  AutomationCounter,
  AutomationEvent,
  AutomationEventType,
  AutomationPicture,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  AutomationTimer,
  AutomationVersion,
  ImportedRecord,
  FirstMessage,
  IncomingAddress,
  IncomingMessage,
} from "./Automation";
import { Notification } from "./Notification";

keepFieldsFitting(sequelize);

// Whose each record is. Left out are accounts, which are of the app as a whole, and what a query
// always asks for by its owner: calendars, emails, notifications, and what events and the AI keep.
[Job, BusinessPartner, Department, TeamRole].forEach((model) => {
  keepToCompany(model, byCompany);
  belongsToCompany(model);
});
keepToCompany(Recruiter, byCompany);
[Submission, Placement, JobTeamMember, JobProfitability].forEach((model) => keepToCompany(model, byJob));
keepToCompany(Interview, byInterviewedJob);
keepToCompany(BusinessPartnerContact, byClient);
keepToCompany(AgentReport, byAgent);
keepToCompany(Task, byPeople("created_by", "assigned_to"));
keepToCompany(Ticket, byReporter);
keepToCompany(TeamChange, byPeople("user_id"));
[Automation, AutomationConnection, AutomationEventType, AutomationTemplate].forEach((model) =>
  keepToCompany(model, byPeople("created_by")),
);
// Somebody can apply to jobs of several companies. Each of them sees the person, and only its own applications.
keepToCompany(Candidate, byCandidate("id"), { isShared: true });
belongsToCompany(Candidate);
[Experience, Education, CandidateSkill, CandidateResume].forEach((model) =>
  keepToCompany(model, byCandidate("candidate_id"), { isShared: true }),
);

let associationsApplied = false;

export function applyAssociations() {
  if (associationsApplied) return;
  associationsApplied = true;

  // User ↔ Profiles
  User.hasOne(Candidate, { foreignKey: "user_id", as: "candidateProfile" });
  User.hasOne(Recruiter, { foreignKey: "user_id", as: "recruiterProfile" });
  User.hasOne(Vendor, { foreignKey: "user_id", as: "vendorProfile" });

  Candidate.belongsTo(User, { foreignKey: "user_id", as: "user" });
  Candidate.belongsTo(User, { foreignKey: "created_by", as: "creator" });
  User.hasMany(Candidate, {
    foreignKey: "created_by",
    as: "createdCandidates",
  });
  Recruiter.belongsTo(User, { foreignKey: "user_id", as: "user" });

  // The team
  Recruiter.belongsTo(TeamRole, { foreignKey: "role_id", as: "teamRole" });
  Recruiter.belongsTo(Department, { foreignKey: "department_id", as: "department" });
  Recruiter.belongsTo(Company, { foreignKey: "company_id", as: "company" });
  AiUsage.belongsTo(User, { foreignKey: "user_id", as: "user" });
  Vendor.belongsTo(User, { foreignKey: "user_id", as: "user" });

  // Jobs
  Job.belongsTo(User, { foreignKey: "created_by", as: "creator" });
  Job.belongsTo(User, { foreignKey: "assigned_to", as: "assignee" });
  Job.belongsTo(User, { foreignKey: "primary_recruiter_id", as: "primaryRecruiter" });
  Job.belongsTo(User, { foreignKey: "account_manager_id", as: "accountManager" });
  Job.belongsTo(BusinessPartner, { foreignKey: "business_partner_id", as: "client" });
  Job.belongsTo(BusinessPartnerContact, { foreignKey: "client_contact_id", as: "clientContact" });

  // Job Team Members (free-form roster, beyond the 4 fixed singular roles above)
  Job.hasMany(JobTeamMember, { foreignKey: "job_id", as: "teamMembers" });
  JobTeamMember.belongsTo(Job, { foreignKey: "job_id", as: "job" });
  JobTeamMember.belongsTo(User, { foreignKey: "user_id", as: "member" });
  JobTeamMember.belongsTo(User, { foreignKey: "added_by", as: "addedBy" });

  // Submissions
  Submission.belongsTo(Job, { foreignKey: "job_id", as: "job" });
  Submission.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });
  Submission.belongsTo(User, { foreignKey: "submitted_by", as: "submitter" });
  Submission.belongsTo(User, { foreignKey: "reviewed_by", as: "reviewer" });

  // Interviews
  Interview.belongsTo(Submission, {
    foreignKey: "submission_id",
    as: "submission",
  });
  Interview.belongsTo(User, {
    foreignKey: "interviewer_id",
    as: "interviewer",
  });
  Interview.belongsTo(User, { foreignKey: "created_by", as: "creator" });

  // Placements
  Placement.belongsTo(Job, { foreignKey: "job_id", as: "job" });
  Placement.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });
  Placement.belongsTo(Submission, {
    foreignKey: "submission_id",
    as: "submission",
  });
  Placement.belongsTo(User, { foreignKey: "recruiter_id", as: "recruiter" });
  Placement.belongsTo(User, { foreignKey: "vendor_id", as: "vendor" });
  Placement.belongsTo(User, { foreignKey: "created_by", as: "creator" });

  // Tasks
  Task.belongsTo(User, { foreignKey: "assigned_to", as: "assignee" });
  Task.belongsTo(User, { foreignKey: "created_by", as: "creator" });
  Task.belongsTo(Job, { foreignKey: "job_id", as: "job" });
  Task.belongsTo(Submission, { foreignKey: "submission_id", as: "submission" });
  Task.belongsTo(BusinessPartner, { foreignKey: "business_partner_id", as: "businessPartner" });

  // Calendar events
  CalendarEvent.belongsTo(User, { foreignKey: "created_by", as: "creator" });

  // Tickets
  Ticket.belongsTo(User, { foreignKey: "reporter_id", as: "reporter" });
  Ticket.belongsTo(User, { foreignKey: "assignee_id", as: "assignee" });
  User.hasMany(Ticket, { foreignKey: "reporter_id", as: "reportedTickets" });
  User.hasMany(Ticket, { foreignKey: "assignee_id", as: "assignedTickets" });

  // Emails to candidates
  SentEmail.belongsTo(Submission, { foreignKey: "submission_id", as: "submission" });

  // Job Profitability
  Job.hasOne(JobProfitability, { foreignKey: "job_id", as: "profitability" });
  JobProfitability.belongsTo(Job, { foreignKey: "job_id", as: "job" });
  JobProfitability.belongsTo(User, { foreignKey: "updated_by", as: "updatedBy" });

  // Candidate Experience & Education
  Candidate.hasMany(Experience, {
    foreignKey: "candidate_id",
    as: "experiences",
  });
  Experience.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });

  Candidate.hasMany(Education, { foreignKey: "candidate_id", as: "education" });
  Education.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });

  // Candidate Skills
  Candidate.hasMany(CandidateSkill, {
    foreignKey: "candidate_id",
    as: "candidateSkills",
  });
  CandidateSkill.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });

  // Candidate Resumes
  Candidate.hasMany(CandidateResume, {
    foreignKey: "candidate_id",
    as: "resumes",
  });
  CandidateResume.belongsTo(Candidate, {
    foreignKey: "candidate_id",
    as: "candidate",
  });

  // Business Partners
  BusinessPartner.belongsTo(User, { foreignKey: "created_by", as: "creator" });
  BusinessPartner.belongsTo(User, {
    foreignKey: "assigned_to",
    as: "assignee",
  });

  // Business Partner Contacts
  BusinessPartner.hasMany(BusinessPartnerContact, {
    foreignKey: "business_partner_id",
    as: "contacts",
  });
  BusinessPartnerContact.belongsTo(BusinessPartner, {
    foreignKey: "business_partner_id",
    as: "businessPartner",
  });
  BusinessPartnerContact.belongsTo(User, {
    foreignKey: "created_by",
    as: "creator",
  });

  CalendarEntry.belongsTo(CalendarAccount, { foreignKey: "account_id", as: "account" });

  // Automations
  Automation.belongsTo(AutomationTemplate, { foreignKey: "agent_id", as: "agent" });
  AutomationRun.belongsTo(Automation, { foreignKey: "automation_id", as: "automation" });
  AutomationEvent.hasMany(AutomationRun, { foreignKey: "event_id", as: "runs" });
  AutomationRun.belongsTo(AutomationEvent, { foreignKey: "event_id", as: "event" });
  AutomationRun.hasMany(AutomationStep, { foreignKey: "run_id", as: "steps" });
  AutomationStep.belongsTo(AutomationRun, { foreignKey: "run_id", as: "run" });
  IncomingAddress.belongsTo(AutomationTemplate, { foreignKey: "template_id", as: "template" });
}

// Export models & sequelize
export {
  User,
  Candidate,
  Recruiter,
  Vendor,
  Job,
  Submission,
  Interview,
  Placement,
  Task,
  JobTeamMember,
  SavedJob,
  SentEmail,
  Experience,
  Education,
  CandidateSkill,
  CandidateResume,
  BusinessPartner,
  BusinessPartnerContact,
  JobProfitability,
  AiChange,
  AiChoice,
  AiKey,
  AiModel,
  AiSettings,
  AiUsage,
  AgentReport,
  AppSetting,
  CalendarAccount,
  CalendarEntry,
  CalendarEvent,
  CalendarLink,
  CandidateVector,
  Company,
  Department,
  TeamChange,
  TeamRole,
  Ticket,
  Automation,
  AutomationConnection,
  AutomationCounter,
  AutomationEvent,
  AutomationEventType,
  AutomationPicture,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  AutomationTimer,
  AutomationVersion,
  ImportedRecord,
  FirstMessage,
  IncomingAddress,
  IncomingMessage,
  JobVector,
  Notification,
  sequelize,
};
