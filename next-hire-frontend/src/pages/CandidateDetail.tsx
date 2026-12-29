import { isAllowed } from "@/lib/access";
import { Allowed } from "@/components/shared/Allowed";
import { useGoBack } from "@/hooks/useGoBack";
import { collectNotes, describeJob, getCandidateEvents } from "@/components/candidate-detail/candidateHistory";
import { CandidateInterviewsTab, CandidateSubmissionsTab } from "@/components/candidate-detail/CandidateSubmissions";
import { CandidateOverviewTab } from "@/components/candidate-detail/CandidateOverviewTab";
import { EditCandidateSheet } from "@/components/candidate-detail/EditCandidateSheet";
import { SubmitToJobDialog } from "@/components/candidate-detail/SubmitToJobDialog";
import { EmailComposer } from "@/components/email/EmailComposer";
import { SectionCard } from "@/components/shared/SectionCard";
import { Timeline } from "@/components/shared/Timeline";
import type { CandidateResume } from "@/services/candidateService";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMemo } from "react";
import { FindById } from "@/components/shared/FindById";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RecordError } from "@/components/shared/States";
import { Banner } from "@/components/shared/Banner";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { isDraft } from "@/lib/candidateFields";
import { useState } from "react";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { AssignToAgentMenu } from "@/components/automation/reports/AssignToAgentMenu";
import { RecordAgentsCard } from "@/components/automation/reports/RecordAgentsCard";
import { useRecordAgents } from "@/components/automation/reports/useRecordAgents";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Mail, Phone, MapPin, Star, Pencil, Clock, Banknote, Send, ArrowLeft, Search, UserCog } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { DocumentsPanel, DocumentRecord } from "@/components/DocumentsPanel";
import { candidateSearchService, type CandidateSubmission } from "@/services/candidateSearchService";
import { recruiterService } from "@/services/recruiterService";
import { documentTypeOf } from "@/lib/documents";
import { formatFullName, formatCompactCurrency, formatYears } from "@/lib/format";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { NotesPanel } from "@/components/NotesPanel";
import { DetailSkeleton } from "@/components/Skeletons";

const NO_SUBMISSIONS: CandidateSubmission[] = [];

const TABS = ["overview", "submissions", "interviews", "notes", "documents", "timeline"];

// Resumes don't expire and have no type of their own, but the panel shows both.
const toDocument = (resume: CandidateResume): DocumentRecord => {
  const at = resume.created_at ?? new Date().toISOString();
  return {
    id: resume.id,
    url: resume.file_url,
    name: resume.file_name,
    document_type: documentTypeOf(resume.file_name),
    valid_from: at,
    at,
  };
};

