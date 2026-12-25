import type { ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AccessDenied } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/hooks/useGoBack";
import { useAccess } from "@/hooks/useAccess";

/** Shows a page only to people who may open it, as listed in config/pages. */
export const PageAccess = ({ children = <Outlet /> }: { children?: ReactNode }) => {
  const { mayOpen } = useAccess();
  const { pathname } = useLocation();
  const goBack = useGoBack("/dashboard");
  if (mayOpen(pathname)) return <>{children}</>;
  return (
    <AccessDenied
      message="This page is for another type of account."
      action={
        <Button variant="outline" onClick={goBack}>
          Go back
        </Button>
      }
    />
  );
};
