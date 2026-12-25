import type { ReactNode } from "react";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import type { AuthTheme } from "@/components/auth/AuthSplitLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface CardTheme {
  page: string;
  orb: string;
  icon: string;
  heading: string;
  link: string;
  card: string;
  bar: string;
}

const CARD_THEMES: Record<AuthTheme, CardTheme> = {
  company: {
    page: "from-green-50 via-emerald-50/30 to-green-100/50",
    orb: "from-green-200/20 to-emerald-200/20",
    icon: "from-green-600 via-green-500 to-emerald-500 shadow-green-500/25",
    heading: "from-green-700 via-green-600 to-emerald-600",
    link: "text-green-600 hover:text-green-700",
    card: "shadow-green-500/10",
    bar: "from-green-500 via-emerald-500 to-green-600",
  },
  vendor: {
    page: "from-vendor-50 via-white to-vendor-100/50",
    orb: "from-vendor-200/20 to-vendor-300/20",
    icon: "from-vendor-600 via-vendor-500 to-vendor-400 shadow-vendor-500/25",
    heading: "from-vendor-700 via-vendor-600 to-vendor-500",
    link: "text-vendor-800 hover:text-vendor-900",
    card: "shadow-vendor-500/10",
    bar: "from-vendor-500 via-vendor-400 to-vendor-600",
  },
  candidate: {
    page: "from-candidate-50 via-white to-candidate-100/50",
    orb: "from-candidate-200/20 to-candidate-300/20",
    icon: "from-candidate-600 via-candidate-500 to-candidate-400 shadow-candidate-500/25",
    heading: "from-candidate-700 via-candidate-600 to-candidate-500",
    link: "text-candidate-600 hover:text-candidate-700",
    card: "shadow-candidate-500/10",
    bar: "from-candidate-500 via-candidate-400 to-candidate-600",
  },
};

/** The main button of these pages, in the colours of the account. */
export const AUTH_BUTTONS: Record<AuthTheme, string> = {
  company: "bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700",
  vendor: "bg-gradient-to-r from-vendor-600 to-vendor-500 hover:from-vendor-700 hover:to-vendor-600",
  candidate: "bg-gradient-to-r from-candidate-600 to-candidate-500 hover:from-candidate-700 hover:to-candidate-600",
};

interface AuthCardLayoutProps {
  theme?: AuthTheme;
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  cardTitle?: string;
  cardDescription?: string;
  /** Between the title and the card. */
  notice?: ReactNode;
  children: ReactNode;
}

/** One small step around signing in: the emailed code, a forgotten or a new password. */
export const AuthCardLayout = ({
  theme = "company",
  icon: Icon,
  title,
  description,
  cardTitle,
  cardDescription,
  notice,
  children,
}: AuthCardLayoutProps) => {
  const colours = CARD_THEMES[theme];
  return (
    <main
      className={cn(
        "relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br p-4",
        colours.page,
      )}
    >
      <div className={cn("absolute left-20 top-20 h-72 w-72 rounded-full bg-gradient-to-r blur-3xl", colours.orb)} />
      <div
        className={cn("absolute bottom-20 right-20 h-96 w-96 rounded-full bg-gradient-to-r blur-3xl", colours.orb)}
      />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center">
          <div
            className={cn(
              "mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg",
              colours.icon,
            )}
          >
            <Icon className="size-6 text-white" />
          </div>
          <h1
            className={cn("mb-1 bg-gradient-to-r bg-clip-text text-xl font-semibold text-transparent", colours.heading)}
          >
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>

        {notice}

        <Card className={cn("relative overflow-hidden border-0 bg-white/95 shadow-2xl", colours.card)}>
          <div className={cn("absolute left-0 top-0 h-1 w-full bg-gradient-to-r", colours.bar)} />
          {cardTitle && (
            <CardHeader className="space-y-1 pb-4 text-center">
              <CardTitle>{cardTitle}</CardTitle>
              {cardDescription && <CardDescription>{cardDescription}</CardDescription>}
            </CardHeader>
          )}
          <CardContent className={cn(!cardTitle && "pt-6")}>{children}</CardContent>
        </Card>

        <p className="text-center">
          <Link
            to="/auth/login"
            className={cn("inline-flex items-center gap-1 text-sm font-medium hover:underline", colours.link)}
          >
            <ArrowLeft className="size-4" />
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
};
