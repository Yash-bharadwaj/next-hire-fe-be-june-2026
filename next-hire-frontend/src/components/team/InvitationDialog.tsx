import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Invitation } from "@/services/teamService";

/** After inviting someone: whether the email went out, and the link to pass on another way. */
export const InvitationDialog = ({ invitation, onClose }: { invitation: Invitation; onClose: () => void }) => {
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invitation.link);
      setIsCopied(true);
    } catch {
      toast.error("Couldn't copy the link. Select it and copy it yourself");
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{invitation.sent ? "Invitation Sent" : "Share the Invitation"}</DialogTitle>
          <DialogDescription>
            {invitation.sent
              ? `${invitation.email} has an email with this link. You can also share it yourself.`
              : `Send this link to ${invitation.email} yourself.`}
          </DialogDescription>
        </DialogHeader>
        {!invitation.sent && (
          <Banner tone="warning" title="The email didn't go out">
            The invitation is ready. Only the email with it couldn't be sent.
          </Banner>
        )}
        <div className="flex gap-2">
          <Input
            readOnly
            aria-label="Invitation link"
            value={invitation.link}
            onFocus={(event) => event.target.select()}
          />
          <Button variant="outline" onClick={copy}>
            {isCopied ? <Check /> : <Copy />}
            {isCopied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          It works once, for 7 days, and opens this person's account. Share it only with them.
        </p>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
