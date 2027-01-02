import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import type { Catalogue } from "@/services/automationService";
import type { TemplateContent } from "@/services/templateService";

interface AgentReachProps {
  module: string;
  content: TemplateContent;
  catalogue: Catalogue;
  onChange: (changes: TemplateContent) => void;
}

/** What belongs to one kind of record, so it goes when the agent is about another. */
export const NO_REACH: TemplateContent = { search_web: undefined, shown_in: undefined, section: undefined };

/** Whether an agent of this kind can do more than read a record. */
export const hasReach = ({ web_modules, report_places, page_sections }: Catalogue, module: string) =>
  web_modules.includes(module) ||
  report_places.some((place) => place.module === module) ||
  !!page_sections?.[module]?.length;

/** Whether an agent searches the web, and where its answers are shown. */
export const AgentReach = ({ module, content, catalogue, onChange }: AgentReachProps) => {
  const places = catalogue.report_places.filter((place) => place.module === module);
  const sections = catalogue.page_sections?.[module] ?? [];
  const place = places.find(({ key }) => key === content.shown_in);
  return (
    <fieldset className="space-y-4">
      <legend className="sr-only">Web and Page</legend>
      {sections.length > 0 && (
        <div className="space-y-2">
          <Field
            label="Show the Answer In"
            hint={
              place
                ? `It works when you open ${place.label} of a business partner, at most once a day. Only you see the answer.`
                : "The section of the page that holds the answer. Only you see it."
            }
          >
            <OptionSelect
              value={place?.key ?? content.section ?? sections[0].key}
              onChange={(key) =>
                onChange(
                  places.some((one) => one.key === key)
                    ? { shown_in: key, section: undefined }
                    : { shown_in: undefined, section: key },
                )
              }
              options={[...sections, ...places].map(({ key, label }) => ({ value: key, label }))}
            />
          </Field>
          <CheckField
            label="Also open the answer in a popup"
            checked={!!content.popup}
            onChange={(isOn) => onChange({ popup: isOn || undefined })}
          />
        </div>
      )}
      {catalogue.web_modules.includes(module) && (
        <div>
          <CheckField
            label="Search the web first"
            checked={!!content.search_web}
            onChange={(isOn) => onChange({ search_web: isOn || undefined })}
          />
          <p className="ml-6 text-xs text-muted-foreground">
            For news and anything else that isn't in the app. Your AI provider charges a little for each search, and
            Google allows it only with billing turned on for the key.
          </p>
        </div>
      )}
    </fieldset>
  );
};
