import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { integrationUrls } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { calendarAccountService } from "@/services/calendarAccountService";

/** Where Google sends people back to after they allowed the app into their calendar. */
const ConnectGoogle = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  // What Google sends works once, and an effect can run twice.
  const isStarted = useRef(false);

  useEffect(() => {
    if (isStarted.current) return;
    isStarted.current = true;
    const [code, state] = [params.get("code"), params.get("state")];
    if (!code || !state) {
      setError("Access to your calendar was not allowed on Google's page.");
      return;
    }
    calendarAccountService.finishSignIn(code, state).then(
      async ({ email }) => {
        await queryClient.invalidateQueries({ queryKey: ["automations", "integrations"] });
        toast.success(`Google Calendar connected: ${email}. Your planned interviews are being added.`);
        navigate(integrationUrls.list, { replace: true });
      },
      (reason) => setError(getErrorMessage(reason, "Couldn't connect Google Calendar")),
    );
  }, [params, navigate, queryClient]);

  if (error) {
    return (
      <ErrorState
        title="Google Calendar isn't connected"
        message={error}
        action={
          <Button variant="outline" size="sm" asChild>
            <Link to={integrationUrls.list}>Back to Integrations</Link>
          </Button>
        }
      />
    );
  }
  return (
    <p className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
      <Spinner /> Connecting Google Calendar…
    </p>
  );
};

export default ConnectGoogle;
