import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  FileText,
  Mail,
  Plus,
  Send,
  Star,
  type LucideIcon,
} from "lucide-react";
import { EmailComposer } from "@/components/email/EmailComposer";
import { Banner } from "@/components/shared/Banner";
import { Fact } from "@/components/shared/Facts";
import { ALL, FilterSelect } from "@/components/shared/FilterBar";
import { IconButton } from "@/components/shared/IconButton";
import { PageHeader } from "@/components/shared/PageHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { RowsSkeleton } from "@/components/Skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { templateUrls } from "@/lib/automations";
import { runBulk } from "@/lib/bulk";
import { formatDate, formatDateTime } from "@/lib/format";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import { emailService, type EmailFolder, type EmailSource, type SentEmail } from "@/services/emailService";

const FOLDERS: { key: EmailFolder; label: string; icon: LucideIcon; empty: string }[] = [
  { key: "sent", label: "Sent", icon: Send, empty: "Emails to your candidates will show up here." },
  { key: "failed", label: "Not Delivered", icon: AlertTriangle, empty: "Every email went out." },
  { key: "starred", label: "Starred", icon: Star, empty: "Star an email to find it here again." },
  { key: "archived", label: "Archived", icon: Archive, empty: "Archived emails are kept here." },
];

const SOURCES: Record<EmailSource, { label: string; tone: Tone }> = {
  written: { label: "Written", tone: "blue" },
  event: { label: "Event", tone: "purple" },
  interview: { label: "Interview", tone: "green" },
};
const SOURCE_OPTIONS = Object.entries(SOURCES).map(([value, { label }]) => ({ value, label }));

const FILTERS = { folder: "sent", source: ALL, search: "", page: "1" };

interface EmailRowProps {
  email: SentEmail;
  isOpen: boolean;
  isSelected: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onStar: () => void;
}

const EmailRow = ({ email, isOpen, isSelected, onOpen, onSelect, onStar }: EmailRowProps) => {
  const { label, tone } = SOURCES[email.source];
  return (
    <li
      className={cn(
        "flex items-center gap-3 border-b p-4 transition-colors last:border-0 hover:bg-accent",
        isOpen && "bg-primary/10",
      )}
    >
      <Checkbox aria-label={`Select "${email.subject}"`} checked={isSelected} onCheckedChange={onSelect} />
      <IconButton
        label={email.is_starred ? "Remove Star" : "Add Star"}
        icon={Star}
        iconClassName={email.is_starred ? "fill-amber-400 text-amber-500" : undefined}
        size="icon-xs"
        onClick={onStar}
      />
      <button type="button" onClick={onOpen} aria-pressed={isOpen} className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{email.receiver_name}</span>
          <ToneBadge tone={tone}>{label}</ToneBadge>
          {email.problem && <ToneBadge tone="red">Not Delivered</ToneBadge>}
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{formatDate(email.created_at)}</span>
        </span>
        <span className="mt-1 block truncate text-sm text-foreground/80">{email.subject}</span>
        <span className="block truncate text-xs text-muted-foreground">{email.text}</span>
      </button>
    </li>
  );
};

interface EmailDetailProps {
  email: SentEmail;
  onAgain: () => void;
  onArchive: () => void;
}

const EmailDetail = ({ email, onAgain, onArchive }: EmailDetailProps) => (
  <SectionCard title={email.subject} contentClassName="space-y-4">
    {email.problem && (
      <Banner tone="error" title={email.problem.title}>
        {email.problem.advice}
      </Banner>
    )}
    <Fact label="To">
      <Link to={`/dashboard/candidates/${email.candidate_id}`} className="text-blue-700 hover:underline">
        {email.receiver_name}
      </Link>{" "}
      <span className="text-muted-foreground">{email.receiver}</span>
    </Fact>
    <Fact label="Date">{formatDateTime(email.created_at)}</Fact>
    <Fact label="Job">
      {email.submission_id && (
        <Link to={`/dashboard/submissions/${email.submission_id}`} className="text-blue-700 hover:underline">
          {email.job_title}
        </Link>
      )}
    </Fact>
    <div className="whitespace-pre-wrap border-t pt-4 text-sm text-foreground [overflow-wrap:anywhere]">
      {email.text}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={onAgain}>
        <Send />
        {email.problem ? "Send Again" : "Write Again"}
      </Button>
      <Button size="sm" variant="outline" onClick={onArchive}>
        {email.is_archived ? <ArchiveRestore /> : <Archive />}
        {email.is_archived ? "Restore" : "Archive"}
      </Button>
    </div>
  </SectionCard>
);

