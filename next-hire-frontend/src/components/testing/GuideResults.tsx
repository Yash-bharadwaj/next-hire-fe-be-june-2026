import { SearchX } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";
import { PARTS } from "@/config/testingGuide";
import { searchGuide, wordsOf } from "@/lib/guideSearch";

/** A text with the words that were searched for marked in it. */
const Marked = ({ text, words }: { text: string; words: string[] }) => {
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  // Every second piece is one of the words.
  const pieces = text.split(new RegExp(`(${pattern})`, "gi"));
  return (
    <>
      {pieces.map((piece, index) =>
        index % 2 ? (
          <mark key={index} className="rounded-sm bg-amber-100 text-inherit">
            {piece}
          </mark>
        ) : (
          piece
        ),
      )}
    </>
  );
};

const linkTo = (id: string) => ({ pathname: "/testing", hash: `#${id}` });

/** What a search found, each with a link to its place on the page. */
export const GuideResults = ({ search }: { search: string }) => {
  const words = wordsOf(search);
  const found = searchGuide(PARTS, search);
  if (found.length === 0) {
    return <EmptyState icon={SearchX} title={`Nothing found for “${search}”`} description="Try another word." />;
  }
  return (
    <section aria-label="Search results" className="max-w-4xl">
      <p className="pb-4 text-sm text-muted-foreground" role="status">
        {found.length === 1 ? "1 result" : `${found.length} results`}
      </p>
      <ul className="divide-y border-y">
        {found.map(({ step, part, lines }) => (
          <li key={step.id} className="space-y-1 py-5">
            <p className="text-xs text-muted-foreground">{part}</p>
            <Link to={linkTo(step.id)} className="text-lg font-semibold text-foreground hover:text-green-700">
              <Marked text={step.title} words={words} />
            </Link>
            <ul className="space-y-1">
              {lines.map(({ text, target }) => (
                <li key={target + text}>
                  <Link to={linkTo(target)} className="text-sm text-muted-foreground hover:text-foreground">
                    <Marked text={text} words={words} />
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
};
