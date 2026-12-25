import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface PageDialogProps {
  title: string;
  description: string;
  onClose: () => void;
  /** The finished page. */
  children: ReactNode;
}

/** A finished email or document over the page someone is on. */
export const PageDialog = ({ title, description, onClose, children }: PageDialogProps) => (
  <Dialog open onOpenChange={onClose}>
    <DialogContent size="xl">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
    </DialogContent>
  </Dialog>
);
