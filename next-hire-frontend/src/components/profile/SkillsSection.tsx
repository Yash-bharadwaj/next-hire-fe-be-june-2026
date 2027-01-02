import { useState } from "react";
import { Pencil, GraduationCap, Plus, Trash2 } from "lucide-react";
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
import { OWN_SKILL_FIELDS, SKILL_LEVELS } from "@/lib/candidateFields";
import { formatYears } from "@/lib/format";
import {
  skillsService,
  type CandidateSkill,
  type CreateSkillRequest,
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

interface SkillFormProps {
  /** Without one, it adds a new one. */
  skill?: CandidateSkill;
  onClose: () => void;
  onSaved: () => void;
}

const SkillForm = ({ skill, onClose, onSaved }: SkillFormProps) => {
  const { busy, runAndConfirm } = useAction();

  const handleSave = async (values: Record<string, unknown>) => {
    const request = values as unknown as CreateSkillRequest;
    const saved = await runAndConfirm(
      () => (skill ? skillsService.updateSkill(skill.id, request) : skillsService.createSkill(request)),
      skill
        ? { success: "Skill updated", failure: "Couldn't update skill" }
        : { success: "Skill added", failure: "Couldn't add skill" },
    );
    if (saved) onSaved();
    return saved;
  };

  return (
    <div className="rounded-lg border p-4">
      <InlineForm
        label={skill ? "Edit Skill" : "Add Skill"}
        confirmText={skill ? "Save Skill" : "Add Skill"}
        fields={OWN_SKILL_FIELDS}
        record={skill}
        busy={busy}
        onSave={handleSave}
        onCancel={onClose}
      />
    </div>
  );
};

export const SkillsSection = () => {
  const confirm = useConfirm();
  const { runAndConfirm } = useAction();
  /** The one that is being changed, or "new". */
  const [openEntry, setOpenEntry] = useState<string>();
  const { data, loading, refresh } = useApiQuery({
    key: ["candidate", "skills"],
    load: async () => (await skillsService.getSkills()).data.skills,
    failureMessage: "Couldn't load skills",
  });
  const skills = data ?? [];
  const form = {
    onClose: () => setOpenEntry(undefined),
    onSaved: () => {
      setOpenEntry(undefined);
      refresh();
    },
  };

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
        <Button onClick={() => setOpenEntry("new")} disabled={openEntry === "new"} variant="outline" size="sm">
          <Plus />
          Add Skill
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        {loading && <RowsSkeleton label="Loading skills" />}
        {openEntry === "new" && <SkillForm {...form} />}
        {CATEGORY_ORDER.map((category) => {
          const inCategory = skills.filter((skill) => skill.category === category);
          if (inCategory.length === 0) return null;
          return (
            <div key={category} className="space-y-3">
              <h4 className="font-medium text-foreground/80">{CATEGORIES[category]}</h4>
              {inCategory.map((skill) =>
                skill.id === openEntry ? (
                  <SkillForm key={skill.id} skill={skill} {...form} />
                ) : (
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
                        <span>{SKILL_LEVELS[skill.proficiency_level]}</span>
                        {!!skill.years_of_experience && <span>{formatYears(skill.years_of_experience)}</span>}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <IconButton label="Edit" icon={Pencil} onClick={() => setOpenEntry(skill.id)} />
                      <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(skill)} />
                    </div>
                  </div>
                ),
              )}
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
    </Card>
  );
};
