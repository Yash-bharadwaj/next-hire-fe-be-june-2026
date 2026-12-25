import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Send, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { FormSkeleton } from "@/components/Skeletons";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { IconButton } from "@/components/shared/IconButton";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { RecordError } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useConnections } from "@/hooks/useAutomations";
import { integrationUrls } from "@/lib/automations";
import { readExample } from "@/lib/curl";
import { readDescription, type SystemDescription } from "@/lib/openapi";
import { getErrorMessage } from "@/lib/errors";
import { removeAt, replaceAt } from "@/lib/lists";
import { automationService, type Connection } from "@/services/automationService";
import type { Operation, SignIn } from "@/services/connectionTypes";
import { TheirFileInput } from "../mapping/TheirFileInput";
import { OperationForm } from "./OperationForm";
import { OperationsDialog } from "./OperationsDialog";
import { SignInFields } from "./SignInFields";
import { isSignInComplete } from "./signIns";
import { TestDialog } from "./TestDialog";

const TEST = "It really does this in the other system, with the values that you enter here.";
const EXAMPLE = `curl -X POST https://api.example.com/v1/employees \\
  -H "Authorization: Bearer YOUR_TOKEN" \\
  -d '{"first_name": "Asha", "email": "asha@example.com"}'`;

const STARTS = [
  { value: "example" as const, label: "One example (curl)" },
  { value: "file" as const, label: "Its API file (OpenAPI or Swagger)" },
];

/** A key for an action that no other has. It never changes, so automations that use the action keep working. */
const freeKey = (operations: Operation[]) => {
  let number = operations.length + 1;
  while (operations.some(({ key }) => key === `action_${number}`)) number += 1;
  return `action_${number}`;
};

const emptyOperation = (key: string): Operation => ({ key, name: "", method: "POST", path: "", fields: [] });

/** What keeps it from being saved. */
const gapIn = ({ name, url, operations }: { name: string; url: string; operations: Operation[] }) => {
  if (!name.trim()) return "Give the integration a name";
  if (!url.trim()) return "Enter the address of the system";
  if (!operations.length) return "Add what the system can do";
  if (operations.some((one) => !one.name.trim())) return "Give every action a name";
  const open = operations.find(({ fields }) => fields.some((field) => !field.name.trim()));
  return open && `Finish the fields of "${open.name}", or remove the empty ones`;
};

