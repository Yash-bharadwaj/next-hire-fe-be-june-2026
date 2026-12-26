import { Allowed } from "@/components/shared/Allowed";
import { useState } from "react";
import { Pencil, Trash2, UserPlus, Users } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { RowsSkeleton } from "@/components/Skeletons";
import { IconCard } from "@/components/shared/IconCard";
import { ContactLines } from "@/components/shared/PersonFacts";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { businessPartnerService, type BusinessPartnerContact } from "@/services/businessPartnerService";
import { ContactDialog } from "./ContactDialog";

interface PartnerContactsTabProps {
  partnerId: string;
  contacts: BusinessPartnerContact[];
  /** Whether they can be changed, not only added to. */
  canEdit: boolean;
  loading: boolean;
  onChanged: () => void;
}

export const PartnerContactsTab = ({ partnerId, contacts, canEdit, loading, onChanged }: PartnerContactsTabProps) => {
  const confirm = useConfirm();
  const { runAndConfirm } = useAction();
  const [dialog, setDialog] = useState<{ contact?: BusinessPartnerContact } | null>(null);

  const handleDelete = async (contact: BusinessPartnerContact) => {
    const agreed = await confirm({
      title: `Delete contact ${contact.name}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const deleted = await runAndConfirm(() => businessPartnerService.deleteContact(partnerId, contact.id), {
      success: "Contact deleted",
      failure: "Couldn't delete contact",
    });
    if (deleted) onChanged();
  };

  return (
    <IconCard
      icon={Users}
      title="Contact Directory"
      action={
        <Allowed rule="client.addContact">
          <Button size="sm" onClick={() => setDialog({})}>
            <UserPlus />
            Add Contact
          </Button>
        </Allowed>
      }
    >
      {loading ? (
        <RowsSkeleton label="Loading contacts" />
      ) : contacts.length === 0 ? (
        <EmptyState compact title="No contacts yet" />
      ) : (
        contacts.map((contact) => (
          <div key={contact.id} className="flex items-start justify-between gap-3 rounded-lg border p-4">
            <div className="min-w-0 space-y-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-foreground">{contact.name}</h3>
                  {contact.is_primary && <ToneBadge tone="blue">Primary</ToneBadge>}
                </div>
                <p className="text-muted-foreground">{contact.title}</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                <ContactLines email={contact.email} phone={contact.phone} />
              </div>
              {contact.comments && <p className="whitespace-pre-wrap text-muted-foreground">{contact.comments}</p>}
            </div>
            {canEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <RowActionsTrigger />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setDialog({ contact })}>
                    <Pencil />
                    Edit Contact
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => handleDelete(contact)}>
                    <Trash2 />
                    Delete Contact
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))
      )}
      {dialog && (
        <ContactDialog
          partnerId={partnerId}
          contact={dialog.contact}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            onChanged();
          }}
        />
      )}
    </IconCard>
  );
};
