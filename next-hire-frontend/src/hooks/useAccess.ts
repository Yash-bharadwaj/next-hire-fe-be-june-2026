import { useMemo } from "react";
import { pageRule } from "@/config/pages";
import { useAuth } from "@/contexts/AuthContext";
import { isAllowed, type RuleName } from "@/lib/access";

/**
 * What the signed-in person may do in general. For one record, such as this
 * job, ask `isAllowed(job, "job.delete")` instead.
 */
export const useAccess = () => {
  const { user } = useAuth();
  return useMemo(
    () => ({
      may: (rule: RuleName) => isAllowed(user, rule),
      mayOpen: (url: string) => {
        const rule = pageRule(url);
        return rule !== undefined && isAllowed(user, rule);
      },
    }),
    [user],
  );
};
