import { useAccess } from "@/hooks/useAccess";
import { Spinner } from "@/components/ui/spinner";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { Input } from "@/components/ui/input";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { navigationFor } from "@/config/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { apiClient } from "@/lib/api";
import { automationUrls, templateUrls } from "@/lib/automations";
import type { TemplateKind } from "@/services/templateService";
import { capitalize } from "@/lib/format";

interface SearchResult {
  id: string;
  title: string;
  detail?: string;
  url: string;
}

/** The fields used here of the jobs, people and companies that are found. */
interface FoundRow {
  id: string;
  title: string;
  name: string;
  company_name?: string;
  first_name?: string;
  last_name?: string;
  email: string;
  current_title?: string;
  domain?: string;
  number: number | null;
  event_label: string;
  record_label: string | null;
  format: string;
  receiver: string | null;
  kind: TemplateKind;
}

interface SearchSource {
  heading: string;
  endpoint: string;
  rowsKey: string;
  toResult: (row: FoundRow) => SearchResult;
}

const SEARCH_DELAY_MS = 300;
const RESULTS_PER_GROUP = 5;

const personName = (row: FoundRow) => [row.first_name, row.last_name].filter(Boolean).join(" ") || row.email;

/** "Output 13" means that output, so what is called just that comes before what only mentions it. */
const byName = (results: Record<string, SearchResult[]>, term: string): [string, SearchResult[]][] => {
  const isCalled = ([, items]: [string, SearchResult[]]) =>
    items.some(({ title }) => title.toLowerCase().startsWith(term.toLowerCase()));
  return Object.entries(results).sort((one, other) => Number(isCalled(other)) - Number(isCalled(one)));
};

const listWithSearch = (path: string, text: string) => `${path}?search=${encodeURIComponent(text)}`;

/** The records each kind of user can look up from the top bar. */
const SOURCES: Record<string, SearchSource[]> = {
  recruiter: [
    {
      heading: "Jobs",
      endpoint: "/recruiter/jobs",
      rowsKey: "jobs",
      toResult: (job) => ({
        id: job.id,
        title: job.title,
        detail: job.company_name,
        url: `/dashboard/jobs/${job.id}`,
      }),
    },
    {
      heading: "Candidates",
      endpoint: "/candidate-search/search",
      rowsKey: "candidates",
      toResult: (candidate) => ({
        id: candidate.id,
        title: personName(candidate),
        detail: candidate.current_title || candidate.email,
        url: `/dashboard/candidates/${candidate.id}`,
      }),
    },
    {
      heading: "Business Partners",
      endpoint: "/business-partners",
      rowsKey: "businessPartners",
      toResult: (partner) => ({
        id: partner.id,
        title: partner.name,
        detail: partner.domain,
        url: `/dashboard/business-partners/${partner.id}`,
      }),
    },
    {
      heading: "Activity",
      endpoint: "/automation-events",
      rowsKey: "automationEvents",
      toResult: ({ id, number, event_label, record_label }) => ({
        id,
        title: `${number ? `Activity ${number}: ` : ""}${event_label}`,
        detail: record_label ?? undefined,
        url: automationUrls.event(id),
      }),
    },
    {
      heading: "Outputs",
      endpoint: "/automation-outputs",
      rowsKey: "outputs",
      toResult: ({ id, number, format, receiver }) => ({
        id,
        title: `Output ${number}: ${format}`,
        detail: receiver ?? undefined,
        url: automationUrls.output(id),
      }),
    },
    {
      heading: "Templates",
      endpoint: "/automation-templates",
      rowsKey: "templates",
      toResult: ({ id, name, kind }) => ({
        id,
        title: name,
        detail: kind === "import" ? "Incoming mapping" : capitalize(kind),
        url: templateUrls.edit(kind, id),
      }),
    },
  ],
  candidate: [
    {
      heading: "Jobs",
      endpoint: "/jobs",
      rowsKey: "jobs",
      toResult: (job) => ({
        id: job.id,
        title: job.title,
        detail: job.company_name,
        url: `/job/${job.id}`,
      }),
    },
  ],
  vendor: [
    {
      heading: "Jobs",
      endpoint: "/vendor/jobs",
      rowsKey: "jobs",
      toResult: (job) => ({
        id: job.id,
        title: job.title,
        detail: job.company_name,
        url: listWithSearch("/dashboard/vendor/jobs", job.title),
      }),
    },
    {
      heading: "Candidates",
      endpoint: "/vendor/candidates",
      rowsKey: "candidates",
      toResult: (candidate) => ({
        id: candidate.id,
        title: personName(candidate),
        detail: candidate.current_title || candidate.email,
        url: listWithSearch("/dashboard/vendor/candidates", candidate.email || personName(candidate)),
      }),
    },
  ],
};

