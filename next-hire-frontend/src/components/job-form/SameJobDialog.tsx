import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate, formatPersonName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { SameClientJob } from "@/services/recruiterService";

interface SameJobDialogProps {
  same: SameClientJob;
  /** What this means for what somebody was doing. */
  children: ReactNode;
  closeLabel: string;
  onClose: () => void;
}

/** Shows the job that has the client's number already. */
export const SameJobDialog = ({ same: { job, may_open }, children, closeLabel, onClose }: SameJobDialogProps) => (
  <Dialog open onOpenChange={onClose}>
    <DialogContent size="lg">
      <DialogHeader>
        <DialogTitle>This Client Job ID Exists Already</DialogTitle>
        <DialogDescription>{children}</DialogDescription>
      </DialogHeader>
      {job ? (
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{job.job_id}</span>
            <span className="font-semibold text-foreground">{job.title}</span>
            <StatusBadge kind="job" value={job.status} />
          </div>
          <FactGrid>
            <Fact label="Client Job ID">{job.client_job_id}</Fact>
            <Fact label="Client">{job.company_name}</Fact>
            <Fact label="Location">{job.location}</Fact>
            <Fact label="Job Type">{getStatusLabel("jobType", job.job_type)}</Fact>
            <Fact label="Primary Recruiter">{formatPersonName(job.primaryRecruiter)}</Fact>
            <Fact label="Created">{formatDate(job.created_at)}</Fact>
          </FactGrid>
        </div>
      ) : (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          It is a confidential job of a colleague, so its details aren't shown here.
        </p>
      )}
      <DialogFooter>
        {job && may_open && (
          <Button variant="outline" asChild>
            {/* In a tab of its own, so that nothing that was typed here is lost. */}
            <Link to={`/dashboard/jobs/${job.id}`} target="_blank" rel="noopener">
              <ExternalLink />
              Open Job
            </Link>
          </Button>
        )}
        <Button onClick={onClose}>{closeLabel}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
