import { getErrorMessage } from "@/lib/errors";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { resolveDocumentUrl } from "@/lib/api";

/**
 * Opens a stored document (resume, attachment) in a new tab. Stored files need
 * a fresh signed link each time, so a plain href to the saved value won't work.
 */
export const openDocument = async (key?: string | null) => {
  // Opened right away: browsers block tabs that open after waiting for a reply.
  const tab = window.open("", "_blank");
  try {
    const url = await resolveDocumentUrl(key);
    if (!url || !tab) throw new Error("No document link");
    tab.opener = null;
    tab.location.href = url;
  } catch (err) {
    tab?.close();
    toast.error(getErrorMessage(err, "Couldn't open this document"));
  }
};

interface DocumentLinkProps {
  documentKey: string;
  className?: string;
  children: ReactNode;
}

export const DocumentLink = ({ documentKey, className, children }: DocumentLinkProps) => (
  <button
    type="button"
    className={className}
    onClick={(event) => {
      event.stopPropagation();
      openDocument(documentKey);
    }}
  >
    {children}
  </button>
);
