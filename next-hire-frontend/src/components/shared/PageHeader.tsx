import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";

interface PageHeaderProps {
  title: ReactNode;
  /** Shown in brackets after the title; left out while unknown or zero. */
  count?: number;
  description?: ReactNode;
  /** A picture or avatar in front of the title. */
  media?: ReactNode;
  /** Chips after the title, such as a status or an active filter. */
  badges?: ReactNode;
  /** Buttons on the right. */
  actions?: ReactNode;
  onBack?: () => void;
}

/** The top of every page: title, what the page is for, and its main actions. */
export const PageHeader = ({ title, count, description, media, badges, actions, onBack }: PageHeaderProps) => (
  <header className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
      {onBack && <IconButton label="Back" icon={ArrowLeft} onClick={onBack} />}
      {media}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-roboto-slab text-xl font-bold text-foreground md:text-2xl">
            {title}
            {count ? ` (${count})` : ""}
          </h1>
          {badges}
        </div>
        {description && <div className="font-roboto-slab text-sm text-muted-foreground">{description}</div>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>
);
