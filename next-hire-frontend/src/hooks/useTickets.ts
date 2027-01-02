import { useApiQuery } from "@/hooks/useApiQuery";
import { useAccess } from "@/hooks/useAccess";
import { ticketService } from "@/services/ticketService";

/** Who can be asked to look after a ticket. Undefined for someone who can't decide that. */
export const useTicketAssignees = () => {
  const mayAssign = useAccess().may("ticket.assign");
  const { data } = useApiQuery({
    key: ["tickets", "assignees"],
    load: async () => (await ticketService.getAssignees()).data.assignees,
    enabled: mayAssign,
    failureMessage: "Couldn't load the people a ticket can be assigned to",
  });
  return mayAssign ? (data ?? []) : undefined;
};
