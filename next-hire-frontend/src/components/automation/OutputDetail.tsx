import { AgentAnswers } from "./AgentAnswers";
import { Play, RotateCw, TicketPlus, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, RecordError } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { DetailSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { useCatalogue } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { automationUrls, hostOf, integrationUrls } from "@/lib/automations";
import { formatDateTime, formatElapsed } from "@/lib/format";
import { ticketAbout } from "@/lib/ticketDraft";
import { outputService, type OutputDetail as Detail } from "@/services/automationActivityService";
import type { Catalogue, PagePart, RunProblem, RunStep } from "@/services/automationService";
import { Attempts, prettyJson } from "./Attempts";
import { CodeBox } from "./CodeBox";
import { Decision } from "./Decision";
import { FilledPlaces } from "./FilledPlaces";
import { cancelQuestion, canRetry, canRunNow, isWaiting } from "./outputActions";
import { OutputPage } from "./OutputPage";
import { REFRESH_EVERY } from "./RefreshToggle";
import { ChangedValue, CONNECTION_PROBLEMS, stepTitle } from "./StepStation";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "data", label: "Data" },
  { id: "mapping", label: "Mapping" },
  { id: "output", label: "Result" },
];

const toneOf = ({ status }: Detail) => (status === "failed" ? "error" : status === "skipped" ? "info" : "warning");

const Problem = ({ output, problem }: { output: Detail; problem: RunProblem }) => (
  <Banner tone={toneOf(output)} title={problem.title}>
    <p>{problem.advice}</p>
    {CONNECTION_PROBLEMS.includes(problem.code) && (
      <Link to={integrationUrls.list} className="underline">
        Open integrations
      </Link>
    )}
  </Banner>
);

/** What was sent or made, the way its receiver has it. */
const Finished = ({ output: { id, request, attempts }, catalogue }: { output: RunStep; catalogue: Catalogue }) => {
  if (!request) {
    return <EmptyState compact title="Nothing was created yet" description="It is created when its time comes." />;
  }
  if ("body" in request) {
    const answer = attempts.at(-1)?.answer;
    const filled = request.method ? (request.places ?? []).filter(({ value }) => value !== null) : [];
    return (
      <div className="space-y-4">
        {filled.map(({ name, value }) => (
          <Fact key={name} label={name} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {value}
          </Fact>
        ))}
        <CodeBox label={`The data for ${hostOf(request.url)}`}>{prettyJson(request.body)}</CodeBox>
        {answer && <CodeBox label="Response">{prettyJson(answer)}</CodeBox>}
      </div>
    );
  }
  if ("agent" in request) return <AgentAnswers {...request.agent} />;
  if ("change" in request) return <ChangedValue {...request.change} catalogue={catalogue} />;
  const parts = (["document", "attachment"] as const satisfies PagePart[]).flatMap((part) => {
    const page = request[part];
    return page ? [{ part, page }] : [];
  });
  return (
    <div className="space-y-6">
      {!request.document && (
        <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium text-foreground">{request.title}</p>
          {request.text && <p className="whitespace-pre-wrap text-muted-foreground">{request.text}</p>}
        </div>
      )}
      {parts.map(({ part, page }) => (
        <div key={part} className="space-y-3">
          {parts.length > 1 && (
            <h3 className="text-sm font-semibold">{part === "attachment" ? "Attachment" : "Email"}</h3>
          )}
          <OutputPage outputId={id} part={part} title={page.title} paper={page.paper} catalogue={catalogue} />
        </div>
      ))}
    </div>
  );
};

