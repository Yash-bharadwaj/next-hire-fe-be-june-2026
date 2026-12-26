import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useApiQuery } from "@/hooks/useApiQuery";
import { teamService } from "@/services/teamService";

/** Everyone in the team, with their role, department and manager. */
export const usePeople = (enabled = true) =>
  useApiQuery({
    key: ["team", "people"],
    load: teamService.getPeople,
    enabled,
    failureMessage: "Couldn't load the team",
    missingShownByPage: true,
    refreshOnReturn: true,
  });

export const usePerson = (id: string) =>
  useApiQuery({
    key: ["team", "person", id],
    load: () => teamService.getPerson(id),
    failureMessage: "Couldn't load this user",
    missingShownByPage: true,
  });

export const useDepartments = () =>
  useApiQuery({
    key: ["team", "departments"],
    load: teamService.getDepartments,
    failureMessage: "Couldn't load the departments",
    missingShownByPage: true,
  });

/** The roles, and everything a role can allow. */
export const useRoles = () =>
  useApiQuery({
    key: ["team", "roles"],
    load: teamService.getRoles,
    failureMessage: "Couldn't load the roles",
    missingShownByPage: true,
  });

/** Loads whatever is on screen about the team again, after a change. */
export const useRefreshTeam = () => {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: ["team"] }), [queryClient]);
};
