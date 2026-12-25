import { EmptyState } from "@/components/shared/States";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { formatYears } from "@/lib/format";
import type { SkillComparisonRow } from "@/lib/skillMatching";
import { cn } from "@/lib/utils";

/** The skills a job asks for, next to what the candidate has on file. */
export const SkillMatrixTable = ({ rows }: { rows: SkillComparisonRow[] }) =>
  rows.length === 0 ? (
    <EmptyState compact title="This job has no required or preferred skills listed" />
  ) : (
    <SimpleTable
      rows={rows}
      rowKey={(row) => `${row.requirement}-${row.skill}`}
      columns={[
        {
          header: "Skill",
          className: "font-semibold",
          cell: (row) => (
            <span className="flex items-center gap-2">
              <span className={cn("h-2 w-2 rounded-full", row.matched ? "bg-green-500" : "bg-gray-300")} />
              {row.skill}
            </span>
          ),
        },
        { header: "Type", cell: (row) => <Badge variant="outline">{row.requirement}</Badge> },
        { header: "Category", cell: (row) => row.category },
        { header: "Candidate Level", className: "font-medium", cell: (row) => row.candidateLevel },
        { header: "Experience", cell: (row) => formatYears(row.yearsExperience) || "—" },
        { header: "Score", align: "center", cell: (row) => <ScoreBadge score={row.score} /> },
      ]}
    />
  );
