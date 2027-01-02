import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { Allowed } from "@/components/shared/Allowed";
import { IconCard } from "@/components/shared/IconCard";
import { ContactLines } from "@/components/shared/PersonFacts";
import { EditableRows } from "@/components/shared/RecordEdit";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import type { BusinessPartnerContact } from "@/services/businessPartnerService";
import { ContactDialog } from "./ContactDialog";

interface PartnerContactsTabProps {
  partnerId: string;
  contacts: BusinessPartnerContact[];
  edit: RecordEdit;
  /** Whoever may change the partner does it on the whole page. Others can still add a contact. */
  mayManage: boolean;
  loading: boolean;
  onAdded: () => void;
}

export const PartnerContactsTab = ({
  partnerId,
  contacts,
  edit,
  mayManage,
  loading,
  onAdded,
}: PartnerContactsTabProps) => {
  const [adding, setAdding] = useState(false);
  return (
    <IconCard
      icon={Users}
      title="Contact Directory"
      action={
        !mayManage && (
          <Allowed rule="client.addContact">
            <Button size="sm" onClick={() => setAdding(true)}>
              <UserPlus />
              Add Contact
            </Button>
          </Allowed>
        )
      }
    >
      {loading ? (
        <RowsSkeleton label="Loading contacts" />
      ) : (
        <EditableRows edit={edit} name="contacts">
          {contacts.length === 0 ? (
            <EmptyState compact title="No contacts yet" description={edit.parts(mayManage).hint} />
          ) : (
            contacts.map((contact) => (
              <div key={contact.id} className="space-y-2 rounded-lg border p-4">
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
            ))
          )}
        </EditableRows>
      )}
      {adding && (
        <ContactDialog
          partnerId={partnerId}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            onAdded();
          }}
        />
      )}
    </IconCard>
  );
};
