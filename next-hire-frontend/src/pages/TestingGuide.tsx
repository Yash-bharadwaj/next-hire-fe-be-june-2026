import { useEffect } from "react";
import { ArrowRight, Check, ExternalLink, KeyRound, Mail, PanelsTopLeft } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { REPORT, STEPS, WRONG_WAYS, type Picture, type Step } from "@/config/testingGuide";
import type { Tone } from "@/lib/status";

const IMAGES = import.meta.glob<string>("../assets/testing/*.webp", { eager: true, import: "default", query: "?url" });
const imageOf = (name: string) => IMAGES[`../assets/testing/${name}.webp`];

/** The same colours as in the app after signing in. */
const PERSON_TONES: Record<Step["person"], Tone> = {
  Administrator: "gray",
  Recruiter: "green",
  Candidate: "purple",
  Vendor: "blue",
};

const NEEDS = [
  { icon: KeyRound, title: "The Admin Login", text: "You got it together with this page" },
  { icon: PanelsTopLeft, title: "Two Browser Windows", text: "A normal and a private one, one person in each" },
  { icon: Mail, title: "A Confirmed Email Address", text: "Only to sign up as a candidate or vendor" },
];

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
    <div className="space-y-10">
      {step.pictures.map((picture) => (
        <Screenshot key={picture.image} {...picture} />
      ))}
    </div>
    <Banner tone="success" title="You should see">
      {step.result}
    </Banner>
  </section>
);

/** How to try out the app, in pictures. For the people who test it: open to everyone with the link, without signing in. */
const TestingGuide = () => {
  useEffect(() => {
    // It is for those who get the link, not for search engines.
    const robots = Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" });
    document.head.append(robots);
    // The pictures come later than the address, so the browser didn't find the step of a link by itself.
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    return () => robots.remove();
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex items-center justify-between gap-4 pb-8">
        <BrandLogo />
        <Button asChild>
          <a href="/auth/login" target="_blank" rel="noreferrer">
            <ExternalLink />
            Open the App
          </a>
        </Button>
      </header>

      <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="Steps" className="hidden lg:block">
          <ol className="sticky top-6 space-y-0.5 text-sm">
            {STEPS.map(({ id, title }, index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex gap-2 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-green-50 hover:text-green-700"
                >
                  <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}</span>
                  {title}
                </a>
              </li>
            ))}
            <li>
              <a
                href="#wrong-ways"
                className="flex gap-2 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-green-50 hover:text-green-700"
              >
                <span className="w-5 shrink-0" />
                Try to Break It
              </a>
            </li>
          </ol>
        </nav>

        <article className="min-w-0 space-y-10">
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold tracking-tight text-foreground">How to Test the App</h1>
              <p className="text-muted-foreground">
                From an empty app to the first hire, in about 30 minutes. Follow the red numbers.
              </p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              {NEEDS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-xl border bg-white p-4">
                  <Icon className="mb-3 size-5 text-green-600" aria-hidden />
                  <p className="font-medium text-foreground">{title}</p>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
          </div>

          {STEPS.map((step, index) => (
            <StepSection key={step.id} step={step} number={index + 1} />
          ))}

          <section id="wrong-ways" aria-labelledby="wrong-ways-title" className="scroll-mt-6 space-y-5 border-t pt-10">
            <h2 id="wrong-ways-title" className="text-xl font-semibold text-foreground">
              Try to Break It
            </h2>
            <ul className="divide-y rounded-xl border bg-white">
              {WRONG_WAYS.map(({ attempt, answer }) => (
                <li key={attempt} className="grid gap-1 p-4 text-sm sm:grid-cols-2 sm:gap-6">
                  <span className="font-medium text-foreground">{attempt}</span>
                  <span className="flex items-start gap-2 text-muted-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
                    {answer}
                  </span>
                </li>
              ))}
            </ul>
          </section>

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
