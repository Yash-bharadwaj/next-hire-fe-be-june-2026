import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, ExternalLink } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SETTINGS_GUIDE } from "@/config/settingsTestingGuide";
import { HIRE_GUIDE, REPORT, type Case, type Picture, type Step } from "@/config/testingGuide";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

const GUIDES = [HIRE_GUIDE, SETTINGS_GUIDE];

const IMAGES = import.meta.glob<string>("../assets/testing/*.webp", { eager: true, import: "default", query: "?url" });
const imageOf = (name: string) => IMAGES[`../assets/testing/${name}.webp`];

/** The same colours as in the app after signing in. */
const PERSON_TONES: Record<Step["person"], Tone> = {
  Administrator: "gray",
  Recruiter: "green",
  Candidate: "purple",
  Vendor: "blue",
};

/** The number of an arrow, as it looks in the pictures. */
const Marker = ({ number }: { number: number }) => (
  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-semibold text-white">
    {number}
  </span>
);

const Screenshot = ({ image, title, lead, points }: Picture) => (
  <figure className="space-y-3">
    {lead && (
      <p className="flex items-start gap-2 text-sm font-medium text-foreground">
        <ArrowRight className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
        {lead}
      </p>
    )}
    <Dialog>
      <DialogTrigger
        className="block w-full cursor-zoom-in overflow-hidden rounded-xl border bg-white shadow-sm transition-shadow hover:shadow-md"
        aria-label={`Enlarge: ${title}`}
      >
        <img src={imageOf(image)} alt={title} width={1896} height={1200} loading="lazy" className="h-auto w-full" />
      </DialogTrigger>
      <DialogContent className="max-w-[min(96vw,1400px)] p-2 sm:p-3">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{points.join(". ")}</DialogDescription>
        <img src={imageOf(image)} alt={title} width={1896} height={1200} className="h-auto w-full rounded-lg" />
      </DialogContent>
    </Dialog>
    <figcaption>
      <ol className="flex flex-wrap gap-x-6 gap-y-2">
        {points.map((point, index) => (
          <li key={point} className="flex items-start gap-2 text-sm leading-6 text-foreground">
            <Marker number={index + 1} />
            {point}
          </li>
        ))}
      </ol>
    </figcaption>
  </figure>
);

/** Something to copy into the app. */
const Sample = ({ title, text }: { title: string; text: string }) => {
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setIsCopied(true);
  };
  return (
    <figure className="overflow-hidden rounded-xl border bg-white">
      <figcaption className="flex items-center justify-between gap-3 border-b px-4 py-2 text-sm font-medium">
        {title}
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {isCopied ? <Check /> : <Copy />}
          {isCopied ? "Copied" : "Copy"}
        </Button>
      </figcaption>
      <pre className="max-h-56 overflow-auto p-4 text-xs leading-5 text-foreground">{text}</pre>
    </figure>
  );
};

/** Things to do, each with what should happen then. */
const Cases = ({ cases }: { cases: Case[] }) => (
  <ul className="divide-y rounded-xl border bg-white">
    {cases.map(({ attempt, answer }) => (
      <li key={attempt} className="grid gap-1 p-4 text-sm sm:grid-cols-2 sm:gap-6">
        <span className="font-medium text-foreground">{attempt}</span>
        <span className="flex items-start gap-2 text-muted-foreground">
          <Check className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
          {answer}
        </span>
      </li>
    ))}
  </ul>
);

const StepSection = ({ step, number }: { step: Step; number: number }) => (
  <section id={step.id} aria-labelledby={`${step.id}-title`} className="scroll-mt-6 space-y-6 border-t pt-10">
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">
          {number}
        </span>
        <h2 id={`${step.id}-title`} className="text-xl font-semibold text-foreground">
          {step.title}
        </h2>
        <ToneBadge tone={PERSON_TONES[step.person]}>As {step.person}</ToneBadge>
      </div>
      {step.hint && <Banner>{step.hint}</Banner>}
    </div>
    {step.sample && <Sample {...step.sample} />}
    <div className="space-y-10">
      {step.pictures.map((picture) => (
        <Screenshot key={picture.image} {...picture} />
      ))}
    </div>
    <Banner tone="success" title="You should see">
      {step.result}
    </Banner>
    {step.cases && (
      <div className="space-y-3">
        <h3 className="font-semibold text-foreground">Use Cases to Try</h3>
        <Cases cases={step.cases} />
      </div>
    )}
  </section>
);

