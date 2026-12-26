import type { ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AccessDenied } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/hooks/useGoBack";
import { useAccess } from "@/hooks/useAccess";

/** Shows a page only to people who may open it, as listed in config/pages. */
export const PageAccess = ({ children = <Outlet /> }: { children?: ReactNode }) => {
  const { mayOpen } = useAccess();
  const { pathname, search } = useLocation();
  const goBack = useGoBack("/dashboard");
  if (mayOpen(pathname + search)) return <>{children}</>;
  return (
    <AccessDenied
      message="Your role doesn't include this page."
      action={
        <Button variant="outline" onClick={goBack}>
          Go Back
        </Button>
      }
    />
  );
};
