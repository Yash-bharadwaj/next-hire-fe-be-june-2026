import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormContext, useWatch } from "react-hook-form";
import { EMPTY_JOB_FORM, type JobForm } from "@/components/job-form/jobForm";
import { taxTermsFor } from "@/config/jobTerms";
import { useAuth } from "@/contexts/AuthContext";
import { findCountry, findPlaces, type Place } from "@/lib/location-data";
import type { Job } from "@/services/recruiterService";

const placesOf = (location: string) => ({
  queryKey: ["locations", "find", location],
  queryFn: () => findPlaces(location),
  staleTime: Infinity,
});

/**
 * Where a job is, and what follows from that: the money it is paid in, and the
 * tax terms there are. What somebody chose themselves stays as it is.
 */
export const useJobPlace = (job?: Job) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { setValue, getValues, getFieldState, formState } = useFormContext<JobForm>();
  // Read here, because the form only keeps track of what somebody reads.
  const { dirtyFields } = formState;
  const [state, city] = useWatch<JobForm, ["state", "city"]>({ name: ["state", "city"] });
  // The location of a job that is here already was read when somebody typed it.
  const [location, setLocation] = useState(() => (job ? "" : getValues("location").trim()));
  const [answeredFor, setAnsweredFor] = useState("");
  const { data: places = [] } = useQuery({ ...placesOf(location), enabled: Boolean(location) });

  /** What belongs to a country goes with it. Pay that was agreed on stays in its money. */
  const followCountry = async (country: string) => {
    if (!taxTermsFor(country).includes(getValues("taxTerms"))) setValue("taxTerms", "");
    if (job && (getValues("salaryMin") || getValues("salaryMax"))) return;
    const found = await findCountry(country);
    if (found?.currency && !getFieldState("currency").isDirty) setValue("currency", found.currency);
  };

  const moveTo = ({ country, state, city }: Place) => {
    const isElsewhere = country !== getValues("country");
    setValue("country", country);
    setValue("state", state ?? "");
    setValue("city", city ?? "");
    if (isElsewhere) void followCountry(country);
  };

  return {
    /** The countries that a location could be in, as long as nobody has said which one it is. */
    possiblePlaces:
      places.length > 1 && location !== answeredFor && !dirtyFields.country && !state && !city ? places : [],
    choosePlace: (place: Place) => {
      setAnsweredFor(location);
      moveTo(place);
    },
    /** Somebody chose the country in its own field. */
    chooseCountry: (country: string) => {
      setValue("state", "");
      setValue("city", "");
      void followCountry(country);
    },
    /** The client's country is most likely that of the job, if nothing says more. */
    suggestCountry: async (name?: string | null) => {
      if (!name || dirtyFields.country || state || city || getValues("otherCompany")) return;
      const found = await findCountry(name);
      if (found && found.name !== getValues("country")) moveTo({ country: found.name, state: null, city: null });
    },
    /** Of several countries with a "Hyderabad", our own or the client's is the likely one. Otherwise we ask. */
    readLocation: async (typed: string) => {
      const text = typed.trim();
      if (!text || text === location || text === job?.location) return;
      setLocation(text);
      // They belong to the location before, unless somebody chose them.
      if (!dirtyFields.state && !dirtyFields.city) {
        setValue("state", "");
        setValue("city", "");
      }
      // Without an answer, somebody chooses the country.
      const found = await queryClient.fetchQuery(placesOf(text)).catch((): Place[] => []);
      if (getFieldState("country").isDirty) return;
      const country = getValues("country");
      const isKnown = Boolean(user?.company_country) || country !== EMPTY_JOB_FORM.country;
      const place = found.length === 1 ? found[0] : isKnown && found.find((one) => one.country === country);
      if (place) moveTo(place);
    },
    /** "Hyderabad, India", as long as nobody wrote a location of their own. */
    suggestLocation: (city: string) => {
      if (dirtyFields.location || (job && getValues("location"))) return;
      setValue("location", [city, getValues("country")].filter(Boolean).join(", "), { shouldValidate: true });
    },
  };
};
