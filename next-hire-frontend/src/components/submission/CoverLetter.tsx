/** The first lines of a cover letter, for lists. */
export const CoverLetter = ({ text }: { text?: string }) =>
  text ? (
    <div>
      <p className="text-sm font-medium text-foreground/80">Cover letter</p>
      <p className="line-clamp-2 text-sm text-muted-foreground">{text}</p>
    </div>
  ) : null;
