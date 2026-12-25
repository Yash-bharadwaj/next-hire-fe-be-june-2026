import { AlertTriangle, Check, Info, X, type LucideIcon } from "lucide-react";
import { Toaster as Sonner } from "sonner";
import { Spinner } from "@/components/ui/spinner";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const ToastIcon = ({ icon: Icon, className }: { icon: LucideIcon; className: string }) => (
  <span className={cn("flex size-7 items-center justify-center rounded-full", className)}>
    <Icon aria-hidden className="size-4" strokeWidth={2.5} />
  </span>
);

/** Shows every message sent with `toast` from "sonner". Its look is in index.css, under "Toasts". */
export const Toaster = () => {
  // On a phone the buttons of a form are at the bottom, so messages come from the top.
  const isMobile = useIsMobile();
  return (
    <Sonner
      position={isMobile ? "top-center" : "bottom-right"}
      theme="light"
      closeButton
      gap={10}
      icons={{
        success: <ToastIcon icon={Check} className="bg-green-100 text-green-700" />,
        error: <ToastIcon icon={X} className="bg-red-100 text-red-600" />,
        warning: <ToastIcon icon={AlertTriangle} className="bg-amber-100 text-amber-700" />,
        info: <ToastIcon icon={Info} className="bg-blue-100 text-blue-700" />,
        loading: <Spinner className="size-6 text-primary" />,
      }}
    />
  );
};
