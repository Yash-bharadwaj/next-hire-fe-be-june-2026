import { Spinner } from "@/components/ui/spinner";
import { forwardRef } from "react";
import { type LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface IconButtonProps extends Omit<ButtonProps, "children" | "aria-label"> {
  /** What the button does. Shown as a tooltip and read out by screen readers. */
  label: string;
  icon: LucideIcon;
  iconClassName?: string;
  /** Shows a spinner instead of the icon and blocks further clicks. */
  loading?: boolean;
  /** For actions that delete or remove something. */
  danger?: boolean;
}

/** A button with only an icon. It always explains itself on hover and focus. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      label,
      icon: Icon,
      iconClassName,
      loading,
      danger,
      disabled,
      className,
      variant = "ghost",
      size = "icon-sm",
      type = "button",
      ...props
    },
    ref,
  ) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          type={type}
          variant={variant}
          size={size}
          aria-label={label}
          disabled={disabled || loading}
          className={cn("shrink-0", danger && "text-red-600 hover:bg-red-50 hover:text-red-700", className)}
          {...props}
        >
          {loading ? <Spinner /> : <Icon className={iconClassName} />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  ),
);
IconButton.displayName = "IconButton";
