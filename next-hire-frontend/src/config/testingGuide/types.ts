/*
 * What the page under /testing is made of: how to try out the app, in pictures.
 * The arrows with the numbers are part of the pictures, and `points` says what
 * each number means.
 */

export interface Picture {
  /** Name of the file in assets/testing. */
  image: string;
  title: string;
  /** How to get to this screen, when the picture before doesn't lead there. */
  lead?: string;
  points: string[];
}

/** Something to try, and what the app should do then. */
export interface Case {
  attempt: string;
  answer: string;
}

export interface Step {
  id: string;
  /** Short enough for one line in the menu. */
  title: string;
  /** Who is signed in, where it matters. */
  person?: "Administrator" | "Recruiter" | "Candidate" | "Vendor";
  hint?: string;
  /** A text to copy into the app. */
  sample?: { title: string; text: string };
  pictures?: Picture[];
  /** What the tester should see at the end. */
  result?: string;
  cases?: Case[];
  /** Things to think of, instead of things to do. */
  list?: string[];
}

export interface Part {
  title: string;
  /** Whether each step needs the one before. Then they have numbers. */
  isInOrder?: boolean;
  steps: Step[];
}
