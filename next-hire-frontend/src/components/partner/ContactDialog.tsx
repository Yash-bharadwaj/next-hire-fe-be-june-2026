import { useState } from "react";
import { CheckField } from "@/components/shared/CheckField";
import { FormDialog } from "@/components/shared/FormDialog";
import { ValueFields } from "@/components/shared/ValueFields";
import { useAction } from "@/hooks/useAction";
import { findMissing, toFormValues, toServerValues, type FormField } from "@/lib/valueForm";
import {
  businessPartnerService,
  type BusinessPartnerContact,
  type CreateBusinessPartnerContactRequest,
} from "@/services/businessPartnerService";

const FIELDS: FormField[] = [
  { name: "name", label: "Name", required: true, placeholder: "e.g. Jane Doe" },
  { name: "title", label: "Title", placeholder: "e.g. Head of Talent" },
  { name: "email", label: "Email", type: "email", placeholder: "jane@client.com" },
  { name: "phone", label: "Phone", placeholder: "(555) 123-4567" },
  { name: "comments", label: "Comments", type: "multiline", placeholder: "Notes about this contact..." },
];

interface ContactDialogProps {
  partnerId: string;
  /** Leave out to add a new one. */
  contact?: BusinessPartnerContact;
  onClose: () => void;
  onSaved: (contact: BusinessPartnerContact) => void;
}

/** Adds or changes a person at a business partner. */
export const ContactDialog = ({ partnerId, contact, onClose, onSaved }: ContactDialogProps) => {
  const [values, setValues] = useState(() => toFormValues(FIELDS, contact));
  const [isPrimary, setIsPrimary] = useState(contact?.is_primary ?? false);
  const { busy, run } = useAction();

  const handleSave = async () => {
    const request = {
      ...toServerValues(FIELDS, values),
      is_primary: isPrimary,
    } as unknown as CreateBusinessPartnerContactRequest;
    const saved = await run(
      () =>
        contact
          ? businessPartnerService.updateContact(partnerId, contact.id, request)
          : businessPartnerService.createContact(partnerId, request),
      { success: contact ? "Contact updated" : "Contact added", failure: "Couldn't save contact" },
    );
    if (saved) onSaved(saved);
  };

  return (
    <FormDialog
      title={contact ? "Edit Contact" : "Add Contact"}
      description="A person you deal with at this company."
      confirmText={contact ? "Save Changes" : "Add Contact"}
      disabled={Boolean(findMissing(FIELDS, values))}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <ValueFields
        fields={FIELDS}
        values={values}
        onChange={(changes) => setValues((known) => ({ ...known, ...changes }))}
      />
      <CheckField label="Primary contact" checked={isPrimary} onChange={setIsPrimary} />
    </FormDialog>
  );
};