const CandidateDetail = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/candidates");
  const { user } = useAuth();

  const { data, loading, error, errorStatus, refresh } = useApiQuery({
    key: ["candidate", id],
    load: async () => (await candidateSearchService.getCandidateDetails(id)).data,
    enabled: !!id,
    failureMessage: "Couldn't load candidate details",
  });
  const candidate = data?.candidate;
  const agents = useRecordAgents("candidate", candidate?.id);
  const [tab, setTab] = useState("overview");
  const submissions = data?.submissions ?? NO_SUBMISSIONS;
  const otherSubmissions = data?.other_submissions ?? 0;
  const submissionCount = submissions.length + otherSubmissions;
  const interviews = data?.interviews ?? [];
  const { notes, submissionByNote } = useMemo(() => collectNotes(submissions, user?.id), [submissions, user?.id]);
  const [searchParams, setSearchParams] = useSearchParams();
  // The pencil in the candidates list links here with ?edit=true.
  const [openDialog, setOpenDialog] = useState<"edit" | "submit" | "email" | null>(
    searchParams.get("edit") === "true" ? "edit" : null,
  );

  // A note is about one submission. With only one, there is nothing to choose.
  const [chosenSubmissionId, setChosenSubmissionId] = useState("");
  const noteSubmissionId = submissions.length === 1 ? submissions[0].id : chosenSubmissionId;

  const submissionOfNote = (noteId: string) => {
    const submissionId = submissionByNote[noteId];
    if (!submissionId) throw new Error("Couldn't find the submission this note belongs to");
    return submissionId;
  };

  const closeDialog = () => {
    setOpenDialog(null);
    if (searchParams.has("edit")) setSearchParams({}, { replace: true });
  };

  const closeAndRefresh = () => {
    closeDialog();
    void refresh();
  };

  // Loading and error states
  if (loading) {
    return <DetailSkeleton label="Loading candidate details" />;
  }

  if (error || !candidate) {
    return (
      <RecordError
        what="candidate"
        error={error}
        errorStatus={errorStatus}
        action={
          <Button onClick={() => navigate("/dashboard/candidates")}>
            <ArrowLeft />
            Back to Candidates
          </Button>
        }
      />
    );
  }

  const mayEdit = isAllowed(candidate, "candidate.edit");
  const candidateEmail = candidate.user?.email || candidate.email;

  const events = getCandidateEvents(candidate, submissions, interviews, notes);

  return (
    <div className="space-y-4">
      <DetailHeader
        recordId={candidate.candidate_id || candidate.id}
        title={formatFullName(candidate)}
        description={candidate.experiences?.[0]?.job_title}
        onBack={goBack}
        badges={
          <>
            {isDraft(candidate) && <ToneBadge tone="yellow">Draft</ToneBadge>}
            <StatusBadge kind="availability" value={candidate.availability_status} />
          </>
        }
        actions={
          <>
            <FindById
              noun="candidate"
              endpoint="/candidate-search/search"
              rowsKey="candidates"
              idField="candidate_id"
              path="/dashboard/candidates"
            />
            {candidateEmail && (
              <Button variant="outline" size="sm" onClick={() => setOpenDialog("email")}>
                <Mail /> Email
              </Button>
            )}
            {candidate.phone && (
              <Button variant="outline" size="sm" asChild>
                <a href={`tel:${candidate.phone}`}>
                  <Phone /> Call
                </a>
              </Button>
            )}
            <Allowed rule="job.manage">
              <Button size="sm" onClick={() => setOpenDialog("submit")}>
                <Send /> Submit to Job
              </Button>
            </Allowed>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem disabled={!mayEdit} onClick={() => setOpenDialog("edit")}>
                  <Pencil />
                  Edit Candidate
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-gray-200" />
                <DropdownMenuItem onClick={() => navigate("/dashboard/search-jobs")}>
                  <Search />
                  Manual Search
                </DropdownMenuItem>
                <SoonMenuItem icon={UserCog} label="Change Assignment" />
                <AssignToAgentMenu agents={agents} onChosen={() => setTab("overview")} />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
        facts={[
          { icon: Clock, label: "Experience", value: formatYears(candidate.experience_years) },
          {
            icon: Banknote,
            label: "Expected Pay",
            value:
              candidate.expected_salary &&
              `${formatCompactCurrency(candidate.expected_salary, candidate.salary_currency)} expected`,
          },
          { icon: MapPin, label: "Location", value: candidate.location },
          {
            icon: Send,
            label: "Submissions",
            value: `${submissionCount} submission${submissionCount === 1 ? "" : "s"}`,
          },
          { icon: Star, label: "Rating", value: candidate.rating && `Rated ${candidate.rating}` },
        ]}
      />

      {isDraft(candidate) && (
        <Banner
          tone="warning"
          title="The email address is missing"
          action={
            mayEdit && (
              <Button variant="outline" size="sm" onClick={() => setOpenDialog("edit")}>
                <Pencil /> Add Details
              </Button>
            )
          }
        >
          This candidate is a draft. Without an address, they get no emails, such as an invitation to an interview.
        </Banner>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          {TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="capitalize">
              {tab}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <CandidateOverviewTab candidate={candidate} />
          <RecordAgentsCard agents={agents} className="mt-6" />
        </TabsContent>
        <TabsContent value="submissions">
          <CandidateSubmissionsTab submissions={submissions} otherCount={otherSubmissions} />
        </TabsContent>
        <TabsContent value="interviews">
          <CandidateInterviewsTab interviews={interviews} submissions={submissions} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesPanel
            otherReaders="The candidate and their vendor"
            title="Candidate Notes & Comments"
            description="Notes are scoped to a specific job submission"
            notes={notes}
            extraAddField={{
              label: "Job / Submission",
              value: noteSubmissionId,
              onChange: setChosenSubmissionId,
              options: submissions.map((submission) => ({ value: submission.id, label: describeJob(submission) })),
              placeholder: "Select a job / submission...",
              required: true,
            }}
            onAdd={async (note) => {
              if (!noteSubmissionId) throw new Error("Select a job/submission first");
              await recruiterService.addSubmissionNote(noteSubmissionId, note);
              await refresh();
            }}
            onUpdate={async (noteId, note) => {
              await recruiterService.updateSubmissionNote(submissionOfNote(noteId), noteId, note);
              await refresh();
            }}
            onDelete={async (noteId) => {
              await recruiterService.deleteSubmissionNote(submissionOfNote(noteId), noteId);
              await refresh();
            }}
          />
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsPanel
            canEdit={mayEdit}
            title="Candidate Documents"
            documents={(candidate.resumes ?? []).map(toDocument)}
            onUpload={async ({ file }) => {
              if (!file) return;
              await candidateSearchService.addResume(id, file);
              await refresh();
            }}
            onDelete={async (resumeId) => {
              await candidateSearchService.deleteResume(id, resumeId);
              await refresh();
            }}
          />
        </TabsContent>
        <TabsContent value="timeline">
          <SectionCard
            title="Activity Timeline"
            action={<span className="text-sm text-muted-foreground">{events.length} events</span>}
          >
            <Timeline events={events} />
          </SectionCard>
        </TabsContent>
      </Tabs>

      {openDialog === "email" && <EmailComposer candidateId={candidate.id} onClose={() => setOpenDialog(null)} />}
      {openDialog === "submit" && (
        <SubmitToJobDialog
          candidate={candidate}
          submissions={submissions}
          onClose={closeDialog}
          onSubmitted={closeAndRefresh}
        />
      )}
      {openDialog === "edit" && (
        <EditCandidateSheet candidate={candidate} onClose={closeDialog} onSaved={closeAndRefresh} />
      )}
    </div>
  );
};

export default CandidateDetail;
