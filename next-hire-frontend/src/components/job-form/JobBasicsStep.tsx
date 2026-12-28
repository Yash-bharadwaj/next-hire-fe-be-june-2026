import { ContactDialog } from "@/components/partner/ContactDialog";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormContext, useWatch } from "react-hook-form";
import { Link } from "react-router-dom";
import { JobField, SelectField, SwitchField, TextField } from "@/components/job-form/fields";
import type { JobForm } from "@/components/job-form/jobForm";
import { PayFields } from "@/components/job-form/PayFields";
import type { StepProps } from "@/components/job-form/steps";
import { useJobPlace } from "@/components/job-form/useJobPlace";
import { CitySelect, CountrySelect, StateSelect } from "@/components/location-fields";
import { paymentTermsFor, usualPeriod } from "@/config/jobTerms";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { SelectItem } from "@/components/ui/select";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { isAllowed } from "@/lib/access";
import { formatPersonName } from "@/lib/format";
import { JOB_TYPE_OPTIONS, PRIORITY_OPTIONS, statusOptions } from "@/lib/status";
import { businessPartnerService, type BusinessPartnerContact } from "@/services/businessPartnerService";

const STATUSES = statusOptions("job");
const ADD_CONTACT = "add";

export const JobBasicsStep = ({ job }: StepProps) => {
  const mayHide = !job || isAllowed(job, "job.hide");
  const { control, setValue, getValues, formState } = useFormContext<JobForm>();
  const { dirtyFields } = formState;
  const [clientId, otherCompany, country, state] = useWatch({
    control,
    name: ["clientId", "otherCompany", "country", "state"],
  });
  const { possiblePlaces, choosePlace, chooseCountry, suggestCountry, readLocation, suggestLocation } =
    useJobPlace(job);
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

  /** How a job is paid depends on its type. */
  const followJobType = (jobType: string) => {
    if (!paymentTermsFor(jobType).includes(getValues("paymentTerms"))) setValue("paymentTerms", "");
    const hasSalary = getValues("salaryMin") || getValues("salaryMax");
    if (!dirtyFields.salaryPeriod && !hasSalary) setValue("salaryPeriod", usualPeriod(jobType));
  };

  const contactPlaceholder = !clientId
    ? "Select a client first"
    : contacts.isLoading
      ? "Loading contacts..."
      : "Select contact";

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
                if (!job) void suggestCountry(clients.data?.find(({ id }) => id === value)?.country);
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
        <SelectField
          name="jobType"
          label="Job Type"
          required
          placeholder="Select type"
          options={JOB_TYPE_OPTIONS}
          onChosen={followJobType}
        />
        <SelectField
          name="priority"
          label="Priority"
          required
          placeholder="Select priority"
          options={PRIORITY_OPTIONS}
        />
        <SelectField name="status" label="Job Status" required placeholder="Select status" options={STATUSES} />
        <TextField
          name="location"
          label="Location"
          required
          placeholder="e.g. Pune, India or Remote"
          onLeave={(location) => void readLocation(location)}
        />
      </div>

      {possiblePlaces.length > 0 && (
        <div role="group" aria-label="Which Country" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">There are several places with this name. Which one is it?</span>
          {possiblePlaces.map((place) => (
            <Button key={place.country} type="button" variant="outline" size="sm" onClick={() => choosePlace(place)}>
              {[place.state, place.country].filter(Boolean).join(", ")}
            </Button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <JobField name="country" label="Country">
          {(field) => (
            <CountrySelect
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                chooseCountry(value);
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
      </div>
      <PayFields />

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