/** The search bar at the top of every page: finds records and pages. Opens with ⌘K / Ctrl+K. */
export function GlobalSearch() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { mayOpen } = useAccess();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [results, setResults] = useState<Record<string, SearchResult[]>>({});
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);

  const role = user?.role ?? "";
  const term = text.trim();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((current) => !current);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) setText("");
  }, [open]);

  useEffect(() => {
    const sources = SOURCES[role] ?? [];
    setFailed(false);
    if (term.length < 2 || sources.length === 0) {
      setResults({});
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      const replies = await Promise.allSettled(
        sources.map((source) =>
          apiClient.get<Record<string, FoundRow[]>>(
            source.endpoint,
            { search: term, limit: RESULTS_PER_GROUP },
            undefined,
            controller.signal,
          ),
        ),
      );
      if (controller.signal.aborted) return;

      const found: Record<string, SearchResult[]> = {};
      replies.forEach((reply, index) => {
        if (reply.status !== "fulfilled") return;
        const { heading, rowsKey, toResult } = sources[index];
        found[heading] = (reply.value.data.data[rowsKey] ?? []).slice(0, RESULTS_PER_GROUP).map(toResult);
      });
      setResults(found);
      setFailed(replies.some((reply) => reply.status === "rejected"));
      setSearching(false);
    }, SEARCH_DELAY_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, role]);

  const openResult = (url: string) => {
    setOpen(false);
    navigate(url);
  };

  const pages = navigationFor(role)
    .sections.flatMap((section) => section.entries)
    .filter((page) => mayOpen(page.url) && page.title.toLowerCase().includes(term.toLowerCase()));
  const emptyMessage = searching ? (
    <span className="inline-flex items-center gap-2">
      <Spinner className="text-primary" />
      Searching...
    </span>
  ) : failed ? (
    "Search isn't responding right now. Please try again."
  ) : (
    "No results found."
  );

  return (
    <div className="mr-2 max-w-md flex-1 sm:mr-4">
      <IconButton
        label="Search Everything"
        icon={Search}
        size="icon"
        className="sm:hidden"
        onClick={() => setOpen(true)}
      />
      <div className="relative hidden sm:block">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground/70 size-4" />
        <Input
          placeholder={role === "candidate" ? "Search jobs... (⌘K)" : "Search jobs, candidates, companies... (⌘K)"}
          aria-label="Search everything"
          className="pl-10 pr-4 bg-surface border-border focus:bg-white cursor-pointer"
          onClick={() => setOpen(true)}
          onKeyDown={(e) => e.key === "Enter" && setOpen(true)}
          readOnly
        />
      </div>

      <CommandDialog title="Search" open={open} onOpenChange={setOpen} shouldFilter={false}>
        <CommandInput placeholder="Search everything..." value={text} onValueChange={setText} />
        <CommandList>
          <CommandEmpty>{emptyMessage}</CommandEmpty>
          {byName(results, term).map(
            ([heading, items]) =>
              items.length > 0 && (
                <CommandGroup key={heading} heading={heading}>
                  {items.map((item) => (
                    <CommandItem key={item.id} value={`${heading}-${item.id}`} onSelect={() => openResult(item.url)}>
                      <span className="truncate">{item.title}</span>
                      {item.detail && (
                        <span className="ml-auto pl-4 truncate text-xs text-muted-foreground">{item.detail}</span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ),
          )}
          {pages.length > 0 && (
            <CommandGroup heading="Go to">
              {pages.map((page) => (
                <CommandItem key={page.url} value={page.url} onSelect={() => openResult(page.url)}>
                  <span>{page.title}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </div>
  );
}
