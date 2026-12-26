import { useState, type ReactNode } from "react";
import { Bot, MapPin, RotateCcw, Search, Send, SlidersHorizontal, Sparkles, Tag } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { SearchInput } from "@/components/shared/SearchInput";
import { wrongRanges, type FilterChip, type SearchFilters } from "@/components/search/searchFilters";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export type SearchSection = "ai" | "filters";

interface AiSearchBoxProps {
  label: string;
  placeholder: string;
  hint: string;
  searching: boolean;
  onSearch: (prompt: string) => void;
  /** Shown under the box, such as what the AI understood. */
  children?: ReactNode;
}

export const AiSearchBox = ({ label, placeholder, hint, searching, onSearch, children }: AiSearchBoxProps) => {
  const [prompt, setPrompt] = useState("");
  const search = () => {
    if (prompt.trim() && !searching) onSearch(prompt.trim());
  };

  return (
    <div className="space-y-3">
      <Field label={label} htmlFor="ai-prompt">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchInput
            id="ai-prompt"
            icon={Bot}
            value={prompt}
            onChange={setPrompt}
            placeholder={placeholder}
            onEnter={search}
            className="flex-1"
          />
          <Button onClick={search} disabled={!prompt.trim()} className="shrink-0" loading={searching}>
            <Send />
            Search
          </Button>
        </div>
      </Field>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {children}
    </div>
  );
};

interface RangeFieldProps {
  label: string;
  min: string;
  max: string;
  step?: number;
  wrong: boolean;
  onChange: (range: { min: string; max: string }) => void;
  onEnter: () => void;
}

const RangeField = ({ label, min, max, step, wrong, onChange, onEnter }: RangeFieldProps) => {
  const inputProps = {
    type: "number",
    min: 0,
    step,
    inputMode: "numeric",
    "aria-invalid": wrong,
    onKeyDown: (event: React.KeyboardEvent) => event.key === "Enter" && onEnter(),
  } as const;
  return (
    <Field label={label} error={wrong && "Min can't be greater than max"}>
      <div className="flex items-center gap-2">
        <Input
          {...inputProps}
          placeholder="Min"
          aria-label={`${label}, minimum`}
          value={min}
          onChange={(event) => onChange({ min: event.target.value, max })}
        />
        <span className="shrink-0 text-sm text-muted-foreground">to</span>
        <Input
          {...inputProps}
          id={undefined}
          placeholder="Max"
          aria-label={`${label}, maximum`}
          value={max}
          onChange={(event) => onChange({ min, max: event.target.value })}
        />
      </div>
    </Field>
  );
};

interface SearchPanelProps<F extends SearchFilters> {
  openSections: SearchSection[];
  onOpenSectionsChange: (sections: SearchSection[]) => void;
  /** Usually an `AiSearchBox`. */
  aiSection: ReactNode;
  filters: F;
  onFiltersChange: (filters: F) => void;
  chips: FilterChip<F>[];
  keywordsPlaceholder: string;
  skillsHint?: string;
  /** Left out: not to be searched by. */
  salaryLabel?: string;
  /** The filters only this search has. */
  children: ReactNode;
  searching: boolean;
  onSearch: (filters: F) => void;
  onClear: () => void;
}

/** The top of a search page: search in plain English, or with filters. */
export const SearchPanel = <F extends SearchFilters>({
  openSections,
  onOpenSectionsChange,
  aiSection,
  filters,
  onFiltersChange,
  chips,
  keywordsPlaceholder,
  skillsHint,
  salaryLabel,
  children,
  searching,
  onSearch,
  onClear,
}: SearchPanelProps<F>) => {
  const wrong = wrongRanges(filters);
  const blocked = wrong.experience || wrong.salary;
  const update = (change: Partial<SearchFilters>) => onFiltersChange({ ...filters, ...change });
  const search = () => {
    if (!blocked) onSearch(filters);
  };

  return (
    <Card>
      <CardContent className="p-4 sm:p-6">
        <Accordion
          type="multiple"
          value={openSections}
          onValueChange={(sections) => onOpenSectionsChange(sections as SearchSection[])}
          className="space-y-3"
        >
          <AccordionItem
            value="ai"
            className="rounded-lg border border-purple-200 bg-gradient-to-r from-purple-50 to-indigo-50 px-4"
          >
            <AccordionTrigger className="py-3 hover:no-underline">
              <span className="flex items-center gap-2 font-semibold text-purple-900">
                <Sparkles className="size-4 text-purple-600" />
                AI Search
              </span>
            </AccordionTrigger>
            <AccordionContent>{aiSection}</AccordionContent>
          </AccordionItem>

          <AccordionItem value="filters" className="rounded-lg border px-4">
            <AccordionTrigger className="py-3 hover:no-underline">
              <span className="flex items-center gap-2 font-semibold text-foreground">
                <SlidersHorizontal className="size-4 text-green-600" />
                Filters
                {chips.length > 0 && (
                  <Badge variant="secondary" className="ml-1">
                    {chips.length} active
                  </Badge>
                )}
              </span>
            </AccordionTrigger>
            <AccordionContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Keywords" htmlFor="search">
                  <SearchInput
                    id="search"
                    value={filters.search}
                    onChange={(value) => update({ search: value })}
                    placeholder={keywordsPlaceholder}
                    onEnter={search}
                  />
                </Field>
                <Field label="Location" htmlFor="location">
                  <SearchInput
                    id="location"
                    icon={MapPin}
                    value={filters.location}
                    onChange={(value) => update({ location: value })}
                    placeholder="City, state, remote..."
                    onEnter={search}
                  />
                </Field>
                <Field label="Skills" htmlFor="skills" hint={skillsHint}>
                  <SearchInput
                    id="skills"
                    icon={Tag}
                    value={filters.skills}
                    onChange={(value) => update({ skills: value })}
                    placeholder="React, Node.js..."
                    onEnter={search}
                  />
                </Field>
                <RangeField
                  label="Experience (Years)"
                  min={filters.experienceMin}
                  max={filters.experienceMax}
                  wrong={wrong.experience}
                  onChange={({ min, max }) => update({ experienceMin: min, experienceMax: max })}
                  onEnter={search}
                />
                {salaryLabel && (
                  <RangeField
                    label={salaryLabel}
                    min={filters.salaryMin}
                    max={filters.salaryMax}
                    step={1000}
                    wrong={wrong.salary}
                    onChange={({ min, max }) => update({ salaryMin: min, salaryMax: max })}
                    onEnter={search}
                  />
                )}
                {children}
              </div>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                  {chips.map((chip) => (
                    <RemovableChip
                      key={chip.label}
                      icon={chip.icon}
                      label={chip.label}
                      onRemove={() => {
                        const rest = { ...filters, ...chip.without };
                        onFiltersChange(rest);
                        const left = wrongRanges(rest);
                        if (!left.experience && !left.salary) onSearch(rest);
                      }}
                    />
                  ))}
                </div>
                <div className="flex shrink-0 gap-2">
                  {chips.length > 0 && (
                    <Button variant="ghost" onClick={onClear}>
                      <RotateCcw />
                      Clear All
                    </Button>
                  )}
                  <Button onClick={search} disabled={blocked} loading={searching}>
                    <Search />
                    Search
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
};
