import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TONES = {
  green: "border-green-200/50",
  blue: "border-blue-200/50",
  purple: "border-purple-200/50",
  orange: "border-orange-200/50",
};

interface SectionCardProps {
  title: ReactNode;
  tone?: keyof typeof TONES;
  /** Beside the title, such as a button or a count. */
  action?: ReactNode;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

/** A block of a detail page, with a title and a tinted border. */
export const SectionCard = ({
  title,
  tone = "green",
  action,
  className,
  contentClassName,
  children,
}: SectionCardProps) => (
  <Card className={cn("card-gradient shadow-lg", TONES[tone], className)}>
    <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
      <CardTitle>{title}</CardTitle>
      {action}
    </CardHeader>
    <CardContent className={contentClassName}>{children}</CardContent>
  </Card>
);
