import { useState } from "react";
import { Download, FileText, Star, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { RowsSkeleton } from "@/components/Skeletons";
import { openDocument } from "@/components/DocumentLink";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { IconButton } from "@/components/shared/IconButton";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { formatDate } from "@/lib/format";
import { candidateService, type CandidateResume } from "@/services/candidateService";

const RESUMES_KEY = ["candidate", "resumes"];

export const ResumesSection = () => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const uploading = useAction();
  const changing = useAction();
  const [changedId, setChangedId] = useState<string | null>(null);
  const { data, loading, refresh } = useApiQuery({
    key: RESUMES_KEY,
    load: async () => (await candidateService.getResumes()).data.resumes,
    failureMessage: "Couldn't load resumes",
  });
  const resumes = data ?? [];

  const handleUpload = async (file: File) => {
    const uploaded = await uploading.runAndConfirm(() => candidateService.uploadResumeFile(file), {
      success: "Resume uploaded",
      failure: "Couldn't upload resume",
    });
    if (uploaded) refresh();
  };

  const change = async (
    resume: CandidateResume,
    work: typeof candidateService.deleteResume,
    messages: { success: string; failure: string },
  ) => {
    setChangedId(resume.id);
    const result = await changing.run(() => work(resume.id), messages);
    if (result) queryClient.setQueryData(RESUMES_KEY, result.data.resumes);
  };

  const handleDelete = async (resume: CandidateResume) => {
    const agreed = await confirm({
      title: `Delete "${resume.file_name}"?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    await change(resume, (id) => candidateService.deleteResume(id), {
      success: "Resume deleted",
      failure: "Couldn't delete resume",
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="size-5" />
          Documents
        </CardTitle>
        <CardDescription>Manage your resume</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <FileDropzone
          file={null}
          onChange={(file) => file && void handleUpload(file)}
          accept=".pdf,.doc,.docx"
          hint="PDF, DOC or DOCX, up to 5 MB"
          busy={uploading.busy}
        />
        <div className="space-y-3">
          <h4 className="font-medium text-foreground">Your Resumes</h4>
          {loading && <RowsSkeleton label="Loading resumes" />}
          {resumes.map((resume) => {
            const busy = changing.busy && changedId === resume.id;
            return (
              <div
                key={resume.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-4 hover:bg-surface"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="size-6 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h5 className="truncate font-medium text-foreground">{resume.file_name}</h5>
                      {resume.is_primary && <ToneBadge tone="green">Primary</ToneBadge>}
                    </div>
                    {resume.created_at && (
                      <p className="text-sm text-muted-foreground">Uploaded {formatDate(resume.created_at)}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!resume.is_primary && (
                    <IconButton
                      label="Set as Primary"
                      icon={Star}
                      loading={busy}
                      onClick={() =>
                        change(resume, (id) => candidateService.setPrimaryResume(id), {
                          success: "Primary resume updated",
                          failure: "Couldn't set primary resume",
                        })
                      }
                    />
                  )}
                  <IconButton label="Download" icon={Download} onClick={() => openDocument(resume.file_url)} />
                  <IconButton
                    label="Delete"
                    icon={Trash2}
                    danger
                    disabled={busy}
                    onClick={() => handleDelete(resume)}
                  />
                </div>
              </div>
            );
          })}
          {!loading && resumes.length === 0 && (
            <EmptyState
              icon={FileText}
              title="No resume uploaded yet"
              description="Upload your resume to get started"
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
};
