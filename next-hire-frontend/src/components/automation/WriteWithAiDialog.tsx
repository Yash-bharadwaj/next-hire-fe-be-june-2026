import { useState } from "react";
import { Sparkles } from "lucide-react";
import { AiProgress } from "@/components/shared/AiProgress";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { toBase64 } from "@/lib/ownPage";
import { templateService, type WrittenTemplate } from "@/services/templateService";

interface WriteWithAiDialogProps {
  kind: "email" | "document";
  module: string;
  /** Something is written already, which the answer replaces. */
  hasContent: boolean;
  onWritten: (template: WrittenTemplate) => void;
  onClose: () => void;
}

const STEPS = ["Reading what you need", "Writing the template", "Putting in the details"];

/** Has AI write the first version of an email or document, also from one that the person has already. */
export const WriteWithAiDialog = ({ kind, module, hasContent, onWritten, onClose }: WriteWithAiDialogProps) => {
  const [wish, setWish] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const writing = useAction();

  const handleWrite = async () => {
    const written = await writing.run(
      async () => templateService.suggest({ kind, module, wish, ...(file && { data: await toBase64(file) }) }),
      { success: "Written. Read it, change what you like, then save.", failure: "Couldn't write the template" },
    );
    if (!written) return;
    onWritten(written);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !writing.busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Write with AI</DialogTitle>
          <DialogDescription>
            Say what you need. You get a first version in the editor, with the details in the right places.
          </DialogDescription>
        </DialogHeader>
        <Field label="What You Need" required>
          <Textarea
            value={wish}
            onChange={({ target }) => setWish(target.value)}
            disabled={writing.busy}
            maxLength={2000}
            rows={4}
            placeholder={
              kind === "email"
                ? "Such as: Invite the candidate to an interview, friendly and short"
                : "Such as: An offer letter for a full-time job in India, with a salary table"
            }
          />
        </Field>
        <Field label="Reference Document">
          <FileDropzone
            file={file}
            onChange={setFile}
            accept=".pdf,.doc,.docx,.rtf,.txt,.html,.htm"
            hint="Optional. One that you use today, as PDF, Word or HTML, up to 7 MB"
            busy={writing.busy}
          />
        </Field>
        {hasContent && <Banner title="This replaces what is in the editor now" />}
        {writing.busy && <AiProgress steps={STEPS} note="This takes up to a minute." />}
        <DialogFooter>
          <Button variant="outline" disabled={writing.busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!wish.trim()} loading={writing.busy} onClick={() => void handleWrite()}>
            {!writing.busy && <Sparkles />}
            Write
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
