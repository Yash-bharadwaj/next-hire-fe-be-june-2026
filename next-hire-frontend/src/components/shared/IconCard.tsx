import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface IconCardProps {
  icon: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  /** Beside the title, usually one button. */
  action?: ReactNode;
  /** Shows placeholders in place of the content. */
  loading?: boolean;
  children: ReactNode;
}

/** A card with a small icon before its title. */
export const IconCard = ({ icon: Icon, title, description, action, loading, children }: IconCardProps) => (
  <Card>
    <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
      <div className="space-y-1">
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4" />
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </div>
      {action}
    </CardHeader>
    <CardContent className="space-y-3 text-sm">{loading ? <RowsSkeleton /> : children}</CardContent>
  </Card>
);
