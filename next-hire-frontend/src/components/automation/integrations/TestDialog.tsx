import { useState } from "react";
import { CheckCircle2, Circle, Send, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useCatalogue } from "@/hooks/useAutomations";
import { getErrorMessage } from "@/lib/errors";
import { formatElapsed } from "@/lib/format";
import { integrationService, type Account, type Integration, type TestResult } from "@/services/integrationService";
import { prettyJson } from "../Attempts";
import { CodeBox } from "../CodeBox";

const SHORT = "short";

const MARKS = {
  passed: <CheckCircle2 className="size-5 text-green-600" aria-label="Worked" />,
  failed: <XCircle className="size-5 text-red-600" aria-label="Failed" />,
  not_tried: <Circle className="size-5 text-muted-foreground/40" aria-label="Not tried" />,
};

/** How far the test came, and what came back. */
const Result = ({ checks, ms, status, answer, problem, sent }: TestResult) => (
  <div className="space-y-3" role="status">
    <ul className="space-y-2">
      {checks.map(({ key, label, state }) => (
        <li key={key} className="flex items-center gap-2 text-sm">
          {MARKS[state]}
          {label}
        </li>
      ))}
    </ul>
    {problem ? (
      <Banner tone="error" title={problem.title}>
        <p>{problem.advice}</p>
        {problem.detail && <p className="text-xs">{problem.detail}</p>}
      </Banner>
    ) : (
      <Banner tone="success" title={`It works. The answer came in ${formatElapsed(ms)}.`} />
    )}
    {answer && <CodeBox label={status ? `The answer (${status})` : "The answer"}>{prettyJson(answer)}</CodeBox>}
    {sent && <CodeBox label="What was sent">{prettyJson(sent)}</CodeBox>}
  </div>
);

interface TestDialogProps {
  integration: Integration;
  account: Pick<Account, "id" | "name">;
  /** After each test, because it changes the state on the card. */
  onTested: () => void;
  onEdit?: () => void;
  onClose: () => void;
}

/** Tries a connection for real and shows how far it came. */
export const TestDialog = ({ integration, account, onTested, onEdit, onClose }: TestDialogProps) => {
  const { id, name } = account;
  const catalogue = useCatalogue();
  const [event, setEvent] = useState(SHORT);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult>();
  const events = catalogue.data?.events ?? [];

  const handleTest = async () => {
    setBusy(true);
    setResult(undefined);
    try {
      setResult(
        await (id
          ? integrationService.testConnection(id, event === SHORT ? undefined : event)
          : integrationService.testService(integration.key)),
      );
      onTested();
    } catch (error) {
      toast.error(getErrorMessage(error, "The test couldn't be started"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Test {name}</DialogTitle>
          <DialogDescription>{integration.test}</DialogDescription>
        </DialogHeader>
        {id && (
          <Field
            label="What to send"
            hint={
              event === SHORT
                ? "Choose an event to let the other system learn its details."
                : "It holds your newest record of this kind, without private details."
            }
          >
            <OptionSelect
              value={event}
              onChange={setEvent}
              options={[
                { value: SHORT, label: "A short test message" },
                ...events.map(({ type, label }) => ({ value: type, label })),
              ]}
            />
          </Field>
        )}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner /> Waiting for the answer…
          </p>
        )}
        {result && <Result {...result} />}
        <DialogFooter>
          {result && !result.problem && id && (
            <Button variant="outline" asChild>
              <Link to="/dashboard/settings?tab=event-binding">Use it in an automation</Link>
            </Button>
          )}
          {result?.problem && onEdit && (
            <Button variant="outline" onClick={onEdit}>
              Change the address or key
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
          <Button onClick={handleTest} loading={busy}>
            <Send />
            {result ? "Test again" : "Send test"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