const NAV_LINK = "flex gap-2 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-green-50 hover:text-green-700";

/** How to try out the app, in pictures. For the people who test it: open to everyone with the link, without signing in. */
const TestingGuide = () => {
  const { pathname, hash } = useLocation();
  const guide = GUIDES.find(({ path }) => path === pathname.replace(/\/$/, "")) ?? HIRE_GUIDE;
  // The numbers go on from one part to the next.
  const steps = guide.parts.flatMap((part) => part.steps);
  const numberOf = (step: Step) => steps.indexOf(step) + 1;

  useEffect(() => {
    // It is for those who get the link, not for search engines.
    const robots = Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" });
    document.head.append(robots);
    return () => robots.remove();
  }, []);

  useEffect(() => {
    // The page comes later than its address, so the browser doesn't find the step of a link by itself.
    const step = document.getElementById(hash.slice(1));
    if (step) step.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [guide, hash]);

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-8">
        <BrandLogo />
        <nav aria-label="Guides" className="flex gap-1 rounded-lg border bg-white p-1 text-sm font-medium">
          {GUIDES.map(({ path, name }) => (
            <Link
              key={path}
              to={path}
              aria-current={path === guide.path ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5",
                path === guide.path ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-green-50",
              )}
            >
              {name}
            </Link>
          ))}
        </nav>
        <Button asChild>
          <a href="/auth/login" target="_blank" rel="noreferrer">
            <ExternalLink />
            Open the App
          </a>
        </Button>
      </header>

      <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="Steps" className="hidden lg:block">
          <div className="sticky top-6 max-h-[calc(100vh-3rem)] space-y-4 overflow-y-auto text-sm">
            {guide.parts.map((part) => (
              <div key={part.steps[0].id}>
                {part.title && (
                  <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-green-800">{part.title}</p>
                )}
                <ol className="space-y-0.5">
                  {part.steps.map((step) => (
                    <li key={step.id}>
                      <a href={`#${step.id}`} className={NAV_LINK}>
                        <span className="w-5 shrink-0 text-right tabular-nums">{numberOf(step)}</span>
                        {step.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
            {guide.wrongWays && (
              <a href="#wrong-ways" className={NAV_LINK}>
                <span className="w-5 shrink-0" />
                Try to Break It
              </a>
            )}
          </div>
        </nav>

        <article className="min-w-0 space-y-10">
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold tracking-tight text-foreground">{guide.title}</h1>
              <p className="text-muted-foreground">{guide.intro}</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              {guide.needs.map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-xl border bg-white p-4">
                  <Icon className="mb-3 size-5 text-green-600" aria-hidden />
                  <p className="font-medium text-foreground">{title}</p>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
          </div>

          {steps.map((step) => (
            <StepSection key={step.id} step={step} number={numberOf(step)} />
          ))}

          {guide.wrongWays && (
            <section
              id="wrong-ways"
              aria-labelledby="wrong-ways-title"
              className="scroll-mt-6 space-y-5 border-t pt-10"
            >
              <h2 id="wrong-ways-title" className="text-xl font-semibold text-foreground">
                Try to Break It
              </h2>
              <Cases cases={guide.wrongWays} />
            </section>
          )}

          <section aria-labelledby="report-title" className="space-y-5 border-t pt-10">
            <h2 id="report-title" className="text-xl font-semibold text-foreground">
              Found a Problem?
            </h2>
            <p className="text-sm text-muted-foreground">Send these four things to whoever gave you this page:</p>
            <ol className="grid gap-3 sm:grid-cols-2">
              {REPORT.map((part, index) => (
                <li key={part} className="flex items-center gap-3 rounded-xl border bg-white p-4 text-sm font-medium">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs font-semibold text-green-700">
                    {index + 1}
                  </span>
                  {part}
                </li>
              ))}
            </ol>
          </section>
        </article>
      </div>
    </div>
  );
};

export default TestingGuide;
