import { IconButton } from "@/components/shared/IconButton";
import { forwardRef } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

// Passes on the ref and every other prop: the menu around it needs them to
// open and close.
export const ActionsMenuTrigger = forwardRef<HTMLButtonElement, ButtonProps>((props, ref) => (
  <Button ref={ref} variant="outline" size="sm" {...props}>
    <MoreHorizontal />
    Actions
    <ChevronDown />
  </Button>
));
ActionsMenuTrigger.displayName = "ActionsMenuTrigger";

/** The three-dot button at the end of a table row or card. */
export const RowActionsTrigger = forwardRef<HTMLButtonElement, Omit<ButtonProps, "children"> & { label?: string }>(
  ({ label = "Actions", ...props }, ref) => <IconButton ref={ref} label={label} icon={MoreHorizontal} {...props} />,
);
RowActionsTrigger.displayName = "RowActionsTrigger";
