import { IntegrationTitle } from "./IntegrationIcon";
import { AddressField } from "@/components/automation/mapping/AddressField";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { calendarAccountService } from "@/services/calendarAccountService";
import type { Integration } from "@/services/integrationService";

interface CalendarLinkDialogProps {
  integration: Integration;
  onClose: () => void;
}

/** The private address with someone's interviews, and how to add it to a calendar. Makes one when there is none. */
export const CalendarLinkDialog = ({ integration, onClose }: CalendarLinkDialogProps) => {
  const { busy, run } = useAction();
  const confirm = useConfirm();
  const { data, error, loading, refresh } = useApiQuery({
    key: ["calendar-link"],
    load: async () => ({
      url: (await calendarAccountService.getLink()) ?? (await calendarAccountService.replaceLink()),
    }),
    failureMessage: "Couldn't load the calendar link",
    missingShownByPage: true,
    forgets: true,
  });

  const handleReplace = async () => {
    const agreed = await confirm({
      title: "Replace the address?",
      description: "Calendars that use the current address stop showing your interviews until you add the new one.",
      confirmText: "Replace",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Address replaced", failure: "Couldn't replace the address" };
    if (await run(calendarAccountService.replaceLink, messages)) await refresh();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <IntegrationTitle integration={integration}>{integration.name}</IntegrationTitle>
          </DialogTitle>
          <DialogDescription>
            Add this address to your calendar once. New, moved and cancelled interviews then follow by themselves.
          </DialogDescription>
        </DialogHeader>
        {data ? (
          <AddressField
            url={data.url}
            hint="Anyone who has this address can see your interviews, so keep it to yourself."
            busy={busy}
            onReplace={handleReplace}
          />
        ) : loading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ErrorState message={error} onRetry={refresh} />
        )}
        <ul className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
          {/* One for each kind of calendar, so nothing to go through in order. */}
          {integration.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Your calendar decides how often it checks for changes. That can take a few hours, and sometimes a day.
        </p>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
