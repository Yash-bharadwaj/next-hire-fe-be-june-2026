import { Link } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  ExternalLink,
  Newspaper,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { MonthlyTrendChart } from "@/components/charts";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { EditableFields } from "@/components/shared/RecordEdit";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Timeline, type TimelineEvent } from "@/components/shared/Timeline";
import { useAccess } from "@/hooks/useAccess";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { COMPANY_NAMES, RELATIONSHIP_NAMES } from "@/lib/partnerFields";
import { formatCurrency, formatDate, formatDateTime, formatPersonName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import {
  type BusinessPartnerDetailStats,
  type BusinessPartnerRevenueTrend,
  businessPartnerService,
  type BusinessPartner,
  type BusinessPartnerActivityItem,
} from "@/services/businessPartnerService";

const RECENT = 5;

const ACTIVITY: Record<BusinessPartnerActivityItem["type"], Pick<TimelineEvent, "label" | "tone" | "icon">> = {
  job: { label: "Job", tone: "blue", icon: Briefcase },
  placement: { label: "Placement", tone: "green", icon: Users },
  contact: { label: "Contact", tone: "purple", icon: UserPlus },
};

interface PartnerOverviewTabProps {
  partner: BusinessPartner;
  edit: RecordEdit;
  activity: BusinessPartnerActivityItem[];
  loading: boolean;
}

export const PartnerOverviewTab = ({ partner, edit, activity, loading }: PartnerOverviewTabProps) => {
  const address = [
    partner.address1,
    partner.address2,
    [partner.city, partner.state, partner.postal_code].filter(Boolean).join(", "),
    partner.country,
  ].filter(Boolean);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <IconCard icon={Building2} title="Company Information">
          <EditableFields edit={edit} names={COMPANY_NAMES}>
            <FactGrid columns={2}>
              <Fact label="Website">
                {partner.website ? (
                  <a
                    href={partner.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-blue-600 hover:underline"
                  >
                    {partner.domain || partner.website}
                    <ExternalLink className="size-4 shrink-0" />
                  </a>
                ) : (
                  partner.domain
                )}
              </Fact>
              <Fact label="Address">{address.length > 0 && address.map((line) => <p key={line}>{line}</p>)}</Fact>
              <Fact label="Industry">{partner.industry}</Fact>
              <Fact label="Company Size" className="capitalize">
                {partner.company_size}
              </Fact>
              <Fact label="Tax ID">{partner.tax_id}</Fact>
              <Fact label="Source">{businessPartnerService.getSourceLabel(partner.source)}</Fact>
              <Fact label="Annual Revenue">
                {partner.annual_revenue != null && formatCurrency(Number(partner.annual_revenue))}
              </Fact>
            </FactGrid>
          </EditableFields>
        </IconCard>
        <IconCard icon={User} title="Contact & Follow-up">
          <EditableFields edit={edit} names={RELATIONSHIP_NAMES}>
            <FactGrid columns={2}>
              <Fact label="Email">
                {partner.primary_email && (
                  <a href={`mailto:${partner.primary_email}`} className="text-blue-600 hover:underline">
                    {partner.primary_email}
                  </a>
                )}
              </Fact>
              <Fact label="Phone">
                {partner.primary_phone && (
                  <a href={`tel:${partner.primary_phone}`} className="text-blue-600 hover:underline">
                    {partner.primary_phone}
                  </a>
                )}
              </Fact>
              <Fact label="Account Manager">{formatPersonName(partner.assignee)}</Fact>
              <Fact label="Created">{formatDate(partner.created_at)}</Fact>
              <Fact label="Last Activity">
                {partner.last_activity_at ? formatDate(partner.last_activity_at) : "No activity yet"}
              </Fact>
              <Fact label="Priority">{getStatusLabel("priority", partner.priority)}</Fact>
            </FactGrid>
            {partner.notes && (
              <Fact label="Notes">
                <span className="whitespace-pre-wrap">{partner.notes}</span>
              </Fact>
            )}
          </EditableFields>
        </IconCard>
      </div>
      <IconCard icon={Activity} title="Recent Activity" loading={loading}>
        {activity.length === 0 ? (
          <EmptyState compact title="No activity recorded yet" />
        ) : (
          activity.slice(0, RECENT).map(({ id, type, description, at }) => {
            const Icon = ACTIVITY[type].icon;
            return (
              <div key={id} className="flex items-start gap-3">
                <Icon className="mt-0.5 size-4 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">{description}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(at)}</p>
                </div>
              </div>
            );
          })
        )}
      </IconCard>
    </div>
  );
};

