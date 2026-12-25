import { FileText, Download } from "lucide-react";
import { DocumentLink } from "@/components/DocumentLink";
import { IconCard } from "@/components/shared/IconCard";

/** The resume on a detail page, or the message that there is none. */
export const ResumeCard = ({ title = "Resume", documentKey }: { title?: string; documentKey?: string | null }) => (
  <IconCard icon={FileText} title={title}>
    {documentKey ? (
      <DocumentLink documentKey={documentKey} className="flex items-center gap-2 text-blue-700 hover:underline">
        <Download className="size-4" />
        Open Resume
      </DocumentLink>
    ) : (
      <p className="text-muted-foreground">No resume on file.</p>
    )}
  </IconCard>
);
