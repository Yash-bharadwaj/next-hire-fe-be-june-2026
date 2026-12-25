/** Edge columns that stay in view while a wide table scrolls sideways, except on phones, where they would cover it. */
export const stickyClasses = (side: "left" | "right" | undefined, background: string) => {
  if (!side) return "";
  const edge = side === "right" ? "md:right-0 md:shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.08)]" : "md:left-0";
  return `md:sticky md:z-10 ${edge} ${background}`;
};
