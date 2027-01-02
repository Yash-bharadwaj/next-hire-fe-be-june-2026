import { PRIORITY_OPTIONS, statusOptions } from "@/lib/status";
import type { FormField } from "@/lib/valueForm";
import { TICKET_CATEGORIES, type TicketAssignee } from "@/services/ticketService";

interface TicketFieldsOptions {
  /** Left out for someone who can't give a ticket to anybody. */
  assignees?: TicketAssignee[];
  /** Only one that is there has a status to change. */
  isNew?: boolean;
}

export const ticketFields = ({ assignees, isNew = false }: TicketFieldsOptions): FormField[] => [
  { name: "title", label: "Title", required: true, placeholder: "What went wrong, in a few words" },
  {
    name: "category",
    label: "Category",
    type: "select",
    required: true,
    options: TICKET_CATEGORIES.map((category) => ({ value: category, label: category })),
  },
  { name: "priority", label: "Priority", type: "select", usual: "medium", required: true, options: PRIORITY_OPTIONS },
  ...(assignees
    ? [
        {
          name: "assignee_id",
          label: "Assign To",
          type: "search" as const,
          placeholder: "Nobody yet",
          options: [
            { value: "", label: "Nobody yet" },
            ...assignees.map(({ id, name }) => ({ value: id, label: name })),
          ],
        },
      ]
    : []),
  ...(isNew
    ? []
    : [{ name: "status", label: "Status", type: "select" as const, required: true, options: statusOptions("ticket") }]),
  {
    name: "description",
    label: "Description",
    type: "multiline",
    required: true,
    rows: 6,
    placeholder: "What you did, what happened and what you expected",
  },
];
