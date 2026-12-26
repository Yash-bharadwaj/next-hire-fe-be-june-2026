import { useState } from "react";
import { cn } from "@/lib/utils";

/** The logo of the website, which the emails use too. */
const LOGO = "https://framerusercontent.com/images/sBv7ff6VmYKaUobUSzYmEJGOzKw.png";

/** The logo of the app, for light backgrounds. The name in letters takes its place when it can't be loaded. */
export const BrandLogo = ({ className }: { className?: string }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="font-semibold text-foreground">thenexthire</span>;
  return (
    <img
      src={LOGO}
      width={600}
      height={160}
      alt="The Next Hire"
      onError={() => setFailed(true)}
      className={cn("h-9 w-auto", className)}
    />
  );
};
