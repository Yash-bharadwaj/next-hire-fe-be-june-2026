import { Building2, Clock, Banknote, Globe, MapPin } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { IconLine } from "@/components/shared/Facts";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate, formatPay } from "@/lib/format";
import type { Job } from "@/services/jobService";

const formatExperience = ({ experience_min: min, experience_max: max }: Job) =>
  min || max ? `${min ?? 0}${max ? `-${max}` : "+"} yrs` : null;

/** One job among search results. */
export const JobResultCard = ({ job }: { job: Job }) => {
  const navigate = useNavigate();
  const address = `/dashboard/jobs/${job.id}`;

  return (
    <Card className="group cursor-pointer transition-shadow hover:shadow-md" onClick={() => navigate(address)}>
      <CardContent className="flex h-full flex-col p-5">
        <div className="flex items-start gap-3">
          <UserAvatar name={job.company_name} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-base font-semibold text-foreground transition-colors group-hover:text-blue-700">
                {job.title}
              </h3>
              {job.status !== "active" && <StatusBadge kind="job" value={job.status} className="shrink-0" />}
              <StatusBadge kind="jobType" value={job.job_type} className="shrink-0" />
              {job.remote_work_allowed && (
                <Badge variant="outline" className="shrink-0">
                  <Globe className="mr-1 size-4" />
                  Remote
                </Badge>
              )}
            </div>
            <IconLine icon={Building2} className="text-muted-foreground">
              {job.company_name}
            </IconLine>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          <IconLine icon={MapPin}>{job.location}</IconLine>
          <IconLine icon={Banknote}>{formatPay(job)}</IconLine>
          <IconLine icon={Clock}>{formatExperience(job)}</IconLine>
        </div>

        <p className="mb-3 mt-3 line-clamp-2 text-sm text-muted-foreground">{job.description}</p>
        <ExpandableBadgeList
          items={job.required_skills ?? []}
          initialCount={4}
          badgeVariant="outline"
          badgeClassName="text-xs font-normal"
        />

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">Posted {formatDate(job.created_at)}</span>
            <Button size="sm" variant="outline" asChild>
              <Link to={address} onClick={(event) => event.stopPropagation()}>
                View Details
              </Link>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
