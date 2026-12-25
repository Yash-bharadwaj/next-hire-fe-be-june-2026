import { Star } from "lucide-react";
import { useFieldProps } from "@/components/ui/field-context";
import { cn } from "@/lib/utils";

const STARS = [1, 2, 3, 4, 5];

interface StarRatingProps {
  /** From 1 to 5; 0 when not rated. */
  value: number;
  /** Leave out to only show the rating. Clicking the chosen star again gives 0. */
  onChange?: (value: number) => void;
}

export const StarRating = ({ value, onChange }: StarRatingProps) => {
  const { id } = useFieldProps();
  const stars = STARS.map((star) => (
    <Star
      key={star}
      className={cn("h-5 w-5", star <= value ? "fill-current text-yellow-500" : "text-muted-foreground/40")}
    />
  ));

  if (!onChange) {
    return (
      <div role="img" aria-label={value ? `Rated ${value} of 5` : "Not rated yet"} className="flex gap-1">
        {stars}
      </div>
    );
  }
  return (
    <div id={id} role="group" aria-label="Rating" className="flex h-9 items-center gap-1">
      {STARS.map((star, index) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} of 5`}
          aria-pressed={star === value}
          onClick={() => onChange(star === value ? 0 : star)}
          className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {stars[index]}
        </button>
      ))}
    </div>
  );
};
