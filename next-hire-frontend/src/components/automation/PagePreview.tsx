import { cn } from "@/lib/utils";

interface PagePreviewProps {
  /** The finished page, as the server made it. */
  html: string;
  title: string;
  className?: string;
}

/** Shows a finished email or document, closed off from the app: nothing in it can run or lead away. */
export const PagePreview = ({ html, title, className }: PagePreviewProps) => (
  <iframe
    title={title}
    sandbox=""
    srcDoc={html}
    className={cn("h-[30rem] w-full rounded-md border bg-white", className)}
  />
);
