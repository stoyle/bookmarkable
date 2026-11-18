const word = "[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N}]*";
const plainTerms = new RegExp(`^${word}(?:\\s+${word})*$`, "u");

export function canPrefixSearch(query: string) {
  // Keep phrases, alternatives, excluded words, and punctuation in web search mode.
  return plainTerms.test(query) && !/(^|\s)or(\s|$)/i.test(query);
}
