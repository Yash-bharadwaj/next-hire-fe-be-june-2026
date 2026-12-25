import { useEffect, useRef, useState } from "react";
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

/** A list of words, such as skills: type one, or several with commas. Leaving the box adds what is in it too. */
export const TagInput = ({ value, onChange, placeholder, tone }: TagInputProps) => {
  const [draft, setDraft] = useState("");

  const add = () => {
    if (!draft.trim()) return;
    const tags = [...value];
    for (const tag of draft.split(/[,;\n]/).map((part) => part.trim())) {
      if (tag && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    }
    if (tags.length > value.length) onChange(tags);
    setDraft("");
  };

  // A new word moves what is below it. While someone clicks there, that waits until the click has arrived.
  const isPressing = useRef(false);
  useEffect(() => {
    const press = () => (isPressing.current = true);
    const release = () => (isPressing.current = false);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerup", release, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerup", release, true);
    };
  }, []);
  const addWhenLeft = () => {
    if (isPressing.current) document.addEventListener("pointerup", add, { once: true, capture: true });
    else add();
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
          onBlur={addWhenLeft}
          placeholder={placeholder}
          autoComplete="off"
        />
        <IconButton label="Add" icon={Plus} variant="outline" size="icon" onClick={add} />
      </div>
    </div>
  );
};
