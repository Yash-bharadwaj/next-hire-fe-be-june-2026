import { useState } from "react";
import { Briefcase, Pencil, MapPin, Plus, Trash2 } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { CheckField } from "@/components/shared/CheckField";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { formatDay } from "@/lib/format";
import { experienceService, type Experience } from "@/services/experienceService";

const toForm = (experience: Experience | null) => ({
  job_title: experience?.job_title ?? "",
  company_name: experience?.company_name ?? "",
  location: experience?.location ?? "",
  start_date: experience?.start_date.slice(0, 10) ?? "",
  end_date: experience?.end_date?.slice(0, 10) ?? "",
  is_current: experience?.is_current ?? false,
  description: experience?.description ?? "",
});

interface ExperienceDialogProps {
  /** null adds a new one. */
  experience: Experience | null;
  onClose: () => void;
  onSaved: () => void;
}

const ExperienceDialog = ({ experience, onClose, onSaved }: ExperienceDialogProps) => {
  const [form, setForm] = useState(() => toForm(experience));
  const { busy, runAndConfirm } = useAction();
  const update = (changes: Partial<typeof form>) => setForm((known) => ({ ...known, ...changes }));
  const complete = form.job_title.trim() && form.company_name.trim() && form.start_date;

  const handleSave = async () => {
    const request = {
      ...form,
      job_title: form.job_title.trim(),
      company_name: form.company_name.trim(),
      end_date: form.is_current ? null : form.end_date || null,
    };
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
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{experience ? "Edit Experience" : "Add New Experience"}</DialogTitle>
          <DialogDescription>Tell recruiters where you worked and what you did.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job Title" required>
            <Input
              value={form.job_title}
              onChange={(event) => update({ job_title: event.target.value })}
              placeholder="e.g., Software Engineer"
            />
          </Field>
          <Field label="Company Name" required>
            <Input
              value={form.company_name}
              onChange={(event) => update({ company_name: event.target.value })}
              placeholder="e.g., Google"
            />
          </Field>
          <Field label="Location" className="sm:col-span-2">
            <Input
              value={form.location}
              onChange={(event) => update({ location: event.target.value })}
              placeholder="e.g., San Francisco, CA"
            />
          </Field>
          <Field label="Start Date" required>
            <DatePicker value={form.start_date} onChange={(start_date) => update({ start_date })} required />
          </Field>
          <Field label="End Date">
            <DatePicker
              value={form.end_date}
              min={form.start_date || undefined}
              onChange={(end_date) => update({ end_date })}
              disabled={form.is_current}
            />
          </Field>
          <CheckField
            className="sm:col-span-2"
            label="I work here now"
            checked={form.is_current}
            onChange={(is_current) => update({ is_current, end_date: is_current ? "" : form.end_date })}
          />
          <Field label="Description" className="sm:col-span-2">
            <Textarea
              value={form.description}
              onChange={(event) => update({ description: event.target.value })}
              placeholder="Describe your role and responsibilities..."
              rows={3}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!complete} loading={busy}>
            {experience ? "Update Experience" : "Add Experience"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const ExperienceSection = () => {
  const confirm = useConfirm();
  const { runAndConfirm } = useAction();
  const [dialog, setDialog] = useState<{ experience: Experience | null } | null>(null);
  const { data, loading, refresh } = useApiQuery({
    key: ["candidate", "experiences"],
    load: async () => (await experienceService.getExperiences()).data.experiences,
    failureMessage: "Couldn't load experiences",
  });
  const experiences = data ?? [];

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
        <Button onClick={() => setDialog({ experience: null })} variant="outline" size="sm">
          <Plus />
          Add Experience
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && <RowsSkeleton label="Loading experience" />}
        {experiences.map((experience) => (
          <div
            key={experience.id}
            className="flex items-start justify-between gap-4 rounded-lg border p-4 hover:bg-surface"
          >
            <div className="min-w-0 flex-1 space-y-1 text-sm text-muted-foreground">
              <h4 className="text-lg font-semibold text-foreground">{experience.job_title}</h4>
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
              {experience.description && <p className="pt-1 text-base text-foreground/80">{experience.description}</p>}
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
              <IconButton label="Edit" icon={Pencil} onClick={() => setDialog({ experience })} />
              <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(experience)} />
            </div>
          </div>
        ))}
        {!loading && experiences.length === 0 && (
          <EmptyState
            icon={Briefcase}
            title="No work experience added yet"
            description="Add your professional experience to showcase your background"
          />
        )}
      </CardContent>
      {dialog && (
        <ExperienceDialog
          experience={dialog.experience}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            refresh();
          }}
        />
      )}
    </Card>
  );
};
