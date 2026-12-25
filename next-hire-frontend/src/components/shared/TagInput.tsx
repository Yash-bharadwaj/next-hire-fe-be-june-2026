import { useState } from "react";
import { Plus } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { Input } from "@/components/ui/input";
import type { Tone } from "@/lib/status";

interface TagInputProps {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  tone?: Tone;
}

/** A list of words, such as skills: type one and press Enter or the plus button. */
export const TagInput = ({ value, onChange, placeholder, tone }: TagInputProps) => {
  const [draft, setDraft] = useState("");

  const add = () => {
    const tag = draft.trim();
    if (!tag) return;
    const known = value.some((existing) => existing.toLowerCase() === tag.toLowerCase());
    if (!known) onChange([...value, tag]);
    setDraft("");
  };

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((tag) => (
            <RemovableChip
              key={tag}
              label={tag}
              tone={tone}
              onRemove={() => onChange(value.filter((other) => other !== tag))}
            />
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
          placeholder={placeholder}
          autoComplete="off"
        />
        <IconButton label="Add" icon={Plus} variant="outline" size="icon" onClick={add} />
      </div>
    </div>
  );
};
