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
import type { Operation } from "@/services/connectionTypes";
import { integrationService, type Account, type TestResult } from "@/services/integrationService";
import { prettyJson } from "../Attempts";
import { CodeBox } from "../CodeBox";
import { OperationInputs } from "./OperationInputs";

const SHORT = "short";

const MARKS = {
  passed: <CheckCircle2 className="size-5 text-green-600" aria-label="Worked" />,
  failed: <XCircle className="size-5 text-red-600" aria-label="Failed" />,
  not_tried: <Circle className="size-5 text-muted-foreground/40" aria-label="Not reached" />,
};

/** How far the test came, and what came back. */
const Result = ({ checks, ms, status, answer, problem, sent, learned = [] }: TestResult) => (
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
      <Banner tone="success" title={`Connection verified. Response received in ${formatElapsed(ms)}.`}>
        {learned.length > 0 && <p>Your event bindings can keep these details of the answer: {learned.join(", ")}.</p>}
      </Banner>
    )}
    {answer && <CodeBox label={status ? `Response (${status})` : "Response"}>{prettyJson(answer)}</CodeBox>}
    {sent && <CodeBox label="What was sent">{prettyJson(sent)}</CodeBox>}
  </div>
);

interface TestDialogProps {
  /** What the test does, said before it is done. */
  test?: string;
  /** For a service of the app, which has no connection: its key. */
  service?: string;
  /** What the system can do. Empty for one that takes messages about events. */
  operations?: Operation[];
  account: Pick<Account, "id" | "name">;
  /** After each test, because it changes the state on the card. */
  onTested: (result: TestResult) => void;
  onEdit?: () => void;
  onClose: () => void;
}

/** Tries a connection for real and shows how far it came. */
export const TestDialog = ({ test, service, operations = [], account, onTested, onEdit, onClose }: TestDialogProps) => {
  const { id, name } = account;
  const catalogue = useCatalogue();
  const [event, setEvent] = useState(SHORT);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult>();
  const events = catalogue.data?.events ?? [];
  const [operationKey, setOperationKey] = useState(operations[0]?.key);
  const [values, setValues] = useState<Record<string, string>>({});
  const operation = operations.find(({ key }) => key === operationKey);
  const open = operation?.fields.find(
    ({ key, value, required }) => value === undefined && required && !values[key]?.trim(),
  );

  const send = () => {
    if (!id) return integrationService.testService(service!);
    if (operation) return integrationService.testOperation(id, operation.key, values);
    return integrationService.testConnection(id, event === SHORT ? undefined : event);
  };

  const handleTest = async () => {
    setBusy(true);
    setResult(undefined);
    try {
      const next = await send();
      setResult(next);
      onTested(next);
    } catch (error) {
      toast.error(getErrorMessage(error, "The message couldn't be sent"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check connection: {name}</DialogTitle>
          <DialogDescription>{test}</DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!open && !busy) void handleTest();
          }}
        >
          {operations.length > 1 && (
            <Field label="Action">
              <OptionSelect
                value={operationKey ?? ""}
                onChange={(key) => {
                  setOperationKey(key);
                  setValues({});
                  setResult(undefined);
                }}
                options={operations.map(({ key, name }) => ({ value: key, label: name }))}
              />
            </Field>
          )}
          {operation && <OperationInputs operation={operation} values={values} onChange={setValues} fields={[]} />}
          {id && !operation && (
            <Field
              label="Message"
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
                  { value: SHORT, label: "Connection message" },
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
                <Link to="/dashboard/settings?tab=event-binding">Use it in an event binding</Link>
              </Button>
            )}
            {result?.problem && onEdit && (
              <Button type="button" variant="outline" onClick={onEdit}>
                Change the address or key
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Done
            </Button>
            <Button type="submit" loading={busy} disabled={!!open}>
              <Send />
              {`${operation ? "Run" : "Send"}${result ? " again" : ""}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
