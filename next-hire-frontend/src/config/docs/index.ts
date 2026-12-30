import { FIRST_HIRE } from "./firstHire";
import { PROBLEMS } from "./problems";
import { EVENTS, PEOPLE, TOOLS } from "./settings";
import type { Part } from "./types";

export type { Case, Part, Picture, Step } from "./types";

export const DOCS_PATH = "/docs";

/** Everything on the page, from top to bottom. */
export const PARTS: Part[] = [
  { title: "Your First Hire", isInOrder: true, steps: FIRST_HIRE },
  { title: "People and Access", steps: PEOPLE },
  { title: "Automatic Events", steps: EVENTS },
  { title: "Letters, Connections and AI", steps: TOOLS },
  { title: "Problems", steps: PROBLEMS },
];

export const NEEDS = [
  { title: "The admin login", text: "You got it together with this page." },
  { title: "The test email address", text: "You got it together with this page." },
  { title: "Two browser windows", text: "A normal and a private one, one person in each." },
];
