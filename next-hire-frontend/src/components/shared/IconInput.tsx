import { forwardRef, useState, type ComponentProps } from "react";
import { Eye, EyeOff, Lock, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface IconInputProps extends ComponentProps<typeof Input> {
  icon: LucideIcon;
}

/** An input with an icon in front, as used when signing in and up. */
export const IconInput = forwardRef<HTMLInputElement, IconInputProps>(({ icon: Icon, className, ...props }, ref) => (
  <div className="relative">
    <Icon aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
    <Input ref={ref} className={cn("pl-9", className)} {...props} />
  </div>
));
IconInput.displayName = "IconInput";

/** A password box with a button that shows what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<ComponentProps<typeof Input>, "type">>(
  ({ className, ...props }, ref) => {
    const [shown, setShown] = useState(false);
    const ToggleIcon = shown ? EyeOff : Eye;
    return (
      <div className="relative">
        <IconInput
          ref={ref}
          icon={Lock}
          type={shown ? "text" : "password"}
          className={cn("pr-10", className)}
          {...props}
        />
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          onClick={() => setShown(!shown)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/70 hover:text-muted-foreground"
        >
          <ToggleIcon className="size-4" />
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
