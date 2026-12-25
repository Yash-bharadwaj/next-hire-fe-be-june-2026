import { signInUrl } from "@/lib/signIn";
import { useAccess } from "@/hooks/useAccess";
import { useGoBack } from "@/hooks/useGoBack";
import { PageHeader } from "@/components/shared/PageHeader";
import { publicDescription } from "@/lib/jobDescription";
import { ErrorState } from "@/components/shared/States";
import { formatDay, formatTimeAgo, formatSalaryRange, formatExperienceRange } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MapPin, DollarSign, Users, Building2, Briefcase, Clock, ArrowLeft, Share2 } from "lucide-react";
import { useJob } from "@/hooks/useJobs";
import { useSubmissions } from "@/hooks/useSubmissions";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { DetailSkeleton } from "@/components/Skeletons";

export default function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { may } = useAccess();
  const goBack = useGoBack(user ? "/dashboard" : "/jobs");

  const { job, loading, error } = useJob(id || null, true);
  const { submissions: mySubmissions, loading: mySubsLoading } = useSubmissions();

  if (loading) {
    return (
      <div className="space-y-6">
        <DetailSkeleton label="Loading job details" />
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="space-y-6">
        <Card>
          <ErrorState
            title="Job not found"
            message="It may have been closed or removed."
            action={
              <Button onClick={() => navigate("/jobs")} variant="outline">
                Browse all jobs
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const hasApplied = may("job.apply") && mySubmissions.some((s) => s.job_id === job.id);

  const handleApply = () => {
    if (!user) {
      toast.error("Sign in to apply");
      navigate(signInUrl(`/job/${job.id}/apply`));
      return;
    }

    // Navigate to the dedicated application page
    navigate(`/job/${job.id}/apply`);
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    toast.success("Link copied");
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="sm" onClick={goBack}>
          <ArrowLeft />
          Back
        </Button>
        <div className="flex-1" />
        <Button variant="outline" size="sm" onClick={copyLink}>
          <Share2 />
          Copy link
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Job Header */}
          <Card>
            <CardContent className="p-6">
              <div className="mb-4 space-y-3">
                <PageHeader title={job.title} />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Building2 className="size-4" />
                    <span className="font-medium">{job.company_name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <MapPin className="size-4" />
                    <span>{job.location}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="size-4" />
                    <span>{formatTimeAgo(job.created_at)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge kind="job" value={job.status} />
                  <Badge variant="outline">{getStatusLabel("jobType", job.job_type)}</Badge>
                  {job.remote_work_allowed && <Badge variant="secondary">Remote</Badge>}
                  {job.priority === "high" && <ToneBadge tone="green">Featured</ToneBadge>}
                </div>
              </div>

              {/* Key Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-surface rounded-lg">
                <div className="flex items-center gap-2">
                  <DollarSign className="size-5 text-green-600" />
                  <div>
                    <p className="text-sm text-muted-foreground">Salary</p>
                    <p className="font-medium">
                      {formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Briefcase className="size-5 text-blue-600" />
                  <div>
                    <p className="text-sm text-muted-foreground">Experience</p>
                    <p className="font-medium">
                      {formatExperienceRange(job.experience_min, job.experience_max) || "Any"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="size-5 text-purple-600" />
                  <div>
                    <p className="text-sm text-muted-foreground">Positions</p>
                    <p className="font-medium">{job.positions_available} available</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Job Description */}
          <Card>
            <CardHeader>
              <CardTitle>Job Description</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="prose max-w-none">
                <p className="text-foreground/80 whitespace-pre-wrap">
                  {publicDescription(job) || "The recruiter hasn't added a description yet."}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Skills & Requirements */}
          <Card>
            <CardHeader>
              <CardTitle>Skills & Requirements</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {job.required_skills.length > 0 && (
                <div>
                  <h4 className="font-medium text-foreground mb-2">Required Skills</h4>
                  <div className="flex flex-wrap gap-2">
                    {job.required_skills.map((skill, index) => (
                      <ToneBadge tone="green" key={index}>
                        {skill}
                      </ToneBadge>
                    ))}
                  </div>
                </div>
              )}

              {job.preferred_skills && job.preferred_skills.length > 0 && (
                <div>
                  <h4 className="font-medium text-foreground mb-2">Preferred Skills</h4>
                  <div className="flex flex-wrap gap-2">
                    {job.preferred_skills.map((skill, index) => (
                      <ToneBadge tone="blue" key={index}>
                        {skill}
                      </ToneBadge>
                    ))}
                  </div>
                </div>
              )}

              {job.education_requirements && (
                <div>
                  <h4 className="font-medium text-foreground mb-2">Education Requirements</h4>
                  <p className="text-foreground/80">{job.education_requirements}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Company Info */}
          {job.creator?.recruiterProfile && (
            <Card>
              <CardHeader>
                <CardTitle>About the Company</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 bg-gray-200 rounded-lg flex items-center justify-center">
                    <Building2 className="size-6 text-muted-foreground" />
                  </div>
                  <div>
                    <h4 className="font-medium text-foreground">{job.company_name}</h4>
                    <p className="text-sm text-muted-foreground">
                      Contact: {job.creator.recruiterProfile.first_name} {job.creator.recruiterProfile.last_name}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {(!user || may("job.apply")) && (
            <Card>
              <CardHeader>
                <CardTitle>Apply for this job</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {hasApplied ? (
                  <Button className="w-full" size="lg" variant="outline" disabled>
                    Applied already
                  </Button>
                ) : job.deadline_passed ? (
                  <Button className="w-full" size="lg" variant="outline" disabled>
                    Closed
                  </Button>
                ) : (
                  <Button onClick={handleApply} className="w-full" size="lg" disabled={mySubsLoading}>
                    Apply Now
                  </Button>
                )}
                <p className="text-sm text-muted-foreground text-center">
                  {hasApplied
                    ? "You have already applied to this job."
                    : job.deadline_passed
                      ? "The last day to apply has passed."
                      : "Complete your application with detailed form"}
                </p>
              </CardContent>
            </Card>
          )}
          {may("job.submitCandidate") && job.vendor_eligible && job.status === "active" && !job.deadline_passed && (
            <Card>
              <CardHeader>
                <CardTitle>Submit a candidate</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button className="w-full" size="lg" asChild>
                  <Link to={`/dashboard/vendor/jobs?search=${encodeURIComponent(job.title)}`}>
                    Open on the Job Board
                  </Link>
                </Button>
                <p className="text-sm text-muted-foreground text-center">
                  Pick someone from your pool and send them to this job.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Job Details */}
          <Card>
            <CardHeader>
              <CardTitle>Job Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Job ID</span>
                <span className="font-medium">{job.job_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Posted</span>
                <span className="font-medium">{formatTimeAgo(job.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type</span>
                <span className="font-medium">{getStatusLabel("jobType", job.job_type)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Remote Work</span>
                <span className="font-medium">{job.remote_work_allowed ? "Yes" : "No"}</span>
              </div>
              {job.application_deadline && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Deadline</span>
                  <span className="font-medium">{formatDay(job.application_deadline)}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
