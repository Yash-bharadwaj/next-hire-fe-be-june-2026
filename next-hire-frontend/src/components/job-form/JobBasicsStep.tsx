import { ContactDialog } from "@/components/partner/ContactDialog";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormContext, useWatch } from "react-hook-form";
import { Link } from "react-router-dom";
import { JobField, SelectField, SwitchField, TextField } from "@/components/job-form/fields";
import type { JobForm } from "@/components/job-form/jobForm";
import { CitySelect, CountrySelect, CurrencySelect, StateSelect } from "@/components/location-fields";
import { Combobox } from "@/components/ui/combobox";
import { SelectItem } from "@/components/ui/select";
import { useAccess } from "@/hooks/useAccess";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { isAllowed } from "@/lib/access";
import { formatPersonName } from "@/lib/format";
import { getCountries } from "@/lib/location-data";
import { JOB_TYPE_OPTIONS, PRIORITY_OPTIONS, statusOptions } from "@/lib/status";
import { businessPartnerService, type BusinessPartnerContact } from "@/services/businessPartnerService";
import type { Job } from "@/services/recruiterService";

const STATUSES = statusOptions("job");
const ADD_CONTACT = "add";

export const JobBasicsStep = ({ job }: { job?: Job }) => {
  const { seesPay } = useAccess();
  const mayHide = !job || isAllowed(job, "job.hide");
  const { control, setValue, getValues, formState } = useFormContext<JobForm>();
  const { dirtyFields } = formState;
  const [clientId, otherCompany, jobType, country, state] = useWatch({
    control,
    name: ["clientId", "otherCompany", "jobType", "country", "state"],
  });
  const [addingContact, setAddingContact] = useState(false);
  const queryClient = useQueryClient();

  const clients = useQuery({ queryKey: ["client-options"], queryFn: () => businessPartnerService.getClientOptions() });
  const contactsKey = ["business-partner-contacts", clientId];
  const contacts = useQuery({
    queryKey: contactsKey,
    queryFn: () => businessPartnerService.getContacts(clientId),
    enabled: Boolean(clientId),
  });
  const team = useTeamMembers().map((member) => ({
    value: member.id,
    label: formatPersonName(member) ?? member.email,
  }));

  /** A new job is mostly in the client's country, and paid in its currency. */
  const suggestPlace = async (country?: string | null) => {
    if (!country || dirtyFields.country || dirtyFields.currency || getValues("otherCompany")) return;
    const found = (await getCountries()).find(({ name, isoCode }) => [name, isoCode].includes(country));
    if (!found) return;
    if (found.name !== getValues("country")) {
      setValue("country", found.name);
      setValue("state", "");
      setValue("city", "");
    }
    if (found.currency) setValue("currency", found.currency);
  };

  /** "Hyderabad, India", as long as nobody wrote a location of their own. */
  const suggestLocation = (city: string) => {
    if (!dirtyFields.location && !(job && getValues("location"))) {
      setValue("location", [city, country].filter(Boolean).join(", "), { shouldValidate: true });
    }
  };

  const contactPlaceholder = !clientId
    ? "Select a client first"
    : contacts.isLoading
      ? "Loading contacts..."
      : "Select contact";
  const isContract = jobType === "contract";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <TextField name="title" label="Job Title" required placeholder="e.g. Senior React Developer" />
        <JobField
          name="clientId"
          label="Client"
          required={!otherCompany}
          hint={
            otherCompany && !clientId ? (
              `The company is ${otherCompany}. Choose a client only if it is one of yours.`
            ) : clients.data?.length === 0 ? (
              <>
                No clients yet.{" "}
                <Link to="/dashboard/business-partners" className="text-green-700 underline hover:text-green-800">
                  Add one in Business Partners
                </Link>
              </>
            ) : undefined
          }
        >
          {(field) => (
            <Combobox
              options={(clients.data ?? []).map((client) => ({ value: client.id, label: client.name }))}
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                setValue("clientContactId", "");
                if (!job) void suggestPlace(clients.data?.find(({ id }) => id === value)?.country);
              }}
              placeholder="Select client"
              searchPlaceholder="Search client..."
              emptyText="No client found."
              loading={clients.isLoading}
            />
          )}
        </JobField>
        <SelectField
          name="clientContactId"
          label="Client Contact"
          placeholder={contactPlaceholder}
          disabled={!clientId}
          clearable
          options={(contacts.data ?? []).map((contact) => ({
            value: contact.id,
            label: contact.title ? `${contact.name}, ${contact.title}` : contact.name,
          }))}
          onSelect={(value) => {
            if (value !== ADD_CONTACT) return false;
            setAddingContact(true);
            return true;
          }}
        >
          <SelectItem value={ADD_CONTACT} className="font-medium text-green-700">
            <Plus className="mr-1 inline size-4" />
            Add Contact
          </SelectItem>
        </SelectField>
        <SelectField
          name="primaryRecruiterId"
          label="Primary Recruiter"
          placeholder="Select recruiter"
          clearable
          options={team}
        />
        <SelectField
          name="accountManagerId"
          label="Account Manager"
          placeholder="Select account manager"
          clearable
          options={team}
        />
        <div className="md:col-span-2">
          <SwitchField
            name="isConfidential"
            label="Confidential"
            hint={
              mayHide
                ? "Only the people on this job and administrators can see it. Team leads, candidates and vendors can't find it."
                : "Only the people on this job and administrators can change this."
            }
            disabled={!mayHide}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
        <SelectField name="jobType" label="Job Type" required placeholder="Select type" options={JOB_TYPE_OPTIONS} />
        <SelectField
          name="priority"
          label="Priority"
          required
          placeholder="Select priority"
          options={PRIORITY_OPTIONS}
        />
        <SelectField name="status" label="Job Status" required placeholder="Select status" options={STATUSES} />
        <TextField name="location" label="Location" required placeholder="e.g. San Francisco, CA or Remote" />
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <JobField name="country" label="Country">
          {(field) => (
            <CountrySelect
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                setValue("state", "");
                setValue("city", "");
              }}
            />
          )}
        </JobField>
        <JobField name="state" label="State">
          {(field) => (
            <StateSelect
              country={country}
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                setValue("city", "");
              }}
            />
          )}
        </JobField>
        <JobField name="city" label="City">
          {(field) => (
            <CitySelect
              country={country}
              state={state}
              value={field.value}
              onChange={(city) => {
                field.onChange(city);
                suggestLocation(city);
              }}
            />
          )}
        </JobField>
        {isContract ? (
          seesPay && (
            <>
              <TextField name="billRateMin" label="Min Bill Rate (per Hour)" type="number" placeholder="e.g. 80" />
              <TextField name="billRateMax" label="Max Bill Rate (per Hour)" type="number" placeholder="e.g. 120" />
            </>
          )
        ) : (
          <>
            <TextField name="salaryMin" label="Min Salary" type="number" placeholder="e.g. 120000" />
            <TextField name="salaryMax" label="Max Salary" type="number" placeholder="e.g. 150000" />
          </>
        )}
        <JobField name="currency" label="Currency">
          {(field) => <CurrencySelect value={field.value} onChange={field.onChange} />}
        </JobField>
      </div>

      {addingContact && (
        <ContactDialog
          partnerId={clientId}
          onClose={() => setAddingContact(false)}
          onSaved={(contact) => {
            queryClient.setQueryData<BusinessPartnerContact[]>(contactsKey, (known = []) => [...known, contact]);
            setValue("clientContactId", contact.id);
            setAddingContact(false);
          }}
        />
      )}
    </div>
  );
};
