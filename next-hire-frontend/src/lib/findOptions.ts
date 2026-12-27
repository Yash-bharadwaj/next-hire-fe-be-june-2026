/** The options that fit what someone types, the best first. Quick enough for thousands, such as all cities. */
export const findOptions = <Option extends { label: string }>(options: Option[], typed: string, most: number) => {
  const text = typed.trim().toLowerCase();
  if (!text) return options.slice(0, most);
  // Without the colon that someone wouldn't type, "candidate email" finds "Candidate: Email".
  const words = text.split(/[^\p{L}\p{M}\p{N}@.+#]+/u).filter(Boolean);
  // "Java" before "JavaScript", and what starts with the text before what has it inside: "India" before
  // "British Indian Ocean Territory".
  const [same, starting, others, byWord]: Option[][] = [[], [], [], []];
  for (const option of options) {
    const label = option.label.toLowerCase();
    const at = label.indexOf(text);
    if (label === text) same.push(option);
    else if (at === 0) starting.push(option);
    else if (at > 0 && others.length < most) others.push(option);
    else if (at < 0 && byWord.length < most && words.length > 0 && words.every((word) => label.includes(word))) {
      byWord.push(option);
    }
    if (starting.length >= most) break;
  }
  return [...same, ...starting, ...others, ...byWord].slice(0, most);
};
