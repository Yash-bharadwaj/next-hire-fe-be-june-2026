import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { automationUrls } from "@/lib/automations";
import type { Catalogue, Idea } from "@/services/automationService";
import { AutomationSentence } from "./AutomationSentence";

const SHOWN = 6;

/** Ready-made automations, each with the problem it takes away. They open filled in. */
export const IdeasCard = ({ ideas, catalogue }: { ideas: Idea[]; catalogue: Catalogue }) => {
  const [showsAll, setShowsAll] = useState(false);
  if (!ideas.length) return null;
  return (
    <SectionCard title="Ready-made event bindings" tone="orange">
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(showsAll ? ideas : ideas.slice(0, SHOWN)).map((idea) => (
          <li key={idea.key} className="flex flex-col gap-2 rounded-lg border p-4">
            <h3 className="text-sm font-semibold text-foreground">{idea.problem}</h3>
            <div className="flex-1">
              <AutomationSentence
                catalogue={catalogue}
                connections={[]}
                automation={{ match: "all", conditions: [], ...idea }}
              />
            </div>
            <Button asChild variant="outline" size="sm" className="self-start">
              <Link to={automationUrls.create({ idea: idea.key })} aria-label={`Use "${idea.name}"`}>
                Use this
                <ArrowRight />
              </Link>
            </Button>
          </li>
        ))}
      </ul>
      {!showsAll && ideas.length > SHOWN && (
        <Button variant="link" size="sm" className="mt-3 px-0" onClick={() => setShowsAll(true)}>
          Show all {ideas.length}
        </Button>
      )}
    </SectionCard>
  );
};
