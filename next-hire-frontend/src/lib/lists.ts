/** Changes to a list that make a new one, as state needs. */
export const replaceAt = <T>(list: T[], index: number, entry: T) => list.map((old, i) => (i === index ? entry : old));

export const removeAt = <T>(list: T[], index: number) => list.filter((_, i) => i !== index);

/** Puts the entry `steps` places further down, or up when negative. */
export const moveBy = <T>(list: T[], index: number, steps: number) => {
  const rest = removeAt(list, index);
  rest.splice(index + steps, 0, list[index]);
  return rest;
};