const SystemForm = ({ connection, onSaved }: { connection?: Connection; onSaved: () => Promise<unknown> }) => {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(connection);
  const [name, setName] = useState(connection?.name ?? "");
  const [url, setUrl] = useState(connection?.url ?? "");
  const [signIn, setSignIn] = useState<SignIn>(connection?.sign_in ?? { type: "none" });
  const [secret, setSecret] = useState("");
  const [operations, setOperations] = useState<Operation[]>(connection?.operations ?? []);
  const [openKey, setOpenKey] = useState(connection?.operations[0]?.key);
  const [start, setStart] = useState<(typeof STARTS)[number]["value"]>("example");
  const [example, setExample] = useState("");
  const [description, setDescription] = useState<SystemDescription>();
  const reading = useAction();
  const [testing, setTesting] = useState<Operation>();
  const { busy, run } = useAction();
  const isStored = !!saved?.has_secret && saved.sign_in?.type === signIn.type;

  const add = (operation: Operation) => {
    setOperations([...operations, operation]);
    setOpenKey(operation.key);
  };

  const handleExample = () => {
    try {
      const found = readExample(example, url);
      if (!url.trim()) setUrl(found.address);
      else if (found.address !== url.trim().replace(/\/$/, "")) {
        toast.error(`This example is of another address: ${found.address}`);
        return;
      }
      if (!name.trim()) setName(new URL(found.address).hostname.replace(/^(api|www)\./, ""));
      if (signIn.type === "none") {
        setSignIn(found.signIn);
        setSecret(found.secret);
      }
      add({ ...found.operation, key: freeKey(operations) });
      setExample("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't read this example"));
    }
  };

  const handleFile = async (text: string) => {
    const found = await reading.run(() => readDescription(text), { failure: "Couldn't read this file" });
    if (found) setDescription(found);
  };

  const handleChosen = (chosen: Operation[], found: SystemDescription) => {
    // An address or a way to sign in that is here already may be the person's own.
    if (!url.trim()) setUrl(found.address);
    if (!name.trim()) setName(found.name);
    if (signIn.type === "none") setSignIn(found.signIn);
    let known = operations;
    for (const operation of chosen) known = [...known, { ...operation, key: freeKey(known) }];
    setOperations(known);
    setOpenKey(undefined);
    setDescription(undefined);
    const isOpen = signIn.type === "none" && found.signIn.type === "none";
    const next = isOpen ? "" : " Now fill in how to sign in.";
    toast.success(`Added.${found.address || url.trim() ? next : " Now enter the address of the system."}`);
  };

  const store = async () => {
    const gap =
      gapIn({ name, url, operations }) ??
      (isSignInComplete(signIn, secret, isStored) ? undefined : "Finish how to sign in");
    if (gap) {
      toast.error(gap);
      return undefined;
    }
    const input = {
      integration: "own",
      name: name.trim(),
      url: url.trim(),
      sign_in: signIn,
      ...(secret.trim() && { secret: secret.trim() }),
      operations,
    };
    const stored = await run(
      async () =>
        saved
          ? automationService.updateConnection(saved.id, input)
          : (await automationService.createConnection(input)).connection,
      { success: "Saved", failure: "Couldn't save the integration" },
    );
    if (!stored) return undefined;
    setSaved(stored);
    setSecret("");
    setOperations(stored.operations);
    await onSaved();
    return stored;
  };

  const handleTest = async (key: string) => {
    const stored = await store();
    setTesting(stored?.operations.find((one) => one.key === key));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={saved ? saved.name : "Your own integration"}
        description="Connect any system that has an API, and use it in your event bindings"
        onBack={() => navigate(integrationUrls.list)}
        actions={
          <Button
            loading={busy}
            onClick={async () => {
              if (await store()) navigate(integrationUrls.list);
            }}
          >
            Save
          </Button>
        }
      />
      <SectionCard title="Fill it in for me" tone="purple" contentClassName="space-y-3">
        <Field label="Start from" className="sm:max-w-xs">
          <OptionSelect value={start} onChange={setStart} options={STARTS} />
        </Field>
        {start === "example" ? (
          <>
            <Field
              label="Example from the documentation of the system"
              hint='Look there for "curl". The address, the way to sign in and the fields are filled in for you.'
            >
              <Textarea
                rows={4}
                className="font-mono text-xs"
                value={example}
                onChange={({ target }) => setExample(target.value)}
                placeholder={EXAMPLE}
                spellCheck={false}
              />
            </Field>
            <Button variant="outline" size="sm" disabled={!example.trim()} onClick={handleExample}>
              Read it
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Many systems offer one in their documentation, often called openapi.json, openapi.yaml or swagger.json.
              You choose what to add from everything in it.
            </p>
            <TheirFileInput
              onText={(text) => void handleFile(text)}
              busy={reading.busy}
              buttonText="Read it"
              accept=".json,.yaml,.yml,application/json"
              kinds="JSON or YAML"
              largest={20}
            />
          </>
        )}
      </SectionCard>
      <SectionCard title="The system" tone="blue" contentClassName="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input
              value={name}
              onChange={({ target }) => setName(target.value)}
              maxLength={120}
              placeholder="Our payroll"
            />
          </Field>
          <Field label="Address" required hint="The part that all its actions share.">
            <Input
              value={url}
              onChange={({ target }) => setUrl(target.value)}
              placeholder="https://api.example.com/v1"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        </div>
        <SignInFields value={signIn} onChange={setSignIn} secret={secret} onSecret={setSecret} isStored={isStored} />
      </SectionCard>
      {operations.map((operation, index) => {
        const isOpen = operation.key === openKey;
        return (
          <SectionCard
            key={operation.key}
            title={
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                {operation.name || "New action"}
                <ToneBadge tone="gray">{operation.method}</ToneBadge>
              </span>
            }
            action={
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void handleTest(operation.key)}>
                  <Send />
                  Run
                </Button>
                <IconButton
                  label={isOpen ? "Close" : "Open"}
                  icon={isOpen ? ChevronUp : ChevronDown}
                  onClick={() => setOpenKey(isOpen ? undefined : operation.key)}
                />
                <IconButton
                  label="Remove action"
                  icon={Trash2}
                  danger
                  onClick={() => setOperations(removeAt(operations, index))}
                />
              </div>
            }
            contentClassName={isOpen ? undefined : "hidden"}
          >
            <OperationForm
              operation={operation}
              onChange={(next) => setOperations(replaceAt(operations, index, next))}
            />
          </SectionCard>
        );
      })}
      <Button variant="outline" onClick={() => add(emptyOperation(freeKey(operations)))}>
        <Plus />
        Add what it can do
      </Button>
      {description && (
        <OperationsDialog
          description={description}
          known={operations}
          onChoose={(chosen) => handleChosen(chosen, description)}
          onClose={() => setDescription(undefined)}
        />
      )}
      {testing && saved && (
        <TestDialog
          test={TEST}
          account={saved}
          operations={[testing]}
          onTested={({ learned }) => {
            // The server keeps what it found in the answer, so the next save has to have it too.
            if (learned?.length) {
              setOperations((known) =>
                known.map((one) => (one.key === testing.key ? { ...one, answer: learned } : one)),
              );
            }
            void onSaved();
          }}
          onClose={() => setTesting(undefined)}
        />
      )}
    </div>
  );
};

/** The page of an integration that a person describes: a new one, or one to change. */
export const SystemEditor = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  const { data, missing, error, refresh } = useConnections();
  const connection = data?.find((one) => one.id === id && one.integration === "own");
  if (id === "new") return <SystemForm onSaved={refresh} />;
  if (!data && !missing) return <FormSkeleton label="Loading integration" />;
  if (!connection) {
    return (
      <RecordError
        what="integration"
        error={missing ? error : undefined}
        onRetry={missing ? refresh : undefined}
        action={<Button onClick={() => navigate(integrationUrls.list)}>Back to Integrations</Button>}
      />
    );
  }
  return <SystemForm key={id} connection={connection} onSaved={refresh} />;
};
