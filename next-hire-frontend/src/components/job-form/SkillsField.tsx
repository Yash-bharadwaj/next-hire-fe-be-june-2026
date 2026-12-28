import { useFormContext } from "react-hook-form";
import { JobField } from "@/components/job-form/fields";
import type { JobForm } from "@/components/job-form/jobForm";
import { TagSelect } from "@/components/shared/TagSelect";
import { MOST_PRIMARY_SKILLS } from "@/config/jobTerms";
import { SKILL_GROUPS } from "@/config/skills";
import { hasTag, withoutTags } from "@/lib/tags";

const LISTS = {
  requiredSkills: {
    label: "Primary Skills",
    hint: `What the job can't be done without, up to ${MOST_PRIMARY_SKILLS}. Candidates are found by these.`,
    placeholder: "Choose primary skills",
    tone: "green",
    other: "preferredSkills",
    limit: {
      most: MOST_PRIMARY_SKILLS,
      advice: `A job has up to ${MOST_PRIMARY_SKILLS} primary skills. Take one out first, or add it to Secondary Skills.`,
    },
  },
  preferredSkills: {
    label: "Secondary Skills",
    hint: "Good to have as well.",
    placeholder: "Choose secondary skills",
    tone: "blue",
    other: "requiredSkills",
    limit: undefined,
  },
} as const;

/** One of the two lists of skills. A skill is in one of them only: choosing it here takes it out of the other. */
export const SkillsField = ({ name }: { name: keyof typeof LISTS }) => {
  const { watch, setValue } = useFormContext<JobForm>();
  const { label, hint, placeholder, tone, other, limit } = LISTS[name];
  const others = watch(other);
  return (
    <JobField name={name} label={label} hint={hint}>
      {(field) => (
        <TagSelect
          value={field.value}
          onChange={(skills) => {
            field.onChange(skills);
            const left = withoutTags(others, skills);
            if (left.length < others.length) setValue(other, left, { shouldDirty: true });
          }}
          groups={SKILL_GROUPS}
          placeholder={placeholder}
          searchPlaceholder="Search, or type your own"
          tone={tone}
          noun="skill"
          limit={limit}
          noteFor={(skill) => (hasTag(others, skill) ? `In ${LISTS[other].label}` : undefined)}
        />
      )}
    </JobField>
  );
};