export const PartnerActivityTab = ({ activity, loading }: Pick<PartnerOverviewTabProps, "activity" | "loading">) => (
  <IconCard icon={Activity} title="Activity Timeline" loading={loading}>
    {activity.length === 0 ? (
      <EmptyState compact title="No activity recorded yet" />
    ) : (
      <Timeline
        events={activity.map(({ type, description, at }) => ({ ...ACTIVITY[type], detail: description, at }))}
      />
    )}
  </IconCard>
);

interface PartnerSnapshotTabProps {
  revenue: BusinessPartnerRevenueTrend | null;
  figures: BusinessPartnerDetailStats | null;
  loading: boolean;
}

/** The order in which a job goes through them. */
const JOB_STATUSES = ["draft", "active", "paused", "closed"];

/** The jobs of the client by status, and what its placements brought in. */
export const PartnerSnapshotTab = ({ revenue, figures, loading }: PartnerSnapshotTabProps) => {
  const { seesPay } = useAccess();
  const { trend = [], currency = null } = revenue ?? {};
  const inCurrency = {
    icon: BarChart3,
    title: currency ? `Revenue Trend (${currency})` : "Revenue Trend",
    kind: "line",
    dataKey: "revenue",
    label: "Revenue",
    color: "220",
  } as const;
  const charts = [
    ...(seesPay ? [inCurrency] : []),
    { icon: Users, title: "Placement Metrics", kind: "bar", dataKey: "placements", label: "Placements", color: "150" },
  ] as const;
  const jobs = figures?.jobsByStatus ?? {};
  const amounts = Object.entries(figures?.revenue ?? {});
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <IconCard
        icon={Briefcase}
        title="Jobs by Status"
        description={`${figures?.totalJobs ?? 0} in total`}
        loading={!figures}
      >
        <FactGrid>
          {JOB_STATUSES.map((status) => (
            <Fact key={status} label={getStatusLabel("job", status)}>
              {String(jobs[status] ?? 0)}
            </Fact>
          ))}
        </FactGrid>
      </IconCard>
      {seesPay && (
        <IconCard
          icon={BarChart3}
          title="Calculated Revenue"
          description="The commission of all placements that are active or completed"
          loading={!figures}
        >
          <FactGrid>
            {(amounts.length ? amounts : [[figures?.revenueCurrency ?? "USD", 0] as const]).map(([code, amount]) => (
              <Fact key={code} label={`Revenue (${code})`}>
                {formatCurrency(amount, code)}
              </Fact>
            ))}
            <Fact label="Placements">{String(figures?.totalPlacements ?? 0)}</Fact>
          </FactGrid>
        </IconCard>
      )}
      {charts.map(({ icon, title, kind, dataKey, label, color }) => (
        <IconCard
          key={dataKey}
          icon={icon}
          title={title}
          description="Placements for this client, last 6 months"
          loading={loading}
        >
          {trend.length === 0 ? (
            <EmptyState compact title="No placements recorded yet" />
          ) : (
            <MonthlyTrendChart
              kind={kind}
              data={trend}
              dataKey={dataKey}
              label={label}
              color={`hsl(${color}, 70%, 50%)`}
            />
          )}
        </IconCard>
      ))}
    </div>
  );
};

interface PartnerJobsTabProps {
  jobs: { id: string; title: string; job_type?: string; status: string; location?: string; created_at: string }[];
  loading: boolean;
}

export const PartnerJobsTab = ({ jobs, loading }: PartnerJobsTabProps) => (
  <IconCard
    icon={Newspaper}
    title="Recent Job Postings"
    description="Jobs for this client, most recent first"
    loading={loading}
  >
    {jobs.length === 0 ? (
      <EmptyState compact title="No job postings from this client yet" />
    ) : (
      <SimpleTable
        rows={jobs}
        rowKey={(job) => job.id}
        columns={[
          { header: "Posted", className: "font-medium", cell: (job) => formatDate(job.created_at) },
          {
            header: "Title",
            cell: (job) => (
              <Link to={`/dashboard/jobs/${job.id}`} className="font-medium text-blue-600 hover:underline">
                {job.title}
              </Link>
            ),
          },
          { header: "Type", cell: (job) => getStatusLabel("jobType", job.job_type) },
          { header: "Status", cell: (job) => <StatusBadge kind="job" value={job.status} /> },
          { header: "Location", cell: (job) => job.location || "—" },
        ]}
      />
    )}
  </IconCard>
);
