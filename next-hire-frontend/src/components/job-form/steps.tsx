import { useFormContext, useWatch } from "react-hook-form";
import { DateField, JobField, SelectField, SwitchField, TextField } from "@/components/job-form/fields";
import type { JobForm } from "@/components/job-form/jobForm";
import { SkillsField } from "@/components/job-form/SkillsField";
import { TagSelect } from "@/components/shared/TagSelect";
import { DOCUMENT_GROUPS, paymentTermsFor, taxTermsFor, USUAL_DOCUMENTS } from "@/config/jobTerms";
import type { Job } from "@/services/recruiterService";

export interface StepProps {
  /** Left out for a new one. */
  job?: Job;
  /** Looks whether another job has the client's number already. */
  checkClientNumber: () => void;
}

const WORK_SCHEDULES = [
  { value: "day_shift", label: "Day Shift" },
  { value: "night_shift", label: "Night Shift" },
  { value: "rotating_shift", label: "Rotating Shift" },
  { value: "flexible", label: "Flexible" },
];

/** What an older job says stays in the list, also when it isn't one of these any more. */
const toOptions = (values: string[], current: string) =>
  (current && !values.includes(current) ? [current, ...values] : values).map((value) => ({ value, label: value }));

export const JobDetailsStep = ({ checkClientNumber }: StepProps) => (
  <div className="space-y-6">
    <TextField
      name="description"
      label="Internal Job Description"
      required
      multiline
      placeholder="Detailed description for internal use..."
    />
    <TextField
      name="externalDescription"
      label="External Job Description"
      multiline
      hint="Candidates and vendors read this. They never see the internal one."
      placeholder="Description for job boards and candidates..."
    />
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      <DateField name="startDate" label="Start Date" />
      <DateField name="endDate" label="End Date" />
      <DateField name="applicationDeadline" label="Application Deadline" />
      <TextField
        name="clientJobId"
        label="Client Job ID"
        placeholder="e.g. TC-001"
        hint="The client's own number for it. No two jobs can have the same."
        onLeave={checkClientNumber}
      />
    </div>
  </div>
);

export const JobRequirementsStep = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <TextField name="experienceMin" label="Min Experience (Years)" type="number" placeholder="e.g. 2" />
      <TextField name="experienceMax" label="Max Experience (Years)" type="number" placeholder="e.g. 8" />
      <SelectField
        name="workSchedule"
        label="Work Schedule"
        placeholder="Select work schedule"
        clearable
        options={WORK_SCHEDULES}
      />
      <TextField name="education" label="Education Requirements" placeholder="e.g. Bachelor's in Computer Science" />
      <SkillsField name="requiredSkills" />
      <SkillsField name="preferredSkills" />
      <TextField name="spokenLanguages" label="Spoken Languages" placeholder="e.g. English, Spanish" />
      <JobField name="documentsRequired" label="Required Documents" hint="Candidates see what they need to hand in.">
        {(field) => (
          <TagSelect
            value={field.value}
            onChange={field.onChange}
            groups={DOCUMENT_GROUPS}
            suggestions={USUAL_DOCUMENTS}
            noun="document"
            placeholder="Choose the documents"
            searchPlaceholder="Search, or type your own"
            tone="purple"
          />
        )}
      </JobField>
    </div>
  </div>
);

export const JobTermsStep = () => {
  const { control } = useFormContext<JobForm>();
  const [jobType, country, taxTerms, paymentTerms] = useWatch({
    control,
    name: ["jobType", "country", "taxTerms", "paymentTerms"],
  });
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <TextField name="positions" label="Number of Positions" type="number" placeholder="1" />
        <TextField name="maxSubmissions" label="Max Submissions" type="number" placeholder="No limit" />
        <SelectField
          name="taxTerms"
          label="Tax Terms"
          placeholder="Select tax terms"
          clearable
          options={toOptions(taxTermsFor(country), taxTerms)}
          hint={country ? `Those of ${country}, the country of the job.` : undefined}
        />
        <SelectField
          name="paymentTerms"
          label="Payment Terms"
          placeholder="Select payment terms"
          clearable
          options={toOptions(paymentTermsFor(jobType), paymentTerms)}
        />
        <SwitchField name="expensePaid" label="Expenses Paid" hint="Will the company cover job-related expenses?" />
        <SwitchField name="vendorEligible" label="Vendor Eligible" hint="Allow vendor partners to submit candidates?" />
        <SwitchField
          name="remoteWorkAllowed"
          label="Remote Work Allowed"
          hint="Indicate if candidates can work remotely."
        />
      </div>
    </div>
  );
};
