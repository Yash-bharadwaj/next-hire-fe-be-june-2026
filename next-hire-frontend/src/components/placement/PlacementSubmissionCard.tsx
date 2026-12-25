import { Link } from "react-router-dom";
import { ExternalLink, Send } from "lucide-react";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { TextFact } from "@/components/shared/PersonFacts";
import { ScoreBadge, StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import type { Placement } from "@/services/placementService";

/** The application that led to the placement. */
export const PlacementSubmissionCard = ({ submission }: { submission: Placement["submission"] }) => (
  <IconCard
    icon={Send}
    title="Linked Submission"
    action={
      submission && (
        <Button variant="outline" size="sm" asChild>
          <Link to={`/dashboard/submissions/${submission.id}`}>
            <ExternalLink />
            View Full Submission
          </Link>
        </Button>
      )
    }
  >
    {submission ? (
      <>
        <FactGrid>
          <Fact label="Submission ID">{submission.submission_id}</Fact>
          <Fact label="Status">
            <StatusBadge kind="submission" value={submission.status} />
          </Fact>
          <Fact label="Submitted">{formatDate(submission.submitted_at)}</Fact>
          <Fact label="AI Match Score">
            {submission.ai_score != null && <ScoreBadge score={submission.ai_score} />}
          </Fact>
        </FactGrid>
        <TextFact label="AI Reasoning" text={submission.ai_reasoning} />
        <TextFact label="Submission Notes" text={submission.notes} />
      </>
    ) : (
      <p className="text-muted-foreground">No linked submission data available.</p>
    )}
  </IconCard>
);
