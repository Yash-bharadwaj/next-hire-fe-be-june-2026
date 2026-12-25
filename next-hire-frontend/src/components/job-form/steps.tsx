import { DateField, JobField, SelectField, SwitchField, TextField } from "@/components/job-form/fields";
import { TagInput } from "@/components/shared/TagInput";

const toOptions = (values: string[]) => values.map((value) => ({ value, label: value }));

const WORK_SCHEDULES = [
  { value: "day_shift", label: "Day Shift" },
  { value: "night_shift", label: "Night Shift" },
  { value: "rotating_shift", label: "Rotating Shift" },
  { value: "flexible", label: "Flexible" },
];
const TAX_TERMS = toOptions(["W2", "1099", "Corp to Corp"]);
const PAYMENT_TERMS = toOptions(["Net 15", "Net 30", "Net 45", "Net 60"]);

export const JobDetailsStep = () => (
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
      <TextField name="clientJobId" label="Client Job ID" placeholder="e.g. TC-001" />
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
      <JobField name="requiredSkills" label="Primary Skills">
        {(field) => <TagInput value={field.value} onChange={field.onChange} placeholder="Add a skill" />}
      </JobField>
      <JobField name="preferredSkills" label="Secondary Skills">
        {(field) => (
          <TagInput value={field.value} onChange={field.onChange} placeholder="Add a secondary skill" tone="blue" />
        )}
      </JobField>
      <TextField name="spokenLanguages" label="Spoken Languages" placeholder="e.g. English, Spanish" />
      <TextField name="documentsRequired" label="Required Documents" placeholder="e.g. Resume, Portfolio, References" />
    </div>
  </div>
);

export const JobTermsStep = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <TextField name="positions" label="Number of Positions" type="number" placeholder="1" />
      <TextField name="maxSubmissions" label="Max Submissions" type="number" placeholder="No limit" />
      <SelectField name="taxTerms" label="Tax Terms" placeholder="Select tax terms" clearable options={TAX_TERMS} />
      <SelectField
        name="paymentTerms"
        label="Payment Terms"
        placeholder="Select payment terms"
        clearable
        options={PAYMENT_TERMS}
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
