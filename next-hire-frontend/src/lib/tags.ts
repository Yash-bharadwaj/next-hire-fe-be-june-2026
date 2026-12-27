/** Lists of words, such as skills. Capital letters make no difference to what a word is. */
export const isSameTag = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

export const hasTag = (tags: string[], tag: string) => tags.some((other) => isSameTag(other, tag));

export const withoutTags = (tags: string[], removed: string[]) => tags.filter((tag) => !hasTag(removed, tag));

/** The list with what was typed: one word, or several with commas. Gives back the same list when nothing is new. */
export const addTags = (tags: string[], typed: string): string[] => {
  const added = [...tags];
  for (const tag of typed.split(/[,;\n]/).map((part) => part.trim())) {
    if (tag && !hasTag(added, tag)) added.push(tag);
  }
  return added.length > tags.length ? added : tags;
};
