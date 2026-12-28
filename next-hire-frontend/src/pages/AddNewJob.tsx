import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Briefcase, FileText, Save, Settings, Target, X } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { JobBasicsStep } from "@/components/job-form/JobBasicsStep";
import { SameJobDialog } from "@/components/job-form/SameJobDialog";
import { JobDetailsStep, JobRequirementsStep, JobTermsStep, type StepProps } from "@/components/job-form/steps";
import { useClientNumber } from "@/components/job-form/useClientNumber";
import { EMPTY_JOB_FORM, jobFormSchema, toJobForm, toJobRequest, type JobForm } from "@/components/job-form/jobForm";
import { FormSkeleton } from "@/components/Skeletons";
import { PageHeader } from "@/components/shared/PageHeader";
import { RecordError } from "@/components/shared/States";
import { Stepper } from "@/components/shared/Stepper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { getFieldErrors } from "@/lib/errors";
import { findCountry } from "@/lib/location-data";
import { recruiterService, type Job, type SameClientJob } from "@/services/recruiterService";

// `fields` are the ones that can stop someone from going to the next step.
const STEPS: {
  title: string;
  icon: typeof Briefcase;
  content: (props: StepProps) => JSX.Element;
  fields: (keyof JobForm)[];
}[] = [
  {
    title: "Basic Info",
    icon: Briefcase,
    content: JobBasicsStep,
    fields: ["title", "clientId", "jobType", "location", "salaryMin", "salaryMax", "billRateMin", "billRateMax"],
  },
  {
    title: "Details",
    icon: FileText,
    content: JobDetailsStep,
    fields: ["description", "startDate", "endDate", "applicationDeadline", "clientJobId"],
  },
  {
    title: "Requirements",
    icon: Target,
    content: JobRequirementsStep,
    fields: ["experienceMin", "experienceMax", "spokenLanguages"],
  },
  { title: "Terms", icon: Settings, content: JobTermsStep, fields: ["positions", "maxSubmissions"] },
];

const NUMBER_STEP = STEPS.findIndex(({ fields }) => fields.includes("clientJobId"));

const JobFormPage = ({ job }: { job?: Job }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { busy, run } = useAction();
  const [current, setCurrent] = useState(0);
  const form = useForm<JobForm>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: job
      ? toJobForm(job)
      : {
          ...EMPTY_JOB_FORM,
          primaryRecruiterId: user?.id ?? "",
          country: user?.company_country || EMPTY_JOB_FORM.country,
        },
  });
  const { same, checkNumber, checkAgain, closeSame } = useClientNumber(form, job?.id);
  // A draft that the AI made of a posting that is here already. See Jobs.tsx.
  const { taken_number } = (useLocation().state ?? {}) as { taken_number?: string };
  const [importedSame, setImportedSame] = useState<SameClientJob | null>(null);
  useEffect(() => {
    if (!taken_number) return;
    // Without an answer there is only no popup.
    void recruiterService.findJobWithClientNumber(taken_number).then(setImportedSame, () => undefined);
  }, [taken_number]);
  const { leave } = useUnsavedChanges(form.watch());
  const step = STEPS[current];
  const isLastStep = current === STEPS.length - 1;

  // A new job is most likely in the country of the company, and paid in its money.
  const home = job ? null : user?.company_country;
  const { getFieldState, setValue } = form;
  useEffect(() => {
    if (!home) return;
    void findCountry(home).then((country) => {
      if (country && !getFieldState("currency").isDirty) setValue("currency", country.currency);
    });
  }, [home, getFieldState, setValue]);

  const goToNextStep = async () => {
    const isValid = await form.trigger(step.fields, { shouldFocus: true });
    if (!isValid || (step.fields.includes("clientJobId") && !(await checkNumber()))) return;
    setCurrent(current + 1);
  };

  const save = form.handleSubmit(
    (values) =>
      run(
        async () => {
          const request = toJobRequest(values);
          try {
            await (job ? recruiterService.updateJob(job.id, request) : recruiterService.createJob(request));
          } catch (error) {
            // Somebody else used the number in the meantime.
            if (getFieldErrors(error).client_job_id) {
              setCurrent(NUMBER_STEP);
              await checkAgain();
            }
            throw error;
          }
          navigate("/dashboard/jobs");
        },
        job
          ? { success: "Job updated", failure: "Job not updated" }
          : { success: "Job created", failure: "Job not created" },
      ),
    (errors) => {
      const firstWithError = STEPS.findIndex(({ fields }) => fields.some((field) => errors[field]));
      if (firstWithError >= 0) setCurrent(firstWithError);
    },
  );

  useScrollToTop(current);

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          void (isLastStep ? save() : goToNextStep());
        }}
      >
        <PageHeader
          title={job ? "Edit Job" : "Create Job"}
          description={job ? "Update this job posting" : "Create a new job posting"}
          actions={
            <Button type="button" variant="outline" onClick={() => leave(() => navigate("/dashboard/jobs"))}>
              <X />
              Cancel
            </Button>
          }
        />

        <Card>
          <CardContent className="p-6">
            <Stepper steps={STEPS} current={current} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle>{step.title}</CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <step.content job={job} checkClientNumber={() => void checkNumber()} />
          </CardContent>
        </Card>

        <div className="flex justify-between">
          <Button type="button" variant="outline" onClick={() => setCurrent(current - 1)} disabled={current === 0}>
            Previous
          </Button>
          <div className="flex gap-2">
            {/* An existing job is complete, so it can be saved from any step. */}
            {(isLastStep || job) && (
              <Button type="button" variant={isLastStep ? "default" : "outline"} onClick={() => save()} loading={busy}>
                <Save />
                {job ? "Save Changes" : "Create Job"}
              </Button>
            )}
            {!isLastStep && <Button type="submit">Next</Button>}
          </div>
        </div>
      </form>
      {same && (
        <SameJobDialog same={same} closeLabel="Use Another Number" onClose={closeSame}>
          Each Client Job ID can be used for one job only. Check whether you were about to add this job again.
        </SameJobDialog>
      )}
      {importedSame && (
        <SameJobDialog same={importedSame} closeLabel="Keep the Draft" onClose={() => setImportedSame(null)}>
          The posting has the number of a job that you have already. The draft was saved without the number, so that you
          can compare the two.
        </SameJobDialog>
      )}
    </FormProvider>
  );
};

const AddNewJob = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { data, loading, error, errorStatus, refresh } = useApiQuery({
    key: ["job", id, "form"],
    load: async () => (await recruiterService.getJobDetails(id)).data.job,
    enabled: Boolean(id),
    failureMessage: "Couldn't load job details",
  });

  if (!id) return <JobFormPage key="new" />;
  if (loading) return <FormSkeleton />;
  if (!data) return <RecordError what="job" error={error} errorStatus={errorStatus} onRetry={refresh} />;
  return <JobFormPage key={id} job={data} />;
};

export default AddNewJob;
