import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type StatTone = "green" | "emerald" | "blue" | "indigo" | "purple" | "amber" | "orange" | "red" | "gray";

const TONES: Record<StatTone, { overlay: string; icon: string }> = {
  green: { overlay: "from-green-400/30 via-green-500/20 to-green-600/30", icon: "text-green-700" },
  emerald: { overlay: "from-emerald-400/30 via-emerald-500/20 to-emerald-600/30", icon: "text-emerald-700" },
  blue: { overlay: "from-blue-400/30 via-blue-500/20 to-blue-600/30", icon: "text-blue-700" },
  indigo: { overlay: "from-indigo-400/30 via-indigo-500/20 to-indigo-600/30", icon: "text-indigo-700" },
  purple: { overlay: "from-purple-400/30 via-purple-500/20 to-purple-600/30", icon: "text-purple-700" },
  amber: { overlay: "from-amber-400/30 via-amber-500/20 to-amber-600/30", icon: "text-amber-700" },
  orange: { overlay: "from-orange-400/30 via-orange-500/20 to-orange-600/30", icon: "text-orange-700" },
  red: { overlay: "from-red-400/30 via-red-500/20 to-red-600/30", icon: "text-red-700" },
  gray: { overlay: "from-gray-400/30 via-gray-500/20 to-gray-600/30", icon: "text-muted-foreground" },
};

const HINT_TONES = { neutral: "text-muted-foreground", good: "text-green-700", bad: "text-red-600" };

export interface StatCardData {
  id?: string;
  title: string;
  value: ReactNode;
  icon: LucideIcon;
  tone: StatTone;
  /** A short line under the number. */
  hint?: ReactNode;
  hintTone?: keyof typeof HINT_TONES;
  /** Progress towards a target, in percent. */
  progress?: { value: number; label: string };
  /** The page to open. */
  to?: string;
  /** What to do on click, usually filtering the list below. */
  onClick?: () => void;
}

interface StatCardProps extends StatCardData {
  active?: boolean;
}

/** One number with its name and icon. Only a card that does something looks clickable. */
export const StatCard = ({
  title,
  value,
  icon: Icon,
  tone,
  hint,
  hintTone = "neutral",
  progress,
  to,
  onClick,
  active = false,
}: StatCardProps) => {
  const { overlay, icon } = TONES[tone];
  const className = cn(
    "relative block h-full w-full overflow-hidden rounded-lg bg-white text-left shadow-sm",
    (to || onClick) &&
      "transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    active && "ring-2 ring-primary ring-offset-2",
  );
  const content = (
    <>
      <span className={cn("absolute inset-0 bg-gradient-to-br", overlay)} aria-hidden />
      <span className="absolute inset-0 bg-gradient-to-br from-white/40 via-white/20 to-transparent" aria-hidden />
      <span className="relative flex items-center gap-2.5 px-3 py-2">
        <span className="shrink-0 rounded-full border border-white/20 bg-white/40 p-1.5 shadow-sm">
          <Icon className={cn("size-4", icon)} />
        </span>
        <span className="min-w-0 flex-1 font-roboto-slab">
          <span className="line-clamp-2 text-xs font-semibold leading-tight text-muted-foreground">{title}</span>
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-bold leading-6 text-foreground">{value}</span>
            {hint && <span className={cn("text-xs", HINT_TONES[hintTone])}>{hint}</span>}
          </span>
          {progress && (
            <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <Progress value={Math.min(progress.value, 100)} className="h-1.5" aria-label={progress.label} />
              <span className="shrink-0">{progress.label}</span>
            </span>
          )}
        </span>
      </span>
    </>
  );

  if (to)
    return (
      <Link to={to} className={className}>
        {content}
      </Link>
    );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={className}>
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
};

// Whole class names, because Tailwind only keeps the ones it can find in the code.
const COLUMNS: Record<number, string> = {
  3: "sm:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
  6: "sm:grid-cols-3 xl:grid-cols-6",
};

interface StatCardGridProps {
  cards: StatCardData[];
  /** The `id` of the card whose filter is on. */
  activeId?: string | null;
  loading?: boolean;
  /** The numbers couldn't be loaded. Shows dashes, because a zero would be wrong. */
  missing?: boolean;
}

/** The row of numbers at the top of a page. */
export const StatCardGrid = ({ cards, activeId, loading = false, missing = false }: StatCardGridProps) => (
  // A real number can be wider or narrower than its placeholder, which moves a hint to the next line.
  <KeepHeight id={`cards-${cards.map((card) => card.title).join()}`} loading={loading}>
    <div className={cn("grid grid-cols-2 gap-2 sm:gap-3", COLUMNS[cards.length])}>
      {cards.map((card) => (
        <StatCard
          key={card.id ?? card.title}
          {...card}
          value={loading ? <Skeleton className="my-1 h-4 w-7 bg-foreground/10" /> : missing ? "—" : card.value}
          // Unseen while loading, but its line is there already.
          hint={(loading || missing) && card.hint ? <span className="invisible">{card.hint}</span> : card.hint}
          active={card.id !== undefined && card.id === activeId}
        />
      ))}
    </div>
  </KeepHeight>
);
