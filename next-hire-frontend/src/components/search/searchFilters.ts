import { Briefcase, DollarSign, MapPin, Search, Tag, type LucideIcon } from "lucide-react";
import { formatCurrency } from "@/lib/format";

/** The filters that the candidate search and the job search have in common. */
export interface SearchFilters {
  search: string;
  location: string;
  skills: string;
  experienceMin: string;
  experienceMax: string;
  salaryMin: string;
  salaryMax: string;
}

export const NO_FILTERS: SearchFilters = {
  search: "",
  location: "",
  skills: "",
  experienceMin: "",
  experienceMax: "",
  salaryMin: "",
  salaryMax: "",
};

/** One filter in use, with what to change to take it away. */
export interface FilterChip<F> {
  label: string;
  icon: LucideIcon;
  without: Partial<F>;
}

/** What the page shows: the result of the filters, of an AI search, or of a job's matches. */
export type SearchRequest<F> =
  { kind: "filters"; filters: F; page: number } | { kind: "ai"; prompt: string } | { kind: "job"; jobId: string };

const isUpsideDown = (min: string, max: string) => min !== "" && max !== "" && Number(min) > Number(max);

export const wrongRanges = (filters: SearchFilters) => ({
  experience: isUpsideDown(filters.experienceMin, filters.experienceMax),
  salary: isUpsideDown(filters.salaryMin, filters.salaryMax),
});

const describeRange = (min: string, max: string, format: (value: string) => string, unit = "") => {
  if (min && max) return `${format(min)} - ${format(max)}${unit}`;
  return min ? `${format(min)}+${unit}` : `Up to ${format(max)}${unit}`;
};

const formatMoney = (value: string) => formatCurrency(Number(value));

/** Chips for the shared filters. A range the wrong way round gets none. */
export const describeFilters = (filters: SearchFilters): FilterChip<SearchFilters>[] => {
  const { search, location, skills, experienceMin, experienceMax, salaryMin, salaryMax } = filters;
  const wrong = wrongRanges(filters);
  const chips: FilterChip<SearchFilters>[] = [];
  if (search.trim()) chips.push({ label: `"${search.trim()}"`, icon: Search, without: { search: "" } });
  if (location.trim()) chips.push({ label: location.trim(), icon: MapPin, without: { location: "" } });
  if (skills.trim()) chips.push({ label: skills.trim(), icon: Tag, without: { skills: "" } });
  if ((experienceMin || experienceMax) && !wrong.experience) {
    chips.push({
      label: describeRange(experienceMin, experienceMax, String, " yrs exp"),
      icon: Briefcase,
      without: { experienceMin: "", experienceMax: "" },
    });
  }
  if ((salaryMin || salaryMax) && !wrong.salary) {
    chips.push({
      label: describeRange(salaryMin, salaryMax, formatMoney),
      icon: DollarSign,
      without: { salaryMin: "", salaryMax: "" },
    });
  }
  return chips;
};

const toNumber = (value: string) => (value ? Number(value) : undefined);

/** The shared filters as the server expects them. */
export const toSearchParams = (filters: SearchFilters) => ({
  search: filters.search.trim() || undefined,
  location: filters.location.trim() || undefined,
  skills: filters.skills.trim() || undefined,
  experience_min: toNumber(filters.experienceMin),
  experience_max: toNumber(filters.experienceMax),
  salary_min: toNumber(filters.salaryMin),
  salary_max: toNumber(filters.salaryMax),
});
