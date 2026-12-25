import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type AuthTheme = "company" | "vendor" | "candidate";

const PANEL_THEMES: Record<AuthTheme, { panel: string; glow: string; logo: string; soft: string; text: string }> = {
  company: {
    panel: "from-green-700 via-green-600 to-emerald-600",
    glow: "bg-emerald-400/10",
    logo: "from-green-600 to-emerald-500",
    soft: "text-green-100",
    text: "text-green-100/75",
  },
  vendor: {
    panel: "from-vendor-700 via-vendor-600 to-vendor-500",
    glow: "bg-vendor-400/10",
    logo: "from-vendor-600 to-vendor-500",
    soft: "text-vendor-100",
    text: "text-vendor-100/75",
  },
  candidate: {
    panel: "from-candidate-700 via-candidate-600 to-candidate-500",
    glow: "bg-candidate-400/10",
    logo: "from-candidate-600 to-candidate-500",
    soft: "text-candidate-100",
    text: "text-candidate-100/75",
  },
};

const DOTS =
  "bg-[url('data:image/svg+xml,%3csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 64 64%27 width=%2764%27 height=%2764%27 fill=%27none%27 stroke=%27rgb(255 255 255 / 0.05)%27%3e%3ccircle cx=%2732%27 cy=%2732%27 r=%2730%27/%3e%3c/svg%3e')]";

export interface AuthPitch {
  /** The kind of account, above the headline. */
  badge?: { icon: LucideIcon; label: string };
  /** Two lines. */
  headline: [string, string];
  text: string;
  points: { icon: LucideIcon; label: string }[];
}

interface AuthSplitLayoutProps {
  theme?: AuthTheme;
  pitch: AuthPitch;
  title: string;
  description: string;
  /** The form. */
  children: ReactNode;
  /** The question on the line below the form, and what follows it. */
  question: string;
  footer: ReactNode;
}

/** Sign in and sign up: what the product offers on the left, the form on the right. */
export const AuthSplitLayout = ({
  theme = "company",
  pitch,
  title,
  description,
  children,
  question,
  footer,
}: AuthSplitLayoutProps) => {
  const { panel, glow, logo, soft, text } = PANEL_THEMES[theme];
  const { badge, headline, points } = pitch;
  return (
    <main className="flex h-screen overflow-hidden">
      <div
        className={cn(
          "relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br p-12 lg:flex lg:w-[42%]",
          panel,
        )}
      >
        <div className={cn("absolute inset-0", DOTS)} />
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
        <div className={cn("absolute -bottom-24 -right-24 h-80 w-80 rounded-full blur-3xl", glow)} />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/20 backdrop-blur">
            <span className="text-sm font-semibold text-white">TNH</span>
          </div>
          <span className="text-lg font-semibold tracking-tight text-white">thenexthire</span>
        </div>

        <div className="relative z-10 space-y-8">
          <div>
            {badge && (
              <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1">
                <badge.icon className={cn("size-4", soft)} />
                <span className={cn("text-xs font-medium", soft)}>{badge.label}</span>
              </div>
            )}
            <h1 className="mb-3 text-3xl font-semibold leading-tight text-white">
              {headline[0]}
              <br />
              {headline[1]}
            </h1>
            <p className={cn("text-sm leading-relaxed", text)}>{pitch.text}</p>
          </div>
          <ul className="space-y-4">
            {points.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icon className="size-4 text-white" />
                </span>
                <span className="text-sm font-medium text-white/90">{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className={cn("relative z-10 text-xs opacity-60", soft)}>© {new Date().getFullYear()} The Next Hire.</p>
      </div>

      <div className="flex flex-1 overflow-y-auto bg-white px-8 py-8">
        <div className="m-auto w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className={cn("flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br", logo)}>
              <span className="text-xs font-semibold text-white">TNH</span>
            </div>
            <span className="font-semibold text-foreground">thenexthire</span>
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-foreground">{title}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>

          {children}

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {question}
            <span className="h-px flex-1 bg-border" />
          </div>
          {footer}
        </div>
      </div>
    </main>
  );
};
