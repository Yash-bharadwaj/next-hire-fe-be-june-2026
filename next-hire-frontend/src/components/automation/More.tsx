import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** Something that few people need, closed until they ask for it. */
export const More = ({ title, children }: { title: string; children: ReactNode }) => (
  <Collapsible>
    <CollapsibleTrigger className="group/more flex items-center gap-1 text-sm text-blue-700 hover:underline">
      <ChevronRight className="size-4 transition-transform group-data-[state=open]/more:rotate-90" aria-hidden />
      {title}
    </CollapsibleTrigger>
    <CollapsibleContent className="space-y-3 pt-2">{children}</CollapsibleContent>
  </Collapsible>
);
