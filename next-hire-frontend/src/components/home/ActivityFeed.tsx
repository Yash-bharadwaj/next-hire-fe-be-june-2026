import { isAllowed, type RuleName } from "@/lib/access";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Briefcase,
  Building2,
  Film,
  TrendingUp,
  TriangleAlert,
  Users,
  FileText,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { loadMarketInsights, pickQuotes, type NewsItem } from "@/components/home/newsContent";
import { RowsSkeleton } from "@/components/Skeletons";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency, formatTimeAgo } from "@/lib/format";
import { businessPartnerService, type BusinessPartner } from "@/services/businessPartnerService";
import { dashboardService, type Activity as ActivityRecord } from "@/services/dashboardService";

const ITEMS_SHOWN = 4;

type FeedContent =
  | { kind: "activity"; items: ActivityRecord[] }
  | { kind: "customers"; items: BusinessPartner[] }
  | { kind: "news"; items: NewsItem[] };

interface Feed {
  label: string;
  load: () => Promise<FeedContent>;
  /** Where all entries can be seen, by role. Only feeds with a page of their own have one. */
  viewAll?: Record<string, string>;
  /** For a feed that not everyone may read. */
  needs?: RuleName;
}

const FEEDS: Record<string, Feed> = {
  "recent-activity": {
    label: "Recent Activity",
    load: async () => ({
      kind: "activity",
      items: (await dashboardService.getRecentActivity(ITEMS_SHOWN)).data.activities,
    }),
    viewAll: {
      recruiter: "/dashboard/submissions",
      candidate: "/dashboard/my-submissions",
      vendor: "/dashboard/vendor/submissions",
    },
  },
  "market-insights": {
    label: "Hiring News",
    load: async () => ({ kind: "news", items: await loadMarketInsights() }),
  },
  "my-top-customers": {
    label: "My Top Customers",
    load: async () => ({
      kind: "customers",
      items: (
        await businessPartnerService.getBusinessPartners({
          sort_by: "annual_revenue",
          sort_order: "DESC",
          limit: ITEMS_SHOWN,
        })
      ).data.businessPartners,
    }),
    viewAll: { recruiter: "/dashboard/business-partners" },
    needs: "client.list",
  },
  entertainment: {
    label: "Hiring Quotes",
    load: async () => ({ kind: "news", items: pickQuotes() }),
  },
};

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  submission: FileText,
  application: Briefcase,
  interview: Users,
  automation: TriangleAlert,
  notice: Zap,
};

const NEWS_ICONS: Record<string, LucideIcon> = {
  "Quote of the Day": Film,
};

const rowClass = "flex w-full items-start gap-3 rounded-lg p-3 text-left transition-colors hover:bg-surface";
const titleClass = "line-clamp-2 flex-1 text-sm font-medium text-foreground";

const ActivityRow = ({ item }: { item: ActivityRecord }) => {
  const Icon = ACTIVITY_ICONS[item.type] ?? Activity;
  return (
    <div className={rowClass}>
      <Icon className="mt-1 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className={titleClass}>{item.action}</p>
          <span className="shrink-0 text-xs text-muted-foreground">{formatTimeAgo(item.timestamp)}</span>
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          <p>{[item.candidate ?? item.record, item.company].filter(Boolean).join(" • ")}</p>
          {item.status && <StatusBadge kind="submission" value={item.status} className="mt-1" />}
        </div>
      </div>
    </div>
  );
};

const NewsRow = ({ item }: { item: NewsItem }) => {
  const Icon = NEWS_ICONS[item.category] ?? TrendingUp;
  return (
    <div className={rowClass}>
      <Icon className="mt-1 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          {item.link ? (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className={`${titleClass} hover:text-blue-700 hover:underline`}
            >
              {item.title}
            </a>
          ) : (
            <p className={titleClass}>{item.title}</p>
          )}
          <span className="shrink-0 text-xs text-muted-foreground">{item.timestamp}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.summary}</p>
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className="text-blue-600">{item.category}</span>
          <span className="italic text-muted-foreground">{item.source}</span>
        </div>
      </div>
    </div>
  );
};

const CustomerRow = ({ partner, onOpen }: { partner: BusinessPartner; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className={rowClass}>
    <Building2 className="mt-1 size-4 shrink-0 text-purple-600" />
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium text-foreground">{partner.name}</p>
      <p className="text-xs text-muted-foreground">
        {partner.annual_revenue ? `${formatCurrency(partner.annual_revenue)} annual revenue` : "Revenue not on file"}
      </p>
    </div>
  </button>
);

export const ActivityFeed = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selected, setSelected] = useState("recent-activity");
  const feed = FEEDS[selected];
  const viewAll = feed.viewAll?.[user?.role ?? ""];
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["dashboard", "feed", selected],
    queryFn: feed.load,
  });

  const renderItems = () => {
    if (isLoading) return <RowsSkeleton label={`Loading ${feed.label.toLowerCase()}`} />;
    if (isError) return <ErrorState title={`${feed.label} could not be loaded`} onRetry={() => refetch()} />;
    if (!data || data.items.length === 0) return <EmptyState icon={Activity} title="Nothing here yet" />;
    switch (data.kind) {
      case "activity":
        return data.items.map((item, index) => (
          <ActivityRow key={item.submission_id ?? item.run_id ?? item.notice_id ?? index} item={item} />
        ));
      case "customers":
        return data.items.map((partner) => (
          <CustomerRow
            key={partner.id}
            partner={partner}
            onOpen={() => navigate(`/dashboard/business-partners/${partner.id}`)}
          />
        ));
      case "news":
        return data.items.map((item) => <NewsRow key={item.id} item={item} />);
    }
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Activity Feed</CardTitle>
        <div className="flex items-center space-x-2">
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger className="w-40" aria-label="What to show">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(FEEDS)
                .filter(([, { needs }]) => !needs || isAllowed(user, needs))
                .map(([value, { label }]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <RefreshButton loading={isFetching} onClick={() => refetch()} />
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-4">
        <KeepHeight id={`home-feed-${selected}`} loading={isLoading}>
          {renderItems()}
        </KeepHeight>
        {viewAll && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => navigate(viewAll)}>
            View All
            <ArrowUpRight />
          </Button>
        )}
      </CardContent>
    </Card>
  );
};
