import { Briefcase, Building2, Heart, User, type LucideIcon } from "lucide-react";
import type { FormField } from "@/lib/valueForm";
import { candidateService, type UpdateProfileRequest } from "@/services/candidateService";
import { recruiterService, type UpdateRecruiterProfileRequest } from "@/services/recruiterService";
import { vendorService, type UpdateVendorProfileRequest } from "@/services/vendorService";

export interface ProfileSection {
  tab: string;
  title: string;
  description: string;
  icon: LucideIcon;
  fields: FormField[];
}

export interface ProfileKind {
  sections: ProfileSection[];
  load: () => Promise<object>;
  save: (changes: Record<string, unknown>) => Promise<object>;
  /** The person's or company's name, for the avatar. */
  nameFields: string[];
}

const PHONE: FormField = { name: "phone", label: "Phone", placeholder: "Enter your phone number" };
const FIRST_NAME: FormField = {
  name: "first_name",
  label: "First Name",
  required: true,
  placeholder: "Enter your first name",
};
const LAST_NAME: FormField = {
  name: "last_name",
  label: "Last Name",
  required: true,
  placeholder: "Enter your last name",
};
const WEBSITE: FormField = {
  name: "company_website",
  label: "Company Website",
  type: "url",
  placeholder: "https://yourcompany.com",
};
const BIO: FormField = { name: "bio", label: "Bio", type: "multiline", placeholder: "Tell us about yourself..." };

const PERSONAL = {
  tab: "Personal Info",
  title: "Personal Information",
  description: "Update your personal details and contact information",
  icon: User,
};

const candidate: ProfileKind = {
  nameFields: ["first_name", "last_name"],
  load: async () => (await candidateService.getProfile()).data.profile,
  save: async (changes) => (await candidateService.updateProfile(changes as UpdateProfileRequest)).data,
  sections: [
    {
      ...PERSONAL,
      fields: [
        FIRST_NAME,
        LAST_NAME,
        PHONE,
        { name: "location", label: "Location", placeholder: "Enter your location" },
        {
          name: "availability_status",
          label: "Availability Status",
          type: "select",
          required: true,
          options: [
            { value: "available", label: "Available" },
            { value: "not_available", label: "Not Available" },
            { value: "interviewing", label: "Currently Interviewing" },
          ],
        },
        BIO,
      ],
    },
    {
      tab: "Professional",
      title: "Professional Information",
      description: "Update your professional details and experience",
      icon: Briefcase,
      fields: [
        { name: "experience_years", label: "Years of Experience", type: "number", max: 50 },
        { name: "current_salary", label: "Current Salary", type: "number" },
        { name: "expected_salary", label: "Expected Salary", type: "number" },
        { name: "salary_currency", label: "Salary Currency", type: "currency" },
        {
          name: "linkedin_url",
          label: "LinkedIn Profile",
          type: "url",
          placeholder: "https://linkedin.com/in/yourprofile",
        },
        { name: "portfolio_url", label: "Portfolio URL", type: "url", placeholder: "https://yourportfolio.com" },
      ],
    },
    {
      tab: "Preferences",
      title: "Job Preferences",
      description: "Set your job search preferences and requirements",
      icon: Heart,
      fields: [
        {
          name: "preferred_job_types",
          label: "Preferred Job Types",
          type: "tags",
          tone: "blue",
          placeholder: "Add job type (e.g., Full-time, Remote, Contract)",
          empty: "No job types specified",
        },
        {
          name: "preferred_locations",
          label: "Preferred Locations",
          type: "tags",
          tone: "purple",
          placeholder: "Add location (e.g., San Francisco, Remote, New York)",
          empty: "No location preferences specified",
        },
      ],
    },
  ],
};

const recruiter: ProfileKind = {
  nameFields: ["first_name", "last_name"],
  load: async () => (await recruiterService.getProfile()).data.profile,
  save: async (changes) => (await recruiterService.updateProfile(changes as UpdateRecruiterProfileRequest)).data,
  sections: [
    { ...PERSONAL, fields: [FIRST_NAME, LAST_NAME, PHONE, BIO] },
    {
      tab: "Company Info",
      title: "Company Information",
      description: "Update your company and role details",
      icon: Building2,
      fields: [
        { name: "company_name", label: "Company Name", placeholder: "Enter company name" },
        WEBSITE,
        { name: "job_title", label: "Job Title", placeholder: "e.g., Senior Technical Recruiter" },
        { name: "department", label: "Department", placeholder: "e.g., Talent Acquisition" },
      ],
    },
  ],
};

const vendor: ProfileKind = {
  nameFields: ["contact_person_name"],
  load: async () => (await vendorService.getProfile()).data.profile,
  save: async (changes) => (await vendorService.updateProfile(changes as UpdateVendorProfileRequest)).data,
  sections: [
    {
      ...PERSONAL,
      fields: [
        { name: "contact_person_name", label: "Contact Person Name", placeholder: "Enter contact person name" },
        PHONE,
        { name: "address", label: "Address", placeholder: "Enter street address" },
        { name: "country", label: "Country", type: "country" },
        { name: "state", label: "State", type: "state" },
        { name: "city", label: "City", type: "city" },
      ],
    },
    {
      tab: "Company Info",
      title: "Company Information",
      description: "Update your company details and areas of specialization",
      icon: Building2,
      fields: [
        { name: "company_name", label: "Company Name", required: true, placeholder: "Enter company name" },
        WEBSITE,
        { name: "years_in_business", label: "Years in Business", type: "number", max: 100 },
        {
          name: "specializations",
          label: "Specializations",
          type: "tags",
          tone: "blue",
          placeholder: "Add specialization (e.g., IT Staffing, Healthcare)",
          empty: "No specializations specified",
        },
        {
          name: "bio",
          label: "About the Company",
          type: "multiline",
          placeholder: "Tell us about your company...",
        },
      ],
    },
  ],
};

export const PROFILE_KINDS = { candidate, recruiter, vendor };
