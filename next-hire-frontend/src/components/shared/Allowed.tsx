import type { ReactNode } from "react";
import { useAccess } from "@/hooks/useAccess";
import { isAllowed, type RuleName, type WithAccess } from "@/lib/access";

interface AllowedProps {
  rule: RuleName;
  /** The record it is about. Without one: whether this person can do it at all. */
  on?: WithAccess;
  children: ReactNode;
}

/** Shows its content only to those who may do this. The server checks it again. */
export const Allowed = ({ rule, on, children }: AllowedProps) => {
  const { may } = useAccess();
  return (on ? isAllowed(on, rule) : may(rule)) ? <>{children}</> : null;
};
