import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Briefcase, FileText, Save, Settings, Target, X } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { JobBasicsStep } from "@/components/job-form/JobBasicsStep";
import { SameJobDialog } from "@/components/job-form/SameJobDialog";
import { JobDetailsStep, JobRequirementsStep, JobTermsStep, type StepProps } from "@/components/job-form/steps";
import { useClientNumber } from "@/components/job-form/useClientNumber";
import { EMPTY_JOB_FORM, jobFormSchema, toJobRequest, type JobForm } from "@/components/job-form/jobForm";
import { PageHeader } from "@/components/shared/PageHeader";
import { Stepper } from "@/components/shared/Stepper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { getFieldErrors } from "@/lib/errors";
import { findCountry } from "@/lib/location-data";
import { recruiterService } from "@/services/recruiterService";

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

/** Creates a job. An existing one is changed on its own page. */
const AddNewJob = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { busy, run } = useAction();
  const [current, setCurrent] = useState(0);
  const form = useForm<JobForm>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: {
      ...EMPTY_JOB_FORM,
      primaryRecruiterId: user?.id ?? "",
      country: user?.company_country || EMPTY_JOB_FORM.country,
    },
  });
  const { same, checkNumber, checkAgain, closeSame } = useClientNumber(form);
  const { leave } = useUnsavedChanges(form.watch());
  const step = STEPS[current];
  const isLastStep = current === STEPS.length - 1;

  // A new job is most likely in the country of the company, and paid in its money.
  const home = user?.company_country;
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
            await recruiterService.createJob(request);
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
        { success: "Job created", failure: "Job not created" },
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
          title="Create Job"
          description="Create a new job posting"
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
            <step.content checkClientNumber={() => void checkNumber()} />
          </CardContent>
        </Card>

        <div className="flex justify-between">
          <Button type="button" variant="outline" onClick={() => setCurrent(current - 1)} disabled={current === 0}>
            Previous
          </Button>
          <div className="flex gap-2">
            {isLastStep && (
              <Button type="button" onClick={() => save()} loading={busy}>
                <Save />
                Create Job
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
    </FormProvider>
  );
};

export default AddNewJob;
