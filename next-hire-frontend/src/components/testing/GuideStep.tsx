import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Case, Picture, Step } from "@/config/testingGuide";
import { casesId, pictureId } from "@/lib/guideSearch";
import type { Tone } from "@/lib/status";

const IMAGES = import.meta.glob<string>("../../assets/testing/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});

/** The same colours as in the app after signing in. */
const PERSON_TONES: Record<NonNullable<Step["person"]>, Tone> = {
  Administrator: "gray",
  Recruiter: "green",
  Candidate: "purple",
  Vendor: "blue",
};

/** Below the bar at the top, when a link leads here. */
const PLACE = "scroll-mt-24";

/** What to do on the left, the screen on the right. One below the other where there is no room. */
const PictureRow = ({ image, title, lead, points }: Picture) => {
  const picture = { src: IMAGES[`../../assets/testing/${image}.webp`], alt: title, width: 1896, height: 1200 };
  return (
    <div
      id={pictureId(image)}
      className={`${PLACE} grid items-start gap-4 min-[1400px]:grid-cols-[17rem_minmax(0,1fr)] min-[1400px]:gap-8`}
    >
      <div className="space-y-3 text-sm leading-6">
        <h3 className="text-base font-medium text-foreground">{title}</h3>
        {lead && <p className="text-muted-foreground">{lead}</p>}
        <ol className="space-y-2">
          {points.map((point, index) => (
            <li key={point} className="flex items-start gap-2.5 text-foreground">
              {/* As the arrows look in the pictures. */}
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-semibold text-white">
                {index + 1}
              </span>
              {point}
            </li>
          ))}
        </ol>
      </div>
      <Dialog>
        <DialogTrigger className="cursor-zoom-in overflow-hidden rounded-lg border" aria-label={`Enlarge: ${title}`}>
          <img {...picture} loading="lazy" className="h-auto w-full" />
        </DialogTrigger>
        <DialogContent className="max-w-[min(96vw,1400px)] p-2 sm:p-3">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">{points.join(". ")}</DialogDescription>
          <img {...picture} className="h-auto w-full rounded-lg" />
        </DialogContent>
      </Dialog>
    </div>
  );
};

/** Something to copy into the app. */
const Sample = ({ title, text }: { title: string; text: string }) => {
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setIsCopied(true);
  };
  return (
    <figure className="overflow-hidden rounded-lg border">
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
const Cases = ({ id, cases }: { id: string; cases: Case[] }) => (
  <table id={id} className={`${PLACE} w-full table-fixed text-left text-sm leading-6`}>
    <thead>
      <tr className="border-b text-foreground">
        <th className="py-2 pr-6 font-semibold">Try This</th>
        <th className="py-2 font-semibold">What Should Happen</th>
      </tr>
    </thead>
    <tbody className="divide-y border-b">
      {cases.map(({ attempt, answer }) => (
        <tr key={attempt} className="align-top">
          <td className="py-3 pr-6 text-foreground">{attempt}</td>
          <td className="py-3 text-muted-foreground">{answer}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

interface GuideStepProps {
  step: Step;
  /** Its place in the order, where there is one. */
  number?: number;
}

export const GuideStep = ({ step, number }: GuideStepProps) => (
  <section id={step.id} aria-labelledby={`${step.id}-title`} className={`${PLACE} space-y-8`}>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`${step.id}-title`} className="text-2xl font-semibold tracking-tight text-foreground">
          {number && `${number}. `}
          {step.title}
        </h2>
        {step.person && <ToneBadge tone={PERSON_TONES[step.person]}>As {step.person}</ToneBadge>}
      </div>
      {step.hint && <p className="max-w-3xl leading-7 text-muted-foreground">{step.hint}</p>}
    </div>
    {step.sample && <Sample {...step.sample} />}
    {step.pictures?.map((picture) => (
      <PictureRow key={picture.image} {...picture} />
    ))}
    {step.result && (
      <Banner tone="success" title="You should see">
        {step.result}
      </Banner>
    )}
    {step.cases && <Cases id={casesId(step)} cases={step.cases} />}
    {step.list && (
      <ul className="list-disc space-y-2 pl-5 text-foreground">
        {step.list.map((entry) => (
          <li key={entry}>{entry}</li>
        ))}
      </ul>
    )}
  </section>
);
