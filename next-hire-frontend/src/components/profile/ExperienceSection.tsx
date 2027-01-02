import { useState } from "react";
import { Briefcase, Pencil, MapPin, Plus, Trash2 } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { IconButton } from "@/components/shared/IconButton";
import { InlineForm } from "@/components/shared/InlineForm";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { OWN_EXPERIENCE_FIELDS } from "@/lib/candidateFields";
import { formatDay } from "@/lib/format";
import { experienceService, type CreateExperienceRequest, type Experience } from "@/services/experienceService";

interface ExperienceFormProps {
  /** Without one, it adds a new one. */
  experience?: Experience;
  onClose: () => void;
  onSaved: () => void;
}

const ExperienceForm = ({ experience, onClose, onSaved }: ExperienceFormProps) => {
  const { busy, runAndConfirm } = useAction();

  const handleSave = async (values: Record<string, unknown>) => {
    const request = { ...values, ...(values.is_current ? { end_date: null } : {}) } as unknown as CreateExperienceRequest;
    const saved = await runAndConfirm(
      () =>
        experience
          ? experienceService.updateExperience(experience.id, request)
          : experienceService.createExperience(request),
      experience
        ? { success: "Experience updated", failure: "Couldn't update experience" }
        : { success: "Experience added", failure: "Couldn't add experience" },
    );
    if (saved) onSaved();
    return saved;
  };

  return (
    <div className="rounded-lg border p-4">
      <InlineForm
        label={experience ? "Edit Experience" : "Add Experience"}
        confirmText={experience ? "Save Experience" : "Add Experience"}
        fields={OWN_EXPERIENCE_FIELDS}
        record={experience}
        busy={busy}
        onSave={handleSave}
        onCancel={onClose}
      />
    </div>
  );
};

export const ExperienceSection = () => {
  const confirm = useConfirm();
  const { runAndConfirm } = useAction();
  /** The one that is being changed, or "new". */
  const [openEntry, setOpenEntry] = useState<string>();
  const { data, loading, refresh } = useApiQuery({
    key: ["candidate", "experiences"],
    load: async () => (await experienceService.getExperiences()).data.experiences,
    failureMessage: "Couldn't load experiences",
  });
  const experiences = data ?? [];
  const form = {
    onClose: () => setOpenEntry(undefined),
    onSaved: () => {
      setOpenEntry(undefined);
      refresh();
    },
  };

  const handleDelete = async (experience: Experience) => {
    const agreed = await confirm({
      title: "Delete this work experience?",
      description: "This can't be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const deleted = await runAndConfirm(() => experienceService.deleteExperience(experience.id), {
      success: "Experience deleted",
      failure: "Couldn't delete experience",
    });
    if (deleted) refresh();
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Briefcase className="size-5" />
            Professional Experience
          </CardTitle>
          <CardDescription>Add and manage your work experience</CardDescription>
        </div>
        <Button onClick={() => setOpenEntry("new")} disabled={openEntry === "new"} variant="outline" size="sm">
          <Plus />
          Add Experience
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && <RowsSkeleton label="Loading experience" />}
        {openEntry === "new" && <ExperienceForm {...form} />}
        {experiences.map((experience) =>
          experience.id === openEntry ? (
            <ExperienceForm key={experience.id} experience={experience} {...form} />
          ) : (
            <div
              key={experience.id}
              className="flex items-start justify-between gap-4 rounded-lg border p-4 hover:bg-surface"
            >
              <div className="min-w-0 flex-1 space-y-1 text-sm text-muted-foreground">
                <h4 className="text-base font-semibold text-foreground">{experience.job_title}</h4>
                <p className="text-base font-medium">{experience.company_name}</p>
                {experience.location && (
                  <p className="flex items-center gap-1">
                    <MapPin className="size-4" />
                    {experience.location}
                  </p>
                )}
                <p>
                  {formatDay(experience.start_date)} -{" "}
                  {experience.is_current ? "Present" : formatDay(experience.end_date)}
                </p>
                {experience.description && (
                  <p className="pt-1 text-base text-foreground/80">{experience.description}</p>
                )}
                {!!experience.achievements?.length && (
                  <div className="pt-1">
                    <p className="font-medium text-foreground/80">Key Achievements:</p>
                    <ul className="mt-1 list-inside list-disc">
                      {experience.achievements.map((achievement) => (
                        <li key={achievement}>{achievement}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {!!experience.technologies?.length && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {experience.technologies.map((technology) => (
                      <ToneBadge key={technology} tone="gray">
                        {technology}
                      </ToneBadge>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <IconButton label="Edit" icon={Pencil} onClick={() => setOpenEntry(experience.id)} />
                <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(experience)} />
              </div>
            </div>
          ),
        )}
        {!loading && experiences.length === 0 && (
          <EmptyState
            icon={Briefcase}
            title="No work experience added yet"
            description="Add your professional experience to showcase your background"
          />
        )}
      </CardContent>
    </Card>
  );
};
