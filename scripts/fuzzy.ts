// Accents and case don't matter when typing a name such as Ánduin.
const plain = (text: string) => text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

/** Letters and digits only, without accents: how a realm reads however it's written. */
export const lettersOf = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

/** Whether every letter typed appears in `text`, in that order, so "bnlk" finds Banilock. */
export const fuzzyMatches = (search: string, text: string) => {
  const haystack = plain(text);
  let from = 0;

  for (const letter of plain(search).replaceAll(/\s/g, "")) {
    from = haystack.indexOf(letter, from) + 1;
    if (!from) return false;
  }

  return true;
};
