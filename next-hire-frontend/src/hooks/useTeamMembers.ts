import { useQuery } from "@tanstack/react-query";
import { useAccess } from "@/hooks/useAccess";
import { recruiterService, type TeamMember } from "@/services/recruiterService";

const NO_MEMBERS: TeamMember[] = [];

/** Everyone work can be assigned to. Empty for candidates and vendors. */
export const useTeamMembers = (): TeamMember[] => {
  const { may } = useAccess();
  const { data } = useQuery({
    queryKey: ["team-members"],
    queryFn: () => recruiterService.getTeamMembers(),
    enabled: may("recruiter.viewTeam"),
  });
  return data ?? NO_MEMBERS;
};
