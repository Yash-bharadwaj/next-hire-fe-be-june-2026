import { CheckField } from "@/components/shared/CheckField";
import type { Catalogue } from "@/services/automationService";
import type { TemplateContent } from "@/services/templateService";

interface AgentReachProps {
  module: string;
  content: TemplateContent;
  catalogue: Catalogue;
  onChange: (changes: TemplateContent) => void;
}

/** Whether an agent of this kind can do more than read a record. */
export const hasReach = ({ web_modules, report_places }: Catalogue, module: string) =>
  web_modules.includes(module) || report_places.some((place) => place.module === module);

/** Whether an agent searches the web, and where its answers are shown. */
export const AgentReach = ({ module, content, catalogue, onChange }: AgentReachProps) => (
  <fieldset className="space-y-3">
    <legend className="sr-only">Web and Page</legend>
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
    {catalogue.report_places
      .filter((place) => place.module === module)
      .map(({ key, label }) => (
        <div key={key}>
          <CheckField
            label={`Show the answer in ${label}`}
            checked={content.shown_in === key}
            onChange={(isOn) => onChange({ shown_in: isOn ? key : undefined })}
          />
          <p className="ml-6 text-xs text-muted-foreground">
            It works when you open {label} of a business partner, at most once a day. Only you see the answer.
          </p>
        </div>
      ))}
  </fieldset>
);
