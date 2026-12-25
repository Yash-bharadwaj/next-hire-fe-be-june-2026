import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";

/** Shown where matching jobs would be, to a candidate without any skills to match. */
export const AddSkillsFirst = ({ compact }: { compact?: boolean }) => (
  <EmptyState
    compact={compact}
    icon={Sparkles}
    title="Add your skills first"
    description="Then we can show the jobs that ask for them."
    action={
      <Button size="sm" asChild>
        <Link to="/dashboard/profile?tab=Skills">Add Skills</Link>
      </Button>
    }
  />
);
