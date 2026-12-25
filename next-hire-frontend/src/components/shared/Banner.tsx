import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  info: { icon: Info, box: "border-blue-200 bg-blue-50 text-blue-900", iconColor: "text-blue-600" },
  success: { icon: CheckCircle, box: "border-green-200 bg-green-50 text-green-900", iconColor: "text-green-600" },
  warning: { icon: AlertTriangle, box: "border-amber-200 bg-amber-50 text-amber-900", iconColor: "text-amber-600" },
  error: { icon: XCircle, box: "border-red-200 bg-red-50 text-red-900", iconColor: "text-red-600" },
};

interface BannerProps {
  tone?: keyof typeof TONES;
  title?: ReactNode;
  children?: ReactNode;
  /** A button on the right. */
  action?: ReactNode;
  className?: string;
}

/** A message that stays on the page. For one that goes away by itself, use a toast. */
export const Banner = ({ tone = "info", title, children, action, className }: BannerProps) => {
  const { icon: Icon, box, iconColor } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn("flex flex-wrap items-start gap-3 rounded-lg border p-3 text-sm sm:flex-nowrap", box, className)}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor)} />
      <div className="min-w-[70%] flex-1 space-y-1 sm:min-w-0">
        {title && <p className="font-medium">{title}</p>}
        {children}
      </div>
      {action}
    </div>
  );
};