/** The page of one output: how it went, what it was made from, what filled it, and the result. */
export const OutputDetail = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { busy, run: act } = useAction();
  const confirm = useConfirm();
  const catalogue = useCatalogue();
  const query = useApiQuery({
    key: ["automations", "output", id],
    load: () => outputService.get(id),
    refreshEvery: (output) => !!output && isWaiting(output) && REFRESH_EVERY,
    failureMessage: "Couldn't load this output",
    missingShownByPage: true,
  });
  const back = () => navigate(automationUrls.view("outputs"));

  const failed = [query, catalogue].find(({ missing }) => missing);
  if (failed) {
    return (
      <RecordError
        what="output"
        error={failed.error}
        errorStatus={failed.errorStatus}
        onRetry={() => [query, catalogue].forEach(({ refresh }) => refresh())}
        action={<Button onClick={back}>Back to Outputs</Button>}
      />
    );
  }
  const output = query.data;
  if (!output || !catalogue.data) return <DetailSkeleton label="Loading the output" />;

  const { run, request, problem, status } = output;
  // Whoever has to say yes or no needs to read it first.
  const opening = status === "to_approve" ? "output" : "overview";
  const tab = TABS.find((known) => known.id === params.get("part"))?.id ?? opening;
  const showTab = (part: string) => setParams((known) => ({ ...Object.fromEntries(known), part }), { replace: true });

  const change = async (work: (id: string) => Promise<unknown>, success: string, failure: string) => {
    await act(() => work(id), { success, failure });
    query.refresh();
  };
  const handleCancel = async () => {
    if (await confirm(cancelQuestion([output]))) await change(outputService.cancel, "Cancelled", "Couldn't cancel it");
  };
  const mayChange = isAllowed(output, "automation.manageOutput");

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Output ${output.number ?? ""}`}
        description={stepTitle(output, output.run.is_test)}
        badges={
          <>
            <StatusBadge kind="automationRun" value={status} />
            {run.is_test && <ToneBadge tone="purple">Manual</ToneBadge>}
          </>
        }
        onBack={back}
        actions={
          mayChange && (
            <>
              {(status === "failed" || status === "retrying") && (
                <Button
                  variant="outline"
                  onClick={() => navigate("/dashboard/tickets", { state: ticketAbout(output) })}
                >
                  <TicketPlus />
                  Create Ticket
                </Button>
              )}
              {isWaiting(output) && (
                <Button variant="outline" disabled={busy} onClick={handleCancel}>
                  <X />
                  Cancel
                </Button>
              )}
              {canRunNow(output) && status === "waiting" && (
                <Button disabled={busy} onClick={() => change(outputService.runNow, "Started", "Couldn't start it")}>
                  <Play />
                  Run Now
                </Button>
              )}
              {canRetry(output) && (
                <Button
                  disabled={busy}
                  onClick={() => change(outputService.retry, "Trying again", "Couldn't try again")}
                >
                  <RotateCw />
                  Retry Now
                </Button>
              )}
            </>
          )
        }
      />
      {problem && status !== "done" && <Problem output={output} problem={problem} />}
      {status === "to_approve" && mayChange && <Decision step={output} onDecided={query.refresh} />}
      <Tabs value={tab} onValueChange={showTab}>
        <TabsList>
          {TABS.map(({ id: value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="space-y-4">
          <SectionCard title="Overview">
            <FactGrid>
              <Fact label="Trigger">
                <Link
                  to={run.event ? automationUrls.event(run.event.id) : automationUrls.run(run.id)}
                  className="text-blue-700 hover:underline"
                >
                  {run.event?.number ? `Activity ${run.event.number}: ` : ""}
                  {run.event_label}
                </Link>
              </Fact>
              <Fact label="Record">{run.record_label}</Fact>
              <Fact label="Event">
                <Link to={automationUrls.edit(run.automation.id)} className="text-blue-700 hover:underline">
                  {run.automation.name}
                </Link>
              </Fact>
              <Fact label="Format">{output.format}</Fact>
              <Fact label="Template">{output.template}</Fact>
              <Fact label="Receiver">{output.receiver}</Fact>
              <Fact label="Created">{formatDateTime(output.created_at)}</Fact>
              <Fact label={isWaiting(output) ? "Runs At" : "Finished"}>
                {output.problem?.code === "paused"
                  ? "When the connection is turned on again"
                  : isWaiting(output)
                    ? output.next_attempt_at
                      ? formatDateTime(output.next_attempt_at)
                      : "After the answer to the action before it"
                    : output.finished_at && formatDateTime(output.finished_at)}
              </Fact>
              <Fact label="Took">{formatElapsed(output.ms)}</Fact>
              <Fact label="Retries">{String(output.retries)}</Fact>
            </FactGrid>
          </SectionCard>
          {output.attempts.length > 0 && (
            <SectionCard title="Attempts" tone="blue" contentClassName="space-y-3">
              <Attempts attempts={output.attempts} />
            </SectionCard>
          )}
        </TabsContent>
        <TabsContent value="data">
          <SectionCard title="Data">
            <CodeBox label="Source Data" className="max-h-[60vh]">
              {JSON.stringify(run.context, null, 2)}
            </CodeBox>
          </SectionCard>
        </TabsContent>
        <TabsContent value="mapping">
          <SectionCard title="Mapping">
            {request ? (
              <FilledPlaces places={request.places ?? []} />
            ) : (
              <EmptyState compact title="Nothing was filled in yet" />
            )}
          </SectionCard>
        </TabsContent>
        <TabsContent value="output">
          <SectionCard title="Result">
            <Finished output={output} catalogue={catalogue.data} />
          </SectionCard>
        </TabsContent>
      </Tabs>
    </div>
  );
};
