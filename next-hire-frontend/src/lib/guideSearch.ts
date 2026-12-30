import type { Part, Step } from "@/config/testingGuide";

/** Where each piece of a step is on the page, for links straight to it. */
export const pictureId = (image: string) => `picture-${image}`;
export const casesId = (step: Step) => `${step.id}-cases`;

interface Line {
  text: string;
  /** The id of the place on the page. */
  target: string;
}

export interface Found {
  step: Step;
  part: string;
  /** What fits best inside the step. Empty when only its title fits. */
  lines: Line[];
}

const MOST_LINES = 3;

/** Without capitals and accents, which nobody types in a search. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const wordsOf = (typed: string) => plain(typed).split(/\s+/).filter(Boolean);

const linesOf = (step: Step): Line[] => [
  ...[step.hint, step.result, ...(step.list ?? [])].flatMap((text) => (text ? [{ text, target: step.id }] : [])),
  ...(step.pictures ?? []).flatMap(({ image, title, lead, points }) =>
    [title, lead, ...points].flatMap((text) => (text ? [{ text, target: pictureId(image) }] : [])),
  ),
  ...(step.cases ?? []).map(({ attempt, answer }) => ({ text: `${attempt}: ${answer}`, target: casesId(step) })),
];

/** The steps that have every word somewhere, those with the words in their title first. */
export const searchGuide = (parts: Part[], typed: string): Found[] => {
  const words = wordsOf(typed);
  if (words.length === 0) return [];
  const hits = (text: string) => words.filter((word) => plain(text).includes(word)).length;
  const found = parts.flatMap(({ title: part, steps }) =>
    steps.flatMap((step) => {
      const lines = linesOf(step);
      if (hits([part, step.title, ...lines.map(({ text }) => text)].join(" ")) < words.length) return [];
      const best = lines
        .filter(({ text }) => hits(text) > 0)
        .sort((one, other) => hits(other.text) - hits(one.text))
        .slice(0, MOST_LINES);
      return [{ step, part, lines: best }];
    }),
  );
  const isInTitle = ({ step }: Found) => hits(step.title) === words.length;
  return [...found.filter(isInTitle), ...found.filter((one) => !isInTitle(one))];
};
