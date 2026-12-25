import { MailCheck, MailX } from "lucide-react";
import { useParams } from "react-router-dom";
import { AuthCardLayout, AUTH_BUTTONS } from "@/components/auth/AuthCardLayout";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { emailChoiceService } from "@/services/emailChoiceService";

/**
 * Where the link in an automatic email leads. The candidate doesn't sign in,
 * and nothing changes until they press the button: mail programs open links too.
 */
const StopEmails = () => {
  const { token = "" } = useParams();
  const { data, error, errorStatus, missing, refresh } = useApiQuery({
    key: ["email-choice", token],
    load: () => emailChoiceService.get(token),
    failureMessage: "Couldn't load your choice",
    missingShownByPage: true,
  });
  const { busy, run } = useAction();
  const getsEmails = data?.gets_emails ?? true;

  const handleChange = async () => {
    const messages = { success: "Saved", failure: "Couldn't save your choice" };
    if (await run(() => emailChoiceService.save(token, !getsEmails), messages)) await refresh();
  };

  return (
    <AuthCardLayout
      theme="candidate"
      icon={getsEmails ? MailCheck : MailX}
      title="Automatic emails"
      description="About your applications, interviews and new job"
    >
      {missing ? (
        <ErrorState
          compact
          title={errorStatus === 404 ? "This link doesn't work" : undefined}
          message={error}
          onRetry={errorStatus === 404 ? undefined : refresh}
        />
      ) : !data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="space-y-4 text-center">
          <p className="text-sm text-foreground">
            {getsEmails
              ? "You get these emails now. If you stop them, a recruiter can still write to you personally."
              : "You no longer get automatic emails. A recruiter can still write to you personally."}
          </p>
          <Button className={`w-full ${AUTH_BUTTONS.candidate}`} loading={busy} onClick={handleChange}>
            {getsEmails ? "Stop these emails" : "Get them again"}
          </Button>
        </div>
      )}
    </AuthCardLayout>
  );
};

export default StopEmails;
