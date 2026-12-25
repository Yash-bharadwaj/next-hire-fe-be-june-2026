import { useState } from "react";
import { Pencil, GraduationCap, Plus, Trash2 } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { CheckField } from "@/components/shared/CheckField";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { formatYears } from "@/lib/format";
import {
  skillsService,
  type CandidateSkill,
  type ProficiencyLevel,
  type SkillCategory,
} from "@/services/skillsService";

const CATEGORIES: Record<SkillCategory, string> = {
  technical: "Technical Skills",
  soft: "Soft Skills",
  language: "Languages",
  certification: "Certifications",
  other: "Other Skills",
};
const CATEGORY_ORDER = Object.keys(CATEGORIES) as SkillCategory[];

const LEVELS: Record<ProficiencyLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
};

const toForm = (skill: CandidateSkill | null) => ({
  skill_name: skill?.skill_name ?? "",
  category: skill?.category ?? "technical",
  proficiency_level: skill?.proficiency_level ?? "intermediate",
  years: skill?.years_of_experience?.toString() ?? "",
  is_primary: skill?.is_primary ?? false,
});

interface SkillDialogProps {
  /** null adds a new one. */
  skill: CandidateSkill | null;
  onClose: () => void;
  onSaved: () => void;
}

const SkillDialog = ({ skill, onClose, onSaved }: SkillDialogProps) => {
  const [form, setForm] = useState(() => toForm(skill));
  const { busy, runAndConfirm } = useAction();
  const update = (changes: Partial<typeof form>) => setForm((known) => ({ ...known, ...changes }));

  const handleSave = async () => {
    const { years, ...rest } = form;
    const request = {
      ...rest,
      skill_name: form.skill_name.trim(),
      years_of_experience: years ? parseInt(years) : null,
    };
    const saved = await runAndConfirm(
      () => (skill ? skillsService.updateSkill(skill.id, request) : skillsService.createSkill(request)),
      skill
        ? { success: "Skill updated", failure: "Couldn't update skill" }
        : { success: "Skill added", failure: "Couldn't add skill" },
    );
    if (saved) onSaved();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{skill ? "Edit Skill" : "Add New Skill"}</DialogTitle>
          <DialogDescription>Recruiters search by skill, so use its common name.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Skill Name" required>
            <Input
              value={form.skill_name}
              onChange={(event) => update({ skill_name: event.target.value })}
              placeholder="e.g., JavaScript, Leadership, Spanish"
            />
          </Field>
          <Field label="Category">
            <Select value={form.category} onValueChange={(category: SkillCategory) => update({ category })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_ORDER.map((category) => (
                  <SelectItem key={category} value={category}>
                    {CATEGORIES[category]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Proficiency Level">
            <Select
              value={form.proficiency_level}
              onValueChange={(proficiency_level: ProficiencyLevel) => update({ proficiency_level })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(LEVELS).map(([level, label]) => (
                  <SelectItem key={level} value={level}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Years of Experience">
            <Input
              type="number"
              min="0"
              max="50"
              value={form.years}
              onChange={(event) => update({ years: event.target.value })}
              placeholder="e.g., 3"
            />
          </Field>
          <CheckField
            className="sm:col-span-2"
            label="Mark as primary skill"
            checked={form.is_primary}
            onChange={(is_primary) => update({ is_primary })}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!form.skill_name.trim()} loading={busy}>
            {skill ? "Update Skill" : "Add Skill"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const SkillsSection = () => {
  const confirm = useConfirm();
  const { runAndConfirm } = useAction();
  const [dialog, setDialog] = useState<{ skill: CandidateSkill | null } | null>(null);
  const { data, loading, refresh } = useApiQuery({
    key: ["candidate", "skills"],
    load: async () => (await skillsService.getSkills()).data.skills,
    failureMessage: "Couldn't load skills",
  });
  const skills = data ?? [];

  const handleDelete = async (skill: CandidateSkill) => {
    const agreed = await confirm({
      title: `Delete "${skill.skill_name}"?`,
      description: "This can't be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const deleted = await runAndConfirm(() => skillsService.deleteSkill(skill.id), {
      success: "Skill deleted",
      failure: "Couldn't delete skill",
    });
    if (deleted) refresh();
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Skills & Expertise</CardTitle>
          <CardDescription>Manage your skills and areas of expertise</CardDescription>
        </div>
        <Button onClick={() => setDialog({ skill: null })} variant="outline" size="sm">
          <Plus />
          Add Skill
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        {loading && <RowsSkeleton label="Loading skills" />}
        {CATEGORY_ORDER.map((category) => {
          const inCategory = skills.filter((skill) => skill.category === category);
          if (inCategory.length === 0) return null;
          return (
            <div key={category} className="space-y-3">
              <h4 className="font-medium text-foreground/80">{CATEGORIES[category]}</h4>
              {inCategory.map((skill) => (
                <div
                  key={skill.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-surface"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{skill.skill_name}</span>
                      {skill.is_primary && <ToneBadge tone="green">Primary</ToneBadge>}
                    </div>
                    <div className="mt-1 flex items-center gap-4 text-sm text-muted-foreground">
                      <span>{LEVELS[skill.proficiency_level]}</span>
                      {!!skill.years_of_experience && <span>{formatYears(skill.years_of_experience)}</span>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <IconButton label="Edit" icon={Pencil} onClick={() => setDialog({ skill })} />
                    <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(skill)} />
                  </div>
                </div>
              ))}
            </div>
          );
        })}
        {!loading && skills.length === 0 && (
          <EmptyState
            icon={GraduationCap}
            title="No skills added yet"
            description="Add your professional skills to showcase your expertise"
          />
        )}
      </CardContent>
      {dialog && (
        <SkillDialog
          skill={dialog.skill}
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
