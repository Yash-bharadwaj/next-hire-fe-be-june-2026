import { isAxiosError } from "axios";
import { useApiQuery } from "@/hooks/useApiQuery";
import { getErrorMessage } from "@/lib/errors";
import { PageHeader } from "@/components/shared/PageHeader";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import { ErrorState } from "@/components/shared/States";
import { getStatusLabel } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Briefcase,
  MapPin,
  Banknote,
  Clock,
  Building2,
  Users,
  FileText,
  Send,
  ArrowLeft,
  CheckCircle,
} from "lucide-react";
import { jobService } from "@/services/jobService";
import { submissionService } from "@/services/submissionService";
import { toast } from "sonner";
import { DetailSkeleton } from "@/components/Skeletons";
import { toDayValue, formatDate, formatSalaryRange, formatExperienceRange } from "@/lib/format";

export default function JobApplication() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    data: job,
    loading,
    error,
    refresh,
  } = useApiQuery({
    key: ["public-job", id],
    load: async () => (await jobService.getJobById(id!, true)).data.job,
    enabled: Boolean(id),
    failureMessage: "Couldn't load job details",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    cover_letter: "",
    expected_salary: "",
    availability_date: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!id) {
      toast.error("Invalid job ID");
      return;
    }

    try {
      setSubmitting(true);

      const applicationData = {
        cover_letter: formData.cover_letter.trim() || undefined,
        expected_salary: formData.expected_salary ? parseFloat(formData.expected_salary) : undefined,
        availability_date: formData.availability_date || undefined,
      };

      await submissionService.applyToJob(id, applicationData);

      setSubmitted(true);
      toast.success("Application submitted");

      // Redirect after a short delay
      setTimeout(() => {
        navigate("/dashboard/my-submissions");
      }, 2000);
    } catch (error) {
      const errorMessage = getErrorMessage(error, "Couldn't submit application");
      if (isAxiosError(error) && error.response?.status === 409) {
        // Duplicate application
        toast.info(errorMessage);
        setSubmitted(true);
        setTimeout(() => {
          navigate("/dashboard/my-submissions");
        }, 1500);
      } else {
        toast.error(errorMessage);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <DetailSkeleton label="Loading job details" />
      </div>
    );
  }

  if (!job) {
    return (
      <ErrorState
        title="Job not found"
        message={error || "The job you're looking for doesn't exist or has been removed."}
        onRetry={error ? refresh : undefined}
        action={
          <Button onClick={() => navigate("/jobs")} variant="outline">
            <ArrowLeft />
            Back to Jobs
          </Button>
        }
      />
    );
  }

  if (submitted) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Card className="w-full max-w-md text-center">
          <CardContent className="pt-6">
            <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
            <h1 className="text-xl font-semibold text-foreground mb-2">Application Submitted!</h1>
            <p className="text-muted-foreground mb-6">
              Your application for <strong>{job.title}</strong> has been submitted successfully.
            </p>
            <div className="space-y-2">
              <Button onClick={() => navigate("/dashboard/my-submissions")} className="w-full">
                View My Applications
              </Button>
              <Button onClick={() => navigate("/jobs")} variant="outline" className="w-full">
                Browse More Jobs
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Apply for This Job"
        description="Send your application for this role"
        actions={
          <Button onClick={() => navigate(`/job/${id}`)} variant="outline">
            <ArrowLeft />
            Back to Job
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Job Summary */}
        <div className="lg:col-span-1">
          <Card className="sticky top-6">
            <CardHeader>
              <CardTitle>{job.title}</CardTitle>
              <CardDescription className="flex items-center gap-2">
                <Building2 className="size-4" />
                {job.company_name}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <MapPin className="size-4" />
                <span>{job.location}</span>
              </div>

              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Briefcase className="size-4" />
                <span>{getStatusLabel("jobType", job.job_type)}</span>
              </div>

              {(job.salary_min || job.salary_max) && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Banknote className="size-4" />
                  <span>{formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency)}</span>
                </div>
              )}

              {(job.experience_min || job.experience_max) && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="size-4" />
                  <span>{formatExperienceRange(job.experience_min, job.experience_max)}</span>
                </div>
              )}

              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="size-4" />
                <span>Posted {formatDate(job.created_at)}</span>
              </div>

              <Separator />

              {job.required_skills.length > 0 && (
                <div>
                  <h4 className="font-medium text-foreground mb-2">Required Skills</h4>
                  <div className="flex flex-wrap gap-1">
                    {job.required_skills.slice(0, 6).map((skill, index) => (
                      <Badge key={index} variant="secondary">
                        {skill}
                      </Badge>
                    ))}
                    {job.required_skills.length > 6 && (
                      <Badge variant="secondary">+{job.required_skills.length - 6} more</Badge>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <StatusBadge kind="job" value={job.status} />
                {job.remote_work_allowed && <Badge variant="outline">Remote</Badge>}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Application Form */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="size-5" />
                Application Details
              </CardTitle>
              <CardDescription>Fill out the form below to submit your application</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Cover Letter */}
                <Field
                  label="Cover Letter (Optional)"
                  htmlFor="cover_letter"
                  hint={<>{formData.cover_letter.length}/2000 characters</>}
                >
                  <Textarea
                    id="cover_letter"
                    value={formData.cover_letter}
                    onChange={(e) => handleInputChange("cover_letter", e.target.value)}
                    placeholder="Tell us why you're interested in this position and what makes you a great fit..."
                    rows={6}
                    className="resize-none"
                  />
                </Field>

                {/* Expected Salary */}
                <Field
                  label="Expected Salary, USD (Optional)"
                  htmlFor="expected_salary"
                  hint={
                    job.salary_min &&
                    job.salary_max &&
                    `Salary range for this position: ${formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency)}`
                  }
                >
                  <Input
                    id="expected_salary"
                    type="number"
                    min="0"
                    step="any"
                    value={formData.expected_salary}
                    onChange={(e) => handleInputChange("expected_salary", e.target.value)}
                    placeholder="e.g., 75000"
                  />
                </Field>

                {/* Availability Date */}
                <Field
                  label="Availability Date (Optional)"
                  htmlFor="availability_date"
                  hint="When can you start working if selected?"
                >
                  <DatePicker
                    id="availability_date"
                    value={formData.availability_date}
                    onChange={(value) => handleInputChange("availability_date", value)}
                    min={toDayValue(new Date())}
                  />
                </Field>

                <Separator />

                {/* Submit Button */}
                <div className="flex gap-4">
                  <Button type="button" variant="outline" onClick={() => navigate(`/job/${id}`)} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1" loading={submitting}>
                    <Send />
                    Submit Application
                  </Button>
                </div>

                <Banner title="Before You Apply">
                  <ul className="list-disc space-y-1 pl-4">
                    <li>Make sure your profile is complete and up to date.</li>
                    <li>Upload your latest resume in your profile.</li>
                    <li>Read the job requirements carefully.</li>
                    <li>You can follow your application under My Applications.</li>
                  </ul>
                </Banner>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
