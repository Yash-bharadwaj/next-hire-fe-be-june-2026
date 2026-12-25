import type { LucideIcon } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/** A menu entry for something that isn't built yet: visible, but clearly not clickable. */
export const SoonMenuItem = ({ icon: Icon, label }: { icon?: LucideIcon; label: string }) => (
  <DropdownMenuItem disabled>
    {Icon && <Icon />}
    {label}
    <span className="ml-auto pl-3 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Soon</span>
  </DropdownMenuItem>
);
