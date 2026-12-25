import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";

const SIZES = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-12 w-12 text-sm",
  lg: "h-14 w-14 text-lg",
  xl: "h-24 w-24 text-2xl",
};

interface UserAvatarProps {
  name?: string | null;
  /** A photo. The initials show while it loads or when there is none. */
  src?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}

/** A person's photo, or their initials. */
export const UserAvatar = ({ name, src, size = "sm", className }: UserAvatarProps) => (
  <Avatar className={cn(SIZES[size], className)}>
    {src && <AvatarImage src={src} alt="" className="object-cover" />}
    <AvatarFallback className="bg-green-100 font-semibold text-green-700">{getInitials(name)}</AvatarFallback>
  </Avatar>
);
