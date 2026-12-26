import { cn } from "@/lib/utils";

/** The logo of the app, for light backgrounds. The emails load the same file, so it has to keep its address. */
export const BrandLogo = ({ className }: { className?: string }) => (
  <img src="/logo.png" width={512} height={137} alt="The Next Hire" className={cn("h-9 w-auto", className)} />
);
