import { FormProvider } from "react-hook-form";
import { JobBasicsStep } from "@/components/job-form/JobBasicsStep";
import { SameJobDialog } from "@/components/job-form/SameJobDialog";
import { JobDetailsStep, JobRequirementsStep, JobTermsStep } from "@/components/job-form/steps";
import type { JobEdit } from "@/components/job-form/useJobEdit";
import { RowsSkeleton } from "@/components/Skeletons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Job } from "@/services/recruiterService";

const SECTIONS = [
  { title: "Basic Info", Content: JobBasicsStep },
  { title: "Description and Dates", Content: JobDetailsStep },
  { title: "Requirements", Content: JobRequirementsStep },
  { title: "Terms", Content: JobTermsStep },
];

/** Everything that can be changed on a job, in place of the cards that show it. */
export const JobEditSections = ({ job, edit }: { job: Job; edit: JobEdit }) => {
  const { same, checkNumber, closeSame } = edit.clientNumber;
  if (!edit.isReady) return <RowsSkeleton label="Loading the job" />;
  return (
    <FormProvider {...edit.form}>
      <fieldset disabled={edit.saving} className="min-w-0 space-y-6">
        {SECTIONS.map(({ title, Content }) => (
          <Card key={title}>
            <CardHeader className="border-b border-border pb-4">
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <Content job={job} checkClientNumber={() => void checkNumber()} />
            </CardContent>
          </Card>
        ))}
      </fieldset>
      {same && (
        <SameJobDialog same={same} closeLabel="Use Another Number" onClose={closeSame}>
          Each Client Job ID can be used for one job only. Check whether you were about to add this job again.
        </SameJobDialog>
      )}
    </FormProvider>
  );
};
