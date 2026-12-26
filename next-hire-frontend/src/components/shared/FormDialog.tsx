import { useState, type ReactNode } from "react";

import { Field } from "@/components/shared/Field";
import { TeamMemberSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface FormDialogProps {
  title: ReactNode;
  description: ReactNode;
  /** The text of the save button. */
  confirmText: string;
  /** While something required is missing. */
  disabled?: boolean;
  busy?: boolean;
  size?: "sm" | "md" | "lg";
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog with a short form. Show it only while it is open, so that it starts fresh each time. */
export const FormDialog = ({
  title,
  description,
  confirmText,
  disabled,
  busy,
  size,
  onConfirm,
  onClose,
  children,
}: FormDialogProps) => (
  <Dialog open onOpenChange={onClose}>
    <DialogContent size={size}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        {children}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={disabled} loading={busy}>
            {confirmText}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
);

interface ReassignDialogProps {
  title?: string;
  description: string;
  currentId?: string | null;
  busy: boolean;
  onReassign: (memberId: string) => void;
  onClose: () => void;
}

/** Hands a record to another recruiter. */
export const ReassignDialog = ({
  title = "Change Assignment",
  description,
  currentId,
  busy,
  onReassign,
  onClose,
}: ReassignDialogProps) => {
  const [memberId, setMemberId] = useState(currentId ?? "");
  return (
    <FormDialog
      title={title}
      description={description}
      confirmText="Reassign"
      disabled={!memberId || memberId === currentId}
      busy={busy}
      onConfirm={() => onReassign(memberId)}
      onClose={onClose}
    >
      <Field label="Recruiter">
        <TeamMemberSelect value={memberId} onChange={setMemberId} />
      </Field>
    </FormDialog>
  );
};
