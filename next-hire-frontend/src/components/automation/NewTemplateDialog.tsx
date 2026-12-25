import type { LucideIcon } from "lucide-react";
import { Bot, FileInput, FileOutput, FileText, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { templateUrls } from "@/lib/automations";
import type { Catalogue } from "@/services/automationService";
import type { Starter, TemplateKind } from "@/services/templateService";

export const KIND_ICONS: Record<TemplateKind, LucideIcon> = {
  email: Mail,
  document: FileText,
  import: FileInput,
  mapping: FileOutput,
  agent: Bot,
};

const StartLink = ({ kind, to, title, text }: { kind: TemplateKind; to: string; title: string; text?: string }) => {
  const Icon = KIND_ICONS[kind];
  return (
    <Link
      to={to}
      className="flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        {text && <span className="block text-xs text-muted-foreground">{text}</span>}
      </span>
    </Link>
  );
};

interface StartLinksProps {
  kinds: TemplateKind[];
  starters: Starter[];
  catalogue: Catalogue;
}

/** Everything a new template can start from: empty, or an example to change. */
export const StartLinks = ({ kinds, starters, catalogue }: StartLinksProps) => (
  <div className="grid gap-2 text-left sm:grid-cols-2">
    {catalogue.choices.templates
      .filter(({ key }) => kinds.includes(key))
      .map(({ key, label, description }) => (
        <StartLink
          key={key}
          kind={key}
          to={templateUrls.create(key)}
          title={key === "agent" ? "Your own agent" : `Empty ${label.toLowerCase()}`}
          text={description}
        />
      ))}
    {starters
      .filter(({ kind }) => kinds.includes(kind))
      .map(({ kind, name, purpose }) => (
        <StartLink
          key={name}
          kind={kind}
          to={templateUrls.create(kind, { starter: name })}
          title={name}
          text={purpose}
        />
      ))}
  </div>
);

export const NewTemplateDialog = ({ onClose, ...links }: StartLinksProps & { onClose: () => void }) => (
  <Dialog open onOpenChange={onClose}>
    <DialogContent size="lg">
      <DialogHeader>
        <DialogTitle>Start with</DialogTitle>
        <DialogDescription>Every example becomes your own copy, which you can change.</DialogDescription>
      </DialogHeader>
      <StartLinks {...links} />
    </DialogContent>
  </Dialog>
);