const EmailCenter = () => {
  const { filters, setFilters } = useUrlFilters(FILTERS);
  const { folder, source, search } = filters;
  const page = Number(filters.page) || 1;
  const [openId, setOpenId] = useState<string>();
  const [selected, setSelected] = useState<string[]>([]);
  const [composing, setComposing] = useState<Partial<SentEmail>>();
  const detail = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const { data, loading, refreshing, missing, refresh } = useApiQuery({
    key: ["emails", "list", filters],
    load: () => emailService.list({ folder, source: source === ALL ? undefined : source, search, page }),
    failureMessage: "Couldn't load the emails",
    missingShownByPage: true,
  });

  const emails = data?.sent_emails ?? [];
  const open = emails.find(({ id }) => id === openId);
  const chosen = emails.filter(({ id }) => selected.includes(id));
  const { totalItems = 0, totalPages = 1 } = data?.pagination ?? {};
  const { label, empty } = FOLDERS.find(({ key }) => key === folder) ?? FOLDERS[0];

  // On a phone the email opens below the list.
  useEffect(() => {
    if (openId) detail.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [openId]);

  const show = (changes: Partial<typeof FILTERS>) => {
    setSelected([]);
    setFilters({ page: "1", ...changes });
  };

  const update = async (list: SentEmail[], changes: Partial<SentEmail>, verb: string) => {
    const save = (values: (email: SentEmail) => Partial<SentEmail>) => (email: SentEmail) =>
      emailService.update(email.id, values(email));
    const reload = () => queryClient.invalidateQueries({ queryKey: ["emails", "list"] });
    const before = ({ is_starred, is_archived }: SentEmail) => ({ is_starred, is_archived });
    await runBulk(
      list,
      save(() => changes),
      {
        noun: "email",
        verb,
        nameOf: ({ subject }) => subject,
        undo: async (done) => {
          await Promise.all(done.map(save(before)));
          await reload();
        },
      },
    );
    setSelected([]);
    await reload();
  };
  const star = (list: SentEmail[], is_starred: boolean) =>
    update(list, { is_starred }, is_starred ? "starred" : "taken off the starred ones");
  const archive = (list: SentEmail[], is_archived: boolean) =>
    update(list, { is_archived }, is_archived ? "archived" : "restored");
  const isArchive = folder === "archived";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Email Center"
        description="The emails that went to your candidates. Answers arrive in your own mailbox."
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={templateUrls.list("email")}>
                <FileText />
                Templates
              </Link>
            </Button>
            <Button onClick={() => setComposing({})}>
              <Plus />
              Compose Email
            </Button>
          </>
        }
      />

      <div
        className={cn(
          "grid grid-cols-1 items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]",
          emails.length > 0 && "xl:grid-cols-[14rem_minmax(0,1fr)_24rem]",
        )}
      >
        <SectionCard title="Folders" contentClassName="space-y-1">
          {FOLDERS.map(({ key, label: name, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => show({ folder: key })}
              aria-current={folder === key || undefined}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm transition-colors hover:bg-accent",
                folder === key && "bg-primary/10 font-medium text-primary",
              )}
            >
              <Icon className="size-4" />
              {name}
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{data?.folders[key]}</span>
            </button>
          ))}
        </SectionCard>

        <Card className="card-gradient shadow-lg">
          <CardHeader className="space-y-3">
            <div className="flex min-h-9 items-center gap-3">
              <Checkbox
                aria-label="Select all emails"
                checked={emails.length > 0 && chosen.length === emails.length}
                onCheckedChange={(all) => setSelected(all ? emails.map(({ id }) => id) : [])}
                disabled={!emails.length}
              />
              <h2 className="text-base font-semibold">{label}</h2>
              <Badge variant="secondary">{totalItems}</Badge>
              <span className="ml-auto flex gap-2">
                {chosen.length > 0 && (
                  <>
                    <IconButton label="Star" icon={Star} variant="outline" onClick={() => star(chosen, true)} />
                    <IconButton
                      label={isArchive ? "Restore" : "Archive"}
                      icon={isArchive ? ArchiveRestore : Archive}
                      variant="outline"
                      onClick={() => archive(chosen, !isArchive)}
                    />
                  </>
                )}
                <RefreshButton onClick={refresh} loading={refreshing} />
              </span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <SearchInput
                value={search}
                onChange={(next) => show({ search: next })}
                delay={300}
                placeholder="Search emails..."
                className="flex-1"
              />
              <FilterSelect
                label="Kind"
                allLabel="All Kinds"
                value={source}
                onChange={(next) => show({ source: next })}
                options={SOURCE_OPTIONS}
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <RowsSkeleton label="Loading emails" className="p-4" />
            ) : missing ? (
              <ErrorState title="Couldn't load the emails" onRetry={refresh} />
            ) : !emails.length ? (
              <EmptyState
                icon={Mail}
                title="No emails here"
                description={search || source !== ALL ? "Try another search or kind." : empty}
              />
            ) : (
              <ul className="border-t">
                {emails.map((email) => (
                  <EmailRow
                    key={email.id}
                    email={email}
                    isOpen={email.id === openId}
                    isSelected={selected.includes(email.id)}
                    onOpen={() => setOpenId(email.id)}
                    onSelect={() =>
                      setSelected(
                        selected.includes(email.id)
                          ? selected.filter((id) => id !== email.id)
                          : [...selected, email.id],
                      )
                    }
                    onStar={() => star([email], !email.is_starred)}
                  />
                ))}
              </ul>
            )}
            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 border-t p-3 text-sm text-muted-foreground">
                Page {page} of {totalPages}
                <IconButton
                  label="Previous Page"
                  icon={ChevronLeft}
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => show({ page: String(page - 1) })}
                />
                <IconButton
                  label="Next Page"
                  icon={ChevronRight}
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => show({ page: String(page + 1) })}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <div ref={detail} className="lg:col-start-2 xl:col-start-3">
          {open ? (
            <EmailDetail
              email={open}
              onAgain={() => setComposing(open)}
              onArchive={() => archive([open], !open.is_archived)}
            />
          ) : (
            emails.length > 0 && (
              <Card className="card-gradient hidden shadow-lg xl:block">
                <EmptyState icon={Mail} title="Select an email" description="Its text and details show here." />
              </Card>
            )
          )}
        </div>
      </div>

      {composing && (
        <EmailComposer
          candidateId={composing.candidate_id}
          submissionId={composing.submission_id}
          start={composing.subject ? { subject: composing.subject, text: composing.text ?? "" } : undefined}
          onClose={() => setComposing(undefined)}
        />
      )}
    </div>
  );
};

export default EmailCenter;
